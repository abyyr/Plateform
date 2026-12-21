import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttpModule from 'pino-http';
import { env } from './config/env.js';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './config/swagger.js';
import { errorHandler } from './common/middleware/errorHandler.js';
import { notFound } from './common/middleware/notFound.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createUsersRouter } from './modules/users/users.routes.js';
import { createCategoriesRouter } from './modules/categories/categories.routes.js';
import { createCoursesRouter, createChaptersRouter } from './modules/courses/courses.routes.js';
import { createEnrollmentsRouter } from './modules/enrollments/enrollments.routes.js';
import { createPaymentsRouter } from './modules/payments/payments.routes.js';
import { createSubscriptionsRouter } from './modules/subscriptions/subscriptions.routes.js';
import { createProgressRouter } from './modules/progress/progress.routes.js';
import { createQuizzesRouter } from './modules/quizzes/quizzes.routes.js';
import { createGamificationRouter } from './modules/gamification/gamification.routes.js';
import { createReviewsRouter } from './modules/reviews/reviews.routes.js';
import {
  createMessagingRouter,
  createMessageReadRouter,
} from './modules/messaging/messaging.routes.js';
import { createForumRouter } from './modules/messaging/forum.routes.js';
import { createAttachmentsRouter } from './modules/messaging/attachments.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createSessionsRouter } from './modules/sessions/sessions.routes.js';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { createDashboardRouter } from './modules/analytics/dashboard.routes.js';
import { createLiveSessionsRouter, createLiveSessionsWebhookRouter } from './modules/live-sessions/live-sessions.routes.js';
import { createEmotionAnalysisRouter, createEmotionWebhookRouter } from './modules/emotion-analysis/emotion-analysis.routes.js';

export function createApp(): express.Express {
  const app = express();
  const pinoHttp = pinoHttpModule as unknown as (options?: Record<string, unknown>) => express.RequestHandler;

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(
    pinoHttp({
      serializers: {
        req: (req: { id?: unknown; method?: string; url?: string }) => ({
          id: req.id,
          method: req.method,
          // La query string est retirée : elle contient le secret du webhook d'analyse.
          url: String(req.url ?? '').split('?')[0],
        }),
      },
    }),
  );

  app.get('/api-docs.json', (_req, res) => {
    res.json(swaggerSpec);
  });
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  app.get('/api/v1/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  // Webhooks : non authentifiés (signature ou secret vérifié), à monter avant les routeurs qui imposent authenticate sur /api/v1.
  app.use('/api/v1', createLiveSessionsWebhookRouter());
  app.use('/api/v1', createEmotionWebhookRouter());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/users', createUsersRouter());
  app.use('/api/v1/categories', createCategoriesRouter());
  app.use('/api/v1', createGamificationRouter());
  app.use('/api/v1/courses', createCoursesRouter());
  app.use('/api/v1/chapters', createChaptersRouter());
  app.use('/api/v1/enrollments', createEnrollmentsRouter());
  app.use('/api/v1/payments', createPaymentsRouter());
  app.use('/api/v1/subscriptions', createSubscriptionsRouter());
  app.use('/api/v1', createProgressRouter());
  app.use('/api/v1', createQuizzesRouter());
  app.use('/api/v1/reviews', createReviewsRouter());
  app.use('/api/v1/conversations', createMessagingRouter());
  app.use('/api/v1/forum', createForumRouter());
  app.use('/api/v1/attachments', createAttachmentsRouter());
  app.use('/api/v1/messages', createMessageReadRouter());
  app.use('/api/v1/notifications', createNotificationsRouter());
  app.use('/api/v1/sessions', createSessionsRouter());
  app.use('/api/v1/dashboard', createDashboardRouter());
  app.use('/api/v1/analytics', createAnalyticsRouter());
  app.use('/api/v1', createLiveSessionsRouter());
  app.use('/api/v1', createEmotionAnalysisRouter());
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
