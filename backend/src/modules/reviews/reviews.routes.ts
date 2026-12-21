import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { Role } from '../../common/types.js';
import { ReviewsService } from './reviews.service.js';
import {
  CreateReviewSchema,
  ReplyReviewSchema,
  ReportReviewSchema,
  ReviewActionSchema,
  ReviewsQuerySchema,
} from './dto.js';

export function createReviewsRouter(): Router {
  const router = Router();
  const service = new ReviewsService();

  router.get(
    '/',
    validate(ReviewsQuerySchema, 'query'),
    (req, res, next) => {
      if (!req.headers.authorization) {
        next();
        return;
      }
      return authenticate(req, res, next);
    },
    asyncHandler(async (req, res) => {
      const actor = req.user ? { id: req.user.id, role: req.user.role } : null;
      res.json(await service.list(actor, req.query as never));
    }),
  );

  router.use(authenticate);

  router.post(
    '/',
    validate(CreateReviewSchema),
    asyncHandler(async (req, res) => {
      res
        .status(201)
        .json(await service.create({ id: req.user!.id, role: req.user!.role }, req.body));
    }),
  );

  router.post(
    '/:id/report',
    validate(ReportReviewSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await service.report(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          req.body.reason,
        ),
      );
    }),
  );

  router.patch(
    '/:id/approve',
    authorize(Role.Admin),
    asyncHandler(async (req, res) => {
      res.json(
        await service.approve({ id: req.user!.id, role: req.user!.role }, String(req.params.id)),
      );
    }),
  );

  router.patch(
    '/:id/reject',
    authorize(Role.Admin),
    validate(ReviewActionSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await service.reject(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          req.body.reason,
        ),
      );
    }),
  );

  router.patch(
    '/:id/ignore-report',
    authorize(Role.Admin),
    asyncHandler(async (req, res) => {
      res.json(
        await service.ignoreReport(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
        ),
      );
    }),
  );

  router.post(
    '/:id/reply',
    validate(ReplyReviewSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await service.reply(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          req.body.reply,
        ),
      );
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      await service.delete({ id: req.user!.id, role: req.user!.role }, String(req.params.id));
      res.status(204).end();
    }),
  );

  return router;
}
