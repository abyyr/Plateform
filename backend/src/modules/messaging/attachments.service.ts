import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import type { Express } from 'express';
import { prisma } from '../../common/prisma.js';
import { Forbidden, NotFound } from '../../common/errors/AppError.js';
import type { MessagingActor } from './messaging.service.js';
import { forumService } from './forum.service.js';

const attachmentDirectory = resolve(process.cwd(), 'uploads', 'attachments');
const allowedTypes = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf'],
]);

export class AttachmentsService {
  async upload(actor: MessagingActor, file: Express.Multer.File): Promise<unknown> {
    const extension = allowedTypes.get(file.mimetype);
    if (!extension) throw new Forbidden('Type de fichier non autorise');
    await mkdir(attachmentDirectory, { recursive: true });
    const fileName = `${randomUUID()}${extension}`;
    const diskPath = resolve(attachmentDirectory, fileName);
    await writeFile(diskPath, file.buffer, { flag: 'wx' });
    try {
      const attachment = await prisma.attachment.create({
        data: {
          ownerId: actor.id,
          originalName: file.originalname.slice(0, 255),
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storagePath: fileName,
        },
      });
      return this.shape(attachment);
    } catch (error) {
      await unlink(diskPath).catch((cleanupError: unknown) => {
        console.error('Failed to remove unattached upload after database error', cleanupError);
      });
      throw error;
    }
  }

  async uploadToForumMessage(
    actor: MessagingActor,
    messageId: string,
    file: Express.Multer.File,
  ): Promise<unknown> {
    const message = await prisma.forumMessage.findUnique({
      where: { id: messageId },
      select: { id: true, authorId: true, channelId: true },
    });
    if (!message) throw new NotFound('Message introuvable');
    if (message.authorId !== actor.id) {
      throw new Forbidden('Seul le createur du message peut joindre un fichier');
    }
    await forumService.requireChannelAccess(actor, message.channelId);
    const extension = allowedTypes.get(file.mimetype);
    if (!extension) throw new Forbidden('Type de fichier non autorise');
    await mkdir(attachmentDirectory, { recursive: true });
    const fileName = `${randomUUID()}${extension}`;
    const diskPath = resolve(attachmentDirectory, fileName);
    await writeFile(diskPath, file.buffer, { flag: 'wx' });
    try {
      const attachment = await prisma.attachment.create({
        data: {
          ownerId: actor.id,
          originalName: file.originalname.slice(0, 255),
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storagePath: fileName,
          forumMessageId: message.id,
        },
      });
      return this.shape(attachment);
    } catch (error) {
      await unlink(diskPath).catch((cleanupError: unknown) => {
        console.error('Failed to remove forum upload after database error', cleanupError);
      });
      throw error;
    }
  }

  async getDownload(
    actor: MessagingActor,
    attachmentId: string,
  ): Promise<{ path: string; mimeType: string; originalName: string }> {
    const attachment = await prisma.attachment.findUnique({
      where: { id: attachmentId },
      include: {
        directMessage: {
          include: { conversation: { include: { participants: { select: { userId: true } } } } },
        },
        forumMessage: { select: { channelId: true } },
      },
    });
    if (!attachment) throw new NotFound('Piece jointe introuvable');
    if (actor.role !== 'admin' && attachment.ownerId !== actor.id) {
      if (attachment.directMessage) {
        if (
          !attachment.directMessage.conversation.participants.some(
            (participant) => participant.userId === actor.id,
          )
        ) {
          throw new Forbidden('Vous ne pouvez pas acceder a cette piece jointe');
        }
      } else if (attachment.forumMessage) {
        await forumService.requireChannelAccess(actor, attachment.forumMessage.channelId);
      } else {
        throw new Forbidden('Vous ne pouvez pas acceder a cette piece jointe');
      }
    }

    const fileName = basename(attachment.storagePath);
    if (fileName !== attachment.storagePath) {
      throw new NotFound('Fichier introuvable');
    }
    return {
      path: resolve(attachmentDirectory, fileName),
      mimeType: attachment.mimeType,
      originalName: attachment.originalName,
    };
  }

  private shape(attachment: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: Date;
  }): {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: Date;
    url: string;
  } {
    return {
      ...attachment,
      url: `/api/v1/attachments/${attachment.id}`,
    };
  }
}

export const attachmentsService = new AttachmentsService();
