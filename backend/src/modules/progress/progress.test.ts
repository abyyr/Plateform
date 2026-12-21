import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../common/prisma.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { notFound } from '../../common/middleware/notFound.js';
import { createAuthRouter } from '../auth/auth.routes.js';
import { createEnrollmentsRouter } from '../enrollments/enrollments.routes.js';
import { createPaymentsRouter } from '../payments/payments.routes.js';
import { createCoursesRouter } from '../courses/courses.routes.js';
import { createProgressRouter } from './progress.routes.js';

function testApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/enrollments', createEnrollmentsRouter());
  app.use('/api/v1/payments', createPaymentsRouter());
  app.use('/api/v1/courses', createCoursesRouter());
  app.use('/api/v1', createProgressRouter());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('flux complet inscription paiement progression', () => {
  const app = testApp();
  let adminToken = '';
  let studentToken = '';
  let studentId = '';
  let trainerId = '';
  let categoryId = '';
  let courseId = '';
  let lessonId = '';
  let enrollmentId = '';
  let paymentId = '';

  beforeAll(async () => {
    const student = await prisma.user.findUniqueOrThrow({
      where: { email: 'student@designlms.local' },
    });
    const trainer = await prisma.user.findUniqueOrThrow({
      where: { email: 'trainer@designlms.local' },
    });
    studentId = student.id;
    trainerId = trainer.id;
  });

  afterAll(async () => {
    await prisma.lessonProgress.deleteMany({ where: { courseId } });
    await prisma.progress.deleteMany({ where: { courseId } });
    await prisma.transaction.deleteMany({ where: { courseId } });
    await prisma.enrollment.deleteMany({ where: { courseId } });
    await prisma.lesson.deleteMany({ where: { courseId } });
    await prisma.chapter.deleteMany({ where: { courseId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
  });

  it('authentifie les acteurs et prepare le cours publie', async () => {
    const admin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@designlms.local',
      password: 'DevAdmin123!',
    });
    const student = await request(app).post('/api/v1/auth/login').send({
      email: 'student@designlms.local',
      password: 'DevStudent123!',
    });
    adminToken = admin.body.accessToken;
    studentToken = student.body.accessToken;
    expect(admin.status).toBe(200);
    expect(student.status).toBe(200);

    const category = await prisma.category.create({
      data: { name: 'Flux E2E', slug: 'flux-e2e', active: true },
    });
    categoryId = category.id;
    const course = await prisma.course.create({
      data: {
        title: 'Cours Flux E2E',
        categoryId,
        language: 'Français',
        level: 'all',
        price: '49.99',
        trainerId,
        status: 'published',
      },
    });
    courseId = course.id;
    const chapter = await prisma.chapter.create({
      data: {
        courseId,
        title: 'Chapitre complet',
        sortOrder: 0,
        contentType: 'video',
      },
    });
    const lesson = await prisma.lesson.create({
      data: {
        courseId,
        chapterId: chapter.id,
        title: 'Lecon complete',
        sortOrder: 0,
        contentType: 'video',
        isFreePreview: false,
      },
    });
    lessonId = lesson.id;
  });

  it('interdit les chapitres avant inscription', async () => {
    const response = await request(app)
      .get(`/api/v1/courses/${courseId}/chapters`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(response.status).toBe(403);
  });

  it('inscrit l etudiant et cree un paiement hors ligne pending', async () => {
    const enrollment = await request(app)
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId, type: 'offline' });
    expect(enrollment.status).toBe(201);
    enrollmentId = enrollment.body.id;
    expect(enrollment.body.status).toBe('pending');

    const payment = await request(app)
      .post('/api/v1/payments/offline')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        enrollmentId,
        proofUrl: 'https://example.com/proof.jpg',
        reference: 'VIR-E2E-001',
      });
    expect(payment.status).toBe(201);
    paymentId = payment.body.id;
    expect(payment.body.status).toBe('pending');
  });

  it('la validation admin active l inscription et est idempotente', async () => {
    const confirmed = await request(app)
      .post(`/api/v1/payments/${paymentId}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ proof: 'https://example.com/confirmed.jpg', reference: 'ADMIN-E2E-001' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.status).toBe('succeeded');

    const duplicate = await request(app)
      .post(`/api/v1/payments/${paymentId}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reference: 'ADMIN-E2E-001' });
    expect(duplicate.status).toBe(409);

    const enrollment = await prisma.enrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
    });
    expect(enrollment.status).toBe('active');
  });

  it('autorise les chapitres apres paiement confirme', async () => {
    const response = await request(app)
      .get(`/api/v1/courses/${courseId}/chapters`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(response.status).toBe(200);
  });

  it('complete la lecon et passe l inscription completed a 100%', async () => {
    const complete = await request(app)
      .post(`/api/v1/lessons/${lessonId}/complete`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ timeSpentMinutes: 25 });
    expect(complete.status).toBe(200);
    expect(complete.body.percentage).toBe(100);
    expect(complete.body.completedLessons).toBe(1);

    const enrollment = await prisma.enrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
    });
    expect(enrollment.status).toBe('completed');
  });

  it('consultation progression eleve', async () => {
    const me = await request(app)
      .get('/api/v1/progress/me')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(me.status).toBe(200);
    expect(me.body[0].percentage).toBe(100);
  });
});
