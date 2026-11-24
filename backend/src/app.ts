import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import pinoHttpModule from 'pino-http';
import { env } from './config/env.js';

export function createApp(): express.Express {
  const app = express();
  const pinoHttp = pinoHttpModule as unknown as () => express.RequestHandler;

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(pinoHttp());

  app.get('/api/v1/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.use((_req, res) => {
    res.status(404).json({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Route introuvable',
    });
  });

  const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    res.status(500).json({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Erreur interne du serveur',
    });
  };
  app.use(errorHandler);

  return app;
}
