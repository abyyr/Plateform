import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { Role } from '../../common/types.js';
import { EnrollmentsService } from './enrollments.service.js';
import { EnrollmentCreateSchema, EnrollmentsQuerySchema, ManualEnrollmentSchema, EnrollmentActionSchema } from './dto.js';

export function createEnrollmentsRouter(): Router {
  const router = Router();
  const service = new EnrollmentsService();
  router.use(authenticate);

  router.get('/', validate(EnrollmentsQuerySchema, 'query'), asyncHandler(async (req, res) => {
    res.json(await service.list({ id: req.user!.id, role: req.user!.role }, req.query as never));
  }));
  router.post('/', validate(EnrollmentCreateSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await service.create({ id: req.user!.id, role: req.user!.role }, req.body.courseId, req.body.type));
  }));
  router.post('/manual', authorize(Role.Admin), validate(ManualEnrollmentSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await service.createManual(
      { id: req.user!.id, role: req.user!.role },
      req.body.studentId,
      req.body.courseId,
      req.body.motif,
    ));
  }));
  router.patch('/:id/validate', authorize(Role.Admin), validate(EnrollmentActionSchema), asyncHandler(async (req, res) => {
    res.json(await service.validate({ id: req.user!.id, role: req.user!.role }, String(req.params.id), req.body.reason));
  }));
  router.patch('/:id/reject', authorize(Role.Admin), validate(z.object({ reason: z.string().trim().min(1).max(2000) }).strict()), asyncHandler(async (req, res) => {
    res.json(await service.reject({ id: req.user!.id, role: req.user!.role }, String(req.params.id), req.body.reason));
  }));
  router.delete('/:id', asyncHandler(async (req, res) => {
    await service.remove({ id: req.user!.id, role: req.user!.role }, String(req.params.id));
    res.status(204).end();
  }));
  return router;
}
