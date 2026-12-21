/** Format de règle défini par le backend (BadgeRuleSchema, strict). */
export type BadgeRuleType = 'xp_gte' | 'lesson_completed_count' | 'quiz_success_count' | 'streak_days' | 'course_completed_count';
export interface BadgeRule {
  type: BadgeRuleType;
  operator: 'gte';
  value: number;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  /** Emoji ou URL d'image (≤ 2048 caractères). */
  icon: string;
  xpReward: number;
  rule: BadgeRule;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Badge obtenu par l'étudiant (GET /students/me/badges). */
export interface StudentBadge {
  id: string;
  studentId: string;
  badgeId: string;
  awardedAt: string;
  badge: Badge;
}

export interface BadgeRequest {
  name: string;
  description: string;
  icon: string;
  xpReward?: number;
  rule: BadgeRule;
  isLocked?: boolean;
}

export type CertificateStatus = 'issued' | 'revoked';

export interface Certificate {
  id: string;
  studentId: string;
  courseId: string;
  /** Decimal sérialisé en chaîne. */
  score: number | string;
  issuedAt: string;
  downloadCount: number;
  pdfUrl: string | null;
  verificationCode: string;
  status: CertificateStatus;
  student?: { id: string; name: string; email: string };
  course?: { id: string; title: string };
}

/** Réponse publique de GET /certificates/verify/{code}. */
export interface CertificateVerification {
  id: string;
  studentName: string;
  courseTitle: string;
  score: number;
  issuedAt: string;
  verificationCode: string;
  status: CertificateStatus;
}

export interface CertificateConfig {
  id: string;
  organism: string;
  subtitle: string;
  signatory: string;
  logoUrl: string | null;
  qrEnabled: boolean;
}
export type CertificateConfigRequest = Omit<CertificateConfig, 'id'>;

/** Objectif d'XP (niveau, XP total, XP dans le niveau, XP requis) calculé par le backend. */
export interface XpGoal {
  level: number;
  xp: number;
  xpCurrent: number;
  xpNext: number;
  nextLevel: number;
  percent: number;
  remainingXp: number;
}
