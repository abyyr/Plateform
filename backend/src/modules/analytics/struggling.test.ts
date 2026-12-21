import { describe, expect, it } from 'vitest';
import { isStruggling, type StudentCourseStats } from './struggling.js';

const now = new Date('2026-11-26T12:00:00.000Z');
const days = (count: number) => count * 24 * 60 * 60 * 1000;

function stats(overrides: Partial<StudentCourseStats> = {}): StudentCourseStats {
  return {
    enrollmentStatus: 'active',
    enrolledAt: new Date(now.getTime() - days(20)),
    progressPercent: 60,
    lastActivityAt: new Date(now.getTime() - days(1)),
    quizAveragePercent: 80,
    submittedQuizAttempts: 2,
    ...overrides,
  };
}

describe('isStruggling', () => {
  it('marks inactivity at exactly 14 days when course progress is incomplete', () => {
    expect(
      isStruggling(
        stats({
          lastActivityAt: new Date(now.getTime() - days(14)),
        }),
        now,
      ),
    ).toEqual({ isStruggling: true, reasons: ['inactive'] });
  });

  it('does not mark inactivity before the 14-day boundary or after course completion', () => {
    expect(
      isStruggling(stats({ lastActivityAt: new Date(now.getTime() - days(14) + 1) }), now).reasons,
    ).not.toContain('inactive');
    expect(
      isStruggling(
        stats({
          progressPercent: 100,
          lastActivityAt: new Date(now.getTime() - days(30)),
        }),
        now,
      ).reasons,
    ).not.toContain('inactive');
  });

  it('marks progress below 25 percent only after the enrollment is older than 14 days', () => {
    expect(isStruggling(stats({ progressPercent: 24.99 }), now).reasons).toContain('lowProgress');
    expect(isStruggling(stats({ progressPercent: 25 }), now).reasons).not.toContain('lowProgress');
    expect(
      isStruggling(
        stats({
          enrolledAt: new Date(now.getTime() - days(14)),
          progressPercent: 0,
          lastActivityAt: now,
        }),
        now,
      ).reasons,
    ).not.toContain('lowProgress');
  });

  it('requires at least two submitted quiz attempts and an average below 50 percent', () => {
    expect(
      isStruggling(
        stats({ lastActivityAt: now, quizAveragePercent: 49.99, submittedQuizAttempts: 2 }),
        now,
      ).reasons,
    ).toContain('lowQuizAverage');
    expect(
      isStruggling(
        stats({ lastActivityAt: now, quizAveragePercent: 50, submittedQuizAttempts: 2 }),
        now,
      ).reasons,
    ).not.toContain('lowQuizAverage');
    expect(
      isStruggling(
        stats({ lastActivityAt: now, quizAveragePercent: 10, submittedQuizAttempts: 1 }),
        now,
      ).reasons,
    ).not.toContain('lowQuizAverage');
  });

  it.each(['completed', 'refused', 'cancelled'])(
    'never marks a %s enrollment as struggling',
    (enrollmentStatus) => {
      expect(
        isStruggling(
          stats({
            enrollmentStatus,
            progressPercent: 0,
            lastActivityAt: new Date(now.getTime() - days(30)),
            quizAveragePercent: 10,
          }),
          now,
        ),
      ).toEqual({ isStruggling: false, reasons: [] });
    },
  );
});
