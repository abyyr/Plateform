import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, forkJoin, of, Subject, switchMap, tap } from 'rxjs';
import { LEVEL_LABELS } from '../../../core/courses/course-status';
import { CategoriesApi } from '../../../data-access/categories/categories.api';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Category, Chapter, Course } from '../../../data-access/models/course.model';
import { Enrollment, EnrollmentListQuery, EnrollmentStatus } from '../../../data-access/models/enrollment.model';
import { CourseProgress } from '../../../data-access/models/progress.model';
import { ProgressApi } from '../../../data-access/progress/progress.api';
import { EnrollmentsApi } from '../../../data-access/enrollments/enrollments.api';
import { PaymentsApi } from '../../../data-access/payments/payments.api';
import { AuthService } from '../../../core/auth/auth.service';
import { Review, ReviewStatus } from '../../../data-access/models/review.model';
import { ReviewsApi } from '../../../data-access/reviews/reviews.api';

@Component({
  selector: 'app-my-courses',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './my-courses.component.html',
  styleUrl: './my-courses.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyCoursesComponent implements OnInit {
  private readonly coursesApi = inject(CoursesApi);
  private readonly categoriesApi = inject(CategoriesApi);
  private readonly enrollmentsApi = inject(EnrollmentsApi);
  private readonly paymentsApi = inject(PaymentsApi);
  private readonly progressApi = inject(ProgressApi);
  private readonly reviewsApi = inject(ReviewsApi);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly levelLabels = LEVEL_LABELS;
  readonly tab=signal('tous');
  readonly view=signal<'grid'|'list'>('grid');
  readonly search=signal('');

  // ── Mes cours (GET /enrollments du scope étudiant + GET /progress/me) ──
  readonly myItems = signal<Enrollment[]>([]);
  readonly myTotal = signal(0);
  readonly myPages = signal(0);
  readonly myPage = signal(1);
  readonly myLoading = signal(true);
  readonly myError = signal<string | null>(null);
  private readonly progressList = signal<CourseProgress[]>([]);
  private readonly mySearch = signal('');
  private readonly myLoad$ = new Subject<void>();
  private readonly mySearch$ = new Subject<string>();

  // ── Lecture d'un cours ──
  readonly reading = signal<Enrollment | null>(null);
  readonly readerLoading = signal(false);
  readonly readerChapters = signal<Chapter[]>([]);
  readonly readerProgress = signal<CourseProgress | null>(null);
  readonly readerError = signal<{ message: string; needsEnrollment: boolean } | null>(null);
  readonly progressRefreshing = signal(false);

  // ── Catalogue (cours publiés) ──
  readonly catalogue = signal<Course[]>([]);
  readonly catTotal = signal(0);
  readonly catPages = signal(0);
  readonly catPage = signal(1);
  readonly catLoading = signal(false);
  readonly catError = signal<string | null>(null);
  readonly catCategory = signal('');
  readonly categories = signal<Category[]>([]);
  private readonly catSearch = signal('');
  private readonly load$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  // ── Détail d'un cours ──
  readonly detail = signal<Course | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);
  readonly detailChapters = signal<Chapter[] | null>(null);
  readonly chaptersMessage = signal<string | null>(null);

  // ── Avis du cours lu ──
  readonly approvedReviews = signal<Review[]>([]);
  readonly ownReview = signal<Review | null>(null);
  readonly reviewPage = signal(1);
  readonly reviewTotal = signal(0);
  readonly reviewTotalPages = signal(0);
  readonly reviewLoading = signal(false);
  readonly reviewError = signal<string | null>(null);
  readonly reviewNotice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly reviewRating = signal(5);
  readonly reviewComment = signal('');
  readonly reviewRatingError = signal<string | null>(null);
  readonly reviewCommentError = signal<string | null>(null);
  readonly reviewBusy = signal(false);
  readonly reportingReviewId = signal<string | null>(null);
  readonly reportReason = signal('');
  readonly reportBusyId = signal<string | null>(null);
  readonly reportFieldError = signal<string | null>(null);

  ngOnInit(): void {
    this.load$
      .pipe(
        tap(() => {
          this.catLoading.set(true);
          this.catError.set(null);
        }),
        switchMap(() =>
          // Un étudiant ne reçoit que les cours publiés (filtré par le backend).
          this.coursesApi
            .list({
              page: this.catPage(),
              pageSize: 12,
              sortBy: 'createdAt',
              sortDirection: 'desc',
              ...(this.catSearch() ? { search: this.catSearch() } : {}),
              ...(this.catCategory() ? { category: this.catCategory() } : {}),
            })
            .pipe(
              catchError((err: ApiError) => {
                this.catError.set(err.message);
                this.catLoading.set(false);
                return EMPTY;
              }),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(res => {
        this.catalogue.set(res.items);
        this.catTotal.set(res.total);
        this.catPages.set(res.totalPages);
        this.catLoading.set(false);
      });

    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(value => {
        this.catSearch.set(value);
        this.catPage.set(1);
        this.load$.next();
      });

    // « Mes cours » : filtres (onglet, recherche, page) envoyés au serveur ; progression via GET /progress/me.
    this.myLoad$
      .pipe(
        tap(() => {
          this.myLoading.set(true);
          this.myError.set(null);
        }),
        switchMap(() =>
          forkJoin({
            enrollments: this.enrollmentsApi.list(this.myQuery()),
            // Une progression indisponible ne doit pas empêcher d'afficher les inscriptions.
            progress: this.progressApi.me().pipe(catchError(() => of([] as CourseProgress[]))),
          }).pipe(
            catchError((err: ApiError) => {
              this.myError.set(err.message);
              this.myLoading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ enrollments, progress }) => {
        this.myItems.set(enrollments.items);
        this.myTotal.set(enrollments.total);
        this.myPages.set(enrollments.totalPages);
        this.progressList.set(progress);
        this.myLoading.set(false);
      });

    this.mySearch$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(value => {
        this.mySearch.set(value);
        this.myPage.set(1);
        this.myLoad$.next();
      });

    this.categoriesApi.list().subscribe({ next: c => this.categories.set(c), error: () => this.categories.set([]) });
    this.myLoad$.next();
  }

  private myQuery(): EnrollmentListQuery {
    // Onglets = filtres serveur sur le statut de l'inscription (« En cours » = active, « Terminés » = completed).
    const status: EnrollmentStatus | undefined = this.tab() === 'en-cours' ? 'active' : this.tab() === 'terminé' ? 'completed' : undefined;
    return { page: this.myPage(), pageSize: 12, ...(status ? { status } : {}), ...(this.mySearch() ? { search: this.mySearch() } : {}) };
  }

  setTab(tab:string){
    this.tab.set(tab);
    this.detail.set(null);
    this.reading.set(null);
    if (tab === 'catalogue') {
      if (this.catalogue().length === 0 && !this.catLoading()) this.load$.next();
    } else {
      this.myPage.set(1);
      this.myLoad$.next();
    }
  }
  onSearch(value: string): void {
    this.search.set(value);
    if (this.tab() === 'catalogue') this.search$.next(value.trim());
    else this.mySearch$.next(value.trim());
  }
  reloadMine(): void {
    this.myLoad$.next();
  }
  goToMyPage(page: number): void {
    if (page < 1 || page > this.myPages()) return;
    this.myPage.set(page);
    this.myLoad$.next();
  }

  // Aides d'affichage « Mes cours »
  progressOf(e: Enrollment): CourseProgress | undefined {
    return this.progressList().find(p => p.courseId === e.courseId);
  }
  categoryName(e: Enrollment): string {
    return this.categories().find(c => c.id === e.course?.categoryId)?.name ?? '—';
  }
  canOpen(e: Enrollment): boolean {
    return e.status === 'active' || e.status === 'validated' || e.status === 'completed';
  }
  myStatusLabel(e: Enrollment): string {
    return this.enrollmentStatusLabel(e);
  }

  // ── Lecture d'un cours : chapitres + progression (GET /courses/{id}/chapters, /courses/{id}/progress/me) ──
  openReader(e: Enrollment): void {
    this.reading.set(e);
    this.readerLoading.set(true);
    this.readerError.set(null);
    this.readerChapters.set([]);
    this.readerProgress.set(null);
    this.reviewPage.set(1);
    this.reviewNotice.set(null);
    this.loadReviews(e.courseId);
    forkJoin({
      chapters: this.coursesApi.chapters(e.courseId),
      progress: this.progressApi.course(e.courseId).pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ chapters, progress }) => {
        this.readerChapters.set(chapters);
        this.readerProgress.set(progress);
        this.readerLoading.set(false);
      },
      error: (err: ApiError) => {
        // 403 : pas d'inscription active (ou cours non publié) → message clair + lien pour s'inscrire.
        this.readerError.set(
          err.status === 403
            ? { message: 'Vous n’avez pas d’inscription active à ce cours. Inscrivez-vous pour y accéder.', needsEnrollment: true }
            : { message: err.message, needsEnrollment: false },
        );
        this.readerLoading.set(false);
      },
    });
  }
  closeReader(): void {
    this.reading.set(null);
    this.myLoad$.next();
  }

  reloadReviews(): void {
    const courseId = this.reading()?.courseId;
    if (courseId) this.loadReviews(courseId);
  }

  goToReviewPage(page: number): void {
    if (page < 1 || page > this.reviewTotalPages()) return;
    this.reviewPage.set(page);
    this.reloadReviews();
  }

  private loadReviews(courseId: string): void {
    this.reviewLoading.set(true);
    this.reviewError.set(null);
    forkJoin({
      approved: this.reviewsApi.list({ courseId, status: 'approved', page: this.reviewPage(), pageSize: 5 }),
      pending: this.reviewsApi.list({ courseId, status: 'pending', pageSize: 1 }),
      rejected: this.reviewsApi.list({ courseId, status: 'rejected', pageSize: 1 }),
      reported: this.reviewsApi.list({ courseId, status: 'reported', pageSize: 1 }),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ approved, pending, rejected, reported }) => {
          this.approvedReviews.set(approved.items);
          this.reviewTotal.set(approved.total);
          this.reviewTotalPages.set(approved.totalPages);
          const userId = this.auth.currentUser()?.id;
          this.ownReview.set(
            [...pending.items, ...rejected.items, ...reported.items, ...approved.items].find(review => review.studentId === userId) ?? null,
          );
          this.reviewLoading.set(false);
        },
        error: (err: ApiError) => {
          this.reviewError.set(err.status === 403 ? 'Vous devez être inscrit à ce cours pour consulter ses avis.' : err.message);
          this.reviewLoading.set(false);
        },
      });
  }

  submitReview(): void {
    const course = this.reading();
    const comment = this.reviewComment().trim();
    if (!course || this.reviewBusy() || this.ownReview()) return;
    if (!comment) {
      this.reviewCommentError.set('Le commentaire est obligatoire.');
      return;
    }

    this.reviewBusy.set(true);
    this.reviewNotice.set(null);
    this.reviewRatingError.set(null);
    this.reviewCommentError.set(null);
    this.reviewsApi.create({ courseId: course.courseId, rating: this.reviewRating(), comment }).subscribe({
      next: review => {
        this.ownReview.set(review);
        this.reviewComment.set('');
        this.reviewBusy.set(false);
        this.reviewNotice.set({ kind: 'ok', text: 'Votre avis a été envoyé et apparaîtra après approbation.' });
        this.loadReviews(course.courseId);
      },
      error: (err: ApiError) => {
        this.reviewBusy.set(false);
        const commentError = err.status === 422 ? err.details?.['comment']?.[0] : undefined;
        const ratingError = err.status === 422 ? err.details?.['rating']?.[0] : undefined;
        this.reviewCommentError.set(commentError ?? null);
        this.reviewRatingError.set(ratingError ?? null);
        const isDuplicate = err.status === 409 && err.message.toLowerCase().includes('publie un avis');
        if (commentError || ratingError) {
          this.reviewNotice.set(null);
        } else {
          this.reviewNotice.set({
            kind: 'err',
            text: isDuplicate ? `Un seul avis est autorisé par cours. ${err.message}` : err.message,
          });
        }
        if (err.status === 409) this.loadReviews(course.courseId);
      },
    });
  }

  reviewStatusLabel(status: ReviewStatus): string {
    return {
      pending: 'En attente de modération',
      approved: 'Approuvé',
      rejected: 'Rejeté',
      reported: 'Signalé',
    }[status];
  }

  ratingLabel(rating: number): string {
    return `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}`;
  }

  isOwnReview(review: Review): boolean {
    return review.studentId === this.auth.currentUser()?.id;
  }

  startReport(review: Review): void {
    this.reportingReviewId.set(review.id);
    this.reportReason.set('');
    this.reportFieldError.set(null);
    this.reviewNotice.set(null);
  }

  cancelReport(): void {
    this.reportingReviewId.set(null);
    this.reportReason.set('');
    this.reportFieldError.set(null);
  }

  submitReport(review: Review): void {
    const reason = this.reportReason().trim();
    if (!reason) {
      this.reportFieldError.set('Le motif du signalement est obligatoire.');
      return;
    }
    if (this.reportBusyId()) return;
    this.reportBusyId.set(review.id);
    this.reportFieldError.set(null);
    this.reviewsApi.report(review.id, reason).subscribe({
      next: () => {
        this.reportBusyId.set(null);
        this.cancelReport();
        this.reviewNotice.set({ kind: 'ok', text: 'Signalement envoyé à la modération.' });
        this.loadReviews(review.courseId);
      },
      error: (err: ApiError) => {
        this.reportBusyId.set(null);
        const reasonError = err.status === 422 ? err.details?.['reason']?.[0] : undefined;
        if (reasonError) {
          this.reportFieldError.set(reasonError);
        } else {
          this.reviewNotice.set({ kind: 'err', text: err.status === 403 ? 'Vous n’êtes pas autorisé à signaler cet avis.' : err.message });
        }
        if (err.status === 409) this.loadReviews(review.courseId);
      },
    });
  }
  /** Recharge la progression depuis l'API (jamais recalculée côté client). */
  refreshProgress(): void {
    const e = this.reading();
    if (!e || this.progressRefreshing()) return;
    this.progressRefreshing.set(true);
    this.progressApi.course(e.courseId).subscribe({
      next: p => {
        this.readerProgress.set(p);
        this.progressRefreshing.set(false);
      },
      error: () => this.progressRefreshing.set(false),
    });
  }
  /** Depuis le message d'accès refusé : ouvre la fiche du cours dans le catalogue pour s'inscrire. */
  goEnroll(courseId: string): void {
    this.reading.set(null);
    this.setTab('catalogue');
    this.coursesApi.getById(courseId).subscribe({ next: c => this.openDetail(c), error: () => undefined });
  }
  durationLabel(minutes: number | null): string {
    return minutes === null ? '' : `${minutes} min`;
  }
  typeIcon(type: string): string {
    return ({ video: '🎬', pdf: '📄', quiz: '❓', project: '🛠' } as Record<string, string>)[type] ?? '📘';
  }
  setCategory(value: string): void {
    this.catCategory.set(value);
    this.catPage.set(1);
    this.load$.next();
  }
  goToPage(page: number): void {
    if (page < 1 || page > this.catPages()) return;
    this.catPage.set(page);
    this.load$.next();
  }
  reloadCatalogue(): void {
    this.load$.next();
  }

  openDetail(course: Course): void {
    this.detail.set(course);
    this.detailError.set(null);
    this.detailChapters.set(null);
    this.chaptersMessage.set(null);
    this.enrollNotice.set(null);
    this.enrollType.set('online');
    this.loadEnrollment(course.id);
    this.detailLoading.set(true);
    this.coursesApi.getById(course.id).subscribe({
      next: full => {
        this.detail.set(full);
        this.detailLoading.set(false);
      },
      error: (err: ApiError) => {
        this.detailError.set(err.status === 404 || err.status === 403 ? 'Ce cours n’est plus disponible.' : err.message);
        this.detailLoading.set(false);
      },
    });
    // Les chapitres ne sont visibles que pour un étudiant inscrit (403 sinon).
    this.coursesApi.chapters(course.id).subscribe({
      next: chapters => this.detailChapters.set(chapters),
      error: (err: ApiError) =>
        this.chaptersMessage.set(err.status === 403 ? 'Inscrivez-vous à ce cours pour consulter son contenu.' : err.message),
    });
  }
  closeDetail(): void {
    this.detail.set(null);
    this.enrollment.set(null);
  }

  // ── Inscription (bouton « S'inscrire ») ──
  readonly enrollment = signal<Enrollment | null>(null);
  readonly enrollLoading = signal(false);
  readonly enrollBusy = signal(false);
  readonly enrollType = signal<'online' | 'offline'>('online');
  readonly enrollNotice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly proofUrl = signal('');
  readonly paymentRef = signal('');
  readonly proofAttempted = signal(false);

  /** Charge MON inscription à ce cours (GET /enrollments est limité à l'étudiant connecté). */
  private loadEnrollment(courseId: string): void {
    this.enrollLoading.set(true);
    this.enrollment.set(null);
    this.enrollmentsApi.list({ courseId, pageSize: 1 }).subscribe({
      next: res => {
        this.enrollment.set(res.items[0] ?? null);
        this.enrollLoading.set(false);
        if (res.items[0]?.status === 'active' || res.items[0]?.status === 'completed') this.loadChapters(courseId);
      },
      error: () => this.enrollLoading.set(false),
    });
  }

  private loadChapters(courseId: string): void {
    this.coursesApi.chapters(courseId).subscribe({
      next: chapters => {
        this.detailChapters.set(chapters);
        this.chaptersMessage.set(null);
      },
      error: () => undefined,
    });
  }

  enroll(): void {
    const course = this.detail();
    if (!course || this.enrollBusy()) return;
    this.enrollBusy.set(true);
    this.enrollNotice.set(null);
    this.enrollmentsApi.create(course.id, course.price > 0 ? this.enrollType() : 'online').subscribe({
      next: () => {
        this.enrollBusy.set(false);
        this.enrollNotice.set({ kind: 'ok', text: 'Demande d’inscription envoyée. Elle sera validée par un administrateur.' });
        this.loadEnrollment(course.id);
      },
      error: (err: ApiError) => {
        this.enrollBusy.set(false);
        const text =
          err.status === 409 ? `${err.message}. Votre inscription a été actualisée.` : err.status === 403 ? 'Seuls les étudiants peuvent s’inscrire.' : err.message;
        this.enrollNotice.set({ kind: 'err', text });
        if (err.status === 409) this.loadEnrollment(course.id);
      },
    });
  }

  cancelEnrollment(): void {
    const e = this.enrollment();
    const course = this.detail();
    if (!e || !course || this.enrollBusy()) return;
    this.enrollBusy.set(true);
    this.enrollNotice.set(null);
    this.enrollmentsApi.delete(e.id).subscribe({
      next: () => {
        this.enrollBusy.set(false);
        this.enrollment.set(null);
        this.enrollNotice.set({ kind: 'ok', text: 'Demande annulée.' });
      },
      error: (err: ApiError) => {
        this.enrollBusy.set(false);
        this.enrollNotice.set({ kind: 'err', text: err.message });
        this.loadEnrollment(course.id);
      },
    });
  }

  /** Paiement hors ligne : preuve (URL) + référence → POST /payments/offline. */
  submitOfflinePayment(): void {
    const e = this.enrollment();
    this.proofAttempted.set(true);
    const proofUrl = this.proofUrl().trim();
    const reference = this.paymentRef().trim();
    if (!e || !proofUrl || !reference || !/^https?:\/\/\S+$/.test(proofUrl) || this.enrollBusy()) return;
    this.enrollBusy.set(true);
    this.enrollNotice.set(null);
    this.paymentsApi.createOffline({ enrollmentId: e.id, proofUrl, reference }).subscribe({
      next: () => {
        this.enrollBusy.set(false);
        this.proofUrl.set('');
        this.paymentRef.set('');
        this.proofAttempted.set(false);
        this.enrollNotice.set({ kind: 'ok', text: 'Paiement déclaré : il sera confirmé par un administrateur.' });
        this.loadEnrollment(e.courseId);
      },
      error: (err: ApiError) => {
        this.enrollBusy.set(false);
        this.enrollNotice.set({ kind: 'err', text: err.status === 422 ? 'Preuve ou référence invalide.' : err.message });
      },
    });
  }

  hasPendingOfflinePayment(e: Enrollment): boolean {
    return !!e.payments?.some(p => p.type === 'offline' && p.status === 'pending');
  }
  enrollmentStatusLabel(e: Enrollment): string {
    return {
      pending: 'En attente de validation', active: 'Inscrit', validated: 'Inscrit', refused: 'Demande refusée', cancelled: 'Inscription annulée', completed: 'Cours terminé',
    }[e.status];
  }

}
