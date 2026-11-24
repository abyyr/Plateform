export interface Subscription {
  id: string;
  userId: string;
  plan: 'free' | 'pro' | 'premium';
  status: 'active' | 'cancelled' | 'expired' | 'pending';
  currency: string;
  price: number;
  startedAt: string;
  renewAt?: string;
  cancelledAt?: string;
}
