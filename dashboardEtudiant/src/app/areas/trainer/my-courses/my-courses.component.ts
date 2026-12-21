import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, forkJoin, of, Subject, switchMap, tap } from 'rxjs';
import { actionErrorMessage, availableActions, STATUS_LABELS } from '../../../core/courses/course-status';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Course, CourseListQuery, CourseStatus } from '../../../data-access/models/course.model';
import { Review } from '../../../data-access/models/review.model';
import { ReviewsApi } from '../../../data-access/reviews/reviews.api';

type StatusFilter = 'all' | CourseStatus;
interface Counts { published: number; draft: number; pending: number; rejected: number }

@Component({
  selector: 'app-my-courses',
  standalone: true,
  imports: [RouterLink, DecimalPipe],
  templateUrl: './my-courses.component.html',
  styleUrl: './my-courses.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyCoursesComponent implements OnInit {
  private readonly coursesApi = inject(CoursesApi);
  private readonly reviewsApi = inject(ReviewsApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly tabs: readonly { id: StatusFilter; label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'published', label: 'Publiés' },
    { id: 'draft', label: 'Brouillons' },
    { id: 'pending', label: 'En validation' },
    { id: 'rejected', label: 'Rejetés' },
  ];
  readonly statusLabels = STATUS_LABELS;

  readonly filter = signal<StatusFilter>('all');
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = 12;

  readonly items = signal<Course[]>([]);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly counts = signal<Counts | null>(null);

  readonly busyId = signal<string | null>(null);
  readonly confirmDeleteId = signal<string | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);

  readonly reviewCourseId = signal<string | null>(null);
  readonly courseReviews = signal<Review[]>([]);
  readonly reviewPage = signal(1);
  readonly reviewTotal = signal(0);
  readonly reviewTotalPages = signal(0);
  readonly reviewLoading = signal(false);
  readonly reviewError = signal<string | null>(null);
  readonly reviewNotice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly replyingReviewId = signal<string | null>(null);
  readonly replyDraft = signal('');
  readonly replyBusyId = signal<string | null>(null);
  readonly replyError = signal<string | null>(null);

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
          // GET /courses est automatiquement limité aux cours du formateur connecté.
          this.coursesApi.list(this.buildQuery()).pipe(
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
      });

    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(value => {
        this.search.set(value);
        this.page.set(1);
        this.load$.next();
      });

    this.load$.next();
    this.loadCounts();
  }

  private buildQuery(): CourseListQuery {
    const status = this.filter();
    return {
      page: this.page(),
      pageSize: this.pageSize,
      sortBy: 'createdAt',
      sortDirection: 'desc',
      ...(this.search() ? { search: this.search() } : {}),
      ...(status !== 'all' ? { status } : {}),
    };
  }

  /** Compteurs fournis par l'API (total par statut sur MES cours). */
  private loadCounts(): void {
    const total = (status: CourseStatus) => this.coursesApi.list({ pageSize: 1, status }).pipe(catchError(() => of(null)));
    forkJoin([total('published'), total('draft'), total('pending'), total('rejected')]).subscribe(r => {
      this.counts.set(r.some(x => x === null) ? null : { published: r[0]!.total, draft: r[1]!.total, pending: r[2]!.total, rejected: r[3]!.total });
    });
  }

  reload(): void {
    this.load$.next();
  }
  setFilter(filter: StatusFilter): void {
    this.filter.set(filter);
    this.page.set(1);
    this.load$.next();
  }
  onSearch(value: string): void {
    this.search$.next(value.trim());
  }
  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages()) return;
    this.page.set(page);
    this.load$.next();
  }

  toggleReviews(course: Course): void {
    if (this.reviewCourseId() === course.id) {
      this.reviewCourseId.set(null);
      this.replyingReviewId.set(null);
      return;
    }
    this.reviewCourseId.set(course.id);
    this.reviewPage.set(1);
    this.reviewNotice.set(null);
    this.loadCourseReviews(course.id);
  }

  reloadCourseReviews(): void {
    const courseId = this.reviewCourseId();
    if (courseId) this.loadCourseReviews(courseId);
  }

  goToReviewsPage(page: number): void {
    if (page < 1 || page > this.reviewTotalPages()) return;
    this.reviewPage.set(page);
    this.reloadCourseReviews();
  }

  private loadCourseReviews(courseId: string): void {
    this.reviewLoading.set(true);
    this.reviewError.set(null);
    this.reviewsApi.list({ courseId, page: this.reviewPage(), pageSize: 5 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => {
          this.courseReviews.set(result.items);
          this.reviewTotal.set(result.total);
          this.reviewTotalPages.set(result.totalPages);
          this.reviewLoading.set(false);
        },
        error: (err: ApiError) => {
          this.reviewError.set(err.status === 403 ? 'Vous ne pouvez consulter que les avis de vos propres cours.' : err.message);
          this.reviewLoading.set(false);
        },
      });
  }

  startReply(review: Review): void {
    this.replyingReviewId.set(review.id);
    this.replyDraft.set(review.reply ?? '');
    this.replyError.set(null);
    this.reviewNotice.set(null);
  }

  sendReply(review: Review): void {
    const reply = this.replyDraft().trim();
    if (!reply) {
      this.replyError.set('La réponse est obligatoire.');
      return;
    }
    if (this.replyBusyId()) return;
    this.replyBusyId.set(review.id);
    this.replyError.set(null);
    this.reviewsApi.reply(review.id, reply).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.replyBusyId.set(null);
        this.replyingReviewId.set(null);
        this.replyDraft.set('');
        this.reviewNotice.set({ kind: 'ok', text: 'Réponse publiée.' });
        this.loadCourseReviews(review.courseId);
      },
      error: (err: ApiError) => {
        this.replyBusyId.set(null);
        this.replyError.set(
          err.status === 422 && err.details?.['reply']?.[0]
            ? err.details['reply'][0]
            : err.status === 403
              ? 'Vous ne pouvez répondre qu’aux avis de vos propres cours.'
              : err.message,
        );
      },
    });
  }

  ratingLabel(rating: number): string {
    return `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}`;
  }

  reviewStatusLabel(status: Review['status']): string {
    return {
      pending: 'En attente',
      approved: 'Approuvé',
      rejected: 'Rejeté',
      reported: 'Signalé',
    }[status];
  }

  canSubmit(course: Course): boolean {
    return availableActions('trainer', course.status).includes('submit');
  }

  submit(course: Course): void {
    if (this.busyId()) return;
    this.busyId.set(course.id);
    this.notice.set(null);
    this.coursesApi.submit(course.id).subscribe({
      next: () => this.afterAction('Cours soumis pour validation.'),
      error: (err: ApiError) => this.afterError(err),
    });
  }

  delete(course: Course): void {
    if (this.busyId()) return;
    this.busyId.set(course.id);
    this.notice.set(null);
    this.coursesApi.delete(course.id).subscribe({
      next: () => this.afterAction('Cours supprimé.'),
      error: (err: ApiError) => this.afterError(err),
    });
  }

  private afterAction(text: string): void {
    this.busyId.set(null);
    this.confirmDeleteId.set(null);
    this.notice.set({ kind: 'ok', text });
    this.load$.next();
    this.loadCounts();
  }

  private afterError(err: ApiError): void {
    this.busyId.set(null);
    this.confirmDeleteId.set(null);
    this.notice.set({ kind: 'err', text: actionErrorMessage(err) });
    // 409 / 404 : l'état serveur diffère de l'affichage, on resynchronise.
    if (err.status === 409 || err.status === 404) {
      this.load$.next();
      this.loadCounts();
    }
  }
}
