import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, ApiError, UnprocessableEntity } from '../errors/AppError.js';
import { mapPrismaError } from '../errors/prisma.js';
import { env } from '../../config/env.js';

function zodDetails(error: ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const field = issue.path.length > 0 ? issue.path.join('.') : '_root';
    details[field] ??= [];
    details[field].push(issue.message);
  }

  return details;
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  let appError: AppError | null = null;

  if (error instanceof ZodError) {
    appError = new UnprocessableEntity('Parametres invalides', zodDetails(error));
  } else if (error instanceof AppError) {
    appError = error;
  } else {
    appError = mapPrismaError(error);
  }

  if (!appError) {
    appError = new AppError(
      500,
      'INTERNAL_ERROR',
      env.NODE_ENV === 'production'
        ? 'Erreur interne du serveur'
        : error instanceof Error
          ? error.message
          : 'Erreur interne du serveur',
    );
  }

  const body: ApiError = {
    status: appError.status,
    code: appError.code,
    message: appError.message,
  };

  if (appError.details) {
    body.details = appError.details;
  }

  res.status(appError.status).json(body);
};
