import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validate } from '../../common/middleware/validate.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { AppError } from '../../common/errors/AppError.js';
import { ConsoleMailService } from './mail.js';
import { AuthService } from './auth.service.js';
import {
  ForgotPasswordSchema,
  LoginSchema,
  LogoutSchema,
  RefreshSchema,
  RegisterSchema,
  ResetPasswordSchema,
} from './dto.js';

export function createAuthRouter(): Router {
  const router = Router();
  const service = new AuthService(new ConsoleMailService());

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Trop de tentatives de connexion'));
    },
  });
  const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Trop de tentatives dinscription'));
    },
  });
  const forgotLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 3,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Trop de demandes de reinitialisation'));
    },
  });

  router.post(
    '/register',
    registerLimiter,
    validate(RegisterSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(
        await service.register({
          firstName: req.body.firstName,
          lastName: req.body.lastName,
          email: req.body.email,
          password: req.body.password,
          role: req.body.role,
        }),
      );
    }),
  );
  router.post(
    '/login',
    loginLimiter,
    validate(LoginSchema),
    asyncHandler(async (req, res) => {
      res.json(await service.login(req.body.email, req.body.password));
    }),
  );
  router.post(
    '/refresh',
    validate(RefreshSchema),
    asyncHandler(async (req, res) => {
      res.json(await service.refresh(req.body.refreshToken));
    }),
  );
  router.post(
    '/forgot-password',
    forgotLimiter,
    validate(ForgotPasswordSchema),
    asyncHandler(async (req, res) => {
      await service.forgotPassword(req.body.email);
      res.status(204).end();
    }),
  );
  router.post(
    '/reset-password',
    validate(ResetPasswordSchema),
    asyncHandler(async (req, res) => {
      await service.resetPassword(req.body.token, req.body.newPassword);
      res.status(204).end();
    }),
  );

  router.use(authenticate);

  router.post(
    '/logout',
    validate(LogoutSchema),
    asyncHandler(async (req, res) => {
      await service.logout(req.user!.id, req.body.refreshToken);
      res.status(204).end();
    }),
  );
  router.get(
    '/me',
    asyncHandler(async (req, res) => {
      res.json(await service.me(req.user!.id));
    }),
  );

  return router;
}
