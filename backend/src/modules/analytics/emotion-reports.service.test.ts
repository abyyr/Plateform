import type { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { aggregateTrainerEmotionReports } from './emotion-reports.service.js';

function report(
  reportId: string,
  sessionId: string,
  courseId: string,
  courseTitle: string,
  summary: Prisma.JsonValue,
) {
  return {
    id: reportId,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    summary,
    liveSession: {
      id: sessionId,
      title: `Séance ${sessionId}`,
      courseId,
      scheduledAt: new Date('2026-12-01T09:00:00.000Z'),
      course: { title: courseTitle },
    },
  };
}

describe('aggregateTrainerEmotionReports', () => {
  it('aggregates sentiment and recommendation outcomes per trainer course and distinct session', () => {
    const result = aggregateTrainerEmotionReports([
      report('r1', 's1', 'c1', 'Cours A', {
        duration_s: 120,
        n_participants: 4,
        group: { positivite_moy: 60, tension_moy: 10, expressivite_moy: 0.4 },
        recommendations: [
          { id: 'a', signal: 'tension_high', sent_at_s: 30, decision: 'accepted' },
          { id: 'b', signal: 'disengagement', sent_at_s: 60, decision: 'later' },
        ],
      }),
      report('r2', 's1', 'c1', 'Cours A', {
        duration_s: 180,
        n_participants: 6,
        group: { positivite_moy: 80, tension_moy: 20, expressivite_moy: 0.6 },
      }),
      report('r3', 's2', 'c2', 'Cours B', { legacy: true }),
    ]);

    expect(result.summary).toMatchObject({
      reportCount: 3,
      sessionCount: 2,
      reportsWithoutRecommendationHistory: 2,
      metrics: {
        positivityAverage: 70,
        tensionAverage: 15,
        expressivityAverage: 0.5,
        durationSecondsAverage: 150,
        participantsAverage: 5,
      },
      recommendations: {
        total: 2,
        accepted: 1,
        later: 1,
        responseRatePercent: 100,
        acceptanceRatePercent: 50,
      },
    });
    expect(result.courses).toEqual([
      expect.objectContaining({ courseId: 'c1', sessionCount: 1, reportCount: 2 }),
      expect.objectContaining({ courseId: 'c2', sessionCount: 1, reportCount: 1 }),
    ]);
    expect(result.courses.find(course => course.courseId === 'c1')?.recommendations).toMatchObject({
      total: 2,
      accepted: 1,
      later: 1,
      acceptanceRatePercent: 50,
    });
  });
});
