import argon2 from 'argon2';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../common/prisma.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { notFound } from '../../common/middleware/notFound.js';
import { createAuthRouter } from '../auth/auth.routes.js';
import { createCoursesRouter } from '../courses/courses.routes.js';
import { createReviewsRouter } from './reviews.routes.js';

const otherStudentEmail = 'reviews-e2e-other@designlms.local';
const otherTrainerEmail = 'reviews-e2e-other-trainer@designlms.local';

function testApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/courses', createCoursesRouter());
  app.use('/api/v1/reviews', createReviewsRouter());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('reviews e2e', () => {
  const app = testApp();
  let adminToken = '';
  let trainerToken = '';
  let studentToken = '';
  let otherStudentToken = '';
  let otherTrainerToken = '';
  let trainerId = '';
  let studentId = '';
  let categoryId = '';
  let courseId = '';

  async function cleanTestData() {
    await prisma.review.deleteMany({
      where: { course: { title: { startsWith: 'Review E2E' } } },
    });
    await prisma.enrollment.deleteMany({
      where: { course: { title: { startsWith: 'Review E2E' } } },
    });
    await prisma.course.deleteMany({
      where: { title: { startsWith: 'Review E2E' } },
    });
    await prisma.category.deleteMany({ where: { slug: 'review-e2e' } });
    await prisma.user.deleteMany({ where: { email: otherStudentEmail } });
    await prisma.user.deleteMany({ where: { email: otherTrainerEmail } });
  }

  beforeAll(async () => {
    await cleanTestData();

    const [admin, trainer, student] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({
        email: 'admin@designlms.local',
        password: 'DevAdmin123!',
      }),
      request(app).post('/api/v1/auth/login').send({
        email: 'trainer@designlms.local',
        password: 'DevTrainer123!',
      }),
      request(app).post('/api/v1/auth/login').send({
        email: 'student@designlms.local',
        password: 'DevStudent123!',
      }),
    ]);
    expect(admin.status).toBe(200);
    expect(trainer.status).toBe(200);
    expect(student.status).toBe(200);
    adminToken = admin.body.accessToken;
    trainerToken = trainer.body.accessToken;
    studentToken = student.body.accessToken;

    const [trainerUser, studentUser] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email: 'trainer@designlms.local' } }),
      prisma.user.findUniqueOrThrow({ where: { email: 'student@designlms.local' } }),
    ]);
    trainerId = trainerUser.id;
    studentId = studentUser.id;

    await prisma.user.create({
      data: {
        name: 'Reviews E2E Other',
        firstName: 'Reviews',
        lastName: 'Other',
        email: otherStudentEmail,
        passwordHash: await argon2.hash('ReviewsOther123!'),
        role: 'student',
        studentProfile: {
          create: { initials: 'RO', skills: [] },
        },
      },
    });
    const otherStudent = await request(app).post('/api/v1/auth/login').send({
      email: otherStudentEmail,
      password: 'ReviewsOther123!',
    });
    expect(otherStudent.status).toBe(200);
    otherStudentToken = otherStudent.body.accessToken;

    await prisma.user.create({
      data: {
        name: 'Reviews E2E Other Trainer',
        firstName: 'Reviews',
        lastName: 'Trainer',
        email: otherTrainerEmail,
        passwordHash: await argon2.hash('ReviewsTrainer123!'),
        role: 'trainer',
        trainerProfile: {
          create: {
            title: 'Trainer de test',
            bio: 'Profil de test',
            languages: [],
            expertise: [],
          },
        },
      },
    });
    const otherTrainer = await request(app).post('/api/v1/auth/login').send({
      email: otherTrainerEmail,
      password: 'ReviewsTrainer123!',
    });
    expect(otherTrainer.status).toBe(200);
    otherTrainerToken = otherTrainer.body.accessToken;

    const category = await prisma.category.create({
      data: { name: 'Review E2E', slug: 'review-e2e' },
    });
    categoryId = category.id;
    const course = await prisma.course.create({
      data: {
        title: 'Review E2E Course',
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
  });

  afterAll(async () => {
    await cleanTestData();
  });

  it('valide la note comme un entier de 1 a 5', async () => {
    const invalid = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId, rating: 5.5, comment: 'Avis invalide' });
    expect(invalid.status).toBe(422);
  });

  it('gere inscription, creation, visibilite, signalement et moderation', async () => {
    await prisma.enrollment.delete({
      where: { studentId_courseId: { studentId, courseId } },
    });
    const withoutEnrollment = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId, rating: 4, comment: 'Mon avis' });
    expect(withoutEnrollment.status).toBe(403);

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
    const created = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId, rating: 4, comment: 'Mon avis' });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('pending');

    const duplicate = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId, rating: 5, comment: 'Deuxieme avis' });
    expect(duplicate.status).toBe(409);

    const anonymousPending = await request(app).get(`/api/v1/reviews?courseId=${courseId}`);
    expect(anonymousPending.status).toBe(200);
    expect(anonymousPending.body.items).toHaveLength(0);

    const ownPending = await request(app)
      .get(`/api/v1/reviews?courseId=${courseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(ownPending.body.items).toHaveLength(1);
    expect(ownPending.body.items[0].status).toBe('pending');

    const otherStudentPending = await request(app)
      .get(`/api/v1/reviews?courseId=${courseId}&status=pending`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(otherStudentPending.body.items).toHaveLength(0);

    const approved = await request(app)
      .patch(`/api/v1/reviews/${created.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('approved');

    const courseWithRating = await request(app)
      .get(`/api/v1/courses/${courseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(courseWithRating.body.rating).toBe(4);

    const selfReport = await request(app)
      .post(`/api/v1/reviews/${created.body.id}/report`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reason: 'Mon propre avis' });
    expect(selfReport.status).toBe(409);

    const reported = await request(app)
      .post(`/api/v1/reviews/${created.body.id}/report`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ reason: 'A verifier' });
    expect(reported.status).toBe(200);
    expect(reported.body.status).toBe('reported');

    const courseWithoutApprovedReview = await request(app)
      .get(`/api/v1/courses/${courseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(courseWithoutApprovedReview.body.rating).toBeNull();

    const anonymousReported = await request(app).get(`/api/v1/reviews?courseId=${courseId}`);
    expect(anonymousReported.body.items).toHaveLength(0);
    const ownReported = await request(app)
      .get(`/api/v1/reviews?courseId=${courseId}&status=reported`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(ownReported.body.items).toHaveLength(1);
    const otherReported = await request(app)
      .get(`/api/v1/reviews?courseId=${courseId}&status=reported`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(otherReported.body.items).toHaveLength(0);

    const ignored = await request(app)
      .patch(`/api/v1/reviews/${created.body.id}/ignore-report`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ignored.status).toBe(200);
    expect(ignored.body.status).toBe('approved');
    const restoredRating = await request(app)
      .get(`/api/v1/courses/${courseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(restoredRating.body.rating).toBe(4);

    const studentReply = await request(app)
      .post(`/api/v1/reviews/${created.body.id}/reply`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reply: 'Merci' });
    expect(studentReply.status).toBe(403);

    const otherTrainerReply = await request(app)
      .post(`/api/v1/reviews/${created.body.id}/reply`)
      .set('Authorization', `Bearer ${otherTrainerToken}`)
      .send({ reply: 'Reponse non autorisee' });
    expect(otherTrainerReply.status).toBe(403);

    const trainerReply = await request(app)
      .post(`/api/v1/reviews/${created.body.id}/reply`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ reply: 'Merci pour votre retour' });
    expect(trainerReply.status).toBe(200);
    expect(trainerReply.body.reply).toBe('Merci pour votre retour');

    const rejectedCourse = await prisma.course.create({
      data: {
        title: 'Review E2E Rejected Course',
        categoryId,
        language: 'Français',
        level: 'all',
        trainerId,
        status: 'published',
      },
    });
    await prisma.enrollment.create({
      data: {
        studentId,
        courseId: rejectedCourse.id,
        status: 'active',
        type: 'manual',
        amount: 0,
        currency: 'EUR',
        validatedAt: new Date(),
      },
    });
    const pendingToReject = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        courseId: rejectedCourse.id,
        rating: 2,
        comment: 'Avis a moderer',
      });
    expect(pendingToReject.status).toBe(201);
    const rejected = await request(app)
      .patch(`/api/v1/reviews/${pendingToReject.body.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Non conforme' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.status).toBe('rejected');
  });
});
