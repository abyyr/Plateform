import argon2 from 'argon2';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import request from 'supertest';
import { io as connectSocket, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attachRealtime } from '../../common/realtime.js';
import { prisma } from '../../common/prisma.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { notFound } from '../../common/middleware/notFound.js';
import { createAuthRouter } from '../auth/auth.routes.js';
import { createForumRouter } from './forum.routes.js';
import { createMessageReadRouter, createMessagingRouter } from './messaging.routes.js';
import { createAttachmentsRouter } from './attachments.routes.js';
import { createNotificationsRouter } from '../notifications/notifications.routes.js';

const otherStudentEmail = 'messaging-e2e-other@designlms.local';

function testApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/conversations', createMessagingRouter());
  app.use('/api/v1/forum', createForumRouter());
  app.use('/api/v1/messages', createMessageReadRouter());
  app.use('/api/v1/attachments', createAttachmentsRouter());
  app.use('/api/v1/notifications', createNotificationsRouter());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('messaging and realtime e2e', () => {
  const app = testApp();
  let httpServer: HttpServer | undefined;
  let realtimeServer: ReturnType<typeof attachRealtime> | undefined;
  let studentSocket: Socket | undefined;
  let otherStudentSocket: Socket | undefined;
  let studentToken = '';
  let otherStudentToken = '';
  let trainerToken = '';
  let trainerId = '';
  let studentId = '';
  let categoryId = '';
  let courseId = '';
  let channelId = '';
  let socketUrl = '';

  async function cleanData() {
    await prisma.forumChannel.deleteMany({ where: { name: { startsWith: 'Messaging E2E' } } });
    await prisma.enrollment.deleteMany({
      where: { course: { title: { startsWith: 'Messaging E2E' } } },
    });
    await prisma.course.deleteMany({ where: { title: { startsWith: 'Messaging E2E' } } });
    await prisma.category.deleteMany({ where: { slug: 'messaging-e2e' } });
    await prisma.user.deleteMany({ where: { email: otherStudentEmail } });
  }

  async function connect(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = connectSocket(socketUrl, {
        auth: { token },
        transports: ['websocket'],
        reconnection: false,
      });
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  }

  beforeAll(async () => {
    await cleanData();
    const [trainer, student] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: 'trainer@designlms.local' } }),
      prisma.user.findUniqueOrThrow({ where: { email: 'student@designlms.local' } }),
    ]);
    trainerId = trainer.id;
    studentId = student.id;

    await prisma.user.create({
      data: {
        name: 'Messaging E2E Other',
        firstName: 'Messaging',
        lastName: 'Other',
        email: otherStudentEmail,
        passwordHash: await argon2.hash('MessagingOther123!'),
        role: 'student',
        studentProfile: {
          create: { initials: 'MO', skills: [] },
        },
      },
    });

    const [trainerLogin, studentLogin, otherStudentLogin] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({
        email: 'trainer@designlms.local',
        password: 'DevTrainer123!',
      }),
      request(app).post('/api/v1/auth/login').send({
        email: 'student@designlms.local',
        password: 'DevStudent123!',
      }),
      request(app).post('/api/v1/auth/login').send({
        email: otherStudentEmail,
        password: 'MessagingOther123!',
      }),
    ]);
    expect(trainerLogin.status).toBe(200);
    expect(studentLogin.status).toBe(200);
    expect(otherStudentLogin.status).toBe(200);
    trainerToken = trainerLogin.body.accessToken;
    studentToken = studentLogin.body.accessToken;
    otherStudentToken = otherStudentLogin.body.accessToken;

    const category = await prisma.category.create({
      data: { name: 'Messaging E2E', slug: 'messaging-e2e' },
    });
    categoryId = category.id;
    const course = await prisma.course.create({
      data: {
        title: 'Messaging E2E Course',
        categoryId,
        language: 'Français',
        level: 'all',
        trainerId,
        status: 'published',
      },
    });
    courseId = course.id;
    await prisma.enrollment.create({
      data: {
        studentId,
        courseId,
        status: 'active',
        type: 'manual',
        amount: 0,
        currency: 'EUR',
        validatedAt: new Date(),
      },
    });
    const channel = await request(app)
      .post('/api/v1/forum/channels')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ name: 'Messaging E2E Course channel', type: 'course', courseId });
    expect(channel.status).toBe(201);
    channelId = channel.body.id;

    httpServer = createServer(app);
    realtimeServer = attachRealtime(httpServer);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve));
    const address = httpServer.address() as AddressInfo;
    socketUrl = `http://127.0.0.1:${address.port}`;
    studentSocket = await connect(studentToken);
    otherStudentSocket = await connect(otherStudentToken);
  });

  afterAll(async () => {
    studentSocket?.disconnect();
    otherStudentSocket?.disconnect();
    if (realtimeServer) {
      await new Promise<void>((resolve) => realtimeServer!.close(() => resolve()));
    } else if (httpServer?.listening) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    await cleanData();
  });

  it('refuse l acces REST et Socket.IO a un canal non autorise', async () => {
    const restResponse = await request(app)
      .get(`/api/v1/forum/channels/${channelId}/messages`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(restResponse.status).toBe(403);

    const joinResult = await new Promise<{ joined?: boolean; error?: string }>((resolve) => {
      otherStudentSocket!.emit(
        'room:join',
        { type: 'forum', id: channelId },
        (result: { joined?: boolean; error?: string }) => resolve(result),
      );
    });
    expect(joinResult.joined).toBeUndefined();
    expect(joinResult.error).toContain('Vous ne participez pas');
  });

  it('diffuse le message:new apres une creation REST autorisee', async () => {
    const joined = await new Promise<{ joined?: boolean; error?: string }>((resolve) => {
      studentSocket!.emit(
        'room:join',
        { type: 'forum', id: channelId },
        (result: { joined?: boolean; error?: string }) => resolve(result),
      );
    });
    expect(joined.joined).toBe(true);

    const received = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('message:new non recu')), 3000);
      studentSocket!.once('message:new', (message: Record<string, unknown>) => {
        clearTimeout(timeout);
        resolve(message);
      });
    });
    const sent = await request(app)
      .post(`/api/v1/forum/channels/${channelId}/messages`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ content: 'Message temps reel' });
    expect(sent.status).toBe(201);
    const event = await received;
    expect(event.id).toBe(sent.body.id);
    expect(event.content).toBe('Message temps reel');
  });
});
