import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { AppError, BadRequest } from '../../common/errors/AppError.js';
import { asyncHandler } from '../../common/middleware/asyncHandler.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { requireAuthenticatedUser } from '../../common/request-user.js';
import { attachmentsService } from './attachments.service.js';

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

const parseUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      callback(new AppError(422, 'UNPROCESSABLE_ENTITY', 'Type de fichier non autorise'));
      return;
    }
    callback(null, true);
  },
}).single('file');

export const attachmentUpload: RequestHandler = (req, res, next) => {
  parseUpload(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError(413, 'PAYLOAD_TOO_LARGE', 'Le fichier depasse la taille maximale de 20 Mo'),
        );
        return;
      }
      next(new BadRequest('Upload invalide'));
      return;
    }
    if (req.file && req.file.mimetype.startsWith('image/') && req.file.size > 5 * 1024 * 1024) {
      next(new AppError(413, 'PAYLOAD_TOO_LARGE', 'Une image ne peut pas depasser 5 Mo'));
      return;
    }
    next(error);
  });
};

export function createAttachmentsRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.post(
    '/',
    attachmentUpload,
    asyncHandler(async (req, res) => {
      if (!req.file) throw new BadRequest('Un fichier est requis');
      const user = requireAuthenticatedUser(req);
      res
        .status(201)
        .json(await attachmentsService.upload({ id: user.id, role: user.role }, req.file));
    }),
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res, next) => {
      const user = requireAuthenticatedUser(req);
      const file = await attachmentsService.getDownload(
        { id: user.id, role: user.role },
        String(req.params.id),
      );
      res.type(file.mimeType).download(file.path, file.originalName, (error) => {
        if (error) next(error);
      });
    }),
  );

  return router;
}
