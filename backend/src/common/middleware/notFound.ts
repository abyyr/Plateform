import type { NextFunction, Request, Response } from 'express';
import { NotFound } from '../errors/AppError.js';

export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFound(`Route introuvable: ${req.method} ${req.originalUrl}`));
}
