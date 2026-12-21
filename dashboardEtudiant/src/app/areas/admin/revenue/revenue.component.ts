import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, Observable, Subject, switchMap, tap } from 'rxjs';
import { formatMoney } from '../../../core/utils/money';
import { AnalyticsApi } from '../../../data-access/analytics/analytics.api';
import { AdminRevenue, AnalyticsPeriod } from '../../../data-access/models/analytics.model';
import { ApiError } from '../../../data-access/models/api.model';
import { Payment, PaymentListQuery, PaymentStatus, PaymentType } from '../../../data-access/models/payment.model';
import { PaymentsApi } from '../../../data-access/payments/payments.api';
import { PaymentConfirmDialogComponent } from '../../../shared/components/payment-confirm-dialog/payment-confirm-dialog.component';
import { ReasonDialogComponent } from '../../../shared/components/reason-dialog/reason-dialog.component';

const MONTHS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];

@Component({
  selector: 'app-revenue',
  standalone: true,
  imports: [ReasonDialogComponent, PaymentConfirmDialogComponent],
  templateUrl: './revenue.component.html',
  styleUrl: './revenue.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RevenueComponent implements OnInit {
  private readonly analyticsApi = inject(AnalyticsApi);
  private readonly paymentsApi = inject(PaymentsApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly periods: readonly { id: AnalyticsPeriod; label: string }[] = [
    { id: 'month', label: 'Mois' },
    { id: 'quarter', label: 'Trimestre' },
    { id: 'year', label: 'Année' },
  ];
  private readonly statusLabels: Record<PaymentStatus, string> = {
    pending: 'En attente', succeeded: 'Réussi', failed: 'Échoué', refunded: 'Remboursé', processed: 'Traité',
  };
  private readonly typeLabels: Record<PaymentType, string> = { online: 'En ligne', offline: 'Hors ligne', refund: 'Remboursement' };

  // ── Analytics (GET /analytics/admin/revenue) ──
  readonly period = signal<AnalyticsPeriod>('month');
  readonly revenue = signal<AdminRevenue | null>(null);
  readonly revenueLoading = signal(true);
  readonly revenueError = signal<string | null>(null);
  private readonly revenue$ = new Subject<void>();

  readonly maxAmount = computed(() => Math.max(1, ...(this.revenue()?.revenueSeries.map(s => s.amount) ?? [0])));
  readonly headerLabel = computed(() => {
    const r = this.revenue();
    if (!r) return 'Chargement…';
    const from = new Date(r.period.from);
    const month = from.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const scope = r.period.value === 'year' ? `Année ${from.getUTCFullYear()}` : r.period.value === 'quarter' ? `Trimestre depuis ${month}` : month;
    return `${scope} · ${formatMoney(r.summary.periodRevenue)} sur la période`;
  });

  // ── Transactions (GET /payments) ──
  readonly payments = signal<Payment[]>([]);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly page = signal(1);
  readonly pageSize = 15;
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly search = signal('');
  readonly typeFilter = signal<PaymentType | ''>('');
  readonly statusFilter = signal<PaymentStatus | ''>('');
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  private readonly load$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  // ── Actions ──
  readonly busyId = signal<string | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly refundTarget = signal<Payment | null>(null);
  readonly confirmTarget = signal<Payment | null>(null);
  readonly dialogError = signal<string | null>(null);

  ngOnInit(): void {
    this.revenue$
      .pipe(
        tap(() => {
          this.revenueLoading.set(true);
          this.revenueError.set(null);
        }),
        switchMap(() =>
          this.analyticsApi.adminRevenue(this.period()).pipe(
            catchError((err: ApiError) => {
              this.revenueError.set(err.message);
              this.revenueLoading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(r => {
        this.revenue.set(r);
        this.revenueLoading.set(false);
      });

    this.load$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(() =>
          this.paymentsApi.list(this.buildQuery()).pipe(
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
        this.payments.set(res.items);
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

    this.revenue$.next();
    this.load$.next();
  }

  private buildQuery(): PaymentListQuery {
    return {
      page: this.page(),
      pageSize: this.pageSize,
      ...(this.search() ? { search: this.search() } : {}),
      ...(this.typeFilter() ? { type: this.typeFilter() as PaymentType } : {}),
      ...(this.statusFilter() ? { status: this.statusFilter() as PaymentStatus } : {}),
      // Période envoyée en ISO 8601 UTC (dateFrom/dateTo).
      ...(this.dateFrom() ? { dateFrom: new Date(`${this.dateFrom()}T00:00:00.000Z`).toISOString() } : {}),
      ...(this.dateTo() ? { dateTo: new Date(`${this.dateTo()}T23:59:59.999Z`).toISOString() } : {}),
    };
  }

  // ── Formatage ──
  money(value: number | string, currency = 'EUR'): string {
    return formatMoney(value, currency);
  }
  statusLabel(s: PaymentStatus): string {
    return this.statusLabels[s];
  }
  typeLabel(t: PaymentType): string {
    return this.typeLabels[t];
  }
  barLabel(period: string): string {
    // « 2026-03 » → mois ; « 2026-03-17 » → jour
    return period.length === 7 ? (MONTHS[Number(period.slice(5, 7)) - 1] ?? period) : period.slice(8, 10);
  }
  shortId(id: string): string {
    return `#${id.slice(0, 8)}`;
  }
  dateLabel(iso: string): string {
    return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // ── Filtres ──
  setPeriod(period: AnalyticsPeriod): void {
    this.period.set(period);
    this.revenue$.next();
  }
  reloadRevenue(): void {
    this.revenue$.next();
  }
  reload(): void {
    this.load$.next();
  }
  onSearch(value: string): void {
    this.search$.next(value.trim());
  }
  setType(value: string): void {
    this.typeFilter.set(value as PaymentType | '');
    this.refilter();
  }
  setStatus(value: string): void {
    this.statusFilter.set(value as PaymentStatus | '');
    this.refilter();
  }
  setDate(kind: 'from' | 'to', value: string): void {
    (kind === 'from' ? this.dateFrom : this.dateTo).set(value);
    this.refilter();
  }
  private refilter(): void {
    this.page.set(1);
    this.load$.next();
  }
  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages()) return;
    this.page.set(page);
    this.load$.next();
  }

  // ── Actions sur un paiement ──
  canConfirm(p: Payment): boolean {
    return p.type === 'offline' && p.status === 'pending';
  }
  canRefund(p: Payment): boolean {
    return p.status === 'succeeded' || p.status === 'processed';
  }
  openConfirm(p: Payment): void {
    this.dialogError.set(null);
    this.confirmTarget.set(p);
  }
  confirmPayment(body: { proof?: string; reference?: string }): void {
    const p = this.confirmTarget();
    if (p) this.run(p.id, this.paymentsApi.confirm(p.id, body), 'Paiement confirmé.');
  }
  openRefund(p: Payment): void {
    this.dialogError.set(null);
    this.refundTarget.set(p);
  }
  confirmRefund(reason: string): void {
    const p = this.refundTarget();
    if (p) this.run(p.id, this.paymentsApi.refund(p.id, reason), 'Paiement remboursé.');
  }

  private run(id: string, request$: Observable<unknown>, okText: string): void {
    if (this.busyId()) return;
    this.busyId.set(id);
    this.notice.set(null);
    this.dialogError.set(null);
    request$.subscribe({
      next: () => {
        this.busyId.set(null);
        this.confirmTarget.set(null);
        this.refundTarget.set(null);
        this.notice.set({ kind: 'ok', text: okText });
        // Rafraîchit la liste ET les montants (un remboursement/confirmation change le chiffre d'affaires).
        this.load$.next();
        this.revenue$.next();
      },
      error: (err: ApiError) => {
        this.busyId.set(null);
        const text = err.status === 409 ? `Action déjà effectuée ou impossible : ${err.message}. La liste a été actualisée.` : err.message;
        this.confirmTarget.set(null);
        this.refundTarget.set(null);
        this.notice.set({ kind: 'err', text });
        if (err.status === 409 || err.status === 404) {
          this.load$.next();
          this.revenue$.next();
        }
      },
    });
  }
}
