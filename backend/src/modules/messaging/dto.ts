import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

export const CreateConversationSchema = z
  .object({
    participantIds: z.array(z.string().min(1)).min(1).max(30),
    courseId: z.string().min(1).optional(),
    title: z.string().trim().min(1).max(255).optional(),
  })
  .strict();

export const ConversationQuerySchema = PaginationQuery.extend({
  type: z.enum(['direct', 'course']).optional(),
});

export const MessageQuerySchema = PaginationQuery.extend({
  before: z.string().min(1).optional(),
  after: z.string().min(1).optional(),
}).refine((query) => !(query.before && query.after), {
  error: 'before et after ne peuvent pas etre utilises ensemble',
  path: ['before'],
});

export const CreateMessageSchema = z
  .object({
    content: z.string().trim().max(10000).default(''),
    attachmentIds: z.array(z.string().min(1)).max(10).default([]),
  })
  .strict()
  .refine((message) => message.content.length > 0 || message.attachmentIds.length > 0, {
    error: 'Un message ou une piece jointe est requis',
    path: ['content'],
  });

export const CreateChannelSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    type: z.enum(['course', 'private']),
    courseId: z.string().min(1).optional(),
    participantIds: z.array(z.string().min(1)).max(100).default([]),
  })
  .strict()
  .refine((channel) => channel.type !== 'course' || channel.courseId !== undefined, {
    error: 'courseId est requis pour un canal de cours',
    path: ['courseId'],
  });

export const ChannelQuerySchema = z.object({
  courseId: z.string().min(1).optional(),
  type: z.enum(['course', 'private']).optional(),
});

export const ThreadQuerySchema = PaginationQuery.extend({
  channelId: z.string().min(1),
  pinned: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const CreateThreadSchema = z
  .object({
    channelId: z.string().min(1),
    title: z.string().trim().min(1).max(255),
    content: z.string().trim().min(1).max(10000),
  })
  .strict();

export const ForumMessageQuerySchema = MessageQuerySchema.extend({
  threadId: z.string().min(1).optional(),
});

export const CreateForumMessageSchema = CreateMessageSchema.extend({
  threadId: z.string().min(1).optional(),
});

export const NotificationQuerySchema = PaginationQuery.extend({
  type: z.enum(['course', 'quiz', 'forum', 'payment', 'system']).optional(),
  read: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});
