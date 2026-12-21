export type PaymentType = 'online' | 'offline' | 'refund';
export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'refunded' | 'processed';

/** Transaction renvoyée par GET /payments (admin). Seuls les champs utiles à l'interface sont typés. */
export interface Payment {
  id: string;
  enrollmentId: string;
  studentId: string;
  courseId: string;
  amount: number;
  currency: string;
  type: PaymentType;
  status: PaymentStatus;
  proofUrl: string | null;
  reference: string | null;
  createdAt: string;
  processedAt: string | null;
  student?: { id: string; name: string; email: string };
  course?: { id: string; title: string };
}

export interface PaymentListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  type?: PaymentType;
  status?: PaymentStatus;
  /** ISO 8601 UTC. Accepté par GET /payments mais ignoré par le service actuel. */
  dateFrom?: string;
  dateTo?: string;
}

export interface OfflinePaymentRequest {
  enrollmentId: string;
  proofUrl: string;
  reference: string;
}

export interface ConfirmPaymentRequest {
  proof?: string;
  reference?: string;
}
