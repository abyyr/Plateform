import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiError } from '../../../data-access/models/api.model';
import { TrainerOverviewData } from '../../../data-access/models/dashboard.model';
import { Session, SessionStatus, SessionType } from '../../../data-access/models/session.model';
import { DashboardApi } from '../../../data-access/dashboard/dashboard.api';
import { ScheduleApi } from '../../../data-access/schedule/schedule.api';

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
  readonly dashboard = signal<TrainerOverviewData | null>(null);
  readonly dashboardLoading = signal(true);
  readonly dashboardError = signal<string | null>(null);
  readonly upcomingSession = signal<Session | null>(null);
  readonly sessionsLoading = signal(true);
  readonly sessionsError = signal<string | null>(null);
  readonly sessionNotice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly actionBusy = signal(false);

  private readonly loadDashboard$ = new Subject<void>();
  private readonly loadSessions$ = new Subject<void>();

  ngOnInit(): void {
    this.loadDashboard$
      .pipe(
        tap(() => {
          this.dashboardLoading.set(true);
          this.dashboardError.set(null);
        }),
        switchMap(() => this.dashboardApi.trainerOverview('month').pipe(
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
              this.sessionsError.set(err.status === 403 ? 'Vous ne pouvez consulter que vos propres sessions.' : err.message);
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

  startSession(session: Session): void {
    if (session.status !== 'scheduled' || this.actionBusy()) return;
    this.actionBusy.set(true);
    this.sessionNotice.set(null);
    this.scheduleApi.start(session.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        this.upcomingSession.set(updated);
        this.actionBusy.set(false);
        this.sessionNotice.set({ kind: 'ok', text: 'La session a démarré.' });
      },
      error: (err: ApiError) => {
        this.actionBusy.set(false);
        this.sessionNotice.set({
          kind: 'err',
          text: err.status === 409 ? `Conflit de statut : ${err.message}` : err.message,
        });
      },
    });
  }

  remindParticipants(session: Session): void {
    if ((session.status !== 'scheduled' && session.status !== 'live') || this.actionBusy()) return;
    if (!window.confirm(`Envoyer un rappel aux participants de « ${session.title} » ?`)) return;
    this.actionBusy.set(true);
    this.sessionNotice.set(null);
    this.scheduleApi.remind(session.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.actionBusy.set(false);
        this.sessionNotice.set({ kind: 'ok', text: 'Rappel envoyé aux participants.' });
      },
      error: (err: ApiError) => {
        this.actionBusy.set(false);
        this.sessionNotice.set({
          kind: 'err',
          text: err.status === 409 ? `Rappel indisponible : ${err.message}` : err.message,
        });
      },
    });
  }

  canStart(status: SessionStatus): boolean {
    return status === 'scheduled';
  }

  canRemind(status: SessionStatus): boolean {
    return status === 'scheduled' || status === 'live';
  }

  typeLabel(type: SessionType): string {
    return { live: 'Live', exam: 'Examen', office_hours: 'Permanence', seminar: 'Séminaire' }[type];
  }

  statusLabel(status: SessionStatus): string {
    return { scheduled: 'Planifiée', live: 'En cours', completed: 'Terminée', cancelled: 'Annulée' }[status];
  }
}
