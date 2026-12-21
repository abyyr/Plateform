import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, Observable, Subject, switchMap, tap } from 'rxjs';
import { ApiError } from '../../../data-access/models/api.model';
import { Review, ReviewStatus } from '../../../data-access/models/review.model';
import { ReviewsApi } from '../../../data-access/reviews/reviews.api';

@Component({
  selector: 'app-moderation',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './moderation.component.html',
  styleUrl: './moderation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModerationComponent implements OnInit {
  private readonly reviewsApi = inject(ReviewsApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly statuses: readonly { id: ReviewStatus; label: string }[] = [
    { id: 'pending', label: 'En attente' },
    { id: 'approved', label: 'Approuvés' },
    { id: 'rejected', label: 'Rejetés' },
    { id: 'reported', label: 'Signalés' },
  ];
  readonly filter = signal<ReviewStatus>('pending');
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = 20;

  readonly reviews = signal<Review[]>([]);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly rejectId = signal<string | null>(null);
  readonly rejectReason = signal('');
  readonly rejectError = signal<string | null>(null);
  readonly confirmDeleteId = signal<string | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);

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
          this.reviewsApi
            .list({
              page: this.page(),
              pageSize: this.pageSize,
              status: this.filter(),
              ...(this.search() ? { search: this.search() } : {}),
            })
            .pipe(
              catchError((err: ApiError) => {
                this.error.set(this.errorMessage(err));
                this.loading.set(false);
                return EMPTY;
              }),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        const lastPage = Math.max(1, result.totalPages);
        if (this.page() > lastPage) {
          this.page.set(lastPage);
          this.load$.next();
          return;
        }
        this.reviews.set(result.items);
        this.total.set(result.total);
        this.totalPages.set(result.totalPages);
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
  }

  setFilter(status: ReviewStatus): void {
    this.filter.set(status);
    this.page.set(1);
    this.rejectId.set(null);
    this.confirmDeleteId.set(null);
    this.load$.next();
  }

  onSearch(value: string): void {
    const search = value.trim();
    this.search.set(search);
    this.search$.next(search);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages()) return;
    this.page.set(page);
    this.load$.next();
  }

  reload(): void {
    this.load$.next();
  }

  ratingLabel(rating: number): string {
    return `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}`;
  }

  statusLabel(status: ReviewStatus): string {
    return {
      pending: 'En attente',
      approved: 'Approuvé',
      rejected: 'Rejeté',
      reported: 'Signalé',
    }[status];
  }

  approve(review: Review): void {
    this.runAction(review.id, () => this.reviewsApi.approve(review.id), 'Avis approuvé.');
  }

  openReject(review: Review): void {
    this.rejectId.set(review.id);
    this.rejectReason.set('');
    this.rejectError.set(null);
    this.confirmDeleteId.set(null);
  }

  reject(review: Review): void {
    const reason = this.rejectReason().trim();
    if (!reason) {
      this.rejectError.set('Le motif du rejet est obligatoire.');
      return;
    }
    this.runAction(
      review.id,
      () => this.reviewsApi.reject(review.id, reason),
      'Avis rejeté.',
      () => {
        this.rejectId.set(null);
        this.rejectReason.set('');
        this.rejectError.set(null);
      },
    );
  }

  ignoreReport(review: Review): void {
    this.runAction(review.id, () => this.reviewsApi.ignoreReport(review.id), 'Signalement ignoré : avis réapprouvé.');
  }

  askDelete(review: Review): void {
    this.rejectId.set(null);
    this.confirmDeleteId.set(review.id);
  }

  delete(review: Review): void {
    this.runAction(
      review.id,
      () => this.reviewsApi.delete(review.id),
      'Avis supprimé.',
      () => this.confirmDeleteId.set(null),
    );
  }

  private runAction(
    id: string,
    action: () => Observable<unknown>,
    successText: string,
    onSuccess?: () => void,
  ): void {
    if (this.busyId()) return;
    this.busyId.set(id);
    this.notice.set(null);
    this.rejectError.set(null);
    action().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busyId.set(null);
        onSuccess?.();
        this.notice.set({ kind: 'ok', text: successText });
        this.load$.next();
      },
      error: (err: ApiError) => {
        this.busyId.set(null);
        const reasonError = err.status === 422 ? err.details?.['reason']?.[0] : undefined;
        if (this.rejectId() === id && reasonError) {
          this.rejectError.set(reasonError);
          return;
        }
        this.notice.set({
          kind: 'err',
          text: this.errorMessage(err),
        });
      },
    });
  }

  private errorMessage(error: ApiError): string {
    if (error.status === 403) return 'Votre compte n’est pas autorisé à effectuer cette action.';
    return error.message;
  }
}
