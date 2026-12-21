import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { Role } from '../../common/types.js';
import { Forbidden } from '../../common/errors/AppError.js';
import { ConsoleMailService } from '../auth/mail.js';
import {
  ChangePasswordSchema,
  CreateUserSchema,
  StatusSchema,
  UpdateUserAdminSchema,
  UpdateUserOwnerSchema,
  UsersQuerySchema,
} from './dto.js';
import { UsersService } from './users.service.js';

export function createUsersRouter(): Router {
  const router = Router();
  const service = new UsersService(new ConsoleMailService());

  router.use(authenticate);

  router.patch(
    '/me/password',
    validate(ChangePasswordSchema),
    asyncHandler(async (req, res) => {
      await service.changePassword(
        req.user!.id,
        req.body.oldPassword,
        req.body.newPassword,
      );
      res.status(204).end();
    }),
  );

  router.get(
    '/',
    authorize(Role.Admin),
    validate(UsersQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      res.json(await service.list(req.query as never));
    }),
  );

  router.post(
    '/',
    authorize(Role.Admin),
    validate(CreateUserSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await service.create(req.body));
    }),
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      if (req.user!.role !== Role.Admin && req.user!.id !== id) {
        throw new Forbidden('Acces interdit');
      }
      res.json(await service.getById(id));
    }),
  );

  router.patch(
    '/:id/status',
    authorize(Role.Admin),
    validate(StatusSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await service.setStatus(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          req.body.status,
        ),
      );
    }),
  );

  router.post(
    '/:id/activate',
    authorize(Role.Admin),
    asyncHandler(async (req, res) => {
      await service.activate(
        { id: req.user!.id, role: req.user!.role },
        String(req.params.id),
      );
      res.status(204).end();
    }),
  );

  router.post(
    '/:id/deactivate',
    authorize(Role.Admin),
    asyncHandler(async (req, res) => {
      await service.deactivate(
        { id: req.user!.id, role: req.user!.role },
        String(req.params.id),
      );
      res.status(204).end();
    }),
  );

  router.post(
    '/:id/reminder',
    authorize(Role.Admin),
    asyncHandler(async (req, res) => {
      await service.reminder(String(req.params.id));
      res.status(204).end();
    }),
  );

  router.patch(
    '/:id',
    asyncHandler(async (req, res, next) => {
      const id = String(req.params.id);
      if (req.user!.role !== Role.Admin && req.user!.id !== id) {
        next(new Forbidden('Acces interdit'));
        return;
      }

      const schema =
        req.user!.role === Role.Admin
          ? UpdateUserAdminSchema
          : UpdateUserOwnerSchema;
      const result = schema.safeParse(req.body);
      if (!result.success) {
        next(result.error);
        return;
      }
      res.json(
        await service.update(
          { id: req.user!.id, role: req.user!.role },
          id,
          result.data,
        ),
      );
    }),
  );

  return router;
}
