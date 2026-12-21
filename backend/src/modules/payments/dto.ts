import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

export const OfflinePaymentSchema = z.object({
  enrollmentId: z.string().min(1),
  proofUrl: z.string().url().max(2048),
  reference: z.string().trim().min(1).max(255),
}).strict();

export const PaymentConfirmSchema = z.object({
  proof: z.string().trim().max(2048).optional(),
  reference: z.string().trim().min(1).max(255).optional(),
}).strict();

export const RefundSchema = z.object({
  reason: z.string().trim().min(1).max(2000),
}).strict();

export const PaymentsQuerySchema = PaginationQuery.extend({
  type: z.enum(['online', 'offline', 'refund']).optional(),
  status: z.enum(['pending', 'succeeded', 'failed', 'refunded', 'processed']).optional(),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
});
