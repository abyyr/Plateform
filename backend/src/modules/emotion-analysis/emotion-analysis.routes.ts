import express, { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { AppError } from '../../common/errors/AppError.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import type { Role } from '../../common/types.js';
import { emotionAnalysisService, secretMatches } from './emotion-analysis.service.js';

const MAX_PDF = 20 * 1024 * 1024;
const MAX_JSON = 2 * 1024 * 1024;

/** Webhook de l'agent : route SANS JWT, protégée par le secret. À monter avant les routeurs authentifiés. */
export function createEmotionWebhookRouter(): Router {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PDF, files: 2, fields: 5 } });

  const checkSecret: express.RequestHandler = (req, _res, next) => {
    // Le secret est vérifié AVANT de lire le corps de la requête.
    if (!secretMatches(req.query.secret)) return next(new AppError(401, 'UNAUTHORIZED', 'Secret invalide'));
    next();
  };

  router.post(
    '/emotion-reports/webhook',
    rateLimit({ windowMs: 60_000, limit: 20 }), // express-rate-limit v6 : remplace `limit` par `max`
    checkSecret,
    upload.fields([
      { name: 'pdf', maxCount: 1 },
      { name: 'json', maxCount: 1 },
    ]),
    asyncHandler(async (req, res) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const pdf = files?.pdf?.[0];
      const json = files?.json?.[0];
      const room = typeof req.body?.room === 'string' ? req.body.room : '';
      if (!pdf || !json || !room) throw new AppError(400, 'BAD_REQUEST', 'Champs room, pdf et json requis');
      if (json.size > MAX_JSON) throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'Fichier JSON trop volumineux');
      const id = await emotionAnalysisService.receiveReport(room, pdf.buffer, json.buffer);
      res.status(201).json({ id });
    }),
  );
  return router;
}

export function createEmotionAnalysisRouter(): Router {
  const router = Router();
  const actor = (req: express.Request): { id: string; role: Role } => {
    const user = requireAuthenticatedUser(req);
    return { id: user.id, role: user.role };
  };
  const id = (req: express.Request): string => String(req.params.id);

  router.post('/live-sessions/:id/emotion-analysis/start', authenticate, asyncHandler(async (req, res) => {
    res.status(202).json(await emotionAnalysisService.start(actor(req), id(req)));
  }));
  router.post('/live-sessions/:id/emotion-analysis/stop', authenticate, asyncHandler(async (req, res) => {
    res.json(await emotionAnalysisService.stop(actor(req), id(req)));
  }));
  router.get('/live-sessions/:id/emotion-analysis', authenticate, asyncHandler(async (req, res) => {
    res.json(await emotionAnalysisService.status(actor(req), id(req)));
  }));
  router.get('/live-sessions/:id/emotion-reports', authenticate, asyncHandler(async (req, res) => {
    res.json(await emotionAnalysisService.listReports(actor(req), id(req)));
  }));
  router.get('/emotion-reports/:id/download', authenticate, asyncHandler(async (req, res) => {
    const file = await emotionAnalysisService.reportFile(actor(req), id(req));
    res.download(file.path, file.filename);
  }));

  return router;
}