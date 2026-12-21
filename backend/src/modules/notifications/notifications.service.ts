import type { NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { appEvents } from '../../common/events.js';
import { NotFound } from '../../common/errors/AppError.js';
import { paginate, type Paginated } from '../../common/pagination.js';

export interface NotificationInput {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  targetUrl?: string;
}

type NotificationRecord = {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  readAt: Date | null;
  targetUrl: string | null;
  createdAt: Date;
};

type NotificationView = NotificationRecord & { read: boolean };

export class NotificationsService {
  async create(input: NotificationInput): Promise<NotificationView> {
    const notification = await prisma.$transaction((tx) => this.createWithin(tx, input));
    this.publish(notification);
    return this.shape(notification);
  }

  createWithin(
    tx: Prisma.TransactionClient,
    input: NotificationInput,
  ): Promise<NotificationRecord> {
    return tx.notification.create({
      data: {
        userId: input.userId,
        title: input.title,
        message: input.message,
        type: input.type,
        ...(input.targetUrl ? { targetUrl: input.targetUrl } : {}),
      },
    });
  }

  publish(notification: NotificationRecord): void {
    appEvents.emit('notification.created', notification);
  }

  async createMany(inputs: NotificationInput[]): Promise<NotificationView[]> {
    if (inputs.length === 0) return [];
    const notifications = await prisma.$transaction(async (tx) => {
      const created: Awaited<ReturnType<NotificationsService['createWithin']>>[] = [];
      for (const input of inputs) {
        created.push(await this.createWithin(tx, input));
      }
      return created;
    });
    notifications.forEach((notification) => {
      this.publish(notification);
    });
    return notifications.map((notification) => this.shape(notification));
  }

  async list(
    userId: string,
    query: {
      page: number;
      pageSize: number;
      type?: NotificationType;
      read?: boolean;
    },
  ): Promise<Paginated<unknown>> {
    const where: Prisma.NotificationWhereInput = { userId };
    if (query.type) where.type = query.type;
    if (query.read !== undefined) where.readAt = query.read ? { not: null } : null;
    const [items, total] = await prisma.$transaction([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.notification.count({ where }),
    ]);
    return paginate(
      items.map((item) => this.shape(item)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async markRead(userId: string, notificationId: string): Promise<NotificationView> {
    const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!notification) throw new NotFound('Notification introuvable');
    if (notification.userId !== userId) throw new NotFound('Notification introuvable');
    const updated = notification.readAt
      ? notification
      : await prisma.notification.update({
          where: { id: notificationId },
          data: { readAt: new Date() },
        });
    return this.shape(updated);
  }

  async markAllRead(userId: string): Promise<void> {
    await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  private shape(notification: NotificationRecord): NotificationView {
    return {
      ...notification,
      read: notification.readAt !== null,
    };
  }
}

export const notificationsService = new NotificationsService();
