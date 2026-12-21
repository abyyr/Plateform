import { z } from 'zod';

export const ChapterCreateSchema = z.object({
  title: z.string().trim().min(1).max(255),
  sortOrder: z.number().int().min(0).optional(),
  contentType: z.enum(['video', 'pdf', 'quiz', 'project']),
  resourceUrl: z.string().trim().url().max(2048).nullable().optional(),
  durationMinutes: z.number().int().min(0).nullable().optional(),
}).strict();

export const ChapterUpdateSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  sortOrder: z.number().int().min(0).optional(),
  contentType: z.enum(['video', 'pdf', 'quiz', 'project']).optional(),
  resourceUrl: z.string().trim().url().max(2048).nullable().optional(),
  durationMinutes: z.number().int().min(0).nullable().optional(),
}).strict();

export const ReorderSchema = z.object({
  chapterIds: z.array(z.string().min(1)).min(1),
}).strict().superRefine((value, ctx) => {
  if (new Set(value.chapterIds).size !== value.chapterIds.length) {
    ctx.addIssue({
      code: 'custom',
      message: 'chapterIds ne doit pas contenir de doublons',
      path: ['chapterIds'],
    });
  }
});
