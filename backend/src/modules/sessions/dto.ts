import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

const dateTime = z.iso.datetime({ offset: true });

export const SessionsQuerySchema = PaginationQuery.extend({
  type: z.enum(['live', 'exam', 'office_hours', 'seminar']).optional(),
  status: z.enum(['scheduled', 'live', 'completed', 'cancelled']).optional(),
  dateFrom: dateTime.optional(),
  dateTo: dateTime.optional(),
  courseId: z.string().min(1).optional(),
  sortBy: z.enum(['startsAt', 'endsAt', 'title', 'createdAt']).optional(),
}).refine(
  (query) =>
    !query.dateFrom ||
    !query.dateTo ||
    new Date(query.dateFrom).getTime() <= new Date(query.dateTo).getTime(),
  { error: 'dateFrom doit preceder dateTo', path: ['dateFrom'] },
);

export const SessionCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(255),
    courseId: z.string().min(1),
    type: z.enum(['live', 'exam', 'office_hours', 'seminar']),
    startsAt: dateTime,
    endsAt: dateTime,
    roomOrUrl: z.string().trim().min(1).max(2048),
    participantIds: z.array(z.string().min(1)).max(500).optional(),
  })
  .strict()
  .refine((session) => new Date(session.endsAt).getTime() > new Date(session.startsAt).getTime(), {
    error: 'endsAt doit etre posterieur a startsAt',
    path: ['endsAt'],
  });

export const SessionUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    type: z.enum(['live', 'exam', 'office_hours', 'seminar']).optional(),
    startsAt: dateTime.optional(),
    endsAt: dateTime.optional(),
    roomOrUrl: z.string().trim().min(1).max(2048).optional(),
    participantIds: z.array(z.string().min(1)).max(500).optional(),
    status: z.enum(['completed', 'cancelled']).optional(),
  })
  .strict()
  .refine(
    (session) =>
      session.startsAt === undefined ||
      session.endsAt === undefined ||
      new Date(session.endsAt).getTime() > new Date(session.startsAt).getTime(),
    { error: 'endsAt doit etre posterieur a startsAt', path: ['endsAt'] },
  );

export const SessionReminderSchema = z
  .object({
    participantIds: z.array(z.string().min(1)).max(500).optional(),
  })
  .strict();

export type SessionsQuery = z.infer<typeof SessionsQuerySchema>;
export type SessionCreateInput = z.infer<typeof SessionCreateSchema>;
export type SessionUpdateInput = z.infer<typeof SessionUpdateSchema>;
export type SessionReminderInput = z.infer<typeof SessionReminderSchema>;
