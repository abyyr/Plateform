export interface Badge {
  id: string;
  name: string;
  description: string;
  icon: string;
  xpReward: number;
  rule: string;
  isLocked: boolean;
}

export interface StudentBadge {
  id: string;
  studentId: string;
  badgeId: string;
  awardedAt: string;
}

export interface Certificate {
  id: string;
  studentId: string;
  courseId: string;
  score: number;
  issuedAt: string;
  downloadCount: number;
  pdfUrl?: string;
  verificationCode: string;
}
