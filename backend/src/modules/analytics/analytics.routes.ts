import { Router } from 'express';
import { Role } from '../../common/types.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { validate } from '../../common/middleware/validate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import {
  AnalyticsQuerySchema,
  TrainerStudentsQuerySchema,
  type AnalyticsQuery,
  type TrainerStudentsQuery,
} from './dto.js';
import { analyticsService } from './analytics.service.js';
import {
  TrainerEmotionReportsQuerySchema,
  type TrainerEmotionReportsQuery,
} from './emotion-reports.dto.js';
import { trainerEmotionReportsService } from './emotion-reports.service.js';

export function createAnalyticsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    '/trainer/revenue',
    authorize(Role.Trainer),
    validate(AnalyticsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const { period } = req.query as unknown as AnalyticsQuery;
      res.json(await analyticsService.trainerRevenue(requireAuthenticatedUser(req), period));
    }),
  );

  router.get(
    '/trainer/students',
    authorize(Role.Trainer),
    validate(TrainerStudentsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      res.json(
        await analyticsService.trainerStudents(
          requireAuthenticatedUser(req),
          req.query as unknown as TrainerStudentsQuery,
        ),
      );
    }),
  );

  router.get(
    '/trainer/emotion-reports',
    authorize(Role.Trainer),
    validate(TrainerEmotionReportsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      res.json(
        await trainerEmotionReportsService.list(
          requireAuthenticatedUser(req),
          req.query as unknown as TrainerEmotionReportsQuery,
        ),
      );
    }),
  );

  router.get(
    '/admin/revenue',
    authorize(Role.Admin),
    validate(AnalyticsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const { period } = req.query as unknown as AnalyticsQuery;
      res.json(await analyticsService.adminRevenue(period));
    }),
  );

  router.get(
    '/admin/users',
    authorize(Role.Admin),
    validate(AnalyticsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const { period } = req.query as unknown as AnalyticsQuery;
      res.json(await analyticsService.adminUsers(period));
    }),
  );

  return router;
}
