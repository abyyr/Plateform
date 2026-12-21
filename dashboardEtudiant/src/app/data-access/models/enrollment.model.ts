import { PaymentStatus, PaymentType } from './payment.model';

/** `validated` existe dans l'enum mais le backend positionne `active` à la validation. */
export type EnrollmentStatus = 'pending' | 'active' | 'validated' | 'refused' | 'cancelled' | 'completed';
export type EnrollmentType = 'online' | 'offline' | 'manual';

/** Transaction imbriquée dans une inscription (relation brute : `amount` est une chaîne Decimal). */
export interface EnrollmentPayment {
  id: string;
  type: PaymentType;
  status: PaymentStatus;
  amount: string | number;
  currency: string;
  reference: string | null;
  proofUrl: string | null;
  createdAt: string;
}

export interface Enrollment {
  id: string;
  studentId: string;
  courseId: string;
  status: EnrollmentStatus;
  type: EnrollmentType;
  amount: number;
  currency: string;
  requestedAt: string;
  validatedAt: string | null;
  completedAt: string | null;
  reason: string | null;
  /** Présents dans GET /enrollments uniquement. */
  student?: { id: string; name: string; email: string; role: string; status: string };
  /** Cours brut (relation Prisma) : `price` est une chaîne Decimal, pas de nom de catégorie ni de formateur. */
  course?: { id: string; title: string; status: string; categoryId?: string; coverImageUrl?: string | null; level?: string; language?: string };
  payments?: EnrollmentPayment[];
}

export interface EnrollmentListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: EnrollmentStatus;
  type?: EnrollmentType;
  courseId?: string;
  studentId?: string;
}

export interface ManualEnrollmentRequest {
  studentId: string;
  courseId: string;
  motif?: string;
  /** Accepté par l'API mais sans effet côté backend actuel. */
  notify?: boolean;
}
