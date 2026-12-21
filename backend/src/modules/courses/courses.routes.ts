import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { CoursesService } from './courses.service.js';
import { ChaptersService } from './chapters.service.js';
import {
  CoursesQuerySchema,
  CourseCreateSchema,
  CourseUpdateSchema,
  RejectSchema,
  UnpublishSchema,
} from './dto.js';
import {
  ChapterCreateSchema,
  ChapterUpdateSchema,
  ReorderSchema,
} from './chapters.dto.js';

export function createCoursesRouter(): Router {
  const router = Router();
  const courses = new CoursesService();
  const chapters = new ChaptersService();

  router.use(authenticate);

  router.get(
    '/',
    validate(CoursesQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      res.json(
        await courses.list(
          { id: req.user!.id, role: req.user!.role },
          req.query as never,
        ),
      );
    }),
  );

  router.post(
    '/',
    validate(CourseCreateSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(
        await courses.create(
          { id: req.user!.id, role: req.user!.role },
          req.body,
        ),
      );
    }),
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      res.json(
        await courses.get(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
        ),
      );
    }),
  );

  router.patch(
    '/:id',
    validate(CourseUpdateSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await courses.update(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          req.body,
        ),
      );
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      await courses.delete(
        { id: req.user!.id, role: req.user!.role },
        String(req.params.id),
      );
      res.status(204).end();
    }),
  );

  router.post(
    '/:id/submit',
    asyncHandler(async (req, res) => {
      res.json(
        await courses.transition(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          'pending',
        ),
      );
    }),
  );

  router.post(
    '/:id/publish',
    asyncHandler(async (req, res) => {
      res.json(
        await courses.transition(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          'published',
        ),
      );
    }),
  );

  router.post(
    '/:id/reject',
    validate(RejectSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await courses.transition(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          'rejected',
          req.body.reason,
        ),
      );
    }),
  );

  router.post(
    '/:id/unpublish',
    validate(UnpublishSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await courses.transition(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          'unpublished',
          req.body.reason,
        ),
      );
    }),
  );

  router.get(
    '/:id/chapters',
    asyncHandler(async (req, res) => {
      res.json(
        await chapters.list(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
        ),
      );
    }),
  );

  router.post(
    '/:id/chapters',
    validate(ChapterCreateSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(
        await chapters.create(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          req.body,
        ),
      );
    }),
  );

  router.patch(
    '/:id/chapters/reorder',
    validate(ReorderSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await chapters.reorder(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          req.body.chapterIds,
        ),
      );
    }),
  );

  return router;
}

export function createChaptersRouter(): Router {
  const router = Router();
  const chapters = new ChaptersService();
  router.use(authenticate);

  router.patch(
    '/:id',
    validate(ChapterUpdateSchema),
    asyncHandler(async (req, res) => {
      res.json(
        await chapters.update(
          { id: req.user!.id, role: req.user!.role },
          String(req.params.id),
          req.body,
        ),
      );
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      await chapters.delete(
        { id: req.user!.id, role: req.user!.role },
        String(req.params.id),
      );
      res.status(204).end();
    }),
  );

  return router;
}
