import type { NextFunction, Request, Response } from 'express';
import { Forbidden } from '../errors/AppError.js';
import type { Role } from '../types.js';

export function authorize(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new Forbidden('Authentification requise'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new Forbidden('Role insuffisant'));
      return;
    }
    next();
  };
}
