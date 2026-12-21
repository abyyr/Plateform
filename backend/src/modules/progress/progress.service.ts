import type { Prisma, Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import type { MailService } from '../auth/mail.js';
import { appEvents } from '../../common/events.js';

interface Actor { id: string; role: PrismaRole }

export class ProgressService {
  constructor(private readonly mailService: MailService) {}

  async completeLesson(actor: Actor, lessonId: string, timeSpentMinutes = 0) {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut terminer une lecon');
    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { course: true },
    });
    if (!lesson) throw new NotFound('Lecon introuvable');
    const previousActivity = await prisma.user.findUnique({
      where: { id: actor.id },
      select: { lastActivityAt: true },
    });

    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: actor.id, courseId: lesson.courseId } },
    });
    if (!enrollment || !['active', 'completed', 'validated'].includes(enrollment.status)) {
      throw new Forbidden('Inscription active requise');
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.id },
        data: { lastActivityAt: new Date() },
      });
      await tx.lessonProgress.upsert({
        where: { studentId_lessonId: { studentId: actor.id, lessonId } },
        update: {
          status: 'completed',
          completedAt: new Date(),
          timeSpentMinutes: { increment: timeSpentMinutes },
        },
        create: {
          studentId: actor.id,
          lessonId,
          courseId: lesson.courseId,
          status: 'completed',
          completedAt: new Date(),
          timeSpentMinutes,
        },
      });

      const [completedLessons, totalLessons] = await Promise.all([
        tx.lessonProgress.count({
          where: { studentId: actor.id, courseId: lesson.courseId, status: 'completed' },
        }),
        tx.lesson.count({ where: { courseId: lesson.courseId } }),
      ]);
      await tx.progress.upsert({
        where: { studentId_courseId: { studentId: actor.id, courseId: lesson.courseId } },
        update: {
          completedLessons,
          totalLessons,
          timeSpentMinutes: { increment: timeSpentMinutes },
          lastActivityAt: new Date(),
        },
        create: {
          studentId: actor.id,
          courseId: lesson.courseId,
          completedLessons,
          totalLessons,
          timeSpentMinutes,
          lastActivityAt: new Date(),
        },
      });
      if (totalLessons > 0 && completedLessons === totalLessons) {
        await tx.enrollment.update({
          where: { id: enrollment.id },
          data: { status: 'completed', completedAt: new Date() },
        });
      }
    });

    appEvents.emit('lesson.completed', {
      studentId: actor.id,
      courseId: lesson.courseId,
      previousActivityAt: previousActivity?.lastActivityAt ?? undefined,
    });

    return this.courseProgress(actor.id, lesson.courseId);
  }

  async me(actor: Actor) {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut consulter sa progression');
    const progress = await prisma.progress.findMany({
      where: { studentId: actor.id },
      include: { course: true },
      orderBy: { lastActivityAt: 'desc' },
    });
    return progress.map((item) => this.format(item));
  }

  async courseProgress(studentId: string, courseId: string) {
    const progress = await prisma.progress.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
      include: { course: true },
    });
    if (!progress) throw new NotFound('Progression introuvable');
    return this.format(progress);
  }

  async courseStudents(actor: Actor, courseId: string, query: {
    page: number; pageSize: number; search?: string;
  }): Promise<Paginated<unknown>> {
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFound('Cours introuvable');
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce cours appartient a un autre formateur');
    }
    if (actor.role !== 'admin' && actor.role !== 'trainer') {
      throw new Forbidden('Acces interdit');
    }

    const enrollments = await prisma.enrollment.findMany({
      where: {
        courseId,
        ...(query.search
          ? { student: { name: { contains: query.search } } }
          : {}),
      },
      include: { student: true, payments: true },
    });
    const total = enrollments.length;
    const pageItems = enrollments.slice(
      (query.page - 1) * query.pageSize,
      query.page * query.pageSize,
    );
    const items = await Promise.all(
      pageItems.map(async (item) => {
        const progress = await prisma.progress.findUnique({
          where: { studentId_courseId: { studentId: item.studentId, courseId } },
        });
        return {
          student: {
            id: item.student.id,
            name: item.student.name,
            email: item.student.email,
          },
          status: item.status,
          progress: progress ? this.format(progress) : null,
        };
      }),
    );
    return paginate(items, total, query.page, query.pageSize);
  }

  async trainerStudentDetail(actor: Actor, studentId: string) {
    const student = await prisma.user.findUnique({
      where: { id: studentId },
      include: { enrollments: { include: { course: true, payments: true } }, progress: true },
    });
    if (!student) throw new NotFound('Etudiant introuvable');
    if (actor.role !== 'admin') {
      const owned = student.enrollments.some(
        (enrollment) => enrollment.course.trainerId === actor.id,
      );
      if (!owned) throw new Forbidden('Cet etudiant ne suit aucun de vos cours');
    }
    return {
      id: student.id,
      name: student.name,
      email: student.email,
      enrollments: student.enrollments,
      progress: student.progress.map((item) => this.format(item)),
    };
  }

  async contactAll(actor: Actor, courseId: string, message: string) {
    if (actor.role !== 'trainer' && actor.role !== 'admin') {
      throw new Forbidden('Seul un formateur ou admin peut contacter les etudiants');
    }
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFound('Cours introuvable');
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce cours appartient a un autre formateur');
    }
    const enrollments = await prisma.enrollment.findMany({
      where: { courseId, status: { in: ['active', 'validated', 'completed'] } },
      include: { student: true },
    });
    for (const enrollment of enrollments) {
      await this.mailService.sendReminder(`${enrollment.student.email}: ${message}`);
    }
  }

  private format(progress: {
    studentId: string;
    courseId: string;
    completedLessons: number;
    totalLessons: number;
    timeSpentMinutes: number;
    lastActivityAt: Date | null;
  }) {
    return {
      ...progress,
      percentage:
        progress.totalLessons === 0
          ? 0
          : Math.round((progress.completedLessons / progress.totalLessons) * 100),
    };
  }
}
