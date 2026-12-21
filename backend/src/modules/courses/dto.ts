import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

export const CourseCreateSchema = z.object({
  title: z.string().trim().min(1).max(255),
  shortDescription: z.string().trim().max(1000).nullable().optional(),
  description: z.string().trim().max(100000).nullable().optional(),
  categoryId: z.string().trim().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  trainerId: z.string().trim().min(1).optional(),
  language: z.string().trim().min(1).max(100),
  level: z.enum(['beginner', 'intermediate', 'advanced', 'all']).optional(),
  price: z.number().min(0).max(99999999).optional(),
  coverImageUrl: z.string().trim().url().max(2048).nullable().optional(),
}).strict().refine((value) => value.categoryId || value.category, {
  message: 'categoryId ou category est requis',
  path: ['categoryId'],
});

export const CourseUpdateSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  shortDescription: z.string().trim().max(1000).nullable().optional(),
  description: z.string().trim().max(100000).nullable().optional(),
  categoryId: z.string().trim().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  language: z.string().trim().min(1).max(100).optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced', 'all']).optional(),
  price: z.number().min(0).max(99999999).optional(),
  coverImageUrl: z.string().trim().url().max(2048).nullable().optional(),
}).strict();

export const CoursesQuerySchema = PaginationQuery.extend({
  category: z.string().trim().min(1).optional(),
  status: z.enum(['draft', 'pending', 'published', 'unpublished', 'rejected']).optional(),
  trainerId: z.string().trim().min(1).optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced', 'all']).optional(),
  sortBy: z.enum(['title', 'createdAt', 'price', 'status']).optional(),
});

export const RejectSchema = z.object({
  reason: z.string().trim().min(1).max(2000),
}).strict();

export const UnpublishSchema = z.object({
  reason: z.string().trim().min(1).max(2000).optional(),
}).strict();
