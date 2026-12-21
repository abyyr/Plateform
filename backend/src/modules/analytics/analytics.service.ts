import { Prisma, type Role as PrismaRole } from '@prisma/client';
import { Forbidden } from '../../common/errors/AppError.js';
import { paginate } from '../../common/pagination.js';
import { prisma } from '../../common/prisma.js';
import {
  revenueByCourse,
  revenueSeries,
  revenueSummary,
  trainerActivitySeries,
  userRegistrationSeries,
} from './queries.js';
import { dateRange, getPeriodWindow } from './period.js';
import { isStruggling, type StudentCourseStats } from './struggling.js';
import {
  INACTIVITY_DAYS,
  LOW_PROGRESS_PERCENT,
  LOW_QUIZ_AVERAGE_PERCENT,
} from './struggling.constants.js';
import type { AnalyticsPeriod, TrainerStudentsQuery } from './dto.js';

interface Actor {
  id: string;
  role: PrismaRole;
}

type AnalyticsObject = Record<string, unknown>;
type DbNumber = number | bigint | string | null;

interface StudentSummaryRow {
  totalStudents: DbNumber;
  activeStudents: DbNumber;
  studentsInDifficulty: DbNumber;
  certifiedStudents: DbNumber;
  averageCompletionPercent: DbNumber;
  newEnrollments: DbNumber;
  teachingTimeMinutes: DbNumber;
}

interface CountRow {
  count: DbNumber;
}

interface StudentCourseRow {
  studentId: string;
  name: string;
  email: string;
  courseId: string;
  courseTitle: string;
  enrollmentStatus: string;
  enrolledAt: Date;
  progressPercent: DbNumber;
  completedLessons: DbNumber;
  totalLessons: DbNumber;
  lastActivityAt: Date | null;
  quizAveragePercent: DbNumber;
  submittedQuizAttempts: DbNumber;
}

interface CountRow {
  count: DbNumber;
}

const activeEnrollmentSql = Prisma.sql`e.status IN ('active', 'validated')`;
const progressPercentSql = Prisma.sql`
  COALESCE(p.completedLessons * 100 / NULLIF(p.totalLessons, 0), 0)
`;

function strugglingCondition(inactivityCutoff: Date, lowProgressCutoff: Date): Prisma.Sql {
  return Prisma.sql`(
    (
      ${activeEnrollmentSql}
      AND ${progressPercentSql} < 100
      AND COALESCE(p.lastActivityAt, e.requestedAt) <= ${inactivityCutoff}
    )
    OR (
      ${activeEnrollmentSql}
      AND e.requestedAt < ${lowProgressCutoff}
      AND ${progressPercentSql} < ${LOW_PROGRESS_PERCENT}
    )
    OR (
      ${activeEnrollmentSql}
      AND COALESCE(quizStats.submittedQuizAttempts, 0) >= 2
      AND COALESCE(quizStats.quizAveragePercent, 0) < ${LOW_QUIZ_AVERAGE_PERCENT}
    )
  )`;
}

function numeric(value: DbNumber): number {
  return Number(value ?? 0);
}

function trendPercent(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 10000) / 100;
}

export class AnalyticsService {
  async trainerRevenue(actor: Actor, period: AnalyticsPeriod): Promise<AnalyticsObject> {
    this.requireRole(actor, 'trainer');
    const now = new Date();
    const window = getPeriodWindow(period, now);
    const previousWindow = getPeriodWindow(period, new Date(window.start.getTime() - 1));
    const [current, previous, series, courses] = await Promise.all([
      revenueSummary(window, actor.id),
      revenueSummary(previousWindow, actor.id),
      revenueSeries(window, actor.id),
      revenueByCourse(window, actor.id),
    ]);
    return {
      period: { value: period, ...dateRange(window) },
      summary: {
        revenue: current.revenue,
        previousPeriodRevenue: previous.revenue,
        changePercent: trendPercent(current.revenue, previous.revenue),
      },
      series,
      byCourse: courses,
    };
  }

