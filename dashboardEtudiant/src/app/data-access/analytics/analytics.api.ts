import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { AdminRevenue, AdminUsersAnalytics, AnalyticsPeriod } from '../models/analytics.model';
import {
  TrainerRevenueAnalyticsDto,
  TrainerStatisticsData,
  TrainerStudentsAnalyticsDto,
  TrainerStudentsQuery,
} from '../models/dashboard.model';
import { forkJoin, map } from 'rxjs';

/** Endpoints /analytics (le reste des dashboards est relié aux étapes suivantes). */
@Injectable({ providedIn: 'root' })
export class AnalyticsApi {
  private readonly api = inject(ApiClient);

  /** Le backend attend `period` (week|month|quarter|year), pas dateFrom/dateTo. */
  adminRevenue(period: AnalyticsPeriod): Observable<AdminRevenue> {
    return this.api.get('/analytics/admin/revenue', { period });
  }

  adminUsers(period: AnalyticsPeriod): Observable<AdminUsersAnalytics> {
    return this.api.get('/analytics/admin/users', { period });
  }

  trainerRevenue(period: AnalyticsPeriod): Observable<TrainerRevenueAnalyticsDto> {
    return this.api.get('/analytics/trainer/revenue', { period });
  }

  trainerStudents(query: TrainerStudentsQuery): Observable<TrainerStudentsAnalyticsDto> {
    return this.api.get('/analytics/trainer/students', { ...query });
  }

  trainerStatistics(period: AnalyticsPeriod): Observable<TrainerStatisticsData> {
    return forkJoin({
      revenue: this.trainerRevenue(period),
      students: this.trainerStudents({ period, page: 1, pageSize: 1 }),
    }).pipe(map(({ revenue, students }) => ({
      period: revenue.period,
      revenue: revenue.summary,
      revenueSeries: revenue.series,
      students: students.summary,
      enrollmentsByCourse: students.enrollmentsByCourse,
      activityHeatmap: students.activityHeatmap,
    })));
  }
}
