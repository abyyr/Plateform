import express from 'express';
import request from 'supertest';
import argon2 from 'argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../common/prisma.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { notFound } from '../../common/middleware/notFound.js';
import { createUsersRouter } from './users.routes.js';
import { createAuthRouter } from '../auth/auth.routes.js';

const studentEmail = 'users-e2e-student@designlms.local';
const otherEmail = 'users-e2e-other@designlms.local';
const createdEmail = 'users-e2e-created@designlms.local';
const password = 'UsersE2e123!';

function testApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/users', createUsersRouter());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('users permissions e2e', () => {
  const app = testApp();
  let adminToken = '';
  let studentToken = '';
  let studentId = '';
  let otherId = '';

  beforeAll(async () => {
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { in: [studentEmail, otherEmail, createdEmail] } } },
    });
    await prisma.studentProfile.deleteMany({
      where: { user: { email: { in: [studentEmail, otherEmail, createdEmail] } } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [studentEmail, otherEmail, createdEmail] } },
    });

    const student = await prisma.user.create({
      data: {
        name: 'Users E2E Student',
        firstName: 'Users',
        lastName: 'Student',
        email: studentEmail,
        passwordHash: await argon2.hash(password),
        role: 'student',
        status: 'active',
        studentProfile: {
          create: { initials: 'US', skills: [] },
        },
      },
    });
    const other = await prisma.user.create({
      data: {
        name: 'Users E2E Other',
        firstName: 'Users',
        lastName: 'Other',
        email: otherEmail,
        passwordHash: await argon2.hash(password),
        role: 'student',
        status: 'active',
        studentProfile: {
          create: { initials: 'UO', skills: [] },
        },
      },
    });
    studentId = student.id;
    otherId = other.id;

    const admin = await prisma.user.findUnique({
      where: { email: 'admin@designlms.local' },
    });
    if (!admin) {
      throw new Error('Seed admin manquant');
    }
  });

  afterAll(async () => {
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { in: [studentEmail, otherEmail, createdEmail] } } },
    });
    await prisma.studentProfile.deleteMany({
      where: { user: { email: { in: [studentEmail, otherEmail, createdEmail] } } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [studentEmail, otherEmail, createdEmail] } },
    });
  });

  it('obtient les tokens admin et student', async () => {
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@designlms.local', password: 'DevAdmin123!' });
    adminToken = adminLogin.body.accessToken;

    const studentLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: studentEmail, password });
    studentToken = studentLogin.body.accessToken;

    const admin = await prisma.user.findUnique({
      where: { email: 'admin@designlms.local' },
    });
    expect(admin).not.toBeNull();
    expect(studentToken).toBeTypeOf('string');
  });

  it('retourne 401 sans token', async () => {
    const response = await request(app).get('/api/v1/users');
    expect(response.status).toBe(401);
  });

  it('interdit la liste aux utilisateurs non admin', async () => {
    const response = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(response.status).toBe(403);
  });

  it('autorise le proprietaire mais interdit un autre utilisateur', async () => {
    const owner = await request(app)
      .get(`/api/v1/users/${studentId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(owner.status).toBe(200);

    const other = await request(app)
      .get(`/api/v1/users/${otherId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(other.status).toBe(403);
  });

  it('le proprietaire peut modifier sa liste blanche', async () => {
    const response = await request(app)
      .patch(`/api/v1/users/${studentId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ firstName: 'Etudiant', location: 'Tunis', skills: ['Angular'] });
    expect(response.status).toBe(200);
    expect(response.body.firstName).toBe('Etudiant');
  });

  it('le proprietaire ne peut pas modifier role ou status', async () => {
    const response = await request(app)
      .patch(`/api/v1/users/${studentId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ role: 'admin' });
    expect(response.status).toBe(422);
  });

  it('admin peut lister et creer un utilisateur sans passwordHash', async () => {
    const list = await request(app)
      .get('/api/v1/users?page=1&pageSize=20')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    expect(list.body.items).toBeInstanceOf(Array);

    const created = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'Users',
        lastName: 'Created',
        email: createdEmail,
        role: 'student',
        temporaryPassword: 'CreatedUser123!',
        emailWelcome: false,
      });
    expect(created.status).toBe(201);
    expect(created.body.email).toBe(createdEmail);
    expect(created.body.passwordHash).toBeUndefined();
  });

  it("desactive un utilisateur et revoque son acces", async () => {
    const response = await request(app)
      .post(`/api/v1/users/${studentId}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(response.status).toBe(204);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: studentEmail, password });
    expect(login.status).toBe(403);
  });

  it('un admin ne peut pas se desactiver lui-meme', async () => {
    const admin = await prisma.user.findUnique({
      where: { email: 'admin@designlms.local' },
    });
    const response = await request(app)
      .post(`/api/v1/users/${admin!.id}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(response.status).toBe(409);
  });

  it('change le mot de passe du proprietaire', async () => {
    await prisma.user.update({
      where: { id: studentId },
      data: { status: 'active' },
    });
    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: studentEmail, password });
    expect(newLogin.status).toBe(200);

    const response = await request(app)
      .patch('/api/v1/users/me/password')
      .set('Authorization', `Bearer ${newLogin.body.accessToken}`)
      .send({ oldPassword: password, newPassword: 'UsersE2e456!' });
    expect(response.status).toBe(204);
  });
});
