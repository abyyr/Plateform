import { Router } from 'express';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { validate } from '../../common/middleware/validate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import { MessagingService } from './messaging.service.js';
import {
  ConversationQuerySchema,
  CreateConversationSchema,
  CreateMessageSchema,
  MessageQuerySchema,
} from './dto.js';
import type { z } from 'zod';

export function createMessagingRouter(): Router {
  const router = Router();
  const service = new MessagingService();
  router.use(authenticate);

  router.get(
    '/',
    validate(ConversationQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res.json(
        await service.listConversations({ id: user.id, role: user.role }, req.query as never),
      );
    }),
  );

  router.post(
    '/',
    validate(CreateConversationSchema),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res
        .status(201)
        .json(
          await service.createConversation(
            { id: user.id, role: user.role },
            req.body as z.infer<typeof CreateConversationSchema>,
          ),
        );
    }),
  );

  router.get(
    '/:id/messages',
    validate(MessageQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res.json(
        await service.listDirectMessages(
          { id: user.id, role: user.role },
          String(req.params.id),
          req.query as never,
        ),
      );
    }),
  );

  router.post(
    '/:id/messages',
    validate(CreateMessageSchema),
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res
        .status(201)
        .json(
          await service.createDirectMessage(
            { id: user.id, role: user.role },
            String(req.params.id),
            req.body as z.infer<typeof CreateMessageSchema>,
          ),
        );
    }),
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      res.json(
        await service.getConversation({ id: user.id, role: user.role }, String(req.params.id)),
      );
    }),
  );

  return router;
}

export function createMessageReadRouter(): Router {
  const router = Router();
  const service = new MessagingService();
  router.use(authenticate);
  router.post(
    '/:id/read',
    asyncHandler(async (req, res) => {
      const user = requireAuthenticatedUser(req);
      await service.markDirectMessageRead({ id: user.id, role: user.role }, String(req.params.id));
      res.status(204).end();
    }),
  );
  return router;
}
