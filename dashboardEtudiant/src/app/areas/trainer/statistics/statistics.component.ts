import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import { AnalyticsApi } from '../../../data-access/analytics/analytics.api';
import { AnalyticsPeriod } from '../../../data-access/models/analytics.model';
import { ApiError } from '../../../data-access/models/api.model';
import { TrainerStatisticsData } from '../../../data-access/models/dashboard.model';

@Component({
  selector: 'app-statistics',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './statistics.component.html',
  styleUrl: './statistics.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatisticsComponent implements OnInit {
  private readonly analyticsApi = inject(AnalyticsApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly period = signal<AnalyticsPeriod>('month');
  readonly periodOptions: readonly { value: AnalyticsPeriod; label: string }[] = [
    { value: 'week', label: '7 jours' },
    { value: 'month', label: 'Ce mois' },
    { value: 'quarter', label: 'Trimestre' },
    { value: 'year', label: 'Année' },
  ];
  readonly data = signal<TrainerStatisticsData | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly statCards = computed(() => {
    const data = this.data();
    if (!data) return [];
    return [
      { icon: '💰', value: data.revenue.revenue, label: 'Revenus de la période', money: true },
      { icon: '👨‍🎓', value: data.students.newEnrollments, label: 'Nouvelles inscriptions', money: false },
      { icon: '⭐', value: data.students.averageRating, label: 'Note moyenne', money: false },
      { icon: '📊', value: data.students.averageCompletionPercent, label: 'Complétion moyenne', money: false },
      { icon: '⏱️', value: data.students.teachingTimeMinutes, label: 'Minutes enseignées', money: false },
    ];
  });

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(() => this.analyticsApi.trainerStatistics(this.period()).pipe(
          catchError((err: ApiError) => {
            this.error.set(err.status === 403 ? 'Accès refusé à vos statistiques.' : err.message);
            this.loading.set(false);
            return EMPTY;
          }),
        )),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(data => {
        this.data.set(data);
        this.loading.set(false);
      });
    this.reload$.next();
  }

  setPeriod(period: AnalyticsPeriod): void {
    if (this.period() === period) return;
    this.period.set(period);
    this.reload$.next();
  }

  reload(): void {
    this.reload$.next();
  }

  barHeight(value: number): number {
    const amounts = this.data()?.revenueSeries.map(entry => entry.amount) ?? [];
    const maximum = Math.max(1, ...amounts);
    return value === 0 ? 0 : Math.max(4, Math.round((value / maximum) * 150));
  }

  activityLevel(intensity: number): number {
    return Math.max(0, Math.min(4, intensity));
  }
}
