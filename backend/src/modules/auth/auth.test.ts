import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import argon2 from 'argon2';
import { prisma } from '../../common/prisma.js';
import { authenticate } from '../../common/middleware/authenticate.js';
import { authorize } from '../../common/middleware/authorize.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { notFound } from '../../common/middleware/notFound.js';
import { Role } from '../../common/types.js';
import { createAuthRouter } from './auth.routes.js';

const email = 'auth-test@designlms.local';
const password = 'AuthTest123!';

function testApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter());
  app.get(
    '/api/v1/admin-only',
    authenticate,
    authorize(Role.Admin),
    (_req, res) => res.json({ ok: true }),
  );
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('auth module', () => {
  const app = testApp();

  beforeAll(async () => {
    await prisma.refreshToken.deleteMany({
      where: { user: { email } },
    });
    await prisma.passwordResetToken.deleteMany({
      where: { user: { email } },
    });
    await prisma.studentProfile.deleteMany({
      where: { user: { email } },
    });
    await prisma.user.deleteMany({ where: { email } });
  });

  afterAll(async () => {
    await prisma.refreshToken.deleteMany({
      where: { user: { email } },
    });
    await prisma.passwordResetToken.deleteMany({
      where: { user: { email } },
    });
    await prisma.studentProfile.deleteMany({
      where: { user: { email } },
    });
    await prisma.user.deleteMany({ where: { email } });
  });

  it('login OK', async () => {
    await prisma.user.create({
      data: {
        name: 'Auth Test',
        firstName: 'Auth',
        lastName: 'Test',
        email,
        passwordHash: await argon2.hash(password),
        role: 'student',
        status: 'active',
        studentProfile: {
          create: { initials: 'AT', skills: [] },
        },
      },
    });

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });

    expect(response.status).toBe(200);
    expect(response.body.accessToken).toBeTypeOf('string');
    expect(response.body.refreshToken).toBeTypeOf('string');
    expect(response.body.user.role).toBe('student');
  });

  it('login KO', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'WrongPassword123!' });

    expect(response.status).toBe(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('rotationne un refresh token', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });

    const refresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });

    expect(refresh.status).toBe(200);
    expect(refresh.body.refreshToken).toBeTypeOf('string');
    expect(refresh.body.refreshToken).not.toBe(login.body.refreshToken);
  });

  it('reutilisation dun refresh revoque et revoque la famille', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });

    const firstRefresh = login.body.refreshToken;
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(rotated.status).toBe(200);

    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(reuse.status).toBe(401);

    const reusedRotation = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotated.body.refreshToken });
    expect(reusedRotation.status).toBe(401);
  });

  it('retourne 401 sans token', async () => {
    const response = await request(app).get('/api/v1/auth/me');
    expect(response.status).toBe(401);
  });

  it('retourne 403 pour un mauvais role', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });

    const response = await request(app)
      .get('/api/v1/admin-only')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(response.status).toBe(403);
  });

  it('refuse la connexion dun compte non actif', async () => {
    await prisma.user.update({
      where: { email },
      data: { status: 'suspended' },
    });

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password });

    expect(response.status).toBe(403);

    await prisma.user.update({
      where: { email },
      data: { status: 'active' },
    });
  });
});
