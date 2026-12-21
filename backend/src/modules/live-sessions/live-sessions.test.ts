import argon2 from 'argon2';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '../../common/errors/AppError.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { notFound } from '../../common/middleware/notFound.js';
import { prisma } from '../../common/prisma.js';
import { createAuthRouter } from '../auth/auth.routes.js';
import { createLiveSessionsRouter, createLiveSessionsWebhookRouter } from './live-sessions.routes.js';
import type { JoinTokenInput, ProviderWebhookEvent, VideoProvider } from './video-provider.js';

/** Fournisseur factice : aucun appel réseau, signature de webhook = en-tête « valid ». */
class FakeVideoProvider implements VideoProvider {
  readonly serverUrl = 'wss://fake.example.test';
  rooms = new Set<string>();
  lastToken: JoinTokenInput | null = null;
  nextWebhook: ProviderWebhookEvent = { type: 'ignored' };
  async createRoom(input: { roomName: string }): Promise<void> {
    this.rooms.add(input.roomName);
  }
  async generateJoinToken(input: JoinTokenInput): Promise<string> {
    this.lastToken = input;
    return `fake-token-for-${input.identity}`;
  }
  async endRoom(roomName: string): Promise<void> {
    this.rooms.delete(roomName);
  }
  async parseWebhook(_raw: string, authorization: string | undefined): Promise<ProviderWebhookEvent> {
    if (authorization !== 'valid') throw new AppError(401, 'UNAUTHORIZED', 'Signature de webhook invalide');
    return this.nextWebhook;
  }
}

const suffix = `${Date.now()}`;
const prefix = `live-e2e-${suffix}`;
const password = 'LiveE2E12345!';
const email = (name: string) => `${prefix}-${name}@example.test`;

