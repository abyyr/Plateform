import { z } from 'zod';

export const StringArrayJson = z
  .array(z.string().trim().min(1))
  .default([]);
