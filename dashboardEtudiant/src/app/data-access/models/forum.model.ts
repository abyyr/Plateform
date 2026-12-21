import { Paginated, PaginationQuery } from './api.model';

export type ChannelType = 'course' | 'private';
export type ConversationType = 'direct' | 'course';

export interface ForumAuthor {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface ForumCourse {
  id: string;
  title: string;
  trainerId?: string;
}

export interface ForumChannel {
  id: string;
  name: string;
  type: ChannelType;
  courseId: string | null;
  ownerId: string;
  participantIds: string[];
  lastMessageAt: string | null;
  course: ForumCourse | null;
}

export interface ForumThread {
  id: string;
  channelId: string;
  authorId: string;
  author: ForumAuthor;
  title: string;
  content: string;
  pinned: boolean;
  createdAt: string;
}

export interface ForumMessage {
  id: string;
  channelId: string;
  threadId: string | null;
  authorId: string;
  author: ForumAuthor;
  content: string;
  attachmentUrls: string[];
  createdAt: string;
}

export interface Conversation {
  id: string;
  participantIds: string[];
  type: ConversationType;
  courseId: string | null;
  course: ForumCourse | null;
  title: string | null;
  lastMessageAt: string | null;
  createdAt: string;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  sender: ForumAuthor;
  content: string;
  attachmentUrls: string[];
  readAt: string | null;
  createdAt: string;
}

export interface CursorQuery {
  pageSize?: number;
  before?: string;
  after?: string;
  threadId?: string;
}

export interface CursorPage<T> extends Paginated<T> {
  before: string | null;
  after: string | null;
  hasMore: boolean;
}

export type CreateChannelRequest =
  | { name: string; type: 'course'; courseId: string; participantIds?: string[] }
  | { name: string; type: 'private'; courseId?: string; participantIds?: string[] };

export interface CreateThreadRequest {
  channelId: string;
  title: string;
  content: string;
}

export interface CreateMessageRequest {
  content: string;
  attachmentIds?: string[];
  threadId?: string;
}

export interface CreateConversationRequest {
  participantIds: string[];
  courseId?: string;
  title?: string;
}

export type ConversationQuery = PaginationQuery & { type?: ConversationType };
export type ThreadQuery = PaginationQuery & { channelId: string; pinned?: boolean };
