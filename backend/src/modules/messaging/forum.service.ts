import type { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { appEvents } from '../../common/events.js';
import { Conflict, Forbidden, NotFound } from '../../common/errors/AppError.js';
import { paginate, type Paginated } from '../../common/pagination.js';
import type { CursorPaginated, CursorQuery, MessagingActor } from './messaging.service.js';

type ChannelType = 'course' | 'private';

export class ForumService {
  async listChannels(
    actor: MessagingActor,
    query: { courseId?: string | undefined; type?: ChannelType | undefined },
  ): Promise<unknown[]> {
    const where: Prisma.ForumChannelWhereInput = {};
    if (actor.role !== 'admin') {
      where.OR = [
        { participants: { some: { userId: actor.id } } },
        { type: 'course', course: { trainerId: actor.id } },
        {
          type: 'course',
          course: {
            enrollments: {
              some: {
                studentId: actor.id,
                status: { in: ['active', 'completed', 'validated'] },
              },
            },
          },
        },
      ];
    }
    if (query.courseId) where.courseId = query.courseId;
    if (query.type) where.type = query.type;
    const channels = await prisma.forumChannel.findMany({
      where,
      include: {
        participants: { select: { userId: true } },
        course: { select: { id: true, title: true, trainerId: true } },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
    });
    return channels.map((channel) => this.shapeChannel(channel));
  }

  async createChannel(
    actor: MessagingActor,
    input: {
      name: string;
      type: ChannelType;
      courseId?: string | undefined;
      participantIds: string[];
    },
  ): Promise<unknown> {
    if (actor.role === 'student')
      throw new Forbidden('Seuls un trainer ou un admin peut creer un canal');
    let course: { id: string; trainerId: string } | null = null;
    if (input.courseId) {
      course = await prisma.course.findUnique({
        where: { id: input.courseId },
        select: { id: true, trainerId: true },
      });
      if (!course) throw new NotFound('Cours introuvable');
      if (actor.role === 'trainer' && course.trainerId !== actor.id) {
        throw new Forbidden('Ce cours appartient a un autre formateur');
      }
    }
    if (input.type === 'course' && !course) {
      throw new Conflict('Un canal de cours doit etre associe a un cours');
    }
    if (input.type === 'private' && !course && actor.role !== 'admin') {
      throw new Forbidden('Un canal prive sans cours doit etre cree par un admin');
    }

    let participantIds: string[];
    let ownerId = actor.id;
    if (input.type === 'course' && course) {
      ownerId = course.trainerId;
      const enrollments = await prisma.enrollment.findMany({
        where: {
          courseId: course.id,
          status: { in: ['active', 'completed', 'validated'] },
        },
        select: { studentId: true },
      });
      participantIds = [
        ...new Set([course.trainerId, ...enrollments.map((item) => item.studentId)]),
      ];
      if (actor.role === 'admin') participantIds.push(actor.id);
      if (input.participantIds.some((id) => !participantIds.includes(id))) {
        throw new Forbidden(
          'Les participants doivent etre inscrits a ce cours ou en etre le formateur',
        );
      }
    } else {
      participantIds = [...new Set([...input.participantIds, actor.id])];
      const users = await prisma.user.findMany({
        where: { id: { in: participantIds }, status: 'active' },
        select: { id: true },
      });
      if (users.length !== participantIds.length) {
        throw new NotFound('Un participant est introuvable ou inactif');
      }
      if (course) {
        const eligible = await this.courseParticipantIds(
          course.id,
          course.trainerId,
          participantIds,
          actor.role === 'admin' ? actor.id : undefined,
        );
        if (eligible.length !== participantIds.length) {
          throw new Forbidden(
            'Les participants doivent etre inscrits a ce cours ou en etre le formateur',
          );
        }
      }
    }

    const channel = await prisma.forumChannel.create({
      data: {
        name: input.name,
        type: input.type,
        ownerId,
        ...(course ? { courseId: course.id } : {}),
        participants: {
          createMany: { data: participantIds.map((userId) => ({ userId })) },
        },
      },
      include: {
        participants: { select: { userId: true } },
        course: { select: { id: true, title: true, trainerId: true } },
      },
    });
    return this.shapeChannel(channel);
  }

  async listThreads(
    actor: MessagingActor,
    query: {
      channelId: string;
      page: number;
      pageSize: number;
      search?: string | undefined;
      pinned?: boolean | undefined;
    },
  ): Promise<Paginated<unknown>> {
    await this.requireChannelAccess(actor, query.channelId);
    const where: Prisma.ForumThreadWhereInput = { channelId: query.channelId };
    if (query.pinned !== undefined) where.pinned = query.pinned;
    if (query.search) {
      where.OR = [{ title: { contains: query.search } }, { content: { contains: query.search } }];
    }
    const [items, total] = await prisma.$transaction([
      prisma.forumThread.findMany({
        where,
        include: { author: { select: { id: true, name: true, avatarUrl: true } } },
        orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.forumThread.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async createThread(
    actor: MessagingActor,
    input: { channelId: string; title: string; content: string },
  ): Promise<unknown> {
    await this.requireChannelAccess(actor, input.channelId);
    return prisma.forumThread.create({
      data: {
        channelId: input.channelId,
        authorId: actor.id,
        title: input.title,
        content: input.content,
      },
      include: { author: { select: { id: true, name: true, avatarUrl: true } } },
    });
  }

  async pinThread(actor: MessagingActor, threadId: string): Promise<unknown> {
    const thread = await prisma.forumThread.findUnique({
      where: { id: threadId },
      include: { channel: { include: { course: true } } },
    });
    if (!thread) throw new NotFound('Fil introuvable');
    const isOwner =
      actor.role === 'trainer' &&
      (thread.channel.ownerId === actor.id || thread.channel.course?.trainerId === actor.id);
    if (actor.role !== 'admin' && !isOwner) {
      throw new Forbidden('Seul le trainer proprietaire du cours ou un admin peut epingler');
    }
    if (thread.pinned) throw new Conflict('Ce fil est deja epingle');
    return prisma.forumThread.update({
      where: { id: threadId },
      data: { pinned: true },
      include: { author: { select: { id: true, name: true, avatarUrl: true } } },
    });
  }

  async listMessages(
    actor: MessagingActor,
    channelId: string,
    query: CursorQuery & { threadId?: string | undefined; search?: string | undefined },
  ): Promise<CursorPaginated<unknown>> {
    await this.requireChannelAccess(actor, channelId);
    const where: Prisma.ForumMessageWhereInput = { channelId };
    if (query.threadId) where.threadId = query.threadId;
    const cursor = query.before ?? query.after;
    let order: Prisma.SortOrder = 'desc';
    if (cursor) {
      const anchor = await prisma.forumMessage.findFirst({
        where: { id: cursor, channelId },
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
      prisma.forumMessage.findMany({
        where,
        include: {
          attachments: { select: { id: true } },
          author: { select: { id: true, name: true, avatarUrl: true } },
        },
        orderBy: [{ createdAt: order }, { id: order }],
        take: query.pageSize + 1,
      }),
      prisma.forumMessage.count({ where }),
    ]);
    const hasMore = rows.length > query.pageSize;
    const pageRows = rows.slice(0, query.pageSize);
    if (order === 'desc') pageRows.reverse();
    const items = pageRows.map((row) => ({
      ...row,
      attachmentUrls: row.attachments.map((attachment) => `/api/v1/attachments/${attachment.id}`),
    }));
    return {
      ...paginate(items, total, 1, query.pageSize),
      before: items[0]?.id ?? null,
      after: items.at(-1)?.id ?? null,
      hasMore,
    };
  }

  async createMessage(
    actor: MessagingActor,
    channelId: string,
    input: {
      content: string;
      threadId?: string | undefined;
      attachmentIds: string[];
    },
  ): Promise<unknown> {
    await this.requireChannelAccess(actor, channelId);
    if (input.threadId) {
      const thread = await prisma.forumThread.findUnique({ where: { id: input.threadId } });
      if (!thread || thread.channelId !== channelId)
        throw new NotFound('Fil introuvable dans ce canal');
    }
    const attachmentIds = [...new Set(input.attachmentIds)];
    if (attachmentIds.length !== input.attachmentIds.length) {
      throw new Conflict('Une piece jointe est repetee');
    }
    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.forumMessage.create({
        data: {
          channelId,
          authorId: actor.id,
          content: input.content,
          ...(input.threadId ? { threadId: input.threadId } : {}),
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
          data: { forumMessageId: created.id },
        });
        if (linked.count !== attachmentIds.length) {
          throw new Forbidden('Une piece jointe ne vous appartient pas ou est deja liee');
        }
      }
      await tx.forumChannel.update({
        where: { id: channelId },
        data: { lastMessageAt: created.createdAt },
      });
      return tx.forumMessage.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          attachments: { select: { id: true } },
          author: { select: { id: true, name: true, avatarUrl: true } },
        },
      });
    });
    const shaped = {
      ...message,
      attachmentUrls: message.attachments.map(
        (attachment) => `/api/v1/attachments/${attachment.id}`,
      ),
    };
    appEvents.emit('message.created', { room: `forum:${channelId}`, message: shaped });
    return shaped;
  }

  async deleteMessage(actor: MessagingActor, messageId: string): Promise<void> {
    const message = await prisma.forumMessage.findUnique({
      where: { id: messageId },
      include: { channel: { include: { course: true } } },
    });
    if (!message) throw new NotFound('Message introuvable');
    const isTrainerOwner =
      actor.role === 'trainer' &&
      (message.channel.ownerId === actor.id || message.channel.course?.trainerId === actor.id);
    if (actor.role !== 'admin' && actor.id !== message.authorId && !isTrainerOwner) {
      throw new Forbidden('Vous ne pouvez supprimer que vos messages');
    }
    await prisma.forumMessage.delete({ where: { id: messageId } });
  }

  async markMessageRead(actor: MessagingActor, messageId: string): Promise<void> {
    const message = await prisma.forumMessage.findUnique({
      where: { id: messageId },
      select: { id: true, authorId: true, channelId: true, createdAt: true },
    });
    if (!message) throw new NotFound('Message introuvable');
    await this.requireChannelAccess(actor, message.channelId);
    if (message.authorId === actor.id)
      throw new Forbidden('Un message envoye ne peut pas etre marque comme lu');
    await prisma.forumChannelParticipant.upsert({
      where: { channelId_userId: { channelId: message.channelId, userId: actor.id } },
      update: { lastReadAt: message.createdAt },
      create: {
        channelId: message.channelId,
        userId: actor.id,
        lastReadAt: message.createdAt,
      },
    });
  }

  async requireChannelAccess(
    actor: MessagingActor,
    channelId: string,
  ): Promise<
    Prisma.ForumChannelGetPayload<{
      include: {
        course: { select: { id: true; trainerId: true } };
        participants: { select: { userId: true } };
      };
    }>
  > {
    const channel = await prisma.forumChannel.findUnique({
      where: { id: channelId },
      include: {
        course: { select: { id: true, trainerId: true } },
        participants: { select: { userId: true } },
      },
    });
    if (!channel) throw new NotFound('Canal introuvable');
    if (actor.role === 'admin') return channel;

    if (channel.type === 'course' && channel.course) {
      if (channel.course.trainerId === actor.id) return channel;
      const enrollment = await prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: actor.id, courseId: channel.course.id } },
      });
      if (enrollment && ['active', 'completed', 'validated'].includes(enrollment.status)) {
        return channel;
      }
    } else if (channel.participants.some((participant) => participant.userId === actor.id)) {
      return channel;
    }
    throw new Forbidden('Vous ne participez pas a ce canal');
  }

  private async courseParticipantIds(
    courseId: string,
    trainerId: string,
    requestedIds: string[],
    allowedAdminId?: string,
  ): Promise<string[]> {
    const enrollments = await prisma.enrollment.findMany({
      where: {
        courseId,
        studentId: { in: requestedIds },
        status: { in: ['active', 'completed', 'validated'] },
      },
      select: { studentId: true },
    });
    return [
      ...new Set([
        trainerId,
        ...(allowedAdminId ? [allowedAdminId] : []),
        ...enrollments.map((item) => item.studentId),
      ]),
    ];
  }

  private shapeChannel<
    T extends {
      participants: Array<{ userId: string }>;
    },
  >(channel: T): T & { participantIds: string[] } {
    return {
      ...channel,
      participantIds: channel.participants.map((participant) => participant.userId),
    };
  }
}

export const forumService = new ForumService();
