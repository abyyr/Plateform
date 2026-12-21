import { DirectMessage, ForumMessage } from './forum.model';
import { Notification } from './notifications.model';

export type RealtimeMessage = ForumMessage | DirectMessage;

export interface RealtimeSession {
  id?: string;
  kind?: 'session' | 'live';
  liveSessionId?: string;
  courseId?: string;
  title?: string;
  status?: string;
  startsAt?: string;
}

export interface RealtimeReviewModerated {
  reviewId: string;
  studentId: string;
  courseId: string;
  status: string;
}

export interface RealtimeSubmissionCorrected {
  studentId: string;
  submissionId: string;
  quizId: string;
  score: number;
  percentage: number;
  feedback: string | null;
}

export type RealtimeNotification = Notification;
