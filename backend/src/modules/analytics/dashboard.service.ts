import type { Role as PrismaRole } from '@prisma/client';
import { Forbidden, NotFound } from '../../common/errors/AppError.js';
import { prisma } from '../../common/prisma.js';
import { revenueSeries, revenueSummary, studentActivitySeries } from './queries.js';
import { dateRange, getPeriodWindow } from './period.js';
import type { AnalyticsPeriod } from './dto.js';

interface Actor {
  id: string;
  role: PrismaRole;
}

interface CountRow {
  count: number | bigint;
}

interface QuizSummaryRow {
  attemptCount: number | bigint;
  successfulAttempts: number | bigint;
  averagePercent: number | string | null;
}

interface TrainerCourseRow {
  courseId: string;
  title: string;
  studentCount: number | bigint;
  rating: number | string | null;
  completionPercent: number | string | null;
}

interface RevenueTopCourseRow {
  courseId: string;
  title: string;
  trainerName: string;
  studentCount: number | bigint;
  revenue: number | string;
  rating: number | string | null;
  status: string;
}

const activeEnrollmentStatuses = ['active', 'validated'] as const;
const adminDashboardCacheTtlMs = 30_000;
const adminDashboardCache = new Map<
  string,
  { expiresAt: number; value: Record<string, unknown> }
>();
type DashboardObject = Record<string, unknown>;

