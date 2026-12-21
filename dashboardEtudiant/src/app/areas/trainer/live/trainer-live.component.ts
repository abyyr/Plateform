import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { isoToLocalInput, LIVE_STATUS_LABELS, liveErrorMessage, localInputToIso } from '../../../core/utils/live';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Course } from '../../../data-access/models/course.model';
import { LiveSession, LiveSessionStatus } from '../../../data-access/models/live-session.model';
import { LiveSessionService } from '../../../data-access/live-sessions/live-session.service';
import { LiveParticipantsDialogComponent } from '../../../shared/components/live-participants-dialog/live-participants-dialog.component';

interface Draft {
  id: string | null;
  courseId: string;
  title: string;
  description: string;
  scheduledAt: string; // valeur d'un <input type="datetime-local"> (heure locale)
  durationMinutes: number;
  maxParticipants: number;
  recordingEnabled: boolean;
}
type PendingAction = { id: string; kind: 'start' | 'cancel' | 'end' } | null;

@Component({
  selector: 'app-trainer-live',
  standalone: true,
  imports: [DatePipe, RouterLink, LiveParticipantsDialogComponent],
  templateUrl: './trainer-live.component.html',
  styleUrl: './trainer-live.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainerLiveComponent implements OnInit {
  readonly service = inject(LiveSessionService);
  private readonly coursesApi = inject(CoursesApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly labels = LIVE_STATUS_LABELS;
  readonly tabs: readonly { id: LiveSessionStatus; label: string }[] = [
    { id: 'scheduled', label: 'À venir' },
    { id: 'live', label: 'En cours' },
    { id: 'ended', label: 'Terminées' },
    { id: 'cancelled', label: 'Annulées' },
  ];

  readonly tab = signal<LiveSessionStatus>('scheduled');
  readonly courseFilter = signal('');
  readonly page = signal(1);
  readonly courses = signal<Course[]>([]);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly pending = signal<PendingAction>(null);
  readonly busyId = signal<string | null>(null);
  readonly participantsFor = signal<LiveSession | null>(null);

  readonly draft = signal<Draft | null>(null);
  readonly draftBusy = signal(false);
  readonly draftErrors = signal<string[]>([]);

  ngOnInit(): void {
    this.coursesApi.list({ pageSize: 100 }).subscribe({
      next: res => {
        this.courses.set(res.items);
        // « Planifier une session live » depuis Mes cours : /trainer/live?courseId=…&new=1
        const params = this.route.snapshot.queryParamMap;
        if (params.get('new') && params.get('courseId')) this.openCreate(params.get('courseId') ?? '');
      },
      error: () => this.courses.set([]),
    });
    this.reload();
  }

  reload(): void {
    this.service.load({
      page: this.page(),
      pageSize: 10,
      status: this.tab(),
      ...(this.courseFilter() ? { courseId: this.courseFilter() } : {}),
      sortBy: 'scheduledAt',
      sortDirection: this.tab() === 'ended' || this.tab() === 'cancelled' ? 'desc' : 'asc',
    });
  }
  setTab(tab: LiveSessionStatus): void {
    this.tab.set(tab);
    this.page.set(1);
    this.pending.set(null);
    this.reload();
  }
  setCourse(value: string): void {
    this.courseFilter.set(value);
    this.page.set(1);
    this.reload();
  }
  goToPage(page: number): void {
    if (page < 1 || page > this.service.totalPages()) return;
    this.page.set(page);
    this.reload();
  }

  // ── Confirmation puis action (bouton désactivé pendant l'appel : idempotence côté interface) ──
  ask(id: string, kind: 'start' | 'cancel' | 'end'): void {
    this.pending.set({ id, kind });
  }
  isAsking(id: string, kind: string): boolean {
    const p = this.pending();
    return p?.id === id && p.kind === kind;
  }
  confirm(session: LiveSession): void {
    const action = this.pending();
    if (!action || action.id !== session.id || this.busyId()) return;
    this.busyId.set(session.id);
    this.notice.set(null);
    const request$: Observable<unknown> =
      action.kind === 'start' ? this.service.start(session.id) : action.kind === 'cancel' ? this.service.cancel(session.id) : this.service.end(session.id);
    request$.subscribe({
      next: () => {
        this.busyId.set(null);
        this.pending.set(null);
        if (action.kind === 'start') {
          void this.router.navigate(['/live', session.id]); // le formateur entre directement dans la salle
          return;
        }
        this.notice.set({ kind: 'ok', text: action.kind === 'cancel' ? 'Session annulée, les étudiants sont notifiés.' : 'Session terminée.' });
        this.reload();
      },
      error: (err: ApiError) => {
        this.busyId.set(null);
        this.pending.set(null);
        this.notice.set({ kind: 'err', text: liveErrorMessage(err) });
        if (err.status === 409 || err.status === 404) this.reload(); // l'état serveur a changé
      },
    });
  }

  // ── Création / modification ──
  openCreate(courseId = ''): void {
    this.draftErrors.set([]);
    const inOneHour = new Date(Date.now() + 3600000);
    inOneHour.setMinutes(0, 0, 0);
    this.draft.set({
      id: null,
      courseId: courseId || this.courses()[0]?.id || '',
      title: '',
      description: '',
      scheduledAt: isoToLocalInput(inOneHour.toISOString()),
      durationMinutes: 60,
      maxParticipants: 100,
      recordingEnabled: false,
    });
  }
  openEdit(s: LiveSession): void {
    this.draftErrors.set([]);
    this.draft.set({
      id: s.id,
      courseId: s.courseId,
      title: s.title,
      description: s.description ?? '',
      scheduledAt: isoToLocalInput(s.scheduledAt),
      durationMinutes: s.durationMinutes,
      maxParticipants: s.maxParticipants,
      recordingEnabled: s.recordingEnabled,
    });
  }
  patch(change: Partial<Draft>): void {
    this.draft.update(d => (d ? { ...d, ...change } : d));
  }
  closeDraft(): void {
    this.draft.set(null);
    if (this.route.snapshot.queryParamMap.get('new')) void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  save(): void {
    const d = this.draft();
    if (!d || this.draftBusy()) return;
    const errors: string[] = [];
    if (!d.id && !d.courseId) errors.push('Choisissez un de vos cours.');
    if (!d.title.trim()) errors.push('Le titre est obligatoire.');
    if (!d.scheduledAt || new Date(d.scheduledAt).getTime() <= Date.now()) errors.push('La date et l’heure doivent être dans le futur.');
    if (!Number.isInteger(d.durationMinutes) || d.durationMinutes < 5 || d.durationMinutes > 480) errors.push('La durée doit être comprise entre 5 et 480 minutes.');
    if (!Number.isInteger(d.maxParticipants) || d.maxParticipants < 2 || d.maxParticipants > 500) errors.push('Le nombre maximum de participants doit être compris entre 2 et 500.');
    this.draftErrors.set(errors);
    if (errors.length) return;

    const body = {
      title: d.title.trim(),
      description: d.description.trim() || null,
      scheduledAt: localInputToIso(d.scheduledAt), // envoyé en ISO 8601 UTC
      durationMinutes: d.durationMinutes,
      maxParticipants: d.maxParticipants,
      recordingEnabled: d.recordingEnabled,
    };
    this.draftBusy.set(true);
    (d.id ? this.service.update(d.id, body) : this.service.create(d.courseId, body)).subscribe({
      next: () => {
        this.draftBusy.set(false);
        this.closeDraft();
        this.notice.set({ kind: 'ok', text: d.id ? 'Session modifiée, les étudiants sont notifiés.' : 'Session planifiée, les étudiants inscrits sont notifiés.' });
        this.tab.set('scheduled');
        this.reload();
      },
      error: (err: ApiError) => {
        this.draftBusy.set(false);
        this.draftErrors.set(
          err.status === 422 ? Object.entries(err.details ?? {}).flatMap(([field, msgs]) => msgs.map(m => `${field} : ${m}`)) : [liveErrorMessage(err)],
        );
      },
    });
  }
}
