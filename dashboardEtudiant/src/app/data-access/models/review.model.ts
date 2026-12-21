import { PaginationQuery } from './api.model';

export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'reported';

export interface ReviewStudent {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface ReviewCourse {
  id: string;
  title: string;
  rating?: number | string | null;
}

/** Représentation du modèle Review renvoyé par l'API, avec relations optionnelles selon la route. */
export interface Review {
  id: string;
  courseId: string;
  studentId: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  reply: string | null;
  repliedAt: string | null;
  reportReason: string | null;
  createdAt: string;
  updatedAt: string;
  student?: ReviewStudent;
  course?: ReviewCourse;
}

export interface ReviewListQuery extends PaginationQuery {
  courseId?: string;
  status?: ReviewStatus;
}

export interface CreateReviewRequest {
  courseId: string;
  rating: number;
  comment: string;
}

export interface ReviewReasonRequest {
  reason: string;
}

export interface ReviewReplyRequest {
  reply: string;
}
