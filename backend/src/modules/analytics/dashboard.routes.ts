import { Router } from 'express';
import { Role } from '../../common/types.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { validate } from '../../common/middleware/validate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import { AnalyticsQuerySchema, type AnalyticsQuery } from './dto.js';
import { dashboardService } from './dashboard.service.js';

export function createDashboardRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    '/student',
    authorize(Role.Student),
    validate(AnalyticsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const { period } = req.query as unknown as AnalyticsQuery;
      res.json(await dashboardService.student(requireAuthenticatedUser(req), period));
    }),
  );

  router.get(
    '/trainer',
    authorize(Role.Trainer),
    validate(AnalyticsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const { period } = req.query as unknown as AnalyticsQuery;
      res.json(await dashboardService.trainer(requireAuthenticatedUser(req), period));
    }),
  );

  router.get(
    '/admin',
    authorize(Role.Admin),
    validate(AnalyticsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const { period } = req.query as unknown as AnalyticsQuery;
      res.json(await dashboardService.admin(period));
    }),
  );

  return router;
}
