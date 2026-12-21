export type AnalyticsPeriod = 'week' | 'month' | 'quarter' | 'year';

/** Réponse de GET /analytics/admin/revenue (montants en EUR uniquement, déjà nets des remboursements). */
export interface AdminRevenue {
  period: { value: AnalyticsPeriod; from: string; to: string };
  summary: { periodRevenue: number; yearToDateRevenue: number; salesCount: number; averageBasket: number };
  revenueSeries: { period: string; amount: number }[];
  byCourse: { courseId: string; title: string; revenue: number; sharePercent: number }[];
  recentTransactions: {
    id: string;
    studentName: string;
    courseTitle: string;
    amount: number;
    currency: string;
    type: string;
    status: string;
    createdAt: string;
  }[];
}

/** Counts returned by GET /analytics/admin/users; totals are independent of list pagination. */
export interface AdminUsersAnalytics {
  period: { value: AnalyticsPeriod; from: string; to: string };
  totals: { all: number; students: number; trainers: number; admins: number };
  byStatus: { active: number; inactive: number; suspended: number; pending: number };
  registrationsSeries: { period: string; count: number }[];
}