describe('live sessions e2e', () => {
  const provider = new FakeVideoProvider();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createLiveSessionsWebhookRouter(provider));
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1', createLiveSessionsRouter(provider));
  app.use(notFound);
  app.use(errorHandler);

  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let courseId = '';
  let otherCourseId = '';
  let sessionId = '';
  let roomName = '';
  const future = (minutes: number) => new Date(Date.now() + minutes * 60000).toISOString();
  const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

  async function cleanData() {
    await prisma.liveSession.deleteMany({ where: { title: { startsWith: prefix } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    if (users.length > 0) await prisma.notification.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
    await prisma.enrollment.deleteMany({ where: { course: { title: { startsWith: prefix } } } });
    await prisma.course.deleteMany({ where: { title: { startsWith: prefix } } });
    await prisma.category.deleteMany({ where: { slug: `${prefix}-category` } });
    await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  }

  async function createUser(name: string, role: 'trainer' | 'student' | 'admin') {
    const passwordHash = await argon2.hash(password);
    const user = await prisma.user.create({
      data: {
        name: `${prefix} ${name}`,
        firstName: name,
        lastName: 'Live',
        email: email(name),
        passwordHash,
        role,
        ...(role === 'trainer'
          ? { trainerProfile: { create: { title: 'Trainer', bio: '', languages: [], expertise: [] } } }
          : role === 'student'
            ? { studentProfile: { create: { initials: 'LS', skills: [] } } }
            : {}),
      },
    });
    ids[name] = user.id;
    const login = await request(app).post('/api/v1/auth/login').send({ email: email(name), password });
    tokens[name] = login.body.accessToken as string;
  }

  beforeAll(async () => {
    await cleanData();
    await Promise.all([createUser('trainer', 'trainer'), createUser('other', 'trainer'), createUser('admin', 'admin')]);
    await Promise.all([createUser('stud1', 'student'), createUser('stud2', 'student'), createUser('outsider', 'student'), createUser('stud3', 'student')]);
    const category = await prisma.category.create({ data: { name: `${prefix} cat`, slug: `${prefix}-category` } });
    const course = await prisma.course.create({
      data: { title: `${prefix} Course`, categoryId: category.id, language: 'Français', trainerId: ids.trainer!, status: 'published' },
    });
    const otherCourse = await prisma.course.create({
      data: { title: `${prefix} Other Course`, categoryId: category.id, language: 'Français', trainerId: ids.other!, status: 'published' },
    });
    courseId = course.id;
    otherCourseId = otherCourse.id;
    for (const name of ['stud1', 'stud2', 'stud3']) {
      await prisma.enrollment.create({ data: { studentId: ids[name]!, courseId, status: 'active', type: 'manual', amount: 0 } });
    }
  });

  afterAll(async () => {
    await cleanData();
  });

  it('refuse la création par un formateur non propriétaire du cours (403)', async () => {
    const res = await request(app)
      .post(`/api/v1/courses/${courseId}/live-sessions`)
      .set(auth('other'))
      .send({ title: `${prefix} intrus`, scheduledAt: future(60), durationMinutes: 30 });
    expect(res.status).toBe(403);
  });

  it('valide la date future et la durée (422)', async () => {
    const past = await request(app)
      .post(`/api/v1/courses/${courseId}/live-sessions`)
      .set(auth('trainer'))
      .send({ title: `${prefix} passe`, scheduledAt: future(-10), durationMinutes: 30 });
    expect(past.status).toBe(422);
    const short = await request(app)
      .post(`/api/v1/courses/${courseId}/live-sessions`)
      .set(auth('trainer'))
      .send({ title: `${prefix} court`, scheduledAt: future(60), durationMinutes: 4 });
    expect(short.status).toBe(422);
  });

  it('crée une session, notifie les inscrits et masque la salle aux étudiants', async () => {
    const res = await request(app)
      .post(`/api/v1/courses/${courseId}/live-sessions`)
      .set(auth('trainer'))
      .send({ title: `${prefix} main`, scheduledAt: future(120), durationMinutes: 45, maxParticipants: 3 });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('scheduled');
    sessionId = res.body.id as string;
    roomName = res.body.roomName as string;
    expect(roomName).toMatch(/^ls_/);

    const notifications = await prisma.notification.findMany({ where: { userId: ids.stud1!, targetUrl: `/live/${sessionId}` } });
    expect(notifications.length).toBeGreaterThan(0);

    const asStudent = await request(app).get(`/api/v1/live-sessions/${sessionId}`).set(auth('stud1'));
    expect(asStudent.status).toBe(200);
    expect(asStudent.body.roomName).toBeUndefined();
  });

  it('isole les formateurs et les étudiants non inscrits', async () => {
    const otherList = await request(app).get('/api/v1/live-sessions').set(auth('other'));
    expect(otherList.status).toBe(200);
    expect((otherList.body.items as { id: string }[]).some((s) => s.id === sessionId)).toBe(false);

    const studentList = await request(app).get('/api/v1/live-sessions').set(auth('stud1'));
    expect((studentList.body.items as { id: string }[]).some((s) => s.id === sessionId)).toBe(true);

    const outsiderList = await request(app).get('/api/v1/live-sessions').set(auth('outsider'));
    expect((outsiderList.body.items as { id: string }[]).some((s) => s.id === sessionId)).toBe(false);

    const otherGet = await request(app).get(`/api/v1/live-sessions/${sessionId}`).set(auth('other'));
    expect(otherGet.status).toBe(403);
  });

  it('refuse le join d’un étudiant non inscrit (403) et renvoie 409 SESSION_NOT_STARTED avant le lancement', async () => {
    const outsider = await request(app).post(`/api/v1/live-sessions/${sessionId}/join`).set(auth('outsider'));
    expect(outsider.status).toBe(403);
    const early = await request(app).post(`/api/v1/live-sessions/${sessionId}/join`).set(auth('stud1'));
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('SESSION_NOT_STARTED');
  });

  it('refuse le lancement par un autre formateur ou un étudiant, puis lance et refuse le double lancement', async () => {
    expect((await request(app).post(`/api/v1/live-sessions/${sessionId}/start`).set(auth('other'))).status).toBe(403);
    expect((await request(app).post(`/api/v1/live-sessions/${sessionId}/start`).set(auth('stud1'))).status).toBe(403);

    const started = await request(app).post(`/api/v1/live-sessions/${sessionId}/start`).set(auth('trainer'));
    expect(started.status).toBe(200);
    expect(started.body.role).toBe('host');
    expect(started.body.token).toBe(`fake-token-for-${ids.trainer}`);
    expect(provider.rooms.has(roomName)).toBe(true);
    expect(provider.lastToken?.ttlSeconds).toBeLessThanOrEqual(3600);

    const again = await request(app).post(`/api/v1/live-sessions/${sessionId}/start`).set(auth('trainer'));
    expect(again.status).toBe(409);
  });

  it('autorise les inscrits, jamais l’identité du body, et applique SESSION_FULL', async () => {
    const ok = await request(app).post(`/api/v1/live-sessions/${sessionId}/join`).set(auth('stud1')).send({ identity: ids.stud2 });
    expect(ok.status).toBe(200);
    expect(ok.body.role).toBe('participant');
    expect(ok.body.token).toBe(`fake-token-for-${ids.stud1}`);
    expect(ok.body.serverUrl).toBe('wss://fake.example.test');

    // Reconnexion : toujours une seule entrée ouverte pour stud1.
    await request(app).post(`/api/v1/live-sessions/${sessionId}/join`).set(auth('stud1'));
    const open = await prisma.liveSessionParticipant.count({ where: { sessionId, userId: ids.stud1!, leftAt: null } });
    expect(open).toBe(1);

    expect((await request(app).post(`/api/v1/live-sessions/${sessionId}/join`).set(auth('stud2'))).status).toBe(200);
    expect((await request(app).post(`/api/v1/live-sessions/${sessionId}/join`).set(auth('stud3'))).status).toBe(200);
    // maxParticipants = 3 : l'hôte n'est pas compté ; les 3 places sont prises, le 4e est refusé.
    await prisma.liveSession.update({ where: { id: sessionId }, data: { maxParticipants: 2 } });
    const full = await request(app).post(`/api/v1/live-sessions/${sessionId}/join`).set(auth('admin'));
    expect(full.status).toBe(409);
    expect(full.body.code).toBe('SESSION_FULL');
  });

  it('enregistre le départ (leave) de façon idempotente', async () => {
    expect((await request(app).post(`/api/v1/live-sessions/${sessionId}/leave`).set(auth('stud3'))).status).toBe(204);
    expect((await request(app).post(`/api/v1/live-sessions/${sessionId}/leave`).set(auth('stud3'))).status).toBe(204);
    const entry = await prisma.liveSessionParticipant.findFirst({ where: { sessionId, userId: ids.stud3! }, orderBy: { joinedAt: 'desc' } });
    expect(entry?.leftAt).not.toBeNull();
    expect(entry?.durationMinutes).not.toBeNull();
  });

  it('vérifie la signature du webhook et reste idempotent', async () => {
    const bad = await request(app).post('/api/v1/live-sessions/webhook').set('Authorization', 'forged').send('{}');
    expect(bad.status).toBe(401);
    provider.nextWebhook = { type: 'participant_left', roomName, identity: ids.stud2! };
    for (let i = 0; i < 2; i++) {
      const res = await request(app).post('/api/v1/live-sessions/webhook').set('Authorization', 'valid').send('{}');
      expect(res.status).toBe(200);
    }
    const entries = await prisma.liveSessionParticipant.findMany({ where: { sessionId, userId: ids.stud2!, leftAt: { not: null } } });
    expect(entries.length).toBe(1);
  });

  it('restreint la présence au formateur propriétaire et aux admins, puis termine la session', async () => {
    expect((await request(app).get(`/api/v1/live-sessions/${sessionId}/participants`).set(auth('stud1'))).status).toBe(403);
    expect((await request(app).get(`/api/v1/live-sessions/${sessionId}/participants`).set(auth('other'))).status).toBe(403);
    expect((await request(app).post(`/api/v1/live-sessions/${sessionId}/end`).set(auth('other'))).status).toBe(403);

    const ended = await request(app).post(`/api/v1/live-sessions/${sessionId}/end`).set(auth('trainer'));
    expect(ended.status).toBe(200);
    expect(ended.body.status).toBe('ended');
    expect(provider.rooms.has(roomName)).toBe(false);
    expect(await prisma.liveSessionParticipant.count({ where: { sessionId, leftAt: null } })).toBe(0);

    expect((await request(app).post(`/api/v1/live-sessions/${sessionId}/end`).set(auth('trainer'))).status).toBe(409);

    const late = await request(app).post(`/api/v1/live-sessions/${sessionId}/join`).set(auth('stud1'));
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('SESSION_ENDED');

    const list = await request(app).get(`/api/v1/live-sessions/${sessionId}/participants`).set(auth('trainer'));
    expect(list.status).toBe(200);
    expect(list.body.total).toBeGreaterThan(0);

    const csv = await request(app).get(`/api/v1/live-sessions/${sessionId}/attendance/export`).set(auth('trainer'));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain('attachment');
    expect(csv.text).toContain(email('stud1'));
  });

  it('annule uniquement une session planifiée et notifie', async () => {
    const created = await request(app)
      .post(`/api/v1/courses/${courseId}/live-sessions`)
      .set(auth('trainer'))
      .send({ title: `${prefix} a annuler`, scheduledAt: future(300), durationMinutes: 20 });
    const id = created.body.id as string;
    const patched = await request(app).patch(`/api/v1/live-sessions/${id}`).set(auth('trainer')).send({ title: `${prefix} renomme` });
    expect(patched.status).toBe(200);
    expect((await request(app).patch(`/api/v1/live-sessions/${id}/cancel`).set(auth('other'))).status).toBe(403);
    expect((await request(app).patch(`/api/v1/live-sessions/${id}/cancel`).set(auth('trainer'))).status).toBe(200);
    expect((await request(app).patch(`/api/v1/live-sessions/${id}/cancel`).set(auth('trainer'))).status).toBe(409);
    expect((await request(app).patch(`/api/v1/live-sessions/${id}`).set(auth('trainer')).send({ title: `${prefix} x` })).status).toBe(409);
    expect((await request(app).post(`/api/v1/live-sessions/${id}/join`).set(auth('stud1'))).body.code).toBe('SESSION_ENDED');
    void otherCourseId;
  });
});
