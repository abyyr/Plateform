import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

const DateTime = z.iso.datetime();

export const LiveSessionCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(255),
    description: z.string().trim().max(10000).nullable().optional(),
    scheduledAt: DateTime,
    durationMinutes: z.number().int().min(5).max(480),
    maxParticipants: z.number().int().min(2).max(500).optional(),
    recordingEnabled: z.boolean().optional(),
  })
  .strict();

export const LiveSessionUpdateSchema = LiveSessionCreateSchema.partial().strict();

export const LiveSessionsQuerySchema = PaginationQuery.extend({
  status: z.enum(['scheduled', 'live', 'ended', 'cancelled']).optional(),
  courseId: z.string().min(1).optional(),
  dateFrom: DateTime.optional(),
  dateTo: DateTime.optional(),
  sortBy: z.enum(['scheduledAt', 'createdAt', 'title']).optional(),
});

export const ParticipantsQuerySchema = PaginationQuery;
