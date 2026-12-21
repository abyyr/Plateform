import { describe, expect, it } from 'vitest';
import { GamificationService } from './gamification.service.js';

describe('GamificationService', () => {
  const service = new GamificationService();

  it('calcule le niveau avec le seuil 100 x niveau²', () => {
    expect(service.calculateLevel(0)).toEqual({
      level: 1,
      xpCurrent: 0,
      xpNext: 100,
      xpTotal: 0,
    });
    expect(service.calculateLevel(100)).toEqual({
      level: 2,
      xpCurrent: 0,
      xpNext: 400,
      xpTotal: 100,
    });
    expect(service.calculateLevel(550)).toEqual({
      level: 3,
      xpCurrent: 50,
      xpNext: 900,
      xpTotal: 550,
    });
  });

  it('evalue les regles JSON gte', () => {
    expect(service.evaluateBadgeRule(
      { type: 'lesson_completed_count', operator: 'gte', value: 10 },
      { lesson_completed_count: 12 },
    )).toBe(true);
    expect(service.evaluateBadgeRule(
      { type: 'streak_days', operator: 'gte', value: 7 },
      { streak_days: 6 },
    )).toBe(false);
  });

  it('emet un certificat a 100% avec une moyenne superieure ou egale a 70', () => {
    expect(service.shouldIssueCertificate(100, 70)).toBe(true);
    expect(service.shouldIssueCertificate(99, 95)).toBe(false);
    expect(service.shouldIssueCertificate(100, 69)).toBe(false);
  });
});
