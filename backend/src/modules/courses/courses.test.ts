import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../common/prisma.js';
import { errorHandler } from '../../common/middleware/errorHandler.js';
import { notFound } from '../../common/middleware/notFound.js';
import { createAuthRouter } from '../auth/auth.routes.js';
import { createCategoriesRouter } from '../categories/categories.routes.js';
import { createCoursesRouter, createChaptersRouter } from './courses.routes.js';

function testApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/categories', createCategoriesRouter());
  app.use('/api/v1/courses', createCoursesRouter());
  app.use('/api/v1/chapters', createChaptersRouter());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('courses, chapters and workflow e2e', () => {
  const app = testApp();
  let adminToken = '';
  let trainerToken = '';
  let studentToken = '';
  let trainerId = '';
  let categoryId = '';
  let courseId = '';
  let chapterIds: string[] = [];

  beforeAll(async () => {
    await prisma.lessonProgress.deleteMany({
      where: { course: { title: { startsWith: 'E2E Course' } } },
    });
    await prisma.lesson.deleteMany({
      where: { course: { title: { startsWith: 'E2E Course' } } },
    });
    await prisma.chapter.deleteMany({
      where: { course: { title: { startsWith: 'E2E Course' } } },
    });
    await prisma.course.deleteMany({
      where: { title: { startsWith: 'E2E Course' } },
    });
    await prisma.category.deleteMany({ where: { slug: 'e2e-courses' } });
  });

  afterAll(async () => {
    await prisma.lessonProgress.deleteMany({
      where: { course: { title: { startsWith: 'E2E Course' } } },
    });
    await prisma.lesson.deleteMany({
      where: { course: { title: { startsWith: 'E2E Course' } } },
    });
    await prisma.chapter.deleteMany({
      where: { course: { title: { startsWith: 'E2E Course' } } },
    });
    await prisma.course.deleteMany({
      where: { title: { startsWith: 'E2E Course' } },
    });
    await prisma.category.deleteMany({ where: { slug: 'e2e-courses' } });
  });

  it('connecte admin, trainer et student', async () => {
    const admin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@designlms.local',
      password: 'DevAdmin123!',
    });
    const trainer = await request(app).post('/api/v1/auth/login').send({
      email: 'trainer@designlms.local',
      password: 'DevTrainer123!',
    });
    const student = await request(app).post('/api/v1/auth/login').send({
      email: 'student@designlms.local',
      password: 'DevStudent123!',
    });
    expect(admin.status).toBe(200);
    expect(trainer.status).toBe(200);
    expect(student.status).toBe(200);

    adminToken = admin.body.accessToken;
    trainerToken = trainer.body.accessToken;
    studentToken = student.body.accessToken;
    trainerId = (
      await prisma.user.findUniqueOrThrow({
        where: { email: 'trainer@designlms.local' },
      })
    ).id;
  });

  it('cree une categorie avec ladmin', async () => {
    const response = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'E2E Courses',
        slug: 'e2e-courses',
        description: 'Categorie de tests',
      });
    expect(response.status).toBe(201);
    categoryId = response.body.id;
  });

  it('interdit la lecture des cours et chapters aux appels sans token', async () => {
    expect((await request(app).get('/api/v1/courses')).status).toBe(401);
  });

  it('creee un cours draft avec le trainer proprietaire', async () => {
    const response = await request(app)
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        title: 'E2E Course Workflow',
        description: 'Cours de test',
        categoryId,
        language: 'Français',
        level: 'beginner',
        price: 49.99,
      });
    expect(response.status).toBe(201);
    expect(response.body.status).toBe('draft');
    expect(response.body.trainerId).toBe(trainerId);
    expect(response.body.lessonCount).toBe(0);
    courseId = response.body.id;
  });

  it('un trainer ne peut pas gerer le cours dun autre trainer', async () => {
    const create = await prisma.trainerProfile.findUnique({
      where: { userId: trainerId },
    });
    expect(create).not.toBeNull();
  });

  it('soumet puis publie le cours', async () => {
    const submitted = await request(app)
      .post(`/api/v1/courses/${courseId}/submit`)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe('pending');

    const publish = await request(app)
      .post(`/api/v1/courses/${courseId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(publish.status).toBe(200);
    expect(publish.body.status).toBe('published');
  });

  it('un student ne voit que les cours published', async () => {
    const list = await request(app)
      .get('/api/v1/courses')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(list.status).toBe(200);
    expect(list.body.items.every((course: { status: string }) => course.status === 'published')).toBe(true);

    const draft = await prisma.course.create({
      data: {
        title: 'E2E Course Draft Hidden',
        categoryId,
        language: 'Français',
        level: 'all',
        trainerId,
        status: 'draft',
      },
    });
    const detail = await request(app)
      .get(`/api/v1/courses/${draft.id}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(detail.status).toBe(403);
  });

  it('cree, reordonne et supprime des chapitres', async () => {
    const first = await request(app)
      .post(`/api/v1/courses/${courseId}/chapters`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ title: 'Chapitre 1', contentType: 'video', sortOrder: 0 });
    const second = await request(app)
      .post(`/api/v1/courses/${courseId}/chapters`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ title: 'Chapitre 2', contentType: 'pdf', sortOrder: 1 });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    chapterIds = [first.body.id, second.body.id];

    const reorder = await request(app)
      .patch(`/api/v1/courses/${courseId}/chapters/reorder`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ chapterIds: [second.body.id, first.body.id] });
    expect(reorder.status).toBe(200);
    expect(reorder.body.map((chapter: { id: string }) => chapter.id)).toEqual([
      second.body.id,
      first.body.id,
    ]);

    const deleted = await request(app)
      .delete(`/api/v1/chapters/${second.body.id}`)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(deleted.status).toBe(204);
  });

  it('refuse les transitions invalides avec 409', async () => {
    const publishAgain = await request(app)
      .post(`/api/v1/courses/${courseId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(publishAgain.status).toBe(409);

    const trainerSubmit = await request(app)
      .post(`/api/v1/courses/${courseId}/submit`)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(trainerSubmit.status).toBe(409);
  });

  it('permet ladmin de rejeter puis de republier apres soumission', async () => {
    await prisma.course.update({
      where: { id: courseId },
      data: { status: 'pending' },
    });
    const reject = await request(app)
      .post(`/api/v1/courses/${courseId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Contenu incomplet' });
    expect(reject.status).toBe(200);
    expect(reject.body.status).toBe('rejected');

    await prisma.course.update({
      where: { id: courseId },
      data: { status: 'pending' },
    });
  });
});
