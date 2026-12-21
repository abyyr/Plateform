import { inject, Injectable, signal } from '@angular/core';
import { forkJoin, Observable, tap } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { ApiError, Paginated } from '../models/api.model';
import {
  LiveJoinResponse, LiveSession, LiveSessionListQuery, LiveSessionParticipant, LiveSessionRequest, LiveStartResponse, RoomState,
} from '../models/live-session.model';

/** Sessions live : appels API + état partagé (liste, détail, état de la salle). */
@Injectable({ providedIn: 'root' })
export class LiveSessionService {
  private readonly api = inject(ApiClient);

  readonly items = signal<LiveSession[]>([]);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly detail = signal<LiveSession | null>(null);
  readonly roomState = signal<RoomState>('idle');

  /** Charge une page (scope automatique selon le rôle : admin = tout, trainer = les siennes, student = ses cours). */
  load(query: LiveSessionListQuery = {}): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.list<LiveSession>('/live-sessions', { ...query }).subscribe({
      next: (res: Paginated<LiveSession>) => {
        this.items.set(res.items);
        this.total.set(res.total);
        this.totalPages.set(res.totalPages);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(err.message);
        this.loading.set(false);
      },
    });
  }

  /** Sessions en cours PUIS planifiées, fusionnées (« Rejoindre » visible dès qu'une session démarre, sans changer d'onglet). */
  loadActive(): void {
    this.loading.set(true);
    this.error.set(null);
    const list = (status: 'live' | 'scheduled') =>
      this.api.list<LiveSession>('/live-sessions', { status, pageSize: 50, sortBy: 'scheduledAt', sortDirection: 'asc' });
    forkJoin([list('live'), list('scheduled')]).subscribe({
      next: ([live, scheduled]) => {
        this.items.set([...live.items, ...scheduled.items]);
        this.total.set(live.total + scheduled.total);
        this.totalPages.set(1);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(err.message);
        this.loading.set(false);
      },
    });
  }

  get(id: string): Observable<LiveSession> {
    return this.api.get<LiveSession>(`/live-sessions/${id}`).pipe(tap(s => this.detail.set(s)));
  }
  create(courseId: string, body: LiveSessionRequest): Observable<LiveSession> {
    return this.api.post(`/courses/${courseId}/live-sessions`, body);
  }
  update(id: string, body: Partial<LiveSessionRequest>): Observable<LiveSession> {
    return this.api.patch(`/live-sessions/${id}`, body);
  }
  cancel(id: string): Observable<LiveSession> {
    return this.api.patch(`/live-sessions/${id}/cancel`);
  }
  start(id: string): Observable<LiveStartResponse> {
    return this.api.post(`/live-sessions/${id}/start`);
  }
  join(id: string): Observable<LiveJoinResponse> {
    return this.api.post(`/live-sessions/${id}/join`);
  }
  leave(id: string): Observable<void> {
    return this.api.post(`/live-sessions/${id}/leave`);
  }
  end(id: string): Observable<LiveSession> {
    return this.api.post(`/live-sessions/${id}/end`);
  }
  participants(id: string, page = 1, pageSize = 50): Observable<Paginated<LiveSessionParticipant>> {
    return this.api.list<LiveSessionParticipant>(`/live-sessions/${id}/participants`, { page, pageSize });
  }
  /** CSV de présence (blob). Le nom de fichier de l'API n'est lisible que si le CORS expose Content-Disposition. */
  exportAttendance(id: string): Observable<{ blob: Blob; filename: string | null }> {
    return this.api.downloadFile(`/live-sessions/${id}/attendance/export`);
  }
}
