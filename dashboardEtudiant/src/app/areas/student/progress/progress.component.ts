import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import { ApiError } from '../../../data-access/models/api.model';
import { AnalyticsPeriod } from '../../../data-access/models/analytics.model';
import { StudentProgressData } from '../../../data-access/models/dashboard.model';
import { DashboardApi } from '../../../data-access/dashboard/dashboard.api';

@Component({
  selector: 'app-progress',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './progress.component.html',
  styleUrl: './progress.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressComponent implements OnInit {
  private readonly dashboardApi = inject(DashboardApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly period = signal<AnalyticsPeriod>('month');
  readonly periodOptions: readonly { value: AnalyticsPeriod; label: string }[] = [
    { value: 'week', label: 'Semaine' },
    { value: 'month', label: 'Mois' },
    { value: 'year', label: 'Année' },
  ];
  readonly data = signal<StudentProgressData | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly stats = computed(() => {
    const summary = this.data()?.summary;
    if (!summary) return [];
    return [
      { icon: '🔥', value: summary.streakDays, label: 'Jours consécutifs' },
      { icon: '📚', value: summary.completedLessons, label: 'Leçons terminées' },
      { icon: '🎯', value: `${summary.quizSuccessRate}%`, label: 'Taux de réussite' },
      { icon: '⏱', value: `${summary.studyTimeMinutes} min`, label: 'Temps d’étude' },
      { icon: '🏆', value: summary.badgesEarned, label: 'Badges obtenus' },
    ];
  });
  readonly heatmapDays = computed(() => this.makeHeatmapDays());

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(() => this.dashboardApi.studentProgress(this.period()).pipe(
          catchError((err: ApiError) => {
            this.error.set(err.status === 403 ? 'Accès refusé à votre progression.' : err.message);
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

  activityHeight(value: number): number {
    const values = this.data()?.summary.weeklyActivity.map(day => day.value) ?? [];
    const maximum = Math.max(1, ...values);
    return value === 0 ? 0 : Math.max(8, Math.round((value / maximum) * 100));
  }

  heatLevel(value: number): number {
    return Math.min(4, value);
  }

  private makeHeatmapDays(): { date: string; value: number }[] {
    const data = this.data();
    if (!data) return [];
    const start = new Date(data.period.from);
    const end = new Date(data.period.to);
    const activity = new Map(data.summary.heatmap.map(day => [day.date, day.value]));
    const days: { date: string; value: number }[] = [];
    for (const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
      date < end;
      date.setUTCDate(date.getUTCDate() + 1)) {
      const key = date.toISOString().slice(0, 10);
      days.push({ date: key, value: activity.get(key) ?? 0 });
    }
    return days;
  }
}
