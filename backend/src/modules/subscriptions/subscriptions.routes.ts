import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { SubscriptionCreateSchema } from './dto.js';

export function createSubscriptionsRouter(): Router {
  const router = Router();
  const service = new SubscriptionsService();
  router.use(authenticate);

  router.post('/', validate(SubscriptionCreateSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await service.create(
      { id: req.user!.id, role: req.user!.role },
      req.body.plan,
      req.body.currency,
    ));
  }));
  router.get('/me', asyncHandler(async (req, res) => {
    res.json(await service.me({ id: req.user!.id, role: req.user!.role }));
  }));
  router.patch('/me/:id/cancel', asyncHandler(async (req, res) => {
    res.json(await service.cancel(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
    ));
  }));
  return router;
}
