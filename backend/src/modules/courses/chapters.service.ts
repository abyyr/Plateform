import type { Prisma, Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';

interface Actor {
  id: string;
  role: PrismaRole;
}

export class ChaptersService {
  async isStudentEnrolled(studentId: string, courseId: string): Promise<boolean> {
    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
      select: { status: true },
    });
    return (
      !!enrollment &&
      (enrollment.status === 'active' || enrollment.status === 'completed')
    );
  }

  async list(actor: Actor, courseId: string) {
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: { trainer: true },
    });
    if (!course) throw new NotFound('Cours introuvable');
    if (actor.role === 'student' && course.status !== 'published') {
      throw new Forbidden('Ce cours nest pas publie');
    }
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce cours appartient a un autre formateur');
    }
    if (actor.role === 'student' && !(await this.isStudentEnrolled(actor.id, courseId))) {
      throw new Forbidden('Vous devez etre inscrit pour consulter les chapitres');
    }

    return prisma.chapter.findMany({
      where: { courseId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async create(actor: Actor, courseId: string, input: {
    title: string;
    sortOrder?: number;
    contentType: 'video' | 'pdf' | 'quiz' | 'project';
    resourceUrl?: string | null;
    durationMinutes?: number | null;
  }) {
    await this.findManagedCourse(actor, courseId);
    return prisma.chapter.create({
      data: {
        courseId,
        title: input.title,
        sortOrder: input.sortOrder ?? 0,
        contentType: input.contentType,
        ...(input.resourceUrl !== undefined ? { resourceUrl: input.resourceUrl } : {}),
        ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
      },
    });
  }

  async update(actor: Actor, id: string, input: Record<string, unknown>) {
    const chapter = await prisma.chapter.findUnique({
      where: { id },
      include: { course: true },
    });
    if (!chapter) throw new NotFound('Chapitre introuvable');
    this.checkOwned(actor, chapter.course);
    return prisma.chapter.update({
      where: { id },
      data: input as Prisma.ChapterUpdateInput,
    });
  }

  async delete(actor: Actor, id: string) {
    const chapter = await prisma.chapter.findUnique({
      where: { id },
      include: { course: true },
    });
    if (!chapter) throw new NotFound('Chapitre introuvable');
    this.checkOwned(actor, chapter.course);
    const progressCount = await prisma.lessonProgress.count({
      where: { lesson: { chapterId: id } },
    });
    if (progressCount > 0) {
      throw new Conflict('Ce chapitre contient des progressions');
    }
    await prisma.chapter.delete({ where: { id } });
  }

  async reorder(actor: Actor, courseId: string, chapterIds: string[]) {
    await this.findManagedCourse(actor, courseId);
    const chapters = await prisma.chapter.findMany({
      where: { courseId },
      select: { id: true },
    });
    const existingIds = chapters.map((chapter) => chapter.id);
    if (
      existingIds.length !== chapterIds.length ||
      existingIds.some((id) => !chapterIds.includes(id))
    ) {
      throw new Conflict('chapterIds doit contenir tous les chapitres du cours');
    }

    await prisma.$transaction(
      chapterIds.map((chapterId, index) =>
        prisma.chapter.update({
          where: { id: chapterId },
          data: { sortOrder: index },
        }),
      ),
    );
    return prisma.chapter.findMany({
      where: { courseId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  private async findManagedCourse(actor: Actor, courseId: string) {
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFound('Cours introuvable');
    this.checkOwned(actor, course);
    return course;
  }

  private checkOwned(actor: Actor, course: { trainerId: string }) {
    if (actor.role === 'student') {
      throw new Forbidden('Les etudiants ne gerent pas les chapitres');
    }
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce cours appartient a un autre formateur');
    }
  }
}
