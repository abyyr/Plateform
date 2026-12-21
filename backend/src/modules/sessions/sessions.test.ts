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
import { createSessionsRouter } from './sessions.routes.js';

const suffix = `${Date.now()}`;
const prefix = `sessions-e2e-${suffix}`;
const trainerEmail = `${prefix}-trainer@example.test`;
const otherTrainerEmail = `${prefix}-other-trainer@example.test`;
const studentEmail = `${prefix}-student@example.test`;

function testApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/sessions', createSessionsRouter());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('sessions e2e', () => {
  const app = testApp();
  let httpServer: HttpServer | undefined;
  let realtimeServer: ReturnType<typeof attachRealtime> | undefined;
  let studentSocket: Socket | undefined;
  let trainerToken = '';
  let otherTrainerToken = '';
  let studentToken = '';
  let studentId = '';
  let courseId = '';
  let otherCourseId = '';
  let categoryId = '';
  let socketUrl = '';
  let sessionId = '';

  async function cleanData() {
    await prisma.session.deleteMany({ where: { title: { startsWith: prefix } } });
    const users = await prisma.user.findMany({
      where: { email: { startsWith: prefix } },
      select: { id: true },
    });
    const userIds = users.map((user) => user.id);
    if (userIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    }
    await prisma.enrollment.deleteMany({
      where: { course: { title: { startsWith: prefix } } },
    });
    await prisma.course.deleteMany({ where: { title: { startsWith: prefix } } });
    await prisma.category.deleteMany({ where: { slug: `${prefix}-category` } });
    await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  }

  async function login(email: string, password: string): Promise<string> {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(response.status).toBe(200);
    return response.body.accessToken as string;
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

  const sessionBody = (title: string, startsAt: string, endsAt: string) => ({
    title,
    courseId,
    type: 'live',
    startsAt,
    endsAt,
    roomOrUrl: 'https://example.test/live',
  });

  beforeAll(async () => {
    await cleanData();
    const passwordHash = await argon2.hash('SessionsE2E123!');
    const [trainer, otherTrainer, student] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'Sessions E2E Trainer',
          firstName: 'Sessions',
          lastName: 'Trainer',
          email: trainerEmail,
          passwordHash,
          role: 'trainer',
          trainerProfile: {
            create: {
              title: 'Trainer',
              bio: '',
              languages: [],
              expertise: [],
            },
          },
        },
      }),
      prisma.user.create({
        data: {
          name: 'Sessions E2E Other Trainer',
          firstName: 'Other',
          lastName: 'Trainer',
          email: otherTrainerEmail,
          passwordHash,
          role: 'trainer',
          trainerProfile: {
            create: {
              title: 'Trainer',
              bio: '',
              languages: [],
              expertise: [],
            },
          },
        },
      }),
      prisma.user.create({
        data: {
          name: 'Sessions E2E Student',
          firstName: 'Sessions',
          lastName: 'Student',
          email: studentEmail,
          passwordHash,
          role: 'student',
          studentProfile: { create: { initials: 'SS', skills: [] } },
        },
      }),
    ]);
    studentId = student.id;
    await prisma.category
      .create({
        data: { name: 'Sessions E2E Category', slug: `${prefix}-category` },
      })
      .then((category) => {
        categoryId = category.id;
      });
    const [course, otherCourse] = await Promise.all([
      prisma.course.create({
        data: {
          title: `${prefix} Course One`,
          categoryId,
          language: 'Français',
          trainerId: trainer.id,
          status: 'published',
        },
      }),
      prisma.course.create({
        data: {
          title: `${prefix} Course Two`,
          categoryId,
          language: 'Français',
          trainerId: otherTrainer.id,
          status: 'published',
        },
      }),
    ]);
    courseId = course.id;
    otherCourseId = otherCourse.id;
    await prisma.enrollment.create({
      data: {
        studentId,
        courseId,
        status: 'active',
        type: 'manual',
        amount: 0,
      },
    });
    trainerToken = await login(trainerEmail, 'SessionsE2E123!');
    otherTrainerToken = await login(otherTrainerEmail, 'SessionsE2E123!');
    studentToken = await login(studentEmail, 'SessionsE2E123!');

    httpServer = createServer(app);
    realtimeServer = attachRealtime(httpServer);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve));
    socketUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
    studentSocket = await connect(studentToken);
  });

  afterAll(async () => {
    studentSocket?.disconnect();
    if (realtimeServer) {
      await new Promise<void>((resolve) => realtimeServer!.close(() => resolve()));
    } else if (httpServer?.listening) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    await cleanData();
  });

  it('valide les dates et refuse les conflits horaires du formateur', async () => {
    const invalid = await request(app)
      .post('/api/v1/sessions')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send(sessionBody(`${prefix} invalid`, '2030-01-01T10:00:00Z', '2030-01-01T10:00:00Z'));
    expect(invalid.status).toBe(422);

    const created = await request(app)
      .post('/api/v1/sessions')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send(
        sessionBody(`${prefix} conflict`, '2030-01-01T10:00:00+02:00', '2030-01-01T11:00:00+02:00'),
      );
    expect(created.status).toBe(201);
    expect(created.body.startsAt).toBe('2030-01-01T08:00:00.000Z');
    sessionId = created.body.id as string;

    const invalidUpdate = await request(app)
      .patch(`/api/v1/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ endsAt: '2030-01-01T07:00:00Z' });
    expect(invalidUpdate.status).toBe(422);

    const invalidTransition = await request(app)
      .patch(`/api/v1/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'completed' });
    expect(invalidTransition.status).toBe(409);

    const overlapping = await request(app)
      .post('/api/v1/sessions')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send(sessionBody(`${prefix} overlap`, '2030-01-01T08:30:00Z', '2030-01-01T09:30:00Z'));
    expect(overlapping.status).toBe(409);
  });

  it('limite les sessions visibles aux cours inscrits et protège la gestion du trainer', async () => {
    const otherCourseSession = await request(app)
      .post('/api/v1/sessions')
      .set('Authorization', `Bearer ${otherTrainerToken}`)
      .send({
        ...sessionBody(`${prefix} other course`, '2030-02-01T10:00:00Z', '2030-02-01T11:00:00Z'),
        courseId: otherCourseId,
      });
    expect(otherCourseSession.status).toBe(201);

    const studentSessions = await request(app)
      .get('/api/v1/sessions')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentSessions.status).toBe(200);
    expect(studentSessions.body.items.map((item: { courseId: string }) => item.courseId)).toEqual([
      courseId,
    ]);

    const forbiddenUpdate = await request(app)
      .patch(`/api/v1/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${otherTrainerToken}`)
      .send({ title: `${prefix} unauthorized` });
    expect(forbiddenUpdate.status).toBe(403);
  });

  it('start et remind persistent les notifications et les diffuse en temps reel', async () => {
    const startedEvent = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('session:started non recu')), 3000);
      studentSocket!.once('session:started', (event: Record<string, unknown>) => {
        clearTimeout(timeout);
        resolve(event);
      });
    });
    const startNotification = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('notification:new non recu')), 3000);
      studentSocket!.once('notification:new', (event: Record<string, unknown>) => {
        clearTimeout(timeout);
        resolve(event);
      });
    });
    const started = await request(app)
      .post(`/api/v1/sessions/${sessionId}/start`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({});
    expect(started.status).toBe(200);
    expect(started.body.status).toBe('live');
    expect((await startedEvent).session).toMatchObject({ id: sessionId, status: 'live' });
    expect((await startNotification).userId).toBe(studentId);

    const duplicateStart = await request(app)
      .post(`/api/v1/sessions/${sessionId}/start`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({});
    expect(duplicateStart.status).toBe(409);

    const reminderEvent = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('rappel temps reel non recu')), 3000);
      studentSocket!.once('notification:new', (event: Record<string, unknown>) => {
        clearTimeout(timeout);
        resolve(event);
      });
    });
    const reminder = await request(app)
      .post(`/api/v1/sessions/${sessionId}/remind`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({});
    expect(reminder.status).toBe(204);
    expect((await reminderEvent).userId).toBe(studentId);
    expect(
      await prisma.notification.count({
        where: { userId: studentId, targetUrl: `/courses/${courseId}` },
      }),
    ).toBe(2);
  });
});
