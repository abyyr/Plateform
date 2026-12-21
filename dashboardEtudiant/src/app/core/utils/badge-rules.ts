import { BadgeRule, BadgeRuleType } from '../../data-access/models/gamification.model';

export const BADGE_RULE_TYPES: readonly { id: BadgeRuleType; label: string }[] = [
  { id: 'xp_gte', label: 'XP total atteint' },
  { id: 'lesson_completed_count', label: 'Leçons terminées' },
  { id: 'quiz_success_count', label: 'Quiz réussis (≥ 70 %)' },
  { id: 'streak_days', label: 'Jours consécutifs' },
  { id: 'course_completed_count', label: 'Cours terminés' },
];

/** Description lisible de la règle d'un badge. */
export function ruleLabel(rule: BadgeRule | null | undefined): string {
  if (!rule) return '';
  const value = rule.value;
  switch (rule.type) {
    case 'xp_gte': return `Atteindre ${value} XP`;
    case 'lesson_completed_count': return `Terminer ${value} leçon${value > 1 ? 's' : ''}`;
    case 'quiz_success_count': return `Réussir ${value} quiz`;
    case 'streak_days': return `Étudier ${value} jour${value > 1 ? 's' : ''} d'affilée`;
    case 'course_completed_count': return `Terminer ${value} cours`;
    default: return '';
  }
}

/** Une icône peut être un emoji ou une URL d'image. */
export function isImageIcon(icon: string): boolean {
  return /^(https?:\/\/|data:image\/)/i.test(icon);
}
