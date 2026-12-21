import { Router } from 'express';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import {
  SessionCreateSchema,
  SessionReminderSchema,
  SessionsQuerySchema,
  SessionUpdateSchema,
  type SessionCreateInput,
  type SessionReminderInput,
  type SessionUpdateInput,
  type SessionsQuery,
} from './dto.js';
import { SessionsService } from './sessions.service.js';

export function createSessionsRouter(): Router {
  const router = Router();
  const service = new SessionsService();
  router.use(authenticate);

  router.get(
    '/',
    validate(SessionsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      res.json(
        await service.list(requireAuthenticatedUser(req), req.query as unknown as SessionsQuery),
      );
    }),
  );

  router.post(
    '/',
    validate(SessionCreateSchema),
    asyncHandler(async (req, res) => {
      res
        .status(201)
        .json(await service.create(requireAuthenticatedUser(req), req.body as SessionCreateInput));
    }),
  );

  router.patch(
    '/:id',
    validate(SessionUpdateSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await service.update(
          requireAuthenticatedUser(req),
          String(req.params.id),
          req.body as SessionUpdateInput,
        ),
      );
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      await service.delete(requireAuthenticatedUser(req), String(req.params.id));
      res.status(204).end();
    }),
  );

  router.post(
    '/:id/start',
    asyncHandler(async (req, res) => {
      res.json(await service.start(requireAuthenticatedUser(req), String(req.params.id)));
    }),
  );

  router.post(
    '/:id/remind',
    validate(SessionReminderSchema),
    asyncHandler(async (req, res) => {
      await service.remind(
        requireAuthenticatedUser(req),
        String(req.params.id),
        (req.body as SessionReminderInput).participantIds,
      );
      res.status(204).end();
    }),
  );

  return router;
}
