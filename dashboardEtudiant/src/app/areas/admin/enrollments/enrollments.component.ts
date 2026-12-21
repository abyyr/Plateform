import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, forkJoin, map, Observable, of, Subject, switchMap, tap } from 'rxjs';
import { formatMoney, toAmount } from '../../../core/utils/money';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { EnrollmentsApi } from '../../../data-access/enrollments/enrollments.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Enrollment, EnrollmentListQuery, EnrollmentPayment, EnrollmentStatus, EnrollmentType } from '../../../data-access/models/enrollment.model';
import { PaymentsApi } from '../../../data-access/payments/payments.api';
import { UsersApi } from '../../../data-access/users/users.api';
import { PaymentConfirmDialogComponent } from '../../../shared/components/payment-confirm-dialog/payment-confirm-dialog.component';
import { ReasonDialogComponent } from '../../../shared/components/reason-dialog/reason-dialog.component';
import { PickerItem, SearchPickerComponent } from '../../../shared/components/search-picker/search-picker.component';

interface Tab { id: string; label: string; filter: Pick<EnrollmentListQuery, 'status' | 'type'> }
interface Counts { total: number; pending: number; active: number; offline: number }

@Component({
  selector: 'app-enrollments',
  standalone: true,
  imports: [FormsModule, ReasonDialogComponent, PaymentConfirmDialogComponent, SearchPickerComponent],
  templateUrl: './enrollments.component.html',
  styleUrl: './enrollments.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnrollmentsComponent implements OnInit {
  private readonly enrollmentsApi = inject(EnrollmentsApi);
  private readonly paymentsApi = inject(PaymentsApi);
  private readonly usersApi = inject(UsersApi);
  private readonly coursesApi = inject(CoursesApi);
  private readonly destroyRef = inject(DestroyRef);

  /** Chaque onglet correspond à un filtre serveur (status et/ou type). `active` = statut posé par la validation. */
  readonly tabs: readonly Tab[] = [
    { id: 'all', label: 'Toutes', filter: {} },
    { id: 'pending', label: 'En attente', filter: { status: 'pending' } },
    { id: 'active', label: 'Validées', filter: { status: 'active' } },
    { id: 'offline', label: 'Hors ligne', filter: { type: 'offline' } },
    { id: 'refused', label: 'Refusées', filter: { status: 'refused' } },
    { id: 'cancelled', label: 'Annulées', filter: { status: 'cancelled' } },
    { id: 'completed', label: 'Terminées', filter: { status: 'completed' } },
  ];
  private readonly statusLabels: Record<EnrollmentStatus, string> = {
    pending: '⏳ En attente', active: '✅ Validée', validated: '✅ Validée', refused: '⛔ Refusée', cancelled: '🚫 Annulée', completed: '🎓 Terminée',
  };
  private readonly typeLabels: Record<EnrollmentType, string> = { online: 'En ligne', offline: 'Hors ligne', manual: 'Manuelle' };

  readonly tab = signal('all');
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = 20;

  readonly items = signal<Enrollment[]>([]);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly counts = signal<Counts | null>(null);

  readonly busyId = signal<string | null>(null);
  readonly confirmDeleteId = signal<string | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Modales
  readonly rejectTarget = signal<Enrollment | null>(null);
  readonly confirmTarget = signal<{ enrollment: Enrollment; payment: EnrollmentPayment } | null>(null);
  readonly dialogError = signal<string | null>(null);

  // Inscription manuelle
  readonly manualOpen = signal(false);
  readonly manualStudent = signal<PickerItem | null>(null);
  readonly manualCourse = signal<PickerItem | null>(null);
  readonly manualMotif = signal('');
  readonly manualNotify = signal(true);
  readonly manualBusy = signal(false);
  readonly manualError = signal<string | null>(null);
  readonly manualAttempted = signal(false);

  readonly fetchStudents = (q: string) =>
    this.usersApi.list({ role: 'student', search: q, pageSize: 8 }).pipe(
      map(r => r.items.map(u => ({ id: u.id, label: u.name, sub: u.email }))),
    );
  readonly fetchCourses = (q: string) =>
    this.coursesApi.list({ search: q, status: 'published', pageSize: 8 }).pipe(
      map(r => r.items.map(c => ({ id: c.id, label: c.title, sub: c.category?.name }))),
    );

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
          this.enrollmentsApi.list(this.buildQuery()).pipe(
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

  private buildQuery(): EnrollmentListQuery {
    const tab = this.tabs.find(t => t.id === this.tab()) ?? this.tabs[0];
    return { page: this.page(), pageSize: this.pageSize, ...(this.search() ? { search: this.search() } : {}), ...tab.filter };
  }

  /** Compteurs fournis par l'API (total par filtre). */
  loadCounts(): void {
    const total = (filter: Pick<EnrollmentListQuery, 'status' | 'type'>) =>
      this.enrollmentsApi.list({ pageSize: 1, ...filter }).pipe(catchError(() => of(null)));
    forkJoin([total({}), total({ status: 'pending' }), total({ status: 'active' }), total({ type: 'offline' })]).subscribe(r => {
      this.counts.set(r.some(x => x === null) ? null : { total: r[0]!.total, pending: r[1]!.total, active: r[2]!.total, offline: r[3]!.total });
    });
  }

  reload(): void {
    this.load$.next();
  }
  setTab(id: string): void {
    this.tab.set(id);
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

  statusLabel(s: EnrollmentStatus): string {
    return this.statusLabels[s];
  }
  typeLabel(t: EnrollmentType): string {
    return this.typeLabels[t];
  }
  amountLabel(e: Enrollment): string {
    return toAmount(e.amount) === 0 ? 'Gratuit' : formatMoney(e.amount, e.currency);
  }
  /** Paiement hors ligne en attente de confirmation, s'il existe. */
  pendingPayment(e: Enrollment): EnrollmentPayment | null {
    return e.payments?.find(p => p.type === 'offline' && p.status === 'pending') ?? null;
  }

  // ── Actions ──
  validate(e: Enrollment): void {
    this.run(e.id, this.enrollmentsApi.validate(e.id), 'Inscription validée.');
  }
  openReject(e: Enrollment): void {
    this.dialogError.set(null);
    this.rejectTarget.set(e);
  }
  confirmReject(reason: string): void {
    const e = this.rejectTarget();
    if (e) this.run(e.id, this.enrollmentsApi.reject(e.id, reason), 'Inscription refusée.', true);
  }
  remove(e: Enrollment): void {
    this.run(e.id, this.enrollmentsApi.delete(e.id), 'Inscription supprimée.');
  }
  openPaymentConfirm(e: Enrollment): void {
    const payment = this.pendingPayment(e);
    if (!payment) return;
    this.dialogError.set(null);
    this.confirmTarget.set({ enrollment: e, payment });
  }
  confirmPayment(body: { proof?: string; reference?: string }): void {
    const t = this.confirmTarget();
    if (t) this.run(t.enrollment.id, this.paymentsApi.confirm(t.payment.id, body), 'Paiement confirmé, inscription activée.', true);
  }

  private run(id: string, request$: Observable<unknown>, okText: string, fromDialog = false): void {
    if (this.busyId()) return;
    this.busyId.set(id);
    this.notice.set(null);
    request$.subscribe({
      next: () => {
        this.busyId.set(null);
        this.confirmDeleteId.set(null);
        this.rejectTarget.set(null);
        this.confirmTarget.set(null);
        this.notice.set({ kind: 'ok', text: okText });
        this.load$.next();
        this.loadCounts();
      },
      error: (err: ApiError) => {
        this.busyId.set(null);
        this.confirmDeleteId.set(null);
        const text = this.errorText(err);
        if (fromDialog) this.dialogError.set(text);
        else this.notice.set({ kind: 'err', text });
        // 409 (déjà traitée) / 404 : l'état serveur a changé, on resynchronise sans casser la page.
        if (err.status === 409 || err.status === 404) {
          if (fromDialog) {
            this.rejectTarget.set(null);
            this.confirmTarget.set(null);
            this.notice.set({ kind: 'err', text });
          }
          this.load$.next();
          this.loadCounts();
        }
      },
    });
  }

  private errorText(err: Partial<ApiError>): string {
    if (err.status === 409) return `Action déjà effectuée ou impossible : ${err.message}. La liste a été actualisée.`;
    if (err.status === 404) return 'Cet élément n’existe plus. La liste a été actualisée.';
    return err.message ?? 'Une erreur est survenue.';
  }

  // ── Inscription manuelle ──
  openManual(): void {
    this.manualStudent.set(null);
    this.manualCourse.set(null);
    this.manualMotif.set('');
    this.manualNotify.set(true);
    this.manualError.set(null);
    this.manualAttempted.set(false);
    this.manualOpen.set(true);
  }
  submitManual(): void {
    this.manualAttempted.set(true);
    const student = this.manualStudent();
    const course = this.manualCourse();
    if (!student || !course || this.manualBusy()) return;
    this.manualBusy.set(true);
    this.manualError.set(null);
    const motif = this.manualMotif().trim();
    this.enrollmentsApi
      .createManual({ studentId: student.id, courseId: course.id, notify: this.manualNotify(), ...(motif ? { motif } : {}) })
      .subscribe({
        next: () => {
          this.manualBusy.set(false);
          this.manualOpen.set(false);
          this.notice.set({ kind: 'ok', text: 'Inscription manuelle créée.' });
          this.load$.next();
          this.loadCounts();
        },
        error: (err: ApiError) => {
          this.manualBusy.set(false);
          this.manualError.set(err.status === 409 ? `${err.message}.` : err.message);
        },
      });
  }
}
