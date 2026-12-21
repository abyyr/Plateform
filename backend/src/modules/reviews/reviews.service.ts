import type { Prisma, Role as PrismaRole, ReviewStatus } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import { appEvents } from '../../common/events.js';
import { notificationsService } from '../notifications/notifications.service.js';

interface Actor {
  id: string;
  role: PrismaRole;
}

export class ReviewsService {
  async list(
    actor: Actor | null,
    query: {
      page: number;
      pageSize: number;
      search?: string;
      courseId?: string;
      status?: ReviewStatus;
    },
  ): Promise<Paginated<unknown>> {
    const where: Prisma.ReviewWhereInput = {};
    if (query.courseId) where.courseId = query.courseId;

    if (actor?.role === 'student') {
      where.AND = [
        { OR: [{ status: 'approved' }, { studentId: actor.id }] },
        ...(query.status ? [{ status: query.status }] : []),
      ];
    } else if (!actor) {
      where.status = 'approved';
    } else if (actor.role === 'trainer') {
      where.course = { trainerId: actor.id };
      if (query.status) where.status = query.status;
    } else if (actor.role === 'admin') {
      if (query.status) where.status = query.status;
    }

    if (query.search) {
      where.comment = { contains: query.search };
    }

    const [items, total] = await prisma.$transaction([
      prisma.review.findMany({
        where,
        include: { student: { select: { id: true, name: true, avatarUrl: true } }, course: true },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.review.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async create(actor: Actor, input: { courseId: string; rating: number; comment: string }) {
    if (actor.role !== 'student') throw new Forbidden('Seul un etudiant peut publier un avis');
    const course = await prisma.course.findUnique({ where: { id: input.courseId } });
    if (!course) throw new NotFound('Cours introuvable');
    if (course.status !== 'published') throw new Conflict('Le cours doit etre publie');

    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: actor.id, courseId: input.courseId } },
    });
    if (!enrollment || !['active', 'completed', 'validated'].includes(enrollment.status)) {
      throw new Forbidden('Inscription active requise');
    }
    const existing = await prisma.review.findUnique({
      where: { courseId_studentId: { courseId: input.courseId, studentId: actor.id } },
    });
    if (existing) throw new Conflict('Vous avez deja publie un avis pour ce cours');

    return prisma.review.create({
      data: {
        courseId: input.courseId,
        studentId: actor.id,
        rating: input.rating,
        comment: input.comment,
        status: 'pending',
      },
    });
  }

  async approve(actor: Actor, id: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut approuver');
    const result = await prisma.$transaction(async (tx) => {
      const review = await tx.review.findUnique({ where: { id } });
      if (!review) throw new NotFound('Avis introuvable');
      if (review.status === 'approved') throw new Conflict('Cet avis est deja approuve');
      if (review.status === 'rejected')
        throw new Conflict('Un avis rejete ne peut pas etre approuve');
      const updated = await tx.review.update({ where: { id }, data: { status: 'approved' } });
      const notification = await notificationsService.createWithin(tx, {
        userId: review.studentId,
        title: 'Avis modere',
        message: 'Votre avis a ete approuve.',
        type: 'system',
        targetUrl: `/courses/${review.courseId}`,
      });
      return { review: updated, notification };
    });
    this.publishModeration(result.review, result.notification);
    return result.review;
  }

  async reject(actor: Actor, id: string, reason?: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut rejeter');
    const result = await prisma.$transaction(async (tx) => {
      const review = await tx.review.findUnique({ where: { id } });
      if (!review) throw new NotFound('Avis introuvable');
      if (review.status === 'rejected') throw new Conflict('Cet avis est deja rejete');
      const updated = await tx.review.update({
        where: { id },
        data: {
          status: 'rejected',
          ...(reason ? { reportReason: reason } : {}),
        },
      });
      const notification = await notificationsService.createWithin(tx, {
        userId: review.studentId,
        title: 'Avis modere',
        message: reason ? `Votre avis a ete rejete : ${reason}` : 'Votre avis a ete rejete.',
        type: 'system',
        targetUrl: `/courses/${review.courseId}`,
      });
      return { review: updated, notification };
    });
    this.publishModeration(result.review, result.notification);
    return result.review;
  }

  async ignoreReport(actor: Actor, id: string) {
    if (actor.role !== 'admin') throw new Forbidden('Seul un admin peut ignorer un signalement');
    const result = await prisma.$transaction(async (tx) => {
      const review = await tx.review.findUnique({ where: { id } });
      if (!review) throw new NotFound('Avis introuvable');
      if (review.status !== 'reported') throw new Conflict('Cet avis nest pas signale');
      const updated = await tx.review.update({
        where: { id },
        data: { status: 'approved', reportReason: null },
      });
      const notification = await notificationsService.createWithin(tx, {
        userId: review.studentId,
        title: 'Avis modere',
        message: 'Votre avis signale a ete approuve apres examen.',
        type: 'system',
        targetUrl: `/courses/${review.courseId}`,
      });
      return { review: updated, notification };
    });
    this.publishModeration(result.review, result.notification);
    return result.review;
  }

  async report(actor: Actor, id: string, reason: string) {
    const review = await prisma.review.findUnique({ where: { id } });
    if (!review) throw new NotFound('Avis introuvable');
    if (review.status !== 'approved') {
      throw new Conflict('Seul un avis approuve peut etre signale');
    }
    if (actor.role === 'student' && review.studentId === actor.id) {
      throw new Conflict('Vous ne pouvez pas signaler votre propre avis');
    }
    return prisma.review.update({
      where: { id },
      data: { status: 'reported', reportReason: reason },
    });
  }

  async delete(actor: Actor, id: string) {
    const review = await prisma.review.findUnique({ where: { id } });
    if (!review) throw new NotFound('Avis introuvable');
    if (actor.role !== 'admin' && !(actor.role === 'student' && review.studentId === actor.id)) {
      throw new Forbidden('Vous ne pouvez supprimer que votre avis');
    }
    await prisma.review.delete({ where: { id } });
  }

  async reply(actor: Actor, id: string, reply: string) {
    const review = await prisma.review.findUnique({
      where: { id },
      include: { course: true },
    });
    if (!review) throw new NotFound('Avis introuvable');
    if (actor.role === 'trainer' && review.course.trainerId !== actor.id) {
      throw new Forbidden('Vous ne pouvez repondre que sur vos cours');
    }
    if (actor.role !== 'admin' && actor.role !== 'trainer') {
      throw new Forbidden('Seul un trainer ou un admin peut repondre');
    }
    return prisma.review.update({
      where: { id },
      data: { reply, repliedAt: new Date() },
    });
  }

  private publishModeration(
    review: { id: string; studentId: string; courseId: string; status: ReviewStatus },
    notification: Parameters<typeof notificationsService.publish>[0],
  ): void {
    notificationsService.publish(notification);
    appEvents.emit('review.moderated', {
      reviewId: review.id,
      studentId: review.studentId,
      courseId: review.courseId,
      status: review.status,
    });
  }
}
