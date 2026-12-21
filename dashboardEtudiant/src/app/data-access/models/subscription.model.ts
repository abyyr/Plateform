export type SubscriptionPlan = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'cancelled' | 'expired';

/** Abonnement tel que renvoyé par /subscriptions (dates ISO 8601 UTC). Pas de prix côté API. */
export interface Subscription {
  id: string;
  studentId: string;
  plan: SubscriptionPlan;
  currency: string;
  status: SubscriptionStatus;
  startedAt: string;
  expiresAt: string;
  cancelledAt: string | null;
}

export interface CreateSubscriptionRequest {
  plan: SubscriptionPlan;
  currency?: 'EUR' | 'USD';
}
