import { PaginationQuery } from './api.model';

export type NotificationType = 'course' | 'quiz' | 'forum' | 'payment' | 'system';

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  readAt: string | null;
  targetUrl: string | null;
  createdAt: string;
  read: boolean;
}

export type NotificationQuery = PaginationQuery & { type?: NotificationType; read?: boolean };
