import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { LIVE_STATUS_LABELS, liveErrorMessage } from '../../../core/utils/live';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Course } from '../../../data-access/models/course.model';
import { LiveSession, LiveSessionStatus } from '../../../data-access/models/live-session.model';
import { LiveSessionService } from '../../../data-access/live-sessions/live-session.service';
import { LiveParticipantsDialogComponent } from '../../../shared/components/live-participants-dialog/live-participants-dialog.component';

@Component({
  selector: 'app-admin-live',
  standalone: true,
  imports: [DatePipe, RouterLink, LiveParticipantsDialogComponent],
  templateUrl: './admin-live.component.html',
  styleUrl: './admin-live.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLiveComponent implements OnInit {
  readonly service = inject(LiveSessionService);
  private readonly coursesApi = inject(CoursesApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly labels = LIVE_STATUS_LABELS;
  readonly tabs: readonly { id: LiveSessionStatus | 'all'; label: string }[] = [
    { id: 'all', label: 'Toutes' }, { id: 'scheduled', label: 'À venir' }, { id: 'live', label: 'En cours' }, { id: 'ended', label: 'Terminées' }, { id: 'cancelled', label: 'Annulées' },
  ];
  readonly tab = signal<LiveSessionStatus | 'all'>('all');
  readonly courseFilter = signal('');
  readonly search = signal('');
  readonly page = signal(1);
  readonly courses = signal<Course[]>([]);
  readonly confirmCancelId = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly participantsFor = signal<LiveSession | null>(null);
  private readonly search$ = new Subject<string>();

  ngOnInit(): void {
    this.coursesApi.list({ pageSize: 100 }).subscribe({ next: r => this.courses.set(r.items), error: () => this.courses.set([]) });
    this.search$.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe(v => {
      this.search.set(v);
      this.page.set(1);
      this.reload();
    });
    this.reload();
  }

  reload(): void {
    const status = this.tab();
    this.service.load({
      page: this.page(),
      pageSize: 15,
      ...(status !== 'all' ? { status } : {}),
      ...(this.courseFilter() ? { courseId: this.courseFilter() } : {}),
      ...(this.search() ? { search: this.search() } : {}),
      sortBy: 'scheduledAt',
      sortDirection: 'desc',
    });
  }
  setTab(t: LiveSessionStatus | 'all'): void {
    this.tab.set(t);
    this.page.set(1);
    this.reload();
  }
  setCourse(v: string): void {
    this.courseFilter.set(v);
    this.page.set(1);
    this.reload();
  }
  onSearch(v: string): void {
    this.search$.next(v.trim());
  }
  goToPage(p: number): void {
    if (p < 1 || p > this.service.totalPages()) return;
    this.page.set(p);
    this.reload();
  }

  cancel(s: LiveSession): void {
    if (this.busyId()) return;
    this.busyId.set(s.id);
    this.notice.set(null);
    this.service.cancel(s.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.confirmCancelId.set(null);
        this.notice.set({ kind: 'ok', text: 'Session annulée, les étudiants sont notifiés.' });
        this.reload();
      },
      error: (err: ApiError) => {
        this.busyId.set(null);
        this.confirmCancelId.set(null);
        this.notice.set({ kind: 'err', text: liveErrorMessage(err) });
        if (err.status === 409 || err.status === 404) this.reload();
      },
    });
  }
}
