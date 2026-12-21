import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

export const CreateReviewSchema = z.object({
  courseId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(10000),
}).strict();

export const ReviewActionSchema = z.object({
  reason: z.string().trim().min(1).max(2000).optional(),
}).strict();

export const ReportReviewSchema = z.object({
  reason: z.string().trim().min(1).max(2000),
}).strict();

export const ReplyReviewSchema = z.object({
  reply: z.string().trim().min(1).max(10000),
}).strict();

export const ReviewsQuerySchema = PaginationQuery.extend({
  courseId: z.string().optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'reported']).optional(),
});