export class DashboardService {
  async student(actor: Actor, period: AnalyticsPeriod): Promise<DashboardObject> {
    if (actor.role !== 'student') throw new Forbidden('Dashboard reserve aux etudiants');
    const now = new Date();
    const window = getPeriodWindow(period, now);
    const profile = await prisma.studentProfile.findUnique({
      where: { userId: actor.id },
    });
    if (!profile) throw new NotFound('Profil etudiant introuvable');

    const [
      enrollmentCounts,
      progressSummary,
      quizSummary,
      badgesEarned,
      currentEnrollments,
      courseProgress,
      weeklyActivity,
      heatmap,
      recentActivity,
      calendarEvents,
    ] = await Promise.all([
      prisma.enrollment.groupBy({
        by: ['status'],
        where: {
          studentId: actor.id,
          status: { in: [...activeEnrollmentStatuses, 'completed'] },
        },
        _count: { _all: true },
      }),
      prisma.progress.aggregate({
        where: { studentId: actor.id },
        _sum: { completedLessons: true, timeSpentMinutes: true },
      }),
      prisma.$queryRaw<QuizSummaryRow[]>`
        SELECT
          COUNT(*) AS attemptCount,
          COALESCE(SUM(CASE WHEN qa.percentage >= 70 THEN 1 ELSE 0 END), 0) AS successfulAttempts,
          AVG(qa.percentage) AS averagePercent
        FROM QuizAttempt qa
        WHERE qa.studentId = ${actor.id}
          AND qa.status IN ('submitted', 'corrected')
      `,
      prisma.studentBadge.count({ where: { studentId: actor.id } }),
      prisma.enrollment.findMany({
        where: { studentId: actor.id, status: { in: [...activeEnrollmentStatuses] } },
        select: {
          courseId: true,
          course: {
            select: {
              title: true,
              trainer: { select: { user: { select: { name: true } } } },
              _count: { select: { lessons: true } },
              progress: {
                where: { studentId: actor.id },
                take: 1,
                select: { completedLessons: true },
              },
            },
          },
        },
        orderBy: { requestedAt: 'desc' },
      }),
      prisma.progress.findMany({
        where: { studentId: actor.id },
        include: { course: { select: { title: true } } },
        orderBy: { lastActivityAt: 'desc' },
      }),
      studentActivitySeries(
        actor.id,
        getPeriodWindow('week', now).start,
        getPeriodWindow('week', now).end,
      ),
      studentActivitySeries(actor.id, window.start, window.end),
      this.recentStudentActivity(actor.id),
      this.studentCalendar(actor.id, now),
    ]);

    const byStatus = new Map(enrollmentCounts.map((entry) => [entry.status, entry._count._all]));
    const attempts = Number(quizSummary[0]?.attemptCount ?? 0);
    const successfulAttempts = Number(quizSummary[0]?.successfulAttempts ?? 0);
    const xpNext = profile.xpNext;
    const xpCurrent = profile.xpCurrent;
    const xpRange = Math.max(1, xpNext);
    const day = now.toISOString().slice(0, 10);

    return {
      period: { value: period, ...dateRange(window) },
      displayDate: day,
      kpis: {
        coursesInProgress: (byStatus.get('active') ?? 0) + (byStatus.get('validated') ?? 0),
        coursesCompleted: byStatus.get('completed') ?? 0,
        studyTimeMinutes: progressSummary._sum.timeSpentMinutes ?? 0,
        xpEarned: profile.xp,
      },
      currentCourses: currentEnrollments.map((enrollment) => {
        const totalLessons = enrollment.course._count.lessons;
        const completedLessons = enrollment.course.progress[0]?.completedLessons ?? 0;
        return {
          courseId: enrollment.courseId,
          title: enrollment.course.title,
          trainerName: enrollment.course.trainer.user.name,
          completedLessons,
          totalLessons,
          completionPercent:
            totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100),
        };
      }),
      recentActivity,
      xpGoal: {
        level: profile.level,
        xp: profile.xp,
        xpCurrent,
        xpNext,
        nextLevel: profile.level + 1,
        percent: Math.min(100, Math.round((xpCurrent / xpRange) * 100)),
        remainingXp: Math.max(0, xpNext - xpCurrent),
      },
      monthlyCalendar: calendarEvents,
      learningProgress: {
        streakDays: profile.streakDays,
        completedLessons: progressSummary._sum.completedLessons ?? 0,
        quizSuccessRate:
          attempts === 0 ? 0 : Math.round((successfulAttempts / attempts) * 10000) / 100,
        studyTimeMinutes: progressSummary._sum.timeSpentMinutes ?? 0,
        badgesEarned,
        weeklyActivity: weeklyActivity.map((item) => ({
          date: item.date,
          value: item.activityCount,
        })),
        courses: courseProgress.map((item) => ({
          courseId: item.courseId,
          title: item.course.title,
          completionPercent:
            item.totalLessons === 0
              ? 0
              : Math.round((item.completedLessons / item.totalLessons) * 100),
        })),
        heatmap: heatmap.map((item) => ({ date: item.date, value: item.activityCount })),
      },
    };
  }

  async trainer(actor: Actor, period: AnalyticsPeriod): Promise<DashboardObject> {
    if (actor.role !== 'trainer') throw new Forbidden('Dashboard reserve aux formateurs');
    const now = new Date();
    const window = getPeriodWindow(period, now);
    const [
      activeStudentsRows,
      publishedCourses,
      revenue,
      reviewStats,
      submissionsToReview,
      courses,
      upcomingSessions,
      unreadNotifications,
      recentNotifications,
    ] = await Promise.all([
      prisma.$queryRaw<CountRow[]>`
        SELECT COUNT(DISTINCT e.studentId) AS count
        FROM Enrollment e
        INNER JOIN Course c ON c.id = e.courseId
        INNER JOIN Progress p ON p.studentId = e.studentId AND p.courseId = e.courseId
        WHERE c.trainerId = ${actor.id}
          AND e.status IN ('active', 'validated')
          AND p.lastActivityAt >= ${window.start}
          AND p.lastActivityAt < ${window.end}
      `,
      prisma.course.count({ where: { trainerId: actor.id, status: 'published' } }),
      revenueSummary(window, actor.id),
      prisma.review.aggregate({
        where: { status: 'approved', course: { trainerId: actor.id } },
        _avg: { rating: true },
      }),
      prisma.submission.count({
        where: { status: 'submitted', quiz: { course: { trainerId: actor.id } } },
      }),
      prisma.$queryRaw<TrainerCourseRow[]>`
        SELECT
          c.id AS courseId,
          c.title,
          (SELECT COUNT(DISTINCT e.studentId)
           FROM Enrollment e
           WHERE e.courseId = c.id AND e.status IN ('active', 'validated', 'completed')) AS studentCount,
          (SELECT AVG(r.rating)
           FROM Review r
           WHERE r.courseId = c.id AND r.status = 'approved') AS rating,
          (SELECT AVG(CASE WHEN p.totalLessons = 0 THEN 0
                           ELSE p.completedLessons * 100 / p.totalLessons END)
           FROM Progress p
           WHERE p.courseId = c.id) AS completionPercent
        FROM Course c
        WHERE c.trainerId = ${actor.id} AND c.status = 'published'
        ORDER BY studentCount DESC
        LIMIT 8
      `,
      prisma.session.findMany({
        where: {
          trainerId: actor.id,
          OR: [{ status: 'scheduled', startsAt: { gte: now } }, { status: 'live' }],
        },
        include: {
          course: { select: { title: true } },
          _count: { select: { participants: true } },
        },
        orderBy: { startsAt: 'asc' },
        take: 5,
      }),
      prisma.notification.count({ where: { userId: actor.id, readAt: null } }),
      prisma.notification.findMany({
        where: { userId: actor.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, title: true, message: true, createdAt: true },
      }),
    ]);
    const rating = reviewStats._avg.rating ?? 0;
    return {
      period: { value: period, ...dateRange(window) },
      kpis: {
        activeStudents: Number(activeStudentsRows[0]?.count ?? 0),
        publishedCourses,
        periodRevenue: revenue.revenue,
        averageRating: Math.round(rating * 100) / 100,
        submissionsToReview,
      },
      upcomingSessions: upcomingSessions.map((session) => ({
        id: session.id,
        title: session.title,
        courseId: session.courseId,
        courseTitle: session.course.title,
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        participantCount: session._count.participants,
      })),
      unreadNotifications,
      recentNotifications: recentNotifications.map((notification) => ({
        ...notification,
        createdAt: notification.createdAt.toISOString(),
      })),
      activeCourses: courses.map((course) => ({
        courseId: course.courseId,
        title: course.title,
        studentCount: Number(course.studentCount),
        rating: course.rating === null ? null : Number(course.rating),
        completionPercent: course.completionPercent === null ? 0 : Number(course.completionPercent),
      })),
    };
  }

  async admin(period: AnalyticsPeriod): Promise<Record<string, unknown>> {
    const cached = adminDashboardCache.get(period);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const now = new Date();
    const window = getPeriodWindow(period, now);
    const [
      totalUsers,
      publishedCourses,
      revenue,
      revenueTrend,
      pendingCounts,
      usersByRole,
      topCourses,
      pendingItems,
      recentUsers,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.course.count({ where: { status: 'published' } }),
      revenueSummary(window),
      revenueSeries(window),
      prisma.$queryRaw<
        Array<{
          pendingEnrollments: number | bigint;
          pendingReviews: number | bigint;
          pendingPayments: number | bigint;
          pendingCourses: number | bigint;
        }>
      >`
        SELECT
          (SELECT COUNT(*) FROM Enrollment WHERE status = 'pending') AS pendingEnrollments,
          (SELECT COUNT(*) FROM Review WHERE status = 'pending') AS pendingReviews,
          (SELECT COUNT(*) FROM Transaction WHERE status = 'pending') AS pendingPayments,
          (SELECT COUNT(*) FROM Course WHERE status = 'pending') AS pendingCourses
      `,
      prisma.user.groupBy({
        by: ['role'],
        _count: { _all: true },
      }),
      this.adminTopCourses(window),
      this.pendingAdminItems(),
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, name: true, role: true, createdAt: true },
      }),
    ]);
    const counts = pendingCounts[0];
    const pendingEnrollments = Number(counts?.pendingEnrollments ?? 0);
    const pendingReviews = Number(counts?.pendingReviews ?? 0);
    const pendingPayments = Number(counts?.pendingPayments ?? 0);
    const pendingCourses = Number(counts?.pendingCourses ?? 0);
    const roles = new Map(usersByRole.map((entry) => [entry.role, entry._count._all]));
    const distribution = (['student', 'trainer', 'admin'] as const).map((role) => {
      const count = roles.get(role) ?? 0;
      return {
        role,
        count,
        percent: totalUsers === 0 ? 0 : Math.round((count / totalUsers) * 10000) / 100,
      };
    });

    // TODO(logs): brancher les logs et alertes persistés à l'étape Rapports, exports, logs, audit.
    const result = {
      period: { value: period, ...dateRange(window) },
      kpis: {
        totalUsers,
        publishedCourses,
        periodRevenue: revenue.revenue,
        pendingItems: pendingEnrollments + pendingReviews + pendingPayments + pendingCourses,
        pendingEnrollments,
        pendingReviews,
      },
      revenueSeries: revenueTrend,
      userDistributionByRole: distribution,
      topCourses,
      pendingItems,
      recentUsers: recentUsers.map((user) => ({
        ...user,
        createdAt: user.createdAt.toISOString(),
      })),
    };
    adminDashboardCache.set(period, {
      expiresAt: Date.now() + adminDashboardCacheTtlMs,
      value: result,
    });
    return result;
  }

  private async recentStudentActivity(studentId: string): Promise<DashboardObject[]> {
    const [lessons, quizzes, badges] = await Promise.all([
      prisma.lessonProgress.findMany({
        where: { studentId, status: 'completed', completedAt: { not: null } },
        include: { lesson: { select: { title: true } }, course: { select: { title: true } } },
        orderBy: { completedAt: 'desc' },
        take: 6,
      }),
      prisma.quizAttempt.findMany({
        where: {
          studentId,
          status: { in: ['submitted', 'corrected'] },
          submittedAt: { not: null },
        },
        include: { quiz: { select: { title: true, course: { select: { title: true } } } } },
        orderBy: { submittedAt: 'desc' },
        take: 6,
      }),
      prisma.studentBadge.findMany({
        where: { studentId },
        include: { badge: { select: { name: true, xpReward: true } } },
        orderBy: { awardedAt: 'desc' },
        take: 6,
      }),
    ]);
    return [
      ...lessons.flatMap((item) => {
        if (!item.completedAt) return [];
        return [
          {
            id: item.id,
            type: 'lesson_completed',
            title: `Leçon terminée : ${item.lesson.title}`,
            courseTitle: item.course.title,
            occurredAt: item.completedAt.toISOString(),
          },
        ];
      }),
      ...quizzes.flatMap((item) => {
        if (!item.submittedAt) return [];
        return [
          {
            id: item.id,
            type: 'quiz_submitted',
            title: `Quiz terminé : ${item.quiz.title}`,
            courseTitle: item.quiz.course.title,
            occurredAt: item.submittedAt.toISOString(),
            score: Number(item.percentage),
          },
        ];
      }),
      ...badges.map((item) => ({
        id: item.id,
        type: 'badge_awarded',
        title: `Badge obtenu : ${item.badge.name}`,
        courseTitle: null,
        occurredAt: item.awardedAt.toISOString(),
        xp: item.badge.xpReward,
      })),
    ]
      .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
      .slice(0, 10);
  }

  private async studentCalendar(studentId: string, now: Date): Promise<DashboardObject> {
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const start = new Date(Date.UTC(year, month, 1));
    const end = new Date(Date.UTC(year, month + 1, 1));
    const sessions = await prisma.session.findMany({
      where: {
        startsAt: { gte: start, lt: end },
        participants: { some: { userId: studentId } },
      },
      select: { id: true, title: true, type: true, startsAt: true },
      orderBy: { startsAt: 'asc' },
    });
    const days = new Map<
      string,
      Array<{ id: string; type: string; title: string; startsAt: string }>
    >();
    for (const session of sessions) {
      const date = session.startsAt.toISOString().slice(0, 10);
      const events = days.get(date) ?? [];
      events.push({
        id: session.id,
        type: session.type,
        title: session.title,
        startsAt: session.startsAt.toISOString(),
      });
      days.set(date, events);
    }
    return {
      year,
      month: month + 1,
      days: [...days.entries()].map(([date, events]) => ({ date, events })),
    };
  }

  private async adminTopCourses(
    window: ReturnType<typeof getPeriodWindow>,
  ): Promise<DashboardObject[]> {
    const rows = await prisma.$queryRaw<RevenueTopCourseRow[]>`
      SELECT
        c.id AS courseId,
        c.title,
        u.name AS trainerName,
        (SELECT COUNT(DISTINCT e.studentId)
         FROM Enrollment e
         WHERE e.courseId = c.id
           AND e.status IN ('active', 'validated', 'completed')) AS studentCount,
        SUM(course_events.amount) AS revenue,
        (SELECT AVG(r.rating)
         FROM Review r
         WHERE r.courseId = c.id AND r.status = 'approved') AS rating,
        c.status
      FROM (
        SELECT t.courseId, t.amount AS amount
        FROM Transaction t
        WHERE t.createdAt >= ${window.start}
          AND t.createdAt < ${window.end}
          AND t.status IN ('succeeded', 'processed')
          AND t.currency = 'EUR'
        UNION ALL
        SELECT rt.courseId, -r.amount AS amount
        FROM Refund r
        INNER JOIN Transaction rt ON rt.id = r.paymentId
        WHERE r.processedAt >= ${window.start}
          AND r.processedAt < ${window.end}
          AND r.currency = 'EUR'
      ) AS course_events
      INNER JOIN Course c ON c.id = course_events.courseId
      INNER JOIN TrainerProfile tp ON tp.userId = c.trainerId
      INNER JOIN User u ON u.id = tp.userId
      GROUP BY c.id, c.title, u.name, c.status
      ORDER BY revenue DESC
      LIMIT 5
    `;
    return rows.map((row) => ({
      courseId: row.courseId,
      title: row.title,
      trainerName: row.trainerName,
      studentCount: Number(row.studentCount),
      revenue: Number(row.revenue),
      rating: row.rating === null ? null : Number(row.rating),
      status: row.status,
    }));
  }

  private async pendingAdminItems(): Promise<DashboardObject[]> {
    const [enrollments, payments, courses] = await Promise.all([
      prisma.enrollment.findMany({
        where: { status: 'pending' },
        include: {
          student: { select: { id: true, name: true } },
          course: { select: { id: true, title: true } },
        },
        orderBy: { requestedAt: 'desc' },
        take: 5,
      }),
      prisma.transaction.findMany({
        where: { status: 'pending' },
        include: {
          student: { select: { id: true, name: true } },
          course: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.course.findMany({
        where: { status: 'pending' },
        include: {
          trainer: { select: { user: { select: { id: true, name: true } } } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
    ]);
    return [
      ...enrollments.map((item) => ({
        id: item.id,
        type: 'enrollment',
        userId: item.student.id,
        userName: item.student.name,
        objectId: item.course.id,
        objectTitle: item.course.title,
        amount: Number(item.amount),
        createdAt: item.requestedAt.toISOString(),
      })),
      ...payments.map((item) => ({
        id: item.id,
        type: 'payment',
        userId: item.student.id,
        userName: item.student.name,
        objectId: item.course.id,
        objectTitle: item.course.title,
        amount: Number(item.amount),
        createdAt: item.createdAt.toISOString(),
      })),
      ...courses.map((item) => ({
        id: item.id,
        type: 'course',
        userId: item.trainer.user.id,
        userName: item.trainer.user.name,
        objectId: item.id,
        objectTitle: item.title,
        amount: null,
        createdAt: item.updatedAt.toISOString(),
      })),
    ]
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, 10);
  }
}

export const dashboardService = new DashboardService();
