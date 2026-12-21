import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Visioconférence (LiveKit). Facultatif : sans ces variables, start/join renvoient 503 VIDEO_PROVIDER_NOT_CONFIGURED.
  LIVEKIT_URL: z.string().min(1).optional(),
  LIVEKIT_API_KEY: z.string().min(1).optional(),
  LIVEKIT_API_SECRET: z.string().min(1).optional(),
  EMOTION_AGENT_DIR: z.string().optional(),
  EMOTION_AGENT_PYTHON: z.string().optional(),
  EMOTION_WEBHOOK_SECRET: z.string().min(32).optional(),
  EMOTION_REPORTS_DIR: z.string().default('./emotion-reports'),
  EMOTION_REPORT_RETENTION_DAYS: z.coerce.number().int().min(1).default(90),
  PUBLIC_BACKEND_URL: z.string().url().default('http://localhost:3000'),
  
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Configuration environment invalide: ${parsed.error.message}`);
}

export const env = parsed.data;
