import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { QuizzesService } from './quizzes.service.js';
import {
  AnswerSchema,
  CorrectSubmissionSchema,
  QuizAttemptsQuerySchema,
  QuizCreateSchema,
  QuizUpdateSchema,
  QuizzesQuerySchema,
} from './dto.js';

export function createQuizzesRouter(): Router {
  const router = Router();
  const service = new QuizzesService();
  router.use(authenticate);

  router.get('/quizzes', validate(QuizzesQuerySchema, 'query'), asyncHandler(async (req, res) => {
    res.json(await service.list(
      { id: req.user!.id, role: req.user!.role },
      req.query as never,
    ));
  }));

  router.post('/quizzes', validate(QuizCreateSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await service.create(
      { id: req.user!.id, role: req.user!.role },
      req.body,
    ));
  }));

  router.get('/quizzes/:id', asyncHandler(async (req, res) => {
    res.json(await service.get({ id: req.user!.id, role: req.user!.role }, String(req.params.id)));
  }));

  router.get('/quizzes/:id/stats', asyncHandler(async (req, res) => {
    res.json(await service.stats(String(req.params.id)));
  }));

  router.patch('/quizzes/:id', validate(QuizUpdateSchema), asyncHandler(async (req, res) => {
    res.json(await service.update(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
      req.body,
    ));
  }));

  router.delete('/quizzes/:id', asyncHandler(async (req, res) => {
    await service.delete({ id: req.user!.id, role: req.user!.role }, String(req.params.id));
    res.status(204).end();
  }));

  router.post('/quizzes/:id/attempts', asyncHandler(async (req, res) => {
    res.status(201).json(await service.startAttempt(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
    ));
  }));

  router.patch('/quiz-attempts/:id/answer', validate(AnswerSchema), asyncHandler(async (req, res) => {
    res.json(await service.answer(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
      req.body,
    ));
  }));

  router.post('/quiz-attempts/:id/submit', asyncHandler(async (req, res) => {
    res.json(await service.submit(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
    ));
  }));

  router.get('/quiz-attempts', validate(QuizAttemptsQuerySchema, 'query'), asyncHandler(async (req, res) => {
    res.json(await service.attempts(
      { id: req.user!.id, role: req.user!.role },
      req.query as never,
    ));
  }));

  router.get('/quiz-attempts/:id', asyncHandler(async (req, res) => {
    res.json(await service.getAttempt(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
    ));
  }));

  router.post('/submissions/:id/correct', validate(CorrectSubmissionSchema), asyncHandler(async (req, res) => {
    res.json(await service.correctSubmission(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
      req.body.score,
      req.body.feedback,
    ));
  }));

  return router;
}
