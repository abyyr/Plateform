import type { Prisma, Role as PrismaRole, EnrollmentStatus, EnrollmentType } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import { notificationsService } from '../notifications/notifications.service.js';

interface Actor {
  id: string;
  role: PrismaRole;
}

export class EnrollmentsService {
  async list(
    actor: Actor,
    query: {
      page: number;
      pageSize: number;
      search?: string;
      status?: EnrollmentStatus;
      type?: EnrollmentType;
      courseId?: string;
      studentId?: string;
    },
  ): Promise<Paginated<unknown>> {
    const where: Prisma.EnrollmentWhereInput = {};
    if (actor.role === 'student') where.studentId = actor.id;
    if (actor.role === 'trainer') {
      where.course = { trainerId: actor.id };
    }
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.courseId) where.courseId = query.courseId;
    if (actor.role === 'admin' && query.studentId) where.studentId = query.studentId;
    if (query.search) {
      where.OR = [
        { student: { name: { contains: query.search } } },
        { course: { title: { contains: query.search } } },
      ];
    }

    const [items, total] = await prisma.$transaction([
      prisma.enrollment.findMany({
        where,
        include: { student: true, course: true, payments: true },
        orderBy: { requestedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.enrollment.count({ where }),
    ]);
    return paginate(
      items.map((item) => ({
        ...item,
        amount: Number(item.amount),
        student: this.publicUser(item.student),
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async create(actor: Actor, courseId: string, type: EnrollmentType = 'online') {
    if (actor.role !== 'student') {
      throw new Forbidden('Seuls les etudiants peuvent effectuer cette inscription');
    }
    return this.createForStudent(actor.id, courseId, type);
  }

  async createManual(actor: Actor, studentId: string, courseId: string, reason?: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut inscrire manuellement');
    const student = await prisma.user.findUnique({ where: { id: studentId } });
    if (!student) throw new NotFound('Etudiant introuvable');
    if (student.role !== 'student') throw new Conflict('Lutilisateur nest pas un etudiant');
    return this.createForStudent(studentId, courseId, 'manual', 'active', reason);
  }

  async validate(actor: Actor, id: string, reason?: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut valider');
    const result = await prisma.$transaction(async (tx) => {
      const enrollment = await tx.enrollment.findUnique({
        where: { id },
        include: { course: true },
      });
      if (!enrollment) throw new NotFound('Inscription introuvable');
      if (enrollment.status !== 'pending') throw new Conflict('Inscription deja traitée');
      const validated = await tx.enrollment.update({
        where: { id },
        data: {
          status: 'active',
          validatedAt: new Date(),
          ...(reason ? { reason } : {}),
        } as never,
      });
      await tx.progress.upsert({
        where: {
          studentId_courseId: { studentId: enrollment.studentId, courseId: enrollment.courseId },
        },
        update: {},
        create: {
          studentId: enrollment.studentId,
          courseId: enrollment.courseId,
          totalLessons: await tx.lesson.count({ where: { courseId: enrollment.courseId } }),
        },
      });
      const notification = await notificationsService.createWithin(tx, {
        userId: enrollment.studentId,
        title: 'Inscription validee',
        message: `Votre inscription au cours « ${enrollment.course.title} » est validee.`,
        type: 'course',
        targetUrl: `/courses/${enrollment.courseId}`,
      });
      return {
        enrollment: { ...validated, amount: Number(validated.amount) },
        notification,
      };
    });
    notificationsService.publish(result.notification);
    return result.enrollment;
  }

  async reject(actor: Actor, id: string, reason: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut rejeter');
    const enrollment = await prisma.enrollment.findUnique({ where: { id } });
    if (!enrollment) throw new NotFound('Inscription introuvable');
    if (enrollment.status !== 'pending') throw new Conflict('Inscription deja traitée');
    const updated = await prisma.enrollment.update({
      where: { id },
      data: { status: 'refused', reason, validatedAt: new Date() },
    });
    return { ...updated, amount: Number(updated.amount) };
  }

  async remove(actor: Actor, id: string) {
    const enrollment = await prisma.enrollment.findUnique({ where: { id } });
    if (!enrollment) throw new NotFound('Inscription introuvable');
    if (actor.role !== 'admin' && actor.id !== enrollment.studentId) {
      throw new Forbidden('Cette inscription vous appartient pas');
    }
    if (enrollment.status === 'completed') {
      throw new Conflict('Une inscription completed ne peut pas etre supprimee');
    }
    await prisma.$transaction(async (tx) => {
      await tx.progress.deleteMany({
        where: { studentId: enrollment.studentId, courseId: enrollment.courseId },
      });
      await tx.transaction.deleteMany({ where: { enrollmentId: id } });
      await tx.enrollment.delete({ where: { id } });
    });
  }

  private async createForStudent(
    studentId: string,
    courseId: string,
    type: EnrollmentType,
    status: EnrollmentStatus = 'pending',
    reason?: string,
  ) {
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFound('Cours introuvable');
    if (course.status !== 'published') throw new Conflict('Le cours nest pas publie');
    const existing = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    });
    if (existing) throw new Conflict('Une inscription existe deja pour ce cours');

    return prisma.$transaction(async (tx) => {
      const enrollment = await tx.enrollment.create({
        data: {
          studentId,
          courseId,
          type,
          status,
          amount: course.price,
          ...(reason ? { reason } : {}),
        },
      });
      await tx.progress.upsert({
        where: { studentId_courseId: { studentId, courseId } },
        update: {},
        create: {
          studentId,
          courseId,
          totalLessons: await tx.lesson.count({ where: { courseId } }),
        },
      });
      return { ...enrollment, amount: Number(enrollment.amount) };
    });
  }

  private publicUser(user: {
    id: string;
    name: string;
    email: string;
    role: PrismaRole;
    status: string;
  }) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
    };
  }
}
