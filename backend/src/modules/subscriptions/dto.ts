import { z } from 'zod';

export const SubscriptionCreateSchema = z.object({
  plan: z.enum(['monthly', 'yearly']),
  currency: z.enum(['EUR', 'USD']).optional(),
}).strict();
