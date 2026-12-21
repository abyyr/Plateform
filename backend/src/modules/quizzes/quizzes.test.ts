import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../common/prisma.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { notFound } from '../../common/middleware/notFound.js';
import { createAuthRouter } from '../auth/auth.routes.js';
import { createQuizzesRouter } from './quizzes.routes.js';

function testApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1', createQuizzesRouter());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('quizzes e2e', () => {
  const app = testApp();
  let trainerToken = '';
  let studentToken = '';
  let trainerId = '';
  let studentId = '';
  let categoryId = '';
  let courseId = '';
  let autoQuizId = '';
  let manualQuizId = '';
  let autoQuestionId = '';

  beforeAll(async () => {
    const trainer = await prisma.user.findUniqueOrThrow({ where: { email: 'trainer@designlms.local' } });
    const student = await prisma.user.findUniqueOrThrow({ where: { email: 'student@designlms.local' } });
    trainerId = trainer.id;
    studentId = student.id;

    await prisma.submission.deleteMany({ where: { quiz: { course: { title: { startsWith: 'Quiz E2E' } } } } });
    await prisma.quizAttempt.deleteMany({ where: { quiz: { course: { title: { startsWith: 'Quiz E2E' } } } } });
    await prisma.question.deleteMany({ where: { quiz: { course: { title: { startsWith: 'Quiz E2E' } } } } });
    await prisma.quiz.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.enrollment.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.lessonProgress.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.progress.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.chapter.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.course.deleteMany({ where: { title: { startsWith: 'Quiz E2E' } } });
    await prisma.category.deleteMany({ where: { slug: 'quiz-e2e' } });
  });

  afterAll(async () => {
    await prisma.submission.deleteMany({ where: { quiz: { course: { title: { startsWith: 'Quiz E2E' } } } } });
    await prisma.quizAttempt.deleteMany({ where: { quiz: { course: { title: { startsWith: 'Quiz E2E' } } } } });
    await prisma.question.deleteMany({ where: { quiz: { course: { title: { startsWith: 'Quiz E2E' } } } } });
    await prisma.quiz.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.enrollment.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.progress.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.lessonProgress.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.chapter.deleteMany({ where: { course: { title: { startsWith: 'Quiz E2E' } } } });
    await prisma.course.deleteMany({ where: { title: { startsWith: 'Quiz E2E' } } });
    await prisma.category.deleteMany({ where: { slug: 'quiz-e2e' } });
  });

  it('prepare les acteurs, cours et inscriptions', async () => {
    const trainerLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'trainer@designlms.local',
      password: 'DevTrainer123!',
    });
    const studentLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'student@designlms.local',
      password: 'DevStudent123!',
    });
    trainerToken = trainerLogin.body.accessToken;
    studentToken = studentLogin.body.accessToken;

    const category = await prisma.category.create({
      data: { name: 'Quiz E2E', slug: 'quiz-e2e', active: true },
    });
    categoryId = category.id;
    const course = await prisma.course.create({
      data: {
        title: 'Quiz E2E Course',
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

  it('create les quiz automatique et manuel', async () => {
    const auto = await request(app)
      .post('/api/v1/quizzes')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        courseId,
        title: 'Quiz E2E Auto',
        type: 'qcm',
        durationMinutes: 30,
        attemptLimit: 1,
        status: 'published',
        questions: [{
          text: '2 + 2 ?',
          type: 'single_choice',
          options: ['3', '4'],
          correctOptionIndex: 1,
          explanation: 'Deux plus deux egal quatre',
        }],
      });
    expect(auto.status).toBe(201);
    autoQuizId = auto.body.id;
    autoQuestionId = auto.body.questions[0].id;

    const manual = await request(app)
      .post('/api/v1/quizzes')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        courseId,
        title: 'Quiz E2E Manual',
        type: 'assignment',
        durationMinutes: 30,
        status: 'published',
        questions: [{
          text: 'Expliquez votre raisonnement',
          type: 'free_text',
        }],
      });
    expect(manual.status).toBe(201);
    manualQuizId = manual.body.id;
  });

  it('ne fuit jamais les bonnes reponses avant soumission', async () => {
    const response = await request(app)
      .get(`/api/v1/quizzes/${autoQuizId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(response.status).toBe(200);
    expect(response.body.questions[0].correctOptionIndex).toBeUndefined();
    expect(response.body.questions[0].correctAnswer).toBeUndefined();
    expect(response.body.questions[0].explanation).toBeUndefined();
  });

  it('corrige automatiquement une question', async () => {
    const attempt = await request(app)
      .post(`/api/v1/quizzes/${autoQuizId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(attempt.status).toBe(201);

    await request(app)
      .patch(`/api/v1/quiz-attempts/${attempt.body.id}/answer`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ questionId: autoQuestionId, answer: 1 });

    const submitted = await request(app)
      .post(`/api/v1/quiz-attempts/${attempt.body.id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe('corrected');
    expect(Number(submitted.body.percentage)).toBe(100);
  });

  it('respecte la limite de tentatives', async () => {
    const response = await request(app)
      .post(`/api/v1/quizzes/${autoQuizId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(response.status).toBe(409);
  });

  it('cree une soumission manuelle puis la corrige', async () => {
    const attempt = await request(app)
      .post(`/api/v1/quizzes/${manualQuizId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(attempt.status).toBe(201);

    const question = await prisma.question.findFirstOrThrow({
      where: { quizId: manualQuizId },
    });
    await request(app)
      .patch(`/api/v1/quiz-attempts/${attempt.body.id}/answer`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ questionId: question.id, answer: 'Ma justification' });

    const submitted = await request(app)
      .post(`/api/v1/quiz-attempts/${attempt.body.id}/submit`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe('submitted');

    const submission = await prisma.submission.findUniqueOrThrow({
      where: { attemptId: attempt.body.id },
    });
    const corrected = await request(app)
      .post(`/api/v1/submissions/${submission.id}/correct`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ score: 85, feedback: 'Bonne justification' });
    expect(corrected.status).toBe(200);
    expect(corrected.body.status).toBe('corrected');
    expect(Number(corrected.body.percentage)).toBe(85);
  });

  it('statistiques quiz et tentatives', async () => {
    const stats = await request(app)
      .get('/api/v1/quizzes')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(stats.status).toBe(200);
  });
});
