import type { Request } from 'express';
import { Unauthorized } from './errors/AppError.js';
import type { AuthUser } from './types.js';

export function requireAuthenticatedUser(req: Request): AuthUser {
  if (!req.user) throw new Unauthorized('Token Bearer requis');
  return req.user;
}
