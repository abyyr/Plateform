import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';

const dateTime = z.iso.datetime({ offset: true });

export const TrainerEmotionReportsQuerySchema = PaginationQuery.extend({
  courseId: z.string().min(1).optional(),
  dateFrom: dateTime.optional(),
  dateTo: dateTime.optional(),
}).refine(
  (query) =>
    !query.dateFrom ||
    !query.dateTo ||
    new Date(query.dateFrom).getTime() <= new Date(query.dateTo).getTime(),
  { error: 'dateFrom doit preceder dateTo', path: ['dateFrom'] },
);

export type TrainerEmotionReportsQuery = z.infer<typeof TrainerEmotionReportsQuerySchema>;
