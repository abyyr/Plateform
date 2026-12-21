import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Observable, Subject, switchMap, tap } from 'rxjs';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import {
  dateTimeLocalToIso,
  localDateKey,
  normalizeScheduleAnchor,
  ScheduleView,
  shiftScheduleAnchor,
  toDateTimeLocal,
  visibleScheduleDates,
  visibleSessionWindow,
} from '../../../core/utils/session-calendar';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Course } from '../../../data-access/models/course.model';
import {
  Session,
  SessionCreateRequest,
  SessionStatus,
  SessionType,
  SessionUpdateRequest,
} from '../../../data-access/models/session.model';
import { RealtimeSession } from '../../../data-access/models/realtime.model';
import { ScheduleApi } from '../../../data-access/schedule/schedule.api';

interface SessionDraft {
  title: string;
  courseId: string;
  type: SessionType;
  startsAt: string;
  endsAt: string;
  roomOrUrl: string;
}

type SessionField = keyof SessionDraft;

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
  private readonly coursesApi = inject(CoursesApi);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly views: readonly { id: ScheduleView; label: string }[] = [
    { id: 'day', label: 'Jour' },
    { id: 'week', label: 'Semaine' },
    { id: 'month', label: 'Mois' },
  ];
  readonly types: readonly { id: SessionType; label: string }[] = [
    { id: 'live', label: 'Live' },
    { id: 'exam', label: 'Examen' },
    { id: 'office_hours', label: 'Permanence' },
    { id: 'seminar', label: 'Séminaire' },
  ];
  readonly view = signal<ScheduleView>('month');
  readonly anchorDate = signal(normalizeScheduleAnchor('month', new Date()));
  readonly selectedDate = signal(new Date());
  readonly visibleDates = computed(() => visibleScheduleDates(this.view(), this.anchorDate()));

  readonly sessions = signal<Session[]>([]);
  readonly courses = signal<Course[]>([]);
  readonly selectedSession = signal<Session | null>(null);
  readonly loading = signal(true);
  readonly courseLoading = signal(true);
  readonly courseError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);

  readonly formOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly draft = signal<SessionDraft>(this.emptyDraft());
  readonly fieldErrors = signal<Partial<Record<SessionField, string>>>({});
  readonly formBusy = signal(false);
  readonly actionBusyId = signal<string | null>(null);
  readonly confirmDeleteId = signal<string | null>(null);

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
                this.error.set(err.status === 403 ? 'Vous ne pouvez consulter que vos propres sessions.' : err.message);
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
    this.reloadCourses();
    this.realtime.sessionStarted$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(session => this.onSessionStarted(session));
  }

  reloadCourses(): void {
    this.courseLoading.set(true);
    this.courseError.set(null);
    this.coursesApi.list({ page: 1, pageSize: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.courses.set(result.items);
        this.courseLoading.set(false);
      },
      error: (err: ApiError) => {
        this.courseError.set(err.status === 403 ? 'Vous ne pouvez planifier que sur vos propres cours.' : err.message);
        this.courseLoading.set(false);
      },
    });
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

  chooseDate(date: Date): void {
    this.selectedDate.set(date);
  }

  sessionsOn(date: Date): Session[] {
    const key = localDateKey(date);
    return this.sessions().filter(session => localDateKey(new Date(session.startsAt)) === key);
  }

  dateKey(date: Date): string {
    return localDateKey(date);
  }

  isToday(date: Date): boolean {
    return localDateKey(date) === localDateKey(new Date());
  }

  isCurrentMonth(date: Date): boolean {
    return date.getMonth() === this.anchorDate().getMonth();
  }

  calendarClass(date: Date): string {
    const types = this.sessionsOn(date).map(session => session.type);
    if (types.includes('live')) return 'live';
    if (types.includes('exam')) return 'exam';
    if (types.includes('office_hours') || types.includes('seminar')) return 'office';
    return '';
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

  courseTitle(courseId: string): string {
    return this.courses().find(course => course.id === courseId)?.title ?? 'Cours';
  }

  openSession(session: Session): void {
    this.selectedSession.set(session);
    this.confirmDeleteId.set(null);
  }

  openCreate(): void {
    if (this.courseLoading() || this.courses().length === 0) return;
    const startsAt = new Date(Date.now() + 60 * 60 * 1000);
    const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
    this.editingId.set(null);
    this.draft.set({
      title: '',
      courseId: this.courses()[0].id,
      type: 'live',
      startsAt: toDateTimeLocal(startsAt.toISOString()),
      endsAt: toDateTimeLocal(endsAt.toISOString()),
      roomOrUrl: '',
    });
    this.fieldErrors.set({});
    this.notice.set(null);
    this.formOpen.set(true);
  }

  openEdit(session: Session): void {
    this.selectedSession.set(null);
    this.editingId.set(session.id);
    this.draft.set({
      title: session.title,
      courseId: session.courseId,
      type: session.type,
      startsAt: toDateTimeLocal(session.startsAt),
      endsAt: toDateTimeLocal(session.endsAt),
      roomOrUrl: session.roomOrUrl,
    });
    this.fieldErrors.set({});
    this.notice.set(null);
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (!this.formBusy()) this.formOpen.set(false);
  }

  updateDraft(field: SessionField, value: string): void {
    this.draft.update(current => ({ ...current, [field]: value }));
    this.fieldErrors.update(current => ({ ...current, [field]: undefined }));
  }

  saveSession(): void {
    if (this.formBusy()) return;
    const draft = this.draft();
    const startsAt = dateTimeLocalToIso(draft.startsAt);
    const endsAt = dateTimeLocalToIso(draft.endsAt);
    const errors: Partial<Record<SessionField, string>> = {};
    if (!draft.title.trim()) errors.title = 'Le titre est obligatoire.';
    if (!draft.courseId) errors.courseId = 'Sélectionnez un cours.';
    if (!draft.roomOrUrl.trim()) errors.roomOrUrl = 'Le lieu ou lien est obligatoire.';
    if (!startsAt) errors.startsAt = 'Saisissez une date de début valide.';
    if (!endsAt) errors.endsAt = 'Saisissez une date de fin valide.';
    if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      errors.endsAt = 'La fin doit être postérieure au début.';
    }
    this.fieldErrors.set(errors);
    if (Object.keys(errors).length > 0 || !startsAt || !endsAt) return;

    const fields = {
      title: draft.title.trim(),
      type: draft.type,
      startsAt,
      endsAt,
      roomOrUrl: draft.roomOrUrl.trim(),
    };
    const id = this.editingId();
    const request = id
      ? this.scheduleApi.update(id, fields satisfies SessionUpdateRequest)
      : this.scheduleApi.create({ ...fields, courseId: draft.courseId } satisfies SessionCreateRequest);

    this.formBusy.set(true);
    this.notice.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.formBusy.set(false);
        this.formOpen.set(false);
        this.notice.set({ kind: 'ok', text: id ? 'Session modifiée.' : 'Session planifiée.' });
        this.load$.next();
      },
      error: (err: ApiError) => {
        this.formBusy.set(false);
        if (err.status === 422) {
          const serverErrors: Partial<Record<SessionField, string>> = {};
          for (const field of ['title', 'courseId', 'type', 'startsAt', 'endsAt', 'roomOrUrl'] as const) {
            const message = err.details?.[field]?.[0];
            if (message) serverErrors[field] = message;
          }
          this.fieldErrors.set(serverErrors);
        }
          const scheduleConflict =
            err.status === 409 && err.message.toLowerCase().includes('creneau');
        this.notice.set({
          kind: 'err',
            text: scheduleConflict ? `Conflit d’horaire : ${err.message}` : err.message,
        });
      },
    });
  }

  canStart(session: Session): boolean {
    return session.status === 'scheduled';
  }

  canRemind(session: Session): boolean {
    return session.status === 'scheduled' || session.status === 'live';
  }

  canCancel(session: Session): boolean {
    return session.status === 'scheduled' || session.status === 'live';
  }

  canComplete(session: Session): boolean {
    return session.status === 'live';
  }

  canDelete(session: Session): boolean {
    return session.status === 'scheduled' || session.status === 'cancelled';
  }

  startSession(session: Session): void {
    if (!this.canStart(session)) return;
    this.runAction(session, () => this.scheduleApi.start(session.id), 'La session a démarré.', true);
  }

  remindParticipants(session: Session): void {
    if (!this.canRemind(session)) return;
    this.runAction(session, () => this.scheduleApi.remind(session.id), 'Rappel envoyé aux participants.', false);
  }

  cancelSession(session: Session): void {
    if (!this.canCancel(session)) return;
    this.runAction(
      session,
      () => this.scheduleApi.update(session.id, { status: 'cancelled' }),
      'Session annulée.',
      true,
    );
  }

  completeSession(session: Session): void {
    if (!this.canComplete(session)) return;
    this.runAction(
      session,
      () => this.scheduleApi.update(session.id, { status: 'completed' }),
      'Session terminée.',
      true,
    );
  }

  askDelete(session: Session): void {
    if (this.canDelete(session)) this.confirmDeleteId.set(session.id);
  }

  deleteSession(session: Session): void {
    if (!this.canDelete(session)) return;
    this.runAction(session, () => this.scheduleApi.delete(session.id), 'Session supprimée.', true);
  }

  private runAction(
    session: Session,
    action: () => Observable<unknown>,
    successText: string,
    closeDetails: boolean,
  ): void {
    if (this.actionBusyId()) return;
    this.actionBusyId.set(session.id);
    this.notice.set(null);
    action().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.actionBusyId.set(null);
        this.confirmDeleteId.set(null);
        this.notice.set({ kind: 'ok', text: successText });
        if (closeDetails) this.selectedSession.set(null);
        this.load$.next();
      },
      error: (err: ApiError) => {
        this.actionBusyId.set(null);
        this.notice.set({
          kind: 'err',
          text: err.status === 409 ? `Conflit de session : ${err.message}` : err.message,
        });
      },
    });
  }

  private emptyDraft(): SessionDraft {
    return { title: '', courseId: '', type: 'live', startsAt: '', endsAt: '', roomOrUrl: '' };
  }

  private onSessionStarted(event: RealtimeSession): void {
    this.notice.set({ kind: 'ok', text: `${event.title ?? 'Une session'} vient de démarrer.` });
    if (event.id) {
      this.sessions.update(sessions => sessions.map(session =>
        session.id === event.id ? { ...session, status: 'live' } : session,
      ));
    }
    this.load$.next();
  }
}
