import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { Conflict } from '../errors/AppError.js';
import { asyncHandler } from './asyncHandler.js';
import { errorHandler } from './errorHandler.js';
import { notFound } from './notFound.js';
import { validate } from './validate.js';

function createTestApp() {
  const app = express();
  app.use(express.json());

  app.post(
    '/validate',
    validate(
      z.object({
        email: z.string().email(),
        age: z.number().int().positive(),
      }),
    ),
    (_req, res) => res.json({ ok: true }),
  );
  app.get(
    '/app-error',
    asyncHandler(async () => {
      throw new Conflict('Doublon');
    }),
  );
  app.get(
    '/prisma-error',
    asyncHandler(async () => {
      throw { code: 'P2025' };
    }),
  );
  app.get(
    '/unknown',
    asyncHandler(async () => {
      throw new Error('Erreur technique');
    }),
  );
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('middleware d erreurs', () => {
  const app = createTestApp();

  it('retourne les erreurs Zod sous forme 422 avec details par champ', async () => {
    const response = await request(app).post('/validate').send({ email: 'bad', age: 0 });

    expect(response.status).toBe(422);
    expect(response.body.status).toBe(422);
    expect(response.body.code).toBe('UNPROCESSABLE_ENTITY');
    expect(response.body.details.email).toBeDefined();
    expect(response.body.details.age).toBeDefined();
  });

  it('retourne une AppError au format ApiError', async () => {
    const response = await request(app).get('/app-error');

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      status: 409,
      code: 'CONFLICT',
      message: 'Doublon',
    });
  });

  it('mappe les erreurs Prisma connues', async () => {
    const response = await request(app).get('/prisma-error');

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('retourne les routes inconnues en 404', async () => {
    const response = await request(app).get('/introuvable');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Route introuvable: GET /introuvable',
    });
  });

  it('masque les details et ne retourne aucune stack pour une erreur inconnue', async () => {
    const response = await request(app).get('/unknown');

    expect(response.status).toBe(500);
    expect(response.body.status).toBe(500);
    expect(response.body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });
});
