import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import { DashboardApi } from '../../../data-access/dashboard/dashboard.api';
import { AnalyticsPeriod } from '../../../data-access/models/analytics.model';
import { ApiError } from '../../../data-access/models/api.model';
import { AdminDashboardDto } from '../../../data-access/models/dashboard.model';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent implements OnInit {
  private readonly dashboardApi = inject(DashboardApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly period = signal<AnalyticsPeriod>('month');
  readonly periodOptions: readonly { value: AnalyticsPeriod; label: string }[] = [
    { value: 'month', label: 'Mois' },
    { value: 'quarter', label: 'Trimestre' },
    { value: 'year', label: 'Année' },
  ];
  readonly data = signal<AdminDashboardDto | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly selected = signal<AdminDashboardDto['pendingItems'][number] | null>(null);
  readonly kpis = computed(() => {
    const data = this.data();
    if (!data) return [];
    return [
      { icon: '👥', value: data.kpis.totalUsers, label: 'Utilisateurs total', color: '#6D28D9', bg: '#EDE9FE' },
      { icon: '📚', value: data.kpis.publishedCourses, label: 'Cours publiés', color: '#0D9488', bg: '#CCFBF1' },
      { icon: '💰', value: `${data.kpis.periodRevenue} €`, label: 'Revenus de la période', color: '#D97706', bg: '#FEF3C7' },
      { icon: '⚠️', value: data.kpis.pendingItems, label: 'Éléments en attente', color: '#DC2626', bg: '#FEE2E2' },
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
        switchMap(() => this.dashboardApi.admin(this.period()).pipe(
          catchError((err: ApiError) => {
            this.error.set(err.status === 403 ? 'Accès refusé au tableau de bord administrateur.' : err.message);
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

  open(item: AdminDashboardDto['pendingItems'][number]): void {
    this.selected.set(item);
  }

  revenueHeight(value: number): number {
    const amounts = this.data()?.revenueSeries.map(entry => entry.amount) ?? [];
    const maximum = Math.max(1, ...amounts);
    return value === 0 ? 0 : Math.max(4, Math.round((value / maximum) * 145));
  }

  revenueLabel(value: number): string {
    return `${new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(value)} €`;
  }

  pendingLabel(type: AdminDashboardDto['pendingItems'][number]['type']): string {
    return { enrollment: 'Inscription', payment: 'Paiement', course: 'Cours' }[type];
  }
}
