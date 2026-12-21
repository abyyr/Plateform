import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { prisma } from '../prisma.js';
import { Forbidden, Unauthorized } from '../errors/AppError.js';
import type { AccessTokenPayload } from '../auth.js';
import { Role } from '../types.js';

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) {
    next(new Unauthorized('Token Bearer requis'));
    return;
  }

  const token = authorization.slice('Bearer '.length).trim();
  if (!token) {
    next(new Unauthorized('Token Bearer requis'));
    return;
  }

  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    if (payload.type !== 'access' || !payload.sub) {
      next(new Unauthorized('Token access invalide'));
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, status: true },
    });
    if (!user) {
      next(new Unauthorized('Utilisateur introuvable'));
      return;
    }
    if (user.status !== 'active') {
      next(new Forbidden(`Compte ${user.status}`));
      return;
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role as Role,
      status: user.status,
    };
    next();
  } catch {
    next(new Unauthorized('Token access invalide ou expire'));
  }
}
