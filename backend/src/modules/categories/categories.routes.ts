import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { Role } from '../../common/types.js';
import { CategoriesService } from './categories.service.js';
import { CategorySchema, CategoryUpdateSchema } from './dto.js';

export function createCategoriesRouter(): Router {
  const router = Router();
  const service = new CategoriesService();

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      res.json(await service.list());
    }),
  );
  router.post(
    '/',
    authenticate,
    authorize(Role.Admin),
    validate(CategorySchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await service.create(req.body));
    }),
  );
  router.patch(
    '/:id',
    authenticate,
    authorize(Role.Admin),
    validate(CategoryUpdateSchema),
    asyncHandler(async (req, res) => {
      res.json(await service.update(String(req.params.id), req.body));
    }),
  );
  router.delete(
    '/:id',
    authenticate,
    authorize(Role.Admin),
    asyncHandler(async (req, res) => {
      await service.delete(String(req.params.id));
      res.status(204).end();
    }),
  );
  return router;
}
