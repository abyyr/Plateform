export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'refunded' | 'processed';

export interface Payment {
  id: string;
  enrollmentId: string;
  studentId: string;
  courseId: string;
  amount: number;
  currency: string;
  type: 'online' | 'offline' | 'refund';
  status: PaymentStatus;
  createdAt: string;
}

export interface Refund {
  id: string;
  paymentId: string;
  amount: number;
  currency: string;
  reason: string;
  status: 'pending' | 'processed' | 'rejected';
  requestedBy: string;
  processedAt?: string;
}
