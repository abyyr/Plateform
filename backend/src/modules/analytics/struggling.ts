import {
  INACTIVITY_DAYS,
  LOW_PROGRESS_PERCENT,
  LOW_QUIZ_AVERAGE_PERCENT,
} from './struggling.constants.js';

export type StrugglingReason = 'inactive' | 'lowProgress' | 'lowQuizAverage';

export interface StudentCourseStats {
  enrollmentStatus: string;
  enrolledAt: Date;
  progressPercent: number;
  lastActivityAt: Date | null;
  quizAveragePercent: number | null;
  submittedQuizAttempts: number;
}

export interface StrugglingResult {
  isStruggling: boolean;
  reasons: StrugglingReason[];
}

const activeEnrollmentStatuses = new Set(['active', 'validated']);
const inactiveEnrollmentStatuses = new Set(['completed', 'refused', 'cancelled']);
const dayInMilliseconds = 24 * 60 * 60 * 1000;

export function isStruggling(studentCourseStats: StudentCourseStats, now: Date): StrugglingResult {
  const { enrollmentStatus, enrolledAt, progressPercent, lastActivityAt } = studentCourseStats;
  if (
    inactiveEnrollmentStatuses.has(enrollmentStatus) ||
    !activeEnrollmentStatuses.has(enrollmentStatus)
  ) {
    return { isStruggling: false, reasons: [] };
  }

  const reasons: StrugglingReason[] = [];
  const daysSinceEnrollment = now.getTime() - enrolledAt.getTime();
  const lastActivity = lastActivityAt ?? enrolledAt;

  if (now.getTime() - lastActivity.getTime() >= INACTIVITY_DAYS * dayInMilliseconds) {
    if (progressPercent < 100) reasons.push('inactive');
  }
  if (
    daysSinceEnrollment > INACTIVITY_DAYS * dayInMilliseconds &&
    progressPercent < LOW_PROGRESS_PERCENT
  ) {
    reasons.push('lowProgress');
  }
  if (
    studentCourseStats.submittedQuizAttempts >= 2 &&
    studentCourseStats.quizAveragePercent !== null &&
    studentCourseStats.quizAveragePercent < LOW_QUIZ_AVERAGE_PERCENT
  ) {
    reasons.push('lowQuizAverage');
  }

  return { isStruggling: reasons.length > 0, reasons };
}
