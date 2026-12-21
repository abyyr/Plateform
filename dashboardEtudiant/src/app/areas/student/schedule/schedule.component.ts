import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { RealtimeSession } from '../../../data-access/models/realtime.model';
import {
  localDateKey,
  normalizeScheduleAnchor,
  ScheduleView,
  shiftScheduleAnchor,
  visibleScheduleDates,
  visibleSessionWindow,
} from '../../../core/utils/session-calendar';
import { ApiError } from '../../../data-access/models/api.model';
import { Session, SessionStatus, SessionType } from '../../../data-access/models/session.model';
import { ScheduleApi } from '../../../data-access/schedule/schedule.api';

@Component({
  selector: 'app-schedule',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './schedule.component.html',
  styleUrl: './schedule.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleComponent implements OnInit {
  private readonly scheduleApi = inject(ScheduleApi);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly view = signal<ScheduleView>('month');
  readonly viewOptions: readonly { id: ScheduleView; label: string }[] = [
    { id: 'day', label: 'Jour' },
    { id: 'week', label: 'Semaine' },
    { id: 'month', label: 'Mois' },
  ];
  readonly anchorDate = signal(normalizeScheduleAnchor('month', new Date()));
  readonly selectedDate = signal(new Date());
  readonly visibleDates = computed(() => visibleScheduleDates(this.view(), this.anchorDate()));
  readonly sessions = signal<Session[]>([]);
  readonly selectedSession = signal<Session | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly realtimeNotice = signal<string | null>(null);
  private readonly load$ = new Subject<void>();

  ngOnInit(): void {
    this.load$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
          this.sessions.set([]);
        }),
        switchMap(() => {
          const window = visibleSessionWindow(this.view(), this.anchorDate());
          return this.scheduleApi
            .listAll({
              dateFrom: window.start.toISOString(),
              dateTo: window.end.toISOString(),
              sortBy: 'startsAt',
              sortDirection: 'asc',
            })
            .pipe(
              catchError((err: ApiError) => {
                this.error.set(err.status === 403 ? 'Vous ne pouvez consulter que les sessions de vos cours.' : err.message);
                this.loading.set(false);
                return EMPTY;
              }),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(sessions => {
        this.sessions.set(sessions);
        this.loading.set(false);
      });

    this.load$.next();
    this.realtime.sessionStarted$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(session => this.onSessionStarted(session));
  }

  setView(view: ScheduleView): void {
    this.view.set(view);
    this.anchorDate.set(normalizeScheduleAnchor(view, this.anchorDate()));
    this.selectedDate.set(this.anchorDate());
    this.selectedSession.set(null);
    this.load$.next();
  }

  navigate(direction: -1 | 1): void {
    this.anchorDate.set(shiftScheduleAnchor(this.view(), this.anchorDate(), direction));
    this.selectedDate.set(this.anchorDate());
    this.selectedSession.set(null);
    this.load$.next();
  }

  goToToday(): void {
    this.anchorDate.set(normalizeScheduleAnchor(this.view(), new Date()));
    this.selectedDate.set(new Date());
    this.load$.next();
  }

  reload(): void {
    this.load$.next();
  }

  sessionsOn(date: Date): Session[] {
    const key = localDateKey(date);
    return this.sessions().filter(session => localDateKey(new Date(session.startsAt)) === key);
  }

  dateKey(date: Date): string {
    return localDateKey(date);
  }

  chooseDate(date: Date): void {
    this.selectedDate.set(date);
  }

  isToday(date: Date): boolean {
    return localDateKey(date) === localDateKey(new Date());
  }

  isCurrentMonth(date: Date): boolean {
    return date.getMonth() === this.anchorDate().getMonth();
  }

  rangeLabel(): string {
    const dates = this.visibleDates();
    const format = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    if (this.view() === 'month') {
      return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(this.anchorDate());
    }
    if (this.view() === 'day') return format.format(dates[0]);
    return `${format.format(dates[0])} – ${format.format(dates[dates.length - 1])}`;
  }

  typeLabel(type: SessionType): string {
    return { live: 'Live', exam: 'Examen', office_hours: 'Permanence', seminar: 'Séminaire' }[type];
  }

  statusLabel(status: SessionStatus): string {
    return { scheduled: 'Planifiée', live: 'En cours', completed: 'Terminée', cancelled: 'Annulée' }[status];
  }

  eventClass(type: SessionType): string {
    return { live: 'purple', exam: 'peach', office_hours: 'mint', seminar: 'rose' }[type];
  }

  isExternalUrl(value: string): boolean {
    return /^https?:\/\//i.test(value);
  }

  private onSessionStarted(event: RealtimeSession): void {
    this.realtimeNotice.set(`${event.title ?? 'Une session'} vient de démarrer.`);
    if (event.id) {
      this.sessions.update(sessions => sessions.map(session =>
        session.id === event.id ? { ...session, status: 'live' } : session,
      ));
    }
    this.load$.next();
  }
}
