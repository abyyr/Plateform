export interface Conversation {
  id: string;
  participantIds: string[];
  type: 'direct' | 'course';
  courseId?: string;
  title?: string;
  lastMessageAt?: string;
  createdAt: string;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  attachmentUrls: string[];
  readAt?: string;
  createdAt: string;
}

export interface ForumChannel {
  id: string;
  name: string;
  type: 'course' | 'private';
  courseId?: string;
  participantIds: string[];
  lastMessageAt?: string;
}

export interface ForumThread {
  id: string;
  channelId: string;
  authorId: string;
  title: string;
  content: string;
  pinned: boolean;
  createdAt: string;
}

export interface ForumMessage {
  id: string;
  channelId: string;
  threadId?: string;
  authorId: string;
  content: string;
  attachmentUrls: string[];
  createdAt: string;
}
