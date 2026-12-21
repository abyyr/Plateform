import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

export const CompleteLessonSchema = z.object({
  timeSpentMinutes: z.number().int().min(0).max(1440).optional(),
}).strict();

export const TrainerStudentsQuerySchema = PaginationQuery.extend({
  status: z.enum(['not_started', 'in_progress', 'completed']).optional(),
});
