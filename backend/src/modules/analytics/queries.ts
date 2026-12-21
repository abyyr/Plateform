import { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import type { PeriodWindow } from './period.js';

interface RevenueSummaryRow {
  revenue: number | string | bigint;
  salesCount: number | bigint;
}

interface RevenueSeriesRow {
  period: string;
  amount: number | string;
}

interface CourseRevenueRow {
  courseId: string;
  title: string;
  revenue: number | string;
}

interface ActivitySeriesRow {
  date: string;
  activityCount: number | bigint;
}

export async function revenueSummary(
  window: PeriodWindow,
  trainerId?: string,
): Promise<{ revenue: number; salesCount: number }> {
  const paidScope = trainerId
    ? Prisma.sql`AND t.courseId IN (SELECT c.id FROM Course c WHERE c.trainerId = ${trainerId})`
    : Prisma.empty;
  const refundScope = trainerId
    ? Prisma.sql`AND rt.courseId IN (SELECT c.id FROM Course c WHERE c.trainerId = ${trainerId})`
    : Prisma.empty;
  const [row] = await prisma.$queryRaw<RevenueSummaryRow[]>`
    SELECT
      COALESCE(
        (SELECT SUM(t.amount)
         FROM Transaction t
         WHERE t.createdAt >= ${window.start}
           AND t.createdAt < ${window.end}
           AND t.status IN ('succeeded', 'processed')
           AND t.currency = 'EUR'
           ${paidScope}),
        0
      ) - COALESCE(
        (SELECT SUM(r.amount)
         FROM Refund r
         INNER JOIN Transaction rt ON rt.id = r.paymentId
         WHERE r.processedAt >= ${window.start}
           AND r.processedAt < ${window.end}
           AND r.currency = 'EUR'
           ${refundScope}),
        0
      ) AS revenue,
      (SELECT COUNT(*)
       FROM Transaction t
       WHERE t.createdAt >= ${window.start}
         AND t.createdAt < ${window.end}
         AND t.status IN ('succeeded', 'processed')
         AND t.currency = 'EUR'
         ${paidScope}) AS salesCount
  `;
  return {
    revenue: Number(row?.revenue ?? 0),
    salesCount: Number(row?.salesCount ?? 0),
  };
}

export async function revenueSeries(
  window: PeriodWindow,
  trainerId?: string,
): Promise<Array<{ period: string; amount: number }>> {
  const paidScope = trainerId
    ? Prisma.sql`AND t.courseId IN (SELECT c.id FROM Course c WHERE c.trainerId = ${trainerId})`
    : Prisma.empty;
  const refundScope = trainerId
    ? Prisma.sql`AND rt.courseId IN (SELECT c.id FROM Course c WHERE c.trainerId = ${trainerId})`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<RevenueSeriesRow[]>`
    SELECT revenue_events.period, SUM(revenue_events.amount) AS amount
    FROM (
      SELECT DATE_FORMAT(t.createdAt, ${window.dateFormat}) AS period, t.amount AS amount
      FROM Transaction t
      WHERE t.createdAt >= ${window.start}
        AND t.createdAt < ${window.end}
        AND t.status IN ('succeeded', 'processed')
        AND t.currency = 'EUR'
        ${paidScope}
      UNION ALL
      SELECT DATE_FORMAT(r.processedAt, ${window.dateFormat}) AS period, -r.amount AS amount
      FROM Refund r
      INNER JOIN Transaction rt ON rt.id = r.paymentId
      WHERE r.processedAt >= ${window.start}
        AND r.processedAt < ${window.end}
        AND r.currency = 'EUR'
        ${refundScope}
    ) AS revenue_events
    GROUP BY revenue_events.period
    ORDER BY revenue_events.period ASC
  `;
  return rows.map((row) => ({ period: row.period, amount: Number(row.amount) }));
}

export async function revenueByCourse(
  window: PeriodWindow,
  trainerId?: string,
  limit = 10,
): Promise<Array<{ courseId: string; title: string; revenue: number }>> {
  const courseScope = trainerId ? Prisma.sql`AND c.trainerId = ${trainerId}` : Prisma.empty;
  const rows = await prisma.$queryRaw<CourseRevenueRow[]>`
    SELECT c.id AS courseId, c.title, SUM(course_events.amount) AS revenue
    FROM (
      SELECT t.courseId, t.amount AS amount
      FROM Transaction t
      WHERE t.createdAt >= ${window.start}
        AND t.createdAt < ${window.end}
        AND t.status IN ('succeeded', 'processed')
        AND t.currency = 'EUR'
        ${trainerId ? Prisma.sql`AND t.courseId IN (SELECT id FROM Course WHERE trainerId = ${trainerId})` : Prisma.empty}
      UNION ALL
      SELECT rt.courseId, -r.amount AS amount
      FROM Refund r
      INNER JOIN Transaction rt ON rt.id = r.paymentId
      WHERE r.processedAt >= ${window.start}
        AND r.processedAt < ${window.end}
        AND r.currency = 'EUR'
        ${trainerId ? Prisma.sql`AND rt.courseId IN (SELECT id FROM Course WHERE trainerId = ${trainerId})` : Prisma.empty}
    ) AS course_events
    INNER JOIN Course c ON c.id = course_events.courseId
    WHERE 1 = 1 ${courseScope}
    GROUP BY c.id, c.title
    ORDER BY revenue DESC
    LIMIT ${limit}
  `;
  return rows.map((row) => ({
    courseId: row.courseId,
    title: row.title,
    revenue: Number(row.revenue),
  }));
}

export async function userRegistrationSeries(
  window: PeriodWindow,
): Promise<Array<{ period: string; count: number }>> {
  const rows = await prisma.$queryRaw<Array<{ period: string; count: number | bigint }>>`
    SELECT DATE_FORMAT(u.createdAt, ${window.dateFormat}) AS period, COUNT(*) AS count
    FROM User u
    WHERE u.createdAt >= ${window.start}
      AND u.createdAt < ${window.end}
    GROUP BY period
    ORDER BY period ASC
  `;
  return rows.map((row) => ({ period: row.period, count: Number(row.count) }));
}

export async function studentActivitySeries(
  studentId: string,
  start: Date,
  end: Date,
): Promise<Array<{ date: string; activityCount: number }>> {
  const rows = await prisma.$queryRaw<ActivitySeriesRow[]>`
    SELECT activity.date, COUNT(*) AS activityCount
    FROM (
      SELECT DATE_FORMAT(lp.completedAt, '%Y-%m-%d') AS date
      FROM LessonProgress lp
      WHERE lp.studentId = ${studentId}
        AND lp.status = 'completed'
        AND lp.completedAt >= ${start}
        AND lp.completedAt < ${end}
      UNION ALL
      SELECT DATE_FORMAT(qa.submittedAt, '%Y-%m-%d') AS date
      FROM QuizAttempt qa
      WHERE qa.studentId = ${studentId}
        AND qa.status IN ('submitted', 'corrected')
        AND qa.submittedAt >= ${start}
        AND qa.submittedAt < ${end}
      UNION ALL
      SELECT DATE_FORMAT(sb.awardedAt, '%Y-%m-%d') AS date
      FROM StudentBadge sb
      WHERE sb.studentId = ${studentId}
        AND sb.awardedAt >= ${start}
        AND sb.awardedAt < ${end}
    ) AS activity
    GROUP BY activity.date
    ORDER BY activity.date ASC
  `;
  return rows.map((row) => ({ date: row.date, activityCount: Number(row.activityCount) }));
}

export async function trainerActivitySeries(
  trainerId: string,
  window: PeriodWindow,
): Promise<Array<{ date: string; activityCount: number }>> {
  const rows = await prisma.$queryRaw<ActivitySeriesRow[]>`
    SELECT activity.date, COUNT(*) AS activityCount
    FROM (
      SELECT DATE_FORMAT(lp.completedAt, '%Y-%m-%d') AS date
      FROM LessonProgress lp
      INNER JOIN Course c ON c.id = lp.courseId
      WHERE c.trainerId = ${trainerId}
        AND lp.status = 'completed'
        AND lp.completedAt >= ${window.start}
        AND lp.completedAt < ${window.end}
      UNION ALL
      SELECT DATE_FORMAT(qa.submittedAt, '%Y-%m-%d') AS date
      FROM QuizAttempt qa
      INNER JOIN Quiz q ON q.id = qa.quizId
      INNER JOIN Course c ON c.id = q.courseId
      WHERE c.trainerId = ${trainerId}
        AND qa.status IN ('submitted', 'corrected')
        AND qa.submittedAt >= ${window.start}
        AND qa.submittedAt < ${window.end}
    ) AS activity
    GROUP BY activity.date
    ORDER BY activity.date ASC
  `;
  return rows.map((row) => ({ date: row.date, activityCount: Number(row.activityCount) }));
}
