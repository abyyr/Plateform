import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, forkJoin, of, Subject, switchMap, tap } from 'rxjs';
import { ATTEMPT_STATUS_LABELS, QUIZ_STATUS_LABELS, QUIZ_TYPE_LABELS } from '../../../core/quiz/quiz-labels';
import { toAmount } from '../../../core/utils/money';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { QuizAttempt, QuizListQuery, QuizStats, QuizSummary, QuizType } from '../../../data-access/models/quiz.model';
import { QuizzesApi } from '../../../data-access/quizzes/quizzes.api';

@Component({
  selector: 'app-exams',
  standalone: true,
  imports: [DecimalPipe, DatePipe],
  templateUrl: './exams.component.html',
  styleUrl: './exams.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExamsComponent implements OnInit {
  private readonly api = inject(QuizzesApi);
  private readonly coursesApi = inject(CoursesApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly typeLabels = QUIZ_TYPE_LABELS;
  readonly statusLabels = QUIZ_STATUS_LABELS;
  readonly attemptLabels = ATTEMPT_STATUS_LABELS;
  readonly toNumber = toAmount;
  /** Onglets = filtre serveur sur `type`. */
  readonly tabs: readonly { id: 'all' | QuizType; label: string }[] = [
    { id: 'all', label: 'Tous' }, { id: 'qcm', label: 'QCM' }, { id: 'quiz', label: 'Quiz' }, { id: 'exam', label: 'Examens' }, { id: 'assignment', label: 'Devoirs' },
  ];

  readonly filter = signal<'all' | QuizType>('all');
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = 15;

  readonly items = signal<QuizSummary[]>([]);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly stats = signal<Record<string, QuizStats>>({});
  readonly courseTitles = signal<Record<string, string>>({});
  readonly attemptsTotal = signal<number | null>(null);

  // Détail d'un quiz
  readonly detail = signal<QuizSummary | null>(null);
  readonly detailAttempts = signal<QuizAttempt[]>([]);
  readonly detailPage = signal(1);
  readonly detailPages = signal(0);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);

  private readonly load$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  ngOnInit(): void {
    this.load$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(() =>
          this.api.list(this.buildQuery()).pipe(
            catchError((err: ApiError) => {
              this.error.set(err.message);
              this.loading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(res => {
        this.items.set(res.items);
        this.total.set(res.total);
        this.totalPages.set(res.totalPages);
        this.loading.set(false);
        // Statistiques par quiz fournies par l'API (GET /quizzes/{id}/stats).
        if (res.items.length > 0) {
          forkJoin(res.items.map(q => this.api.stats(q.id).pipe(catchError(() => of(null))))).subscribe(list =>
            this.stats.set(Object.fromEntries(list.filter((s): s is QuizStats => s !== null).map(s => [s.quizId, s]))),
          );
        }
      });

    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(value => {
        this.search.set(value);
        this.page.set(1);
        this.load$.next();
      });

    this.api.attempts({ pageSize: 1 }).subscribe({ next: r => this.attemptsTotal.set(r.total), error: () => this.attemptsTotal.set(null) });
    // Titres des cours (le quiz ne contient que courseId).
    this.coursesApi.list({ pageSize: 100 }).subscribe({
      next: r => this.courseTitles.set(Object.fromEntries(r.items.map(c => [c.id, c.title]))),
      error: () => this.courseTitles.set({}),
    });
    this.load$.next();
  }

  private buildQuery(): QuizListQuery {
    const type = this.filter();
    return { page: this.page(), pageSize: this.pageSize, ...(this.search() ? { search: this.search() } : {}), ...(type !== 'all' ? { type } : {}) };
  }

  reload(): void {
    this.load$.next();
  }
  setFilter(f: 'all' | QuizType): void {
    this.filter.set(f);
    this.page.set(1);
    this.load$.next();
  }
  onSearch(value: string): void {
    this.search$.next(value.trim());
  }
  goToPage(p: number): void {
    if (p < 1 || p > this.totalPages()) return;
    this.page.set(p);
    this.load$.next();
  }

  courseTitle(q: QuizSummary): string {
    return this.courseTitles()[q.courseId] ?? '—';
  }
  attemptCount(q: QuizSummary): string {
    return Array.isArray(q.attempts) ? String(q.attempts.length) : '—';
  }

  // ── Détail ──
  openDetail(q: QuizSummary): void {
    this.detail.set(q);
    this.detailPage.set(1);
    this.loadDetail();
  }
  loadDetail(): void {
    const q = this.detail();
    if (!q) return;
    this.detailLoading.set(true);
    this.detailError.set(null);
    this.api.attempts({ quizId: q.id, page: this.detailPage(), pageSize: 10 }).subscribe({
      next: res => {
        this.detailAttempts.set(res.items);
        this.detailPages.set(res.totalPages);
        this.detailLoading.set(false);
      },
      error: (err: ApiError) => {
        this.detailError.set(err.message);
        this.detailLoading.set(false);
      },
    });
  }
  goToDetailPage(p: number): void {
    if (p < 1 || p > this.detailPages()) return;
    this.detailPage.set(p);
    this.loadDetail();
  }
}
