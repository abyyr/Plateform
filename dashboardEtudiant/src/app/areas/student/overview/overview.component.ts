import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiError } from '../../../data-access/models/api.model';
import { StudentOverviewData } from '../../../data-access/models/dashboard.model';
import { Session } from '../../../data-access/models/session.model';
import { DashboardApi } from '../../../data-access/dashboard/dashboard.api';
import { ScheduleApi } from '../../../data-access/schedule/schedule.api';

interface CalendarCell {
  key: string;
  day: number | null;
  hasEvents: boolean;
}

@Component({
  selector: 'app-overview',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './overview.component.html',
  styleUrl: './overview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewComponent implements OnInit {
  private readonly dashboardApi = inject(DashboardApi);
  private readonly scheduleApi = inject(ScheduleApi);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly currentUser = this.auth.currentUser;
  readonly dashboard = signal<StudentOverviewData | null>(null);
  readonly dashboardLoading = signal(true);
  readonly dashboardError = signal<string | null>(null);
  readonly upcomingSession = signal<Session | null>(null);
  readonly sessionsLoading = signal(true);
  readonly sessionsError = signal<string | null>(null);
  readonly selectedCalendarDate = signal<string | null>(null);
  readonly calendarDays = computed(() => this.makeCalendarCells(this.dashboard()?.calendar));
  readonly selectedCalendarEvents = computed(() => {
    const key = this.selectedCalendarDate();
    return this.dashboard()?.calendar.days.find(day => day.date === key)?.events ?? [];
  });
  readonly monthLabel = computed(() => {
    const calendar = this.dashboard()?.calendar;
    return calendar
      ? new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(Date.UTC(calendar.year, calendar.month - 1, 1)))
      : '';
  });
  readonly stats = computed(() => {
    const kpis = this.dashboard()?.kpis;
    if (!kpis) return [];
    return [
      { icon: '📚', value: kpis.coursesInProgress, label: 'Cours en cours', tone: 'mint' },
      { icon: '✅', value: kpis.coursesCompleted, label: 'Cours terminés', tone: 'rose' },
      { icon: '⏱', value: `${kpis.studyTimeMinutes} min`, label: 'Temps d’étude', tone: 'yel' },
      { icon: '⚡', value: kpis.xpEarned, label: 'XP gagnés', tone: 'sky' },
    ];
  });

  private readonly loadDashboard$ = new Subject<void>();
  private readonly loadSessions$ = new Subject<void>();

  ngOnInit(): void {
    this.loadDashboard$
      .pipe(
        tap(() => {
          this.dashboardLoading.set(true);
          this.dashboardError.set(null);
        }),
        switchMap(() => this.dashboardApi.studentOverview('month').pipe(
          catchError((err: ApiError) => {
            this.dashboardError.set(err.status === 403 ? 'Accès refusé à votre tableau de bord.' : err.message);
            this.dashboardLoading.set(false);
            return EMPTY;
          }),
        )),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(data => {
        this.dashboard.set(data);
        this.selectedCalendarDate.set(data.displayDate);
        this.dashboardLoading.set(false);
      });

    this.loadSessions$
      .pipe(
        tap(() => {
          this.sessionsLoading.set(true);
          this.sessionsError.set(null);
        }),
        switchMap(() => {
          const dateFrom = new Date();
          const dateTo = new Date(dateFrom.getTime() + 30 * 24 * 60 * 60 * 1000);
          return this.scheduleApi.list({
            page: 1,
            pageSize: 1,
            status: 'scheduled',
            dateFrom: dateFrom.toISOString(),
            dateTo: dateTo.toISOString(),
            sortBy: 'startsAt',
            sortDirection: 'asc',
          }).pipe(
            catchError((err: ApiError) => {
              this.sessionsError.set(err.status === 403 ? 'Vous ne pouvez consulter que les sessions de vos cours.' : err.message);
              this.sessionsLoading.set(false);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        this.upcomingSession.set(result.items[0] ?? null);
        this.sessionsLoading.set(false);
      });

    this.loadDashboard$.next();
    this.loadSessions$.next();
  }

  reloadDashboard(): void {
    this.loadDashboard$.next();
  }

  reloadUpcomingSession(): void {
    this.loadSessions$.next();
  }

  selectCalendarDate(date: string): void {
    this.selectedCalendarDate.set(date);
  }

  formatCalendarDate(date: string | null): string {
    if (!date) return '';
    const [year, month, day] = date.split('-').map(Number);
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' })
      .format(new Date(Date.UTC(year, month - 1, day)));
  }

  private makeCalendarCells(calendar: StudentOverviewData['calendar'] | undefined): CalendarCell[] {
    if (!calendar) return [];
    const firstWeekday = new Date(Date.UTC(calendar.year, calendar.month - 1, 1)).getUTCDay();
    const offset = (firstWeekday + 6) % 7;
    const daysInMonth = new Date(Date.UTC(calendar.year, calendar.month, 0)).getUTCDate();
    const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7;
    const daysWithEvents = new Set(calendar.days.map(day => day.date));
    return Array.from({ length: cellCount }, (_, index) => {
      const day = index - offset + 1;
      if (day < 1 || day > daysInMonth) return { key: `empty-${index}`, day: null, hasEvents: false };
      const key = `${calendar.year}-${String(calendar.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return { key, day, hasEvents: daysWithEvents.has(key) };
    });
  }
}
