import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

export const PeriodSchema = z.enum(['week', 'month', 'quarter', 'year']).default('month');

export const AnalyticsQuerySchema = z.object({
  period: PeriodSchema,
});

export const TrainerStudentsQuerySchema = PaginationQuery.extend({
  period: PeriodSchema,
  search: z.string().trim().optional(),
  status: z.enum(['all', 'active', 'struggling', 'completed']).default('all'),
  courseId: z.string().min(1).optional(),
  sortBy: z.enum(['name', 'courseTitle', 'progressPercent', 'score', 'lastActivityAt']).optional(),
});

export type AnalyticsQuery = z.infer<typeof AnalyticsQuerySchema>;
export type TrainerStudentsQuery = z.infer<typeof TrainerStudentsQuerySchema>;
export type AnalyticsPeriod = z.infer<typeof PeriodSchema>;