  async trainerStudents(actor: Actor, query: TrainerStudentsQuery): Promise<AnalyticsObject> {
    this.requireRole(actor, 'trainer');
    const now = new Date();
    const window = getPeriodWindow(query.period, now);
    const inactivityCutoff = new Date(now.getTime() - INACTIVITY_DAYS * 24 * 60 * 60 * 1000);
    const lowProgressCutoff = inactivityCutoff;
    const difficulty = strugglingCondition(inactivityCutoff, lowProgressCutoff);
    const from = Prisma.sql`
      FROM Enrollment e
      INNER JOIN Course c ON c.id = e.courseId
      INNER JOIN User u ON u.id = e.studentId
      LEFT JOIN Progress p ON p.studentId = e.studentId AND p.courseId = e.courseId
      LEFT JOIN (
        SELECT
          q.courseId,
          qa.studentId,
          AVG(qa.percentage) AS quizAveragePercent,
          COUNT(*) AS submittedQuizAttempts
        FROM QuizAttempt qa
        INNER JOIN Quiz q ON q.id = qa.quizId
        WHERE qa.status IN ('submitted', 'corrected')
        GROUP BY q.courseId, qa.studentId
      ) AS quizStats ON quizStats.courseId = e.courseId AND quizStats.studentId = e.studentId
      WHERE c.trainerId = ${actor.id}
    `;
    let filters = Prisma.empty;
    if (query.courseId) filters = Prisma.sql`${filters} AND e.courseId = ${query.courseId}`;
    if (query.search) {
      const search = `%${query.search}%`;
      filters = Prisma.sql`${filters} AND (u.name LIKE ${search} OR u.email LIKE ${search} OR c.title LIKE ${search})`;
    }
    if (query.status === 'struggling') {
      filters = Prisma.sql`${filters} AND ${difficulty}`;
    } else if (query.status === 'active') {
      filters = Prisma.sql`${filters} AND ${activeEnrollmentSql} AND NOT ${difficulty}`;
    } else if (query.status === 'completed') {
      filters = Prisma.sql`${filters} AND e.status = 'completed'`;
    }

    const sortColumns = {
      name: 'u.name',
      courseTitle: 'c.title',
      progressPercent: 'progressPercent',
      score: 'quizAveragePercent',
      lastActivityAt: 'p.lastActivityAt',
      requestedAt: 'e.requestedAt',
    } as const;
    const sortColumn = query.sortBy ? sortColumns[query.sortBy] : 'e.requestedAt';
    const sortDirection = query.sortDirection === 'asc' ? 'ASC' : 'DESC';

    const [summaryRows, ratingRows, totalRows, pageRows, enrollmentsByCourse, activityHeatmap] =
      await Promise.all([
        prisma.$queryRaw<StudentSummaryRow[]>`
        SELECT
          COUNT(DISTINCT CASE WHEN ${activeEnrollmentSql} THEN e.studentId END) AS totalStudents,
          COUNT(DISTINCT CASE
            WHEN ${activeEnrollmentSql}
             AND p.lastActivityAt >= ${window.start}
             AND p.lastActivityAt < ${window.end}
            THEN e.studentId END) AS activeStudents,
          COUNT(DISTINCT CASE WHEN ${difficulty} THEN e.studentId END) AS studentsInDifficulty,
          COUNT(DISTINCT CASE
            WHEN cert.status = 'issued' THEN e.studentId END) AS certifiedStudents,
          AVG(CASE WHEN ${activeEnrollmentSql} THEN ${progressPercentSql} END) AS averageCompletionPercent,
          COUNT(DISTINCT CASE
            WHEN ${activeEnrollmentSql}
             AND e.requestedAt >= ${window.start}
             AND e.requestedAt < ${window.end}
            THEN e.studentId END) AS newEnrollments
        FROM Enrollment e
        INNER JOIN Course c ON c.id = e.courseId
        LEFT JOIN Progress p ON p.studentId = e.studentId AND p.courseId = e.courseId
        LEFT JOIN (
          SELECT
            q.courseId,
            qa.studentId,
            AVG(qa.percentage) AS quizAveragePercent,
            COUNT(*) AS submittedQuizAttempts
          FROM QuizAttempt qa
          INNER JOIN Quiz q ON q.id = qa.quizId
          WHERE qa.status IN ('submitted', 'corrected')
          GROUP BY q.courseId, qa.studentId
        ) AS quizStats ON quizStats.courseId = e.courseId AND quizStats.studentId = e.studentId
        LEFT JOIN Certificate cert ON cert.courseId = e.courseId AND cert.studentId = e.studentId
        WHERE c.trainerId = ${actor.id}
      `,
        prisma.review.aggregate({
          where: { status: 'approved', course: { trainerId: actor.id } },
          _avg: { rating: true },
        }),
        prisma.$queryRaw<Array<{ total: DbNumber }>>`
        SELECT COUNT(*) AS total
        ${from}
        ${filters}
      `,
        prisma.$queryRaw<StudentCourseRow[]>`
        SELECT
          e.studentId,
          u.name,
          u.email,
          e.courseId,
          c.title AS courseTitle,
          e.status AS enrollmentStatus,
          e.requestedAt AS enrolledAt,
          ${progressPercentSql} AS progressPercent,
          COALESCE(p.completedLessons, 0) AS completedLessons,
          COALESCE(p.totalLessons, 0) AS totalLessons,
          p.lastActivityAt,
          quizStats.quizAveragePercent,
          COALESCE(quizStats.submittedQuizAttempts, 0) AS submittedQuizAttempts
        ${from}
        ${filters}
        ORDER BY ${Prisma.raw(sortColumn)} ${Prisma.raw(sortDirection)}
        LIMIT ${query.pageSize}
        OFFSET ${(query.page - 1) * query.pageSize}
      `,
        prisma.$queryRaw<
          Array<{ courseId: string; title: string; count: DbNumber; percent: DbNumber }>
        >`
        SELECT
          c.id AS courseId,
          c.title,
          COUNT(DISTINCT e.studentId) AS count,
          COUNT(DISTINCT e.studentId) * 100 /
            NULLIF((SELECT COUNT(*)
                    FROM Enrollment e2
                    INNER JOIN Course c2 ON c2.id = e2.courseId
                    WHERE c2.trainerId = ${actor.id}
                      AND e2.status IN ('active', 'validated', 'completed')), 0) AS percent
        FROM Enrollment e
        INNER JOIN Course c ON c.id = e.courseId
        WHERE c.trainerId = ${actor.id}
          AND e.status IN ('active', 'validated', 'completed')
        GROUP BY c.id, c.title
        ORDER BY count DESC
      `,
        trainerActivitySeries(actor.id, window),
      ]);

    const rawSummary = summaryRows[0];
    if (!rawSummary) throw new Error('Agrégats étudiants indisponibles');
    const teachingTime = await prisma.$queryRaw<CountRow[]>`
      SELECT COALESCE(SUM(TIMESTAMPDIFF(MINUTE, s.startsAt, s.endsAt)), 0) AS count
      FROM Session s
      WHERE s.trainerId = ${actor.id}
        AND s.status = 'completed'
        AND s.startsAt >= ${window.start}
        AND s.startsAt < ${window.end}
    `;
    const averageRating = ratingRows._avg.rating ?? 0;
    const summaryDto = {
      totalStudents: numeric(rawSummary.totalStudents),
      activeStudents: numeric(rawSummary.activeStudents),
      studentsInDifficulty: numeric(rawSummary.studentsInDifficulty),
      certifiedStudents: numeric(rawSummary.certifiedStudents),
      averageCompletionPercent:
        Math.round(numeric(rawSummary.averageCompletionPercent) * 100) / 100,
      newEnrollments: numeric(rawSummary.newEnrollments),
      averageRating: Math.round(averageRating * 100) / 100,
      teachingTimeMinutes: numeric(teachingTime[0]?.count ?? 0),
    };
    const total = numeric(totalRows[0]?.total ?? 0);
    const items = pageRows.map((row) => {
      const stats: StudentCourseStats = {
        enrollmentStatus: row.enrollmentStatus,
        enrolledAt: row.enrolledAt,
        progressPercent: numeric(row.progressPercent),
        lastActivityAt: row.lastActivityAt,
        quizAveragePercent:
          row.quizAveragePercent === null ? null : numeric(row.quizAveragePercent),
        submittedQuizAttempts: numeric(row.submittedQuizAttempts),
      };
      const difficultyResult = isStruggling(stats, now);
      return {
        id: row.studentId,
        name: row.name,
        email: row.email,
        courseId: row.courseId,
        courseTitle: row.courseTitle,
        enrollmentStatus: row.enrollmentStatus,
        progressPercent: Math.round(stats.progressPercent * 100) / 100,
        score: stats.quizAveragePercent,
        lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
        isStruggling: difficultyResult.isStruggling,
        strugglingReasons: difficultyResult.reasons,
      };
    });

    return {
      period: { value: query.period, ...dateRange(window) },
      summary: summaryDto,
      enrollmentsByCourse: enrollmentsByCourse.map((entry) => ({
        courseId: entry.courseId,
        title: entry.title,
        count: numeric(entry.count),
        percent: Math.round(numeric(entry.percent) * 100) / 100,
      })),
      activityHeatmap: activityHeatmap.map((entry) => ({
        ...entry,
        intensity: Math.min(4, entry.activityCount),
      })),
      students: paginate(items, total, query.page, query.pageSize),
    };
  }

