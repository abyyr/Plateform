import type { NotificationType, Prisma, Role as PrismaRole } from '@prisma/client';
import {
  Conflict,
  Forbidden,
  NotFound,
  UnprocessableEntity,
} from '../../common/errors/AppError.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { appEvents } from '../../common/events.js';
import { prisma } from '../../common/prisma.js';
import { notificationsService } from '../notifications/notifications.service.js';
import type { SessionCreateInput, SessionUpdateInput, SessionsQuery } from './dto.js';

interface Actor {
  id: string;
  role: PrismaRole;
}

type SessionRecord = Prisma.SessionGetPayload<{
  include: { participants: { select: { userId: true } } };
}>;

interface SessionView {
  id: string;
  courseId: string;
  trainerId: string;
  title: string;
  type: SessionRecord['type'];
  startsAt: string;
  endsAt: string;
  roomOrUrl: string;
  participantIds: string[];
  status: SessionRecord['status'];
  createdAt: string;
  updatedAt: string;
}

interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  readAt: Date | null;
  targetUrl: string | null;
  createdAt: Date;
}

const participantEnrollmentStatuses = ['active', 'validated', 'completed'] as const;

export class SessionsService {
  async list(actor: Actor, query: SessionsQuery): Promise<Paginated<unknown>> {
    const where: Prisma.SessionWhereInput = {};
    if (actor.role === 'trainer') where.trainerId = actor.id;
    if (actor.role === 'student') {
      where.course = {
        enrollments: {
          some: {
            studentId: actor.id,
            status: { in: [...participantEnrollmentStatuses] },
          },
        },
      };
    }
    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;
    if (query.courseId) where.courseId = query.courseId;
    if (query.dateFrom || query.dateTo) {
      where.startsAt = {
        ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
        ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
      };
    }
    if (query.search) {
      where.OR = [
        { title: { contains: query.search } },
        { course: { title: { contains: query.search } } },
      ];
    }
    const [items, total] = await prisma.$transaction([
      prisma.session.findMany({
        where,
        include: { participants: { select: { userId: true } } },
        orderBy: { [query.sortBy ?? 'startsAt']: query.sortDirection ?? 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.session.count({ where }),
    ]);
    return paginate(
      items.map((item) => this.shape(item)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async create(actor: Actor, input: SessionCreateInput): Promise<SessionView> {
    const course = await prisma.course.findUnique({
      where: { id: input.courseId },
      select: { id: true, trainerId: true },
    });
    if (!course) throw new NotFound('Cours introuvable');
    this.requireCourseManagement(actor, course.trainerId);

    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    const result = await prisma.$transaction(async (tx) => {
      await this.lockTrainer(tx, course.trainerId);
      await this.ensureNoScheduleConflict(tx, course.trainerId, startsAt, endsAt);
      const participantIds = await this.resolveParticipants(tx, course.id, input.participantIds);
      return tx.session.create({
        data: {
          courseId: course.id,
          trainerId: course.trainerId,
          title: input.title,
          type: input.type,
          startsAt,
          endsAt,
          roomOrUrl: input.roomOrUrl,
          participants: {
            create: participantIds.map((userId) => ({ userId })),
          },
        },
        include: { participants: { select: { userId: true } } },
      });
    });
    return this.shape(result);
  }

  async update(actor: Actor, id: string, input: SessionUpdateInput): Promise<SessionView> {
    const session = await this.getManageable(actor, id);
    const startsAt = input.startsAt ? new Date(input.startsAt) : session.startsAt;
    const endsAt = input.endsAt ? new Date(input.endsAt) : session.endsAt;
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new UnprocessableEntity('endsAt doit etre posterieur a startsAt');
    }
    if (input.status) this.assertTransition(session.status, input.status);

    const result = await prisma.$transaction(async (tx) => {
      await this.lockTrainer(tx, session.trainerId);
      if (session.status === 'scheduled' || session.status === 'live') {
        await this.ensureNoScheduleConflict(tx, session.trainerId, startsAt, endsAt, id);
      }
      if (input.participantIds) {
        const validParticipants = await this.resolveParticipants(
          tx,
          session.courseId,
          input.participantIds,
        );
        await tx.sessionParticipant.deleteMany({ where: { sessionId: id } });
        if (validParticipants.length > 0) {
          await tx.sessionParticipant.createMany({
            data: validParticipants.map((userId) => ({ sessionId: id, userId })),
          });
        }
      }
      return tx.session.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.startsAt !== undefined ? { startsAt } : {}),
          ...(input.endsAt !== undefined ? { endsAt } : {}),
          ...(input.roomOrUrl !== undefined ? { roomOrUrl: input.roomOrUrl } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
        include: { participants: { select: { userId: true } } },
      });
    });
    return this.shape(result);
  }

  async delete(actor: Actor, id: string): Promise<void> {
    const session = await this.getManageable(actor, id);
    if (session.status !== 'scheduled' && session.status !== 'cancelled') {
      throw new Conflict('Seules les sessions planifiees ou annulees peuvent etre supprimees');
    }
    await prisma.session.delete({ where: { id } });
  }

  async start(actor: Actor, id: string): Promise<SessionView> {
    const session = await this.getManageable(actor, id);
    if (session.status !== 'scheduled') {
      throw new Conflict('Seule une session planifiee peut etre demarree');
    }
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.session.updateMany({
        where: { id, status: 'scheduled' },
        data: { status: 'live' },
      });
      if (updated.count !== 1) throw new Conflict('La session a deja change de statut');
      const participantIds = session.participants.map((participant) => participant.userId);
      const notifications = await this.createParticipantNotifications(
        tx,
        session,
        participantIds,
        `La session « ${session.title} » commence maintenant.`,
        'La session commence maintenant.',
      );
      const updatedSession = await tx.session.findUniqueOrThrow({
        where: { id },
        include: { participants: { select: { userId: true } } },
      });
      return { session: updatedSession, participantIds, notifications };
    });
    result.notifications.forEach((notification) => {
      notificationsService.publish(notification);
    });
    appEvents.emit('session.started', {
      participantIds: result.participantIds,
      session: this.shape(result.session),
    });
    return this.shape(result.session);
  }

  async remind(actor: Actor, id: string, requestedParticipantIds?: string[]): Promise<void> {
    const session = await this.getManageable(actor, id);
    if (session.status !== 'scheduled' && session.status !== 'live') {
      throw new Conflict('Les rappels sont disponibles pour les sessions planifiees ou en cours');
    }
    const availableIds = new Set(session.participants.map((participant) => participant.userId));
    const participantIds = requestedParticipantIds ?? [...availableIds];
    if (participantIds.some((userId) => !availableIds.has(userId))) {
      throw new Forbidden('Un ou plusieurs utilisateurs ne participent pas a cette session');
    }
    const notifications = await prisma.$transaction(async (tx) => {
      const created = await this.createParticipantNotifications(
        tx,
        session,
        participantIds,
        `Rappel : ${session.title}`,
        `Rappel : « ${session.title} » commence le ${session.startsAt.toISOString()}.`,
      );
      if (participantIds.length > 0) {
        await tx.sessionParticipant.updateMany({
          where: { sessionId: id, userId: { in: participantIds } },
          data: { remindedAt: new Date() },
        });
      }
      return created;
    });
    notifications.forEach((notification) => {
      notificationsService.publish(notification);
    });
  }

  private async getManageable(actor: Actor, id: string): Promise<SessionRecord> {
    const session = await prisma.session.findUnique({
      where: { id },
      include: { participants: { select: { userId: true } } },
    });
    if (!session) throw new NotFound('Session introuvable');
    this.requireCourseManagement(actor, session.trainerId);
    return session;
  }

  private requireCourseManagement(actor: Actor, trainerId: string): void {
    if (actor.role !== 'admin' && (actor.role !== 'trainer' || actor.id !== trainerId)) {
      throw new Forbidden('Vous ne pouvez gerer que vos propres sessions');
    }
  }

  private assertTransition(
    current: 'scheduled' | 'live' | 'completed' | 'cancelled',
    next: 'completed' | 'cancelled',
  ): void {
    const valid = (current === 'scheduled' && next === 'cancelled') || current === 'live';
    if (!valid) throw new Conflict(`Transition de session invalide : ${current} -> ${next}`);
  }

  private async resolveParticipants(
    tx: Prisma.TransactionClient,
    courseId: string,
    requestedIds?: string[],
  ): Promise<string[]> {
    const enrollments = await tx.enrollment.findMany({
      where: {
        courseId,
        status: { in: [...participantEnrollmentStatuses] },
        ...(requestedIds ? { studentId: { in: requestedIds } } : {}),
      },
      select: { studentId: true },
    });
    const ids = enrollments.map((enrollment) => enrollment.studentId);
    if (
      requestedIds &&
      (requestedIds.length !== new Set(requestedIds).size ||
        ids.length !== new Set(requestedIds).size)
    ) {
      throw new Conflict('Tous les participants doivent etre inscrits au cours');
    }
    return ids;
  }

  private async ensureNoScheduleConflict(
    tx: Prisma.TransactionClient,
    trainerId: string,
    startsAt: Date,
    endsAt: Date,
    excludeId?: string,
  ): Promise<void> {
    const conflict = await tx.session.findFirst({
      where: {
        trainerId,
        status: { in: ['scheduled', 'live'] },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (conflict) throw new Conflict('Le formateur a deja une session sur ce creneau');
  }

  private async lockTrainer(tx: Prisma.TransactionClient, trainerId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${trainerId} FOR UPDATE`;
  }

  private async createParticipantNotifications(
    tx: Prisma.TransactionClient,
    session: SessionRecord,
    participantIds: string[],
    title: string,
    message: string,
  ): Promise<NotificationRecord[]> {
    const notifications: NotificationRecord[] = [];
    for (const userId of participantIds) {
      notifications.push(
        await notificationsService.createWithin(tx, {
          userId,
          title,
          message,
          type: 'course',
          targetUrl: `/courses/${session.courseId}`,
        }),
      );
    }
    return notifications;
  }

  private shape(session: SessionRecord): SessionView {
    return {
      id: session.id,
      courseId: session.courseId,
      trainerId: session.trainerId,
      title: session.title,
      type: session.type,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      roomOrUrl: session.roomOrUrl,
      participantIds: session.participants.map((participant) => participant.userId),
      status: session.status,
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
    };
  }
}

export const sessionsService = new SessionsService();
