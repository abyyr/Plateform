import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { validate } from '../../common/middleware/validate.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { Role } from '../../common/types.js';
import { PaginationQuery } from '../../common/pagination.js';
import { z } from 'zod';
import { ConsoleMailService } from '../auth/mail.js';
import { GamificationService } from './gamification.service.js';
import { BadgesCertificatesService } from './badges-certificates.service.js';
import {
  AwardBadgeSchema,
  BadgeCreateSchema,
  BadgeUpdateSchema,
  CertificateConfigSchema,
} from './dto.js';

export function createGamificationRouter(): Router {
  const router = Router();
  const gamification = new GamificationService();
  const service = new BadgesCertificatesService(gamification, new ConsoleMailService());

  const certificateQuery = PaginationQuery.extend({
    studentId: z.string().optional(),
    courseId: z.string().optional(),
  });
  const resendSchema = z.object({ email: z.string().email().optional() }).strict();

  router.get(
    '/certificates/verify/:verificationCode',
    asyncHandler(async (req, res) => {
      res.json(await service.verifyCertificate(String(req.params.verificationCode)));
    }),
  );

  router.use(authenticate);

  router.get(
    '/badges',
    validate(PaginationQuery, 'query'),
    asyncHandler(async (req, res) => {
      res.json(await service.listBadges(req.query as never));
    }),
  );
  router.post(
    '/badges',
    authorize(Role.Admin),
    validate(BadgeCreateSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await service.createBadge(req.body));
    }),
  );
  router.patch(
    '/badges/:id',
    authorize(Role.Admin),
    validate(BadgeUpdateSchema),
    asyncHandler(async (req, res) => {
      res.json(await service.updateBadge(String(req.params.id), req.body));
    }),
  );
  router.delete(
    '/badges/:id',
    authorize(Role.Admin),
    asyncHandler(async (req, res) => {
      await service.deleteBadge(String(req.params.id));
      res.status(204).end();
    }),
  );
  router.get(
    '/students/me/badges',
    asyncHandler(async (req, res) => {
      res.json(await service.studentBadges(req.user!.id));
    }),
  );
  router.post(
    '/badges/:id/award',
    authorize(Role.Admin, Role.Trainer),
    validate(AwardBadgeSchema),
    asyncHandler(async (req, res) => {
      res.status(201).json(await service.awardBadge(
        { id: req.user!.id, role: req.user!.role },
        String(req.params.id),
        req.body.studentId,
      ));
    }),
  );

  router.get(
    '/certificates',
    validate(certificateQuery, 'query'),
    asyncHandler(async (req, res) => {
      res.json(await service.listCertificates(
        { id: req.user!.id, role: req.user!.role },
        req.query as never,
      ));
    }),
  );
  router.get(
    '/certificates/:id/download',
    asyncHandler(async (req, res) => {
      const pdf = await service.downloadCertificate(
        { id: req.user!.id, role: req.user!.role },
        String(req.params.id),
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="certificate.pdf"');
      res.send(pdf);
    }),
  );
  router.post(
    '/certificates/:id/resend',
    authorize(Role.Admin),
    validate(resendSchema),
    asyncHandler(async (req, res) => {
      await service.resendCertificate(
        { id: req.user!.id, role: req.user!.role },
        String(req.params.id),
        req.body.email,
      );
      res.status(204).end();
    }),
  );
  router.get(
    '/certificate-config',
    authorize(Role.Admin),
    asyncHandler(async (_req, res) => {
      res.json(await service.getCertificateConfig());
    }),
  );
  router.put(
    '/certificate-config',
    authorize(Role.Admin),
    validate(CertificateConfigSchema),
    asyncHandler(async (req, res) => {
      res.json(await service.putCertificateConfig(req.body));
    }),
  );

  return router;
}
