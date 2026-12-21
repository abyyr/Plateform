import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

export const EnrollmentCreateSchema = z.object({
  courseId: z.string().min(1),
  type: z.enum(['online', 'offline', 'manual']).optional(),
}).strict();

export const ManualEnrollmentSchema = z.object({
  studentId: z.string().min(1),
  courseId: z.string().min(1),
  motif: z.string().trim().min(1).max(2000).optional(),
  notify: z.boolean().optional(),
}).strict();

export const EnrollmentActionSchema = z.object({
  reason: z.string().trim().min(1).max(2000).optional(),
}).strict();

export const EnrollmentsQuerySchema = PaginationQuery.extend({
  status: z.enum(['pending', 'active', 'validated', 'refused', 'cancelled', 'completed']).optional(),
  type: z.enum(['online', 'offline', 'manual']).optional(),
  courseId: z.string().optional(),
  studentId: z.string().optional(),
});
