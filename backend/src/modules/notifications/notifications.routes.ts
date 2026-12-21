import { Router } from 'express';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import { NotificationQuerySchema } from '../messaging/dto.js';
import { NotificationsService } from './notifications.service.js';

export function createNotificationsRouter(): Router {
  const router = Router();
  const service = new NotificationsService();
  router.use(authenticate);

  router.get(
    '/',
    validate(NotificationQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res.json(await service.list(user.id, req.query as never));
    }),
  );

  router.post(
    '/read-all',
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      await service.markAllRead(user.id);
      res.status(204).end();
    }),
  );

  router.patch(
    '/:id/read',
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res.json(await service.markRead(user.id, String(req.params.id)));
    }),
  );

  return router;
}
