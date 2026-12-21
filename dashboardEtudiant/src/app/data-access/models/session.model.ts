import { PaginationQuery } from './api.model';

export type SessionType = 'live' | 'exam' | 'office_hours' | 'seminar';
export type SessionStatus = 'scheduled' | 'live' | 'completed' | 'cancelled';
export type SessionSortField = 'startsAt' | 'endsAt' | 'title' | 'createdAt';

export interface Session {
  id: string;
  courseId: string;
  trainerId: string;
  title: string;
  type: SessionType;
  startsAt: string;
  endsAt: string;
  roomOrUrl: string;
  participantIds: string[];
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SessionListQuery extends PaginationQuery {
  type?: SessionType;
  status?: SessionStatus;
  dateFrom?: string;
  dateTo?: string;
  courseId?: string;
  sortBy?: SessionSortField;
}

export interface SessionCreateRequest {
  title: string;
  courseId: string;
  type: SessionType;
  startsAt: string;
  endsAt: string;
  roomOrUrl: string;
  participantIds?: string[];
}

export interface SessionUpdateRequest {
  title?: string;
  type?: SessionType;
  startsAt?: string;
  endsAt?: string;
  roomOrUrl?: string;
  participantIds?: string[];
  status?: 'completed' | 'cancelled';
}

export interface SessionReminderRequest {
  participantIds?: string[];
}
