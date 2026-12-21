import express, { Router } from 'express';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import type { Role } from '../../common/types.js';
import { LiveSessionCreateSchema, LiveSessionsQuerySchema, LiveSessionUpdateSchema, ParticipantsQuerySchema } from './dto.js';
import { LiveSessionsService, type CreateInput } from './live-sessions.service.js';
import { createVideoProviderFromEnv, type VideoProvider } from './video-provider.js';

/**
 * Webhook du fournisseur : route NON authentifiée (la signature est vérifiée par le fournisseur).
 * À monter avant tout routeur appliquant `authenticate` sur `/api/v1`.
 */
export function createLiveSessionsWebhookRouter(provider: VideoProvider = createVideoProviderFromEnv()): Router {
  const router = Router();
  const service = new LiveSessionsService(provider);
  router.post(
    '/live-sessions/webhook',
    // Corps brut : la signature porte sur les octets exacts reçus (LiveKit envoie application/webhook+json).
    express.raw({ type: () => true, limit: '1mb' }),
    asyncHandler(async (req, res) => {
      const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      await service.handleWebhook(raw, req.headers.authorization);
      res.status(200).json({ received: true });
    }),
  );
  return router;
}

export function createLiveSessionsRouter(provider: VideoProvider = createVideoProviderFromEnv()): Router {
  const router = Router();
  const service = new LiveSessionsService(provider);
  // `authenticate` est appliqué route par route : ce routeur est monté à la racine de /api/v1.
  const actor = (req: express.Request): { id: string; role: Role } => {
    const user = requireAuthenticatedUser(req);
    return { id: user.id, role: user.role };
  };
  const id = (req: express.Request): string => String(req.params.id);

  router.post(
    '/courses/:courseId/live-sessions',
    authenticate,
    validate(LiveSessionCreateSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await service.create(actor(req), String(req.params.courseId), req.body as CreateInput));
    }),
  );
  router.get(
    '/live-sessions',
    authenticate,
    validate(LiveSessionsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      res.json(await service.list(actor(req), req.query as never));
    }),
  );
  router.get('/live-sessions/:id', authenticate, asyncHandler(async (req, res) => {
    res.json(await service.get(actor(req), id(req)));
  }));
  router.patch(
    '/live-sessions/:id',
    authenticate,
    validate(LiveSessionUpdateSchema),
    asyncHandler(async (req, res) => {
      res.json(await service.update(actor(req), id(req), req.body as Partial<CreateInput>));
    }),
  );
  router.patch('/live-sessions/:id/cancel', authenticate, asyncHandler(async (req, res) => {
    res.json(await service.cancel(actor(req), id(req)));
  }));
  router.post('/live-sessions/:id/start', authenticate, asyncHandler(async (req, res) => {
    res.json(await service.start(actor(req), id(req)));
  }));
  router.post('/live-sessions/:id/join', authenticate, asyncHandler(async (req, res) => {
    // Aucune donnée du body n'est utilisée : l'identité vient du JWT d'authentification.
    res.json(await service.join(actor(req), id(req)));
  }));
  router.post('/live-sessions/:id/leave', authenticate, asyncHandler(async (req, res) => {
    await service.leave(actor(req), id(req));
    res.status(204).end();
  }));
  router.post('/live-sessions/:id/end', authenticate, asyncHandler(async (req, res) => {
    res.json(await service.end(actor(req), id(req)));
  }));
  router.get(
    '/live-sessions/:id/participants',
    authenticate,
    validate(ParticipantsQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      res.json(await service.participants(actor(req), id(req), req.query as never));
    }),
  );
  router.get('/live-sessions/:id/attendance/export', authenticate, asyncHandler(async (req, res) => {
    const { filename, csv } = await service.attendanceCsv(actor(req), id(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }));

  return router;
}
