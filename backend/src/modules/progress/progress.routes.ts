import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { ConsoleMailService } from '../auth/mail.js';
import { ProgressService } from './progress.service.js';
import { CompleteLessonSchema, TrainerStudentsQuerySchema } from './dto.js';
import { z } from 'zod';

export function createProgressRouter(): Router {
  const router = Router();
  const service = new ProgressService(new ConsoleMailService());
  router.use(authenticate);

  router.post('/lessons/:id/complete', validate(CompleteLessonSchema), asyncHandler(async (req, res) => {
    res.json(await service.completeLesson(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
      req.body.timeSpentMinutes,
    ));
  }));
  router.get('/progress/me', asyncHandler(async (req, res) => {
    res.json(await service.me({ id: req.user!.id, role: req.user!.role }));
  }));
  router.get('/courses/:courseId/progress/me', asyncHandler(async (req, res) => {
    res.json(await service.courseProgress(req.user!.id, String(req.params.courseId)));
  }));
  router.get('/courses/:courseId/students', validate(TrainerStudentsQuerySchema, 'query'), asyncHandler(async (req, res) => {
    res.json(await service.courseStudents(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.courseId),
      req.query as never,
    ));
  }));
  router.get('/trainer/students/:id', asyncHandler(async (req, res) => {
    res.json(await service.trainerStudentDetail(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
    ));
  }));
  router.post('/users/contact-all', validate(z.object({ courseId: z.string().min(1), message: z.string().trim().min(1).max(5000) }).strict()), asyncHandler(async (req, res) => {
    await service.contactAll(
      { id: req.user!.id, role: req.user!.role },
      req.body.courseId,
      req.body.message,
    );
    res.status(204).end();
  }));

  return router;
}
