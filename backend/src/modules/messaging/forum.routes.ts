import { Router } from 'express';
import { BadRequest } from '../../common/errors/AppError.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import { attachmentUpload } from './attachments.routes.js';
import { ForumService } from './forum.service.js';
import {
  ChannelQuerySchema,
  CreateChannelSchema,
  CreateForumMessageSchema,
  CreateThreadSchema,
  ForumMessageQuerySchema,
  ThreadQuerySchema,
} from './dto.js';
import { attachmentsService } from './attachments.service.js';
import type { z } from 'zod';

export function createForumRouter(): Router {
  const router = Router();
  const service = new ForumService();
  router.use(authenticate);

  router.get(
    '/channels',
    validate(ChannelQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      const query = ChannelQuerySchema.parse(req.query);
      res.json(await service.listChannels({ id: user.id, role: user.role }, query));
    }),
  );

  router.post(
    '/channels',
    validate(CreateChannelSchema),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res
        .status(201)
        .json(
          await service.createChannel(
            { id: user.id, role: user.role },
            req.body as z.infer<typeof CreateChannelSchema>,
          ),
        );
    }),
  );

  router.get(
    '/threads',
    validate(ThreadQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      const query = ThreadQuerySchema.parse(req.query);
      res.json(await service.listThreads({ id: user.id, role: user.role }, query));
    }),
  );

  router.post(
    '/threads',
    validate(CreateThreadSchema),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res
        .status(201)
        .json(
          await service.createThread(
            { id: user.id, role: user.role },
            req.body as z.infer<typeof CreateThreadSchema>,
          ),
        );
    }),
  );

  router.patch(
    '/threads/:id/pin',
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res.json(await service.pinThread({ id: user.id, role: user.role }, String(req.params.id)));
    }),
  );

  router.get(
    '/channels/:channelId/messages',
    validate(ForumMessageQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      const query = ForumMessageQuerySchema.parse(req.query);
      res.json(
        await service.listMessages(
          { id: user.id, role: user.role },
          String(req.params.channelId),
          query,
        ),
      );
    }),
  );

  router.post(
    '/channels/:channelId/messages',
    validate(CreateForumMessageSchema),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res
        .status(201)
        .json(
          await service.createMessage(
            { id: user.id, role: user.role },
            String(req.params.channelId),
            req.body as z.infer<typeof CreateForumMessageSchema>,
          ),
        );
    }),
  );

  router.delete(
    '/messages/:id',
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      await service.deleteMessage({ id: user.id, role: user.role }, String(req.params.id));
      res.status(204).end();
    }),
  );

  router.post(
    '/messages/:id/attachments',
    attachmentUpload,
    asyncHandler(async (req, res) => {
      if (!req.file) throw new BadRequest('Un fichier est requis');
      const user = requireAuthenticatedUser(req);
      res
        .status(201)
        .json(
          await attachmentsService.uploadToForumMessage(
            { id: user.id, role: user.role },
            String(req.params.id),
            req.file,
          ),
        );
    }),
  );

  return router;
}
