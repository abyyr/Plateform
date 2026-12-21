import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

export const QuestionSchema = z.object({
  text: z.string().trim().min(1).max(10000),
  type: z.enum(['single_choice', 'multiple_choice', 'true_false', 'free_text', 'assignment']),
  options: z.array(z.string().min(1)).optional(),
  correctOptionIndex: z.number().int().min(0).optional(),
  correctAnswer: z.string().min(1).optional(),
  explanation: z.string().max(10000).optional(),
}).strict();

export const QuizCreateSchema = z.object({
  courseId: z.string().min(1),
  title: z.string().trim().min(1).max(255),
  type: z.enum(['qcm', 'exam', 'assignment', 'quiz']),
  durationMinutes: z.number().int().min(1).max(1440),
  attemptLimit: z.number().int().min(1).max(100).nullable().optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  questions: z.array(QuestionSchema).min(1).max(500),
}).strict();

export const QuizUpdateSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  type: z.enum(['qcm', 'exam', 'assignment', 'quiz']).optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
  attemptLimit: z.number().int().min(1).max(100).nullable().optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  questions: z.array(QuestionSchema).min(1).max(500).optional(),
}).strict();

export const AnswerSchema = z.object({
  questionId: z.string().min(1),
  answer: z.union([z.string(), z.number(), z.array(z.union([z.string(), z.number()]))]),
}).strict();

export const QuizAttemptsQuerySchema = PaginationQuery.extend({
  quizId: z.string().optional(),
  studentId: z.string().optional(),
  status: z.enum(['in_progress', 'submitted', 'corrected']).optional(),
});

export const QuizzesQuerySchema = PaginationQuery.extend({
  courseId: z.string().optional(),
  type: z.enum(['qcm', 'exam', 'assignment', 'quiz']).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
});

export const CorrectSubmissionSchema = z.object({
  score: z.number().min(0).max(100),
  feedback: z.string().trim().max(10000).optional(),
}).strict();
