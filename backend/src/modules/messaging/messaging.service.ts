import type { Prisma, Role as PrismaRole } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { appEvents } from '../../common/events.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import { forumService } from './forum.service.js';

export interface MessagingActor {
  id: string;
  role: PrismaRole;
}

export interface CursorQuery {
  page: number;
  pageSize: number;
  before?: string | undefined;
  after?: string | undefined;
}

export interface CursorPaginated<T> extends Paginated<T> {
  before: string | null;
  after: string | null;
  hasMore: boolean;
}

export class MessagingService {
  async listConversations(
    actor: MessagingActor,
    query: { page: number; pageSize: number; search?: string; type?: 'direct' | 'course' },
  ): Promise<Paginated<unknown>> {
    const where: Prisma.ConversationWhereInput = {};
    if (actor.role !== 'admin') {
      where.participants = { some: { userId: actor.id } };
    }
    if (query.type) where.type = query.type;
    if (query.search) where.title = { contains: query.search };

    const [rows, total] = await prisma.$transaction([
      prisma.conversation.findMany({
        where,
        include: {
          participants: { select: { userId: true } },
          course: { select: { id: true, title: true } },
        },
        orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.conversation.count({ where }),
    ]);

    return paginate(
      rows.map((row) => ({
        ...row,
        participantIds: row.participants.map((participant) => participant.userId),
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async createConversation(
    actor: MessagingActor,
    input: {
      participantIds: string[];
      courseId?: string | undefined;
      title?: string | undefined;
    },
  ): Promise<unknown> {
    const participantIds = [...new Set([...input.participantIds, actor.id])];
    if (participantIds.length < 2) {
      throw new Conflict('Une conversation doit avoir au moins deux participants');
    }

    const users = await prisma.user.findMany({
      where: { id: { in: participantIds }, status: 'active' },
      select: { id: true },
    });
    if (users.length !== participantIds.length) {
      throw new NotFound('Un participant est introuvable ou inactif');
    }

    if (input.courseId) {
      const course = await prisma.course.findUnique({ where: { id: input.courseId } });
      if (!course) throw new NotFound('Cours introuvable');
      await this.assertCourseConversationAccess(
        actor,
        course,
        participantIds,
        actor.role === 'admin' ? actor.id : undefined,
      );
    }

    const conversation = await prisma.conversation.create({
      data: {
        type: input.courseId ? 'course' : 'direct',
        ...(input.courseId ? { courseId: input.courseId } : {}),
        ...(input.title ? { title: input.title } : {}),
        participants: {
          createMany: { data: participantIds.map((userId) => ({ userId })) },
        },
      },
      include: { participants: { select: { userId: true } }, course: true },
    });
    return this.shapeConversation(conversation);
  }

  async getConversation(actor: MessagingActor, conversationId: string): Promise<unknown> {
    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        participants: { select: { userId: true } },
        course: { select: { id: true, title: true } },
      },
    });
    if (!conversation) throw new NotFound('Conversation introuvable');
    this.assertConversationParticipant(actor, conversation);
    return this.shapeConversation(conversation);
  }

  async listDirectMessages(
    actor: MessagingActor,
    conversationId: string,
    query: CursorQuery,
  ): Promise<CursorPaginated<unknown>> {
    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { participants: true },
    });
    if (!conversation) throw new NotFound('Conversation introuvable');
    this.assertConversationParticipant(actor, conversation);

    const where: Prisma.DirectMessageWhereInput = { conversationId };
    const cursor = query.before ?? query.after;
    let order: Prisma.SortOrder = 'desc';
    if (cursor) {
      const anchor = await prisma.directMessage.findFirst({
        where: { id: cursor, conversationId },
        select: { id: true, createdAt: true },
      });
      if (!anchor) throw new NotFound('Curseur de message introuvable');
      const older = query.before !== undefined;
      where.OR = older
        ? [
            { createdAt: { lt: anchor.createdAt } },
            { createdAt: anchor.createdAt, id: { lt: anchor.id } },
          ]
        : [
            { createdAt: { gt: anchor.createdAt } },
            { createdAt: anchor.createdAt, id: { gt: anchor.id } },
          ];
      order = older ? 'desc' : 'asc';
    }

    const [rows, total] = await prisma.$transaction([
      prisma.directMessage.findMany({
        where,
        include: {
          attachments: { select: { id: true } },
          sender: { select: { id: true, name: true, avatarUrl: true } },
        },
        orderBy: [{ createdAt: order }, { id: order }],
        take: query.pageSize + 1,
      }),
      prisma.directMessage.count({ where }),
    ]);
    const hasMore = rows.length > query.pageSize;
    const pageRows = rows.slice(0, query.pageSize);
    if (order === 'desc') pageRows.reverse();
    const participant = conversation.participants.find((item) => item.userId === actor.id);
    const items = pageRows.map((row) => ({
      ...row,
      attachmentUrls: row.attachments.map((attachment) => `/api/v1/attachments/${attachment.id}`),
      readAt:
        participant?.lastReadAt && row.createdAt <= participant.lastReadAt
          ? participant.lastReadAt
          : null,
    }));
    return {
      ...paginate(items, total, 1, query.pageSize),
      before: items[0]?.id ?? null,
      after: items.at(-1)?.id ?? null,
      hasMore,
    };
  }

  async createDirectMessage(
    actor: MessagingActor,
    conversationId: string,
    input: { content: string; attachmentIds: string[] },
  ): Promise<unknown> {
    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { participants: { select: { userId: true } } },
    });
    if (!conversation) throw new NotFound('Conversation introuvable');
    this.assertConversationParticipant(actor, conversation);
    const attachmentIds = [...new Set(input.attachmentIds)];
    if (attachmentIds.length !== input.attachmentIds.length) {
      throw new Conflict('Une piece jointe est repetee');
    }

    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.directMessage.create({
        data: {
          conversationId,
          senderId: actor.id,
          content: input.content,
        },
      });
      if (attachmentIds.length > 0) {
        const linked = await tx.attachment.updateMany({
          where: {
            id: { in: attachmentIds },
            ownerId: actor.id,
            directMessageId: null,
            forumMessageId: null,
          },
          data: { directMessageId: created.id },
        });
        if (linked.count !== attachmentIds.length) {
          throw new Forbidden('Une piece jointe ne vous appartient pas ou est deja liee');
        }
      }
      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: created.createdAt },
      });
      return tx.directMessage.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          attachments: { select: { id: true } },
          sender: { select: { id: true, name: true, avatarUrl: true } },
        },
      });
    });
    const shaped = this.shapeDirectMessage(message);
    appEvents.emit('message.created', {
      room: `conversation:${conversationId}`,
      message: shaped,
    });
    return shaped;
  }

  async markDirectMessageRead(actor: MessagingActor, messageId: string): Promise<void> {
    const message = await prisma.directMessage.findUnique({
      where: { id: messageId },
      include: { conversation: { include: { participants: true } } },
    });
    if (!message) {
      await forumService.markMessageRead(actor, messageId);
      return;
    }
    this.assertConversationParticipant(actor, message.conversation);
    if (message.senderId === actor.id)
      throw new Forbidden('Un message envoye ne peut pas etre marque comme lu');
    const participant = message.conversation.participants.find((item) => item.userId === actor.id);
    if (!participant) throw new Forbidden('Vous ne participez pas a cette conversation');
    if (participant.lastReadAt && participant.lastReadAt >= message.createdAt) return;
    await prisma.conversationParticipant.update({
      where: {
        conversationId_userId: { conversationId: message.conversationId, userId: actor.id },
      },
      data: { lastReadAt: message.createdAt },
    });
  }

  assertConversationParticipant(
    actor: MessagingActor,
    conversation: { participants: Array<{ userId: string }> },
  ): void {
    if (
      actor.role !== 'admin' &&
      !conversation.participants.some((item) => item.userId === actor.id)
    ) {
      throw new Forbidden('Vous ne participez pas a cette conversation');
    }
  }

  private async assertCourseConversationAccess(
    actor: MessagingActor,
    course: { id: string; trainerId: string },
    participantIds: string[],
    allowedAdminId?: string,
  ): Promise<void> {
    if (actor.role === 'trainer' && course.trainerId !== actor.id) {
      throw new Forbidden('Ce cours appartient a un autre formateur');
    }
    if (actor.role === 'student') {
      const ownEnrollment = await prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: actor.id, courseId: course.id } },
      });
      if (!ownEnrollment || !['active', 'completed', 'validated'].includes(ownEnrollment.status)) {
        throw new Forbidden('Inscription active requise');
      }
    }
    const [trainer, enrollments] = await Promise.all([
      prisma.trainerProfile.findUnique({ where: { userId: course.trainerId } }),
      prisma.enrollment.findMany({
        where: {
          courseId: course.id,
          studentId: { in: participantIds },
          status: { in: ['active', 'completed', 'validated'] },
        },
        select: { studentId: true },
      }),
    ]);
    const allowed = new Set([
      trainer?.userId,
      allowedAdminId,
      ...enrollments.map((item) => item.studentId),
    ]);
    if (participantIds.some((id) => !allowed.has(id))) {
      throw new Forbidden(
        'Les participants doivent etre inscrits a ce cours ou en etre le formateur',
      );
    }
  }

  private shapeConversation<
    T extends {
      participants: Array<{ userId: string }>;
    },
  >(conversation: T): T & { participantIds: string[] } {
    return {
      ...conversation,
      participantIds: conversation.participants.map((participant) => participant.userId),
    };
  }

  private shapeDirectMessage<
    T extends {
      attachments: Array<{ id: string }>;
    },
  >(message: T): T & { attachmentUrls: string[] } {
    return {
      ...message,
      attachmentUrls: message.attachments.map(
        (attachment) => `/api/v1/attachments/${attachment.id}`,
      ),
    };
  }
}

export const messagingService = new MessagingService();
