import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { Role } from '../../common/types.js';
import { SimulatedPaymentProvider } from './payment.provider.js';
import { PaymentsService } from './payments.service.js';
import { OfflinePaymentSchema, PaymentConfirmSchema, RefundSchema, PaymentsQuerySchema } from './dto.js';

export function createPaymentsRouter(): Router {
  const router = Router();
  const service = new PaymentsService(new SimulatedPaymentProvider());
  router.use(authenticate);

  router.get('/', authorize(Role.Admin), validate(PaymentsQuerySchema, 'query'), asyncHandler(async (req, res) => {
    res.json(await service.list(req.query as never));
  }));
  router.post('/offline', validate(OfflinePaymentSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await service.createOffline(
      { id: req.user!.id, role: req.user!.role },
      req.body,
    ));
  }));
  router.get('/:id', authorize(Role.Admin), asyncHandler(async (req, res) => {
    res.json(await service.get(String(req.params.id)));
  }));
  router.post('/:id/confirm', authorize(Role.Admin), validate(PaymentConfirmSchema), asyncHandler(async (req, res) => {
    res.json(await service.confirm(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
      req.body.proof,
      req.body.reference,
    ));
  }));
  router.post('/:id/refund', authorize(Role.Admin), validate(RefundSchema), asyncHandler(async (req, res) => {
    res.json(await service.refund(
      { id: req.user!.id, role: req.user!.role },
      String(req.params.id),
      req.body.reason,
    ));
  }));
  return router;
}