  async adminRevenue(period: AnalyticsPeriod): Promise<AnalyticsObject> {
    const now = new Date();
    const window = getPeriodWindow(period, now);
    const yearWindow = getPeriodWindow('year', now);
    const [summary, yearToDate, series, byCourse, recentTransactions] = await Promise.all([
      revenueSummary(window),
      revenueSummary(yearWindow),
      revenueSeries(window),
      revenueByCourse(window),
      prisma.transaction.findMany({
        where: { createdAt: { gte: window.start, lt: window.end } },
        include: {
          student: { select: { name: true } },
          course: { select: { title: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);
    return {
      period: { value: period, ...dateRange(window) },
      summary: {
        periodRevenue: summary.revenue,
        yearToDateRevenue: yearToDate.revenue,
        salesCount: summary.salesCount,
        averageBasket:
          summary.salesCount === 0
            ? 0
            : Math.round((summary.revenue / summary.salesCount) * 100) / 100,
      },
      revenueSeries: series,
      byCourse: byCourse.map((course) => ({
        ...course,
        sharePercent:
          summary.revenue === 0 ? 0 : Math.round((course.revenue / summary.revenue) * 10000) / 100,
      })),
      recentTransactions: recentTransactions.map((transaction) => ({
        id: transaction.id,
        studentName: transaction.student.name,
        courseTitle: transaction.course.title,
        amount: Number(transaction.amount),
        currency: transaction.currency,
        type: transaction.type,
        status: transaction.status,
        createdAt: transaction.createdAt.toISOString(),
      })),
    };
  }

  async adminUsers(period: AnalyticsPeriod): Promise<AnalyticsObject> {
    const window = getPeriodWindow(period);
    const [roleCounts, statusCounts, registrationsSeries] = await Promise.all([
      prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
      userRegistrationSeries(window),
    ]);
    const roles = new Map(roleCounts.map((entry) => [entry.role, entry._count._all]));
    const statuses = new Map(statusCounts.map((entry) => [entry.status, entry._count._all]));
    const students = roles.get('student') ?? 0;
    const trainers = roles.get('trainer') ?? 0;
    const admins = roles.get('admin') ?? 0;
    return {
      period: { value: period, ...dateRange(window) },
      totals: {
        all: students + trainers + admins,
        students,
        trainers,
        admins,
      },
      byStatus: {
        active: statuses.get('active') ?? 0,
        inactive: statuses.get('inactive') ?? 0,
        suspended: statuses.get('suspended') ?? 0,
        pending: statuses.get('pending') ?? 0,
      },
      registrationsSeries,
    };
  }

  private requireRole(actor: Actor, role: 'trainer' | 'admin'): void {
    if (actor.role !== role) {
      throw new Forbidden(`Acces reserve au role ${role}`);
    }
  }
}

export const analyticsService = new AnalyticsService();
