import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { AnalyticsPeriod } from '../models/analytics.model';
import {
  AdminDashboardDto,
  StudentDashboardDto,
  StudentOverviewData,
  StudentProgressData,
  TrainerDashboardDto,
  TrainerOverviewData,
} from '../models/dashboard.model';
import { XpGoal } from '../models/gamification.model';

@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly api = inject(ApiClient);

  student(period: AnalyticsPeriod = 'month'): Observable<StudentDashboardDto> {
    return this.api.get('/dashboard/student', { period });
  }

  studentOverview(period: AnalyticsPeriod = 'month'): Observable<StudentOverviewData> {
    return this.student(period).pipe(map(data => ({
      displayDate: data.displayDate,
      kpis: data.kpis,
      courses: data.currentCourses,
      recentActivity: data.recentActivity,
      xpGoal: data.xpGoal,
      calendar: data.monthlyCalendar,
    })));
  }

  studentProgress(period: AnalyticsPeriod = 'month'): Observable<StudentProgressData> {
    return this.student(period).pipe(map(data => ({
      period: data.period,
      xpGoal: data.xpGoal,
      summary: data.learningProgress,
    })));
  }

  trainer(period: AnalyticsPeriod = 'month'): Observable<TrainerDashboardDto> {
    return this.api.get('/dashboard/trainer', { period });
  }

  trainerOverview(period: AnalyticsPeriod = 'month'): Observable<TrainerOverviewData> {
    return this.trainer(period).pipe(map(data => ({
      period: data.period,
      kpis: data.kpis,
      upcomingSessions: data.upcomingSessions,
      unreadNotifications: data.unreadNotifications,
      recentNotifications: data.recentNotifications,
      activeCourses: data.activeCourses,
    })));
  }

  admin(period: AnalyticsPeriod = 'month'): Observable<AdminDashboardDto> {
    return this.api.get('/dashboard/admin', { period });
  }

  studentXpGoal(): Observable<XpGoal> {
    return this.student('month').pipe(map(data => data.xpGoal));
  }
}
