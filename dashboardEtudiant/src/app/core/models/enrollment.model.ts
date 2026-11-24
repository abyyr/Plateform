export type EnrollmentStatus = 'pending' | 'active' | 'validated' | 'refused' | 'cancelled' | 'completed';
export type EnrollmentType = 'online' | 'offline' | 'manual';

export interface Enrollment {
  id: string;
  studentId: string;
  courseId: string;
  status: EnrollmentStatus;
  type: EnrollmentType;
  amount: number;
  currency: string;
  requestedAt: string;
  validatedAt?: string;
}

export interface Progress {
  id: string;
  studentId: string;
  courseId: string;
  completedLessons: number;
  totalLessons: number;
  readonly percentage: number;
  lastActivityAt?: string;
  timeSpentMinutes: number;
}
