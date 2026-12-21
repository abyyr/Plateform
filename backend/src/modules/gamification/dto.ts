import { z } from 'zod';

export const BadgeRuleSchema = z.object({
  type: z.enum([
    'xp_gte',
    'lesson_completed_count',
    'quiz_success_count',
    'streak_days',
    'course_completed_count',
  ]),
  operator: z.literal('gte'),
  value: z.number().int().min(1),
}).strict();

export const BadgeCreateSchema = z.object({
  name: z.string().trim().min(1).max(191),
  description: z.string().trim().min(1).max(10000),
  icon: z.string().trim().min(1).max(2048),
  xpReward: z.number().int().min(0).max(100000).optional(),
  rule: BadgeRuleSchema,
  isLocked: z.boolean().optional(),
}).strict();

export const BadgeUpdateSchema = z.object({
  name: z.string().trim().min(1).max(191).optional(),
  description: z.string().trim().min(1).max(10000).optional(),
  icon: z.string().trim().min(1).max(2048).optional(),
  xpReward: z.number().int().min(0).max(100000).optional(),
  rule: BadgeRuleSchema.optional(),
  isLocked: z.boolean().optional(),
}).strict();

export const AwardBadgeSchema = z.object({
  studentId: z.string().min(1),
}).strict();

export const CertificateConfigSchema = z.object({
  organism: z.string().trim().min(1).max(255),
  subtitle: z.string().trim().min(1).max(255),
  signatory: z.string().trim().min(1).max(255),
  logoUrl: z.string().trim().url().max(2048).nullable().optional(),
  qrEnabled: z.boolean(),
}).strict();
