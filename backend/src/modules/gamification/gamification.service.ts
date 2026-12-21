import type { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { prisma } from '../../common/prisma.js';
import { appEvents } from '../../common/events.js';
import { GAMIFICATION_XP, QUIZ_SUCCESS_THRESHOLD } from './constants.js';

export interface GamificationLevel {
  level: number;
  xpCurrent: number;
  xpNext: number;
  xpTotal: number;
}

export interface BadgeRule {
  type: 'xp_gte' | 'lesson_completed_count' | 'quiz_success_count' | 'streak_days' | 'course_completed_count';
  operator: 'gte';
  value: number;
}

export class GamificationService {
  constructor() {
    appEvents.on('lesson.completed', (payload: { studentId: string; courseId: string; previousActivityAt?: Date }) => {
      void this.onLessonCompleted(payload.studentId, payload.courseId, payload.previousActivityAt);
    });
    appEvents.on('quiz.corrected', (payload: { studentId: string; quizId: string; percentage: number; previousActivityAt?: Date }) => {
      void this.onQuizCorrected(payload.studentId, payload.quizId, payload.percentage, payload.previousActivityAt);
    });
  }

  calculateLevel(totalXp: number): GamificationLevel {
    let level = 1;
    let remaining = Math.max(0, Math.floor(totalXp));
    while (remaining >= 100 * level * level) {
      remaining -= 100 * level * level;
      level++;
    }
    return {
      level,
      xpCurrent: remaining,
      xpNext: 100 * level * level,
      xpTotal: Math.max(0, Math.floor(totalXp)),
    };
  }

  evaluateBadgeRule(rule: unknown, context: Record<string, number>): boolean {
    if (!rule || typeof rule !== 'object') return false;
    const candidate = rule as Partial<BadgeRule>;
    if (candidate.operator !== 'gte' || typeof candidate.value !== 'number') return false;
    if (!candidate.type) return false;
    const actual = context[candidate.type];
    return typeof actual === 'number' && actual >= candidate.value;
  }

  shouldIssueCertificate(completionPercentage: number, averageScore: number): boolean {
    return completionPercentage >= 100 && averageScore >= QUIZ_SUCCESS_THRESHOLD;
  }

  async awardXp(studentId: string, amount: number): Promise<void> {
    if (amount <= 0) return;
    await prisma.$transaction(async (tx) => {
      const profile = await tx.studentProfile.findUnique({ where: { userId: studentId } });
      if (!profile) return;
      const xp = profile.xp + amount;
      const level = this.calculateLevel(xp);
      await tx.studentProfile.update({
        where: { userId: studentId },
        data: {
          xp,
          level: level.level,
          xpCurrent: level.xpCurrent,
          xpNext: level.xpNext,
        },
      });
    });
  }

  async updateStreak(studentId: string, previousActivityAt?: Date): Promise<void> {
    const [profile, user] = await Promise.all([
      prisma.studentProfile.findUnique({ where: { userId: studentId } }),
      prisma.user.findUnique({ where: { id: studentId }, select: { lastActivityAt: true } }),
    ]);
    if (!profile) return;
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    let streak = profile.streakDays;
    const last = previousActivityAt ?? user?.lastActivityAt ?? profile.joinedAt;
    const lastDay = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate()));
    const diff = Math.floor((today.getTime() - lastDay.getTime()) / 86400000);
    if (diff === 1) {
      streak++;
      await this.awardXp(studentId, GAMIFICATION_XP.streakDay);
    } else if (diff > 1) {
      streak = 1;
    } else if (diff === 0) {
      // Same day: keep the streak unchanged.
    }
    await prisma.studentProfile.update({
      where: { userId: studentId },
      data: { streakDays: streak },
    });
  }

  async evaluateStudentBadges(studentId: string): Promise<void> {
    const profile = await prisma.studentProfile.findUnique({ where: { userId: studentId } });
    if (!profile) return;

    const [lessonCount, quizSuccessCount, courseCount] = await Promise.all([
      prisma.lessonProgress.count({
        where: { studentId, status: 'completed' },
      }),
      prisma.quizAttempt.count({
        where: { studentId, status: { in: ['submitted', 'corrected'] }, percentage: { gte: QUIZ_SUCCESS_THRESHOLD } },
      }),
      prisma.enrollment.count({
        where: { studentId, status: 'completed' },
      }),
    ]);
    const badges = await prisma.badge.findMany();
    for (const badge of badges) {
      const rule = badge.rule as unknown;
      const satisfied = this.evaluateBadgeRule(rule, {
        xp_gte: profile.xp,
        lesson_completed_count: lessonCount,
        quiz_success_count: quizSuccessCount,
        streak_days: profile.streakDays,
        course_completed_count: courseCount,
      });
      if (!satisfied) continue;
      const existing = await prisma.studentBadge.findUnique({
        where: { studentId_badgeId: { studentId, badgeId: badge.id } },
      });
      if (existing) continue;
      await prisma.$transaction(async (tx) => {
        await tx.studentBadge.create({ data: { studentId, badgeId: badge.id } });
        if (badge.xpReward > 0) await this.awardXp(studentId, badge.xpReward);
      });
    }
  }

  async ensureCertificate(studentId: string, courseId: string): Promise<void> {
    const progress = await prisma.progress.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    });
    if (!progress || progress.totalLessons === 0) return;

    const attempts = await prisma.quizAttempt.findMany({
      where: { studentId, quiz: { courseId }, status: { in: ['submitted', 'corrected'] } },
      select: { percentage: true },
    });
    const average =
      attempts.length === 0
        ? 0
        : attempts.reduce((sum, item) => sum + Number(item.percentage), 0) / attempts.length;
    const percentage =
      progress.totalLessons === 0
        ? 0
        : Math.round((progress.completedLessons / progress.totalLessons) * 100);
    if (!this.shouldIssueCertificate(percentage, average)) return;

    const existing = await prisma.certificate.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    });
    if (existing) return;

    await prisma.certificate.create({
      data: {
        studentId,
        courseId,
        score: average,
        verificationCode: randomBytes(24).toString('hex'),
      },
    });
  }

  private async onLessonCompleted(studentId: string, courseId: string, previousActivityAt?: Date): Promise<void> {
    await this.awardXp(studentId, GAMIFICATION_XP.lessonCompleted);
    await this.updateStreak(studentId, previousActivityAt);
    await this.evaluateStudentBadges(studentId);
    await this.ensureCertificate(studentId, courseId);
  }

  private async onQuizCorrected(studentId: string, quizId: string, percentage: number, previousActivityAt?: Date): Promise<void> {
    if (percentage >= QUIZ_SUCCESS_THRESHOLD) {
      await this.awardXp(studentId, GAMIFICATION_XP.quizPassed);
    }
    await this.updateStreak(studentId, previousActivityAt);
    await this.evaluateStudentBadges(studentId);
  }
}
