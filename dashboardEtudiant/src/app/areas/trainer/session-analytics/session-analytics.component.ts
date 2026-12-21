import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Subject, switchMap, tap } from 'rxjs';
import { EmotionReportsApi } from '../../../data-access/emotion-analysis/emotion-reports.api';
import {
  EmotionRecommendationDecision,
  EmotionRecommendationSignal,
  TrainerEmotionReportsAnalytics,
  TrainerEmotionReportsQuery,
} from '../../../data-access/models/emotion.model';
import { ApiError } from '../../../data-access/models/api.model';

@Component({
  selector: 'app-session-analytics',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './session-analytics.component.html',
  styleUrl: './session-analytics.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAnalyticsComponent implements OnInit {
  private readonly reportsApi = inject(EmotionReportsApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload$ = new Subject<TrainerEmotionReportsQuery>();

  readonly data = signal<TrainerEmotionReportsAnalytics | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly downloadError = signal<string | null>(null);
  readonly courseId = signal('');
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  readonly page = signal(1);
  readonly pageSize = 20;

  ngOnInit(): void {
    this.reload$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(query =>
          this.reportsApi.trainerAnalytics(query).pipe(
            catchError((err: ApiError) => {
              this.error.set(err.status === 403 ? 'Accès refusé aux analyses de vos séances.' : err.message);
              this.loading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        this.data.set(result);
        this.loading.set(false);
      });
    this.reload();
  }

  setCourse(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return;
    this.courseId.set(event.target.value);
    this.reloadWithFirstPage();
  }

  setDateFrom(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.dateFrom.set(event.target.value);
    this.reloadWithFirstPage();
  }

  setDateTo(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.dateTo.set(event.target.value);
    this.reloadWithFirstPage();
  }

  previousPage(): void {
    if (this.page() <= 1) return;
    this.page.update(current => current - 1);
    this.reload();
  }

  nextPage(): void {
    const lastPage = this.data()?.totalPages ?? 0;
    if (this.page() >= lastPage) return;
    this.page.update(current => current + 1);
    this.reload();
  }

  reload(): void {
    const query = this.query();
    if (this.dateFrom() && this.dateTo() && this.dateFrom() > this.dateTo()) {
      this.error.set('La date de début doit précéder la date de fin.');
      this.loading.set(false);
      return;
    }
    this.reload$.next(query);
  }

  download(reportId: string): void {
    this.downloadError.set(null);
    this.reportsApi.download(reportId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `rapport-emotions-${reportId}.pdf`;
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (err: ApiError) => this.downloadError.set(err.message),
    });
  }

  signalLabel(signal: EmotionRecommendationSignal): string {
    switch (signal) {
      case 'tension_high': return 'Tension élevée';
      case 'positivity_drop': return 'Baisse de positivité';
      case 'sadness': return 'Tristesse possible';
      case 'low_positivity': return 'Climat peu positif';
      case 'disengagement': return 'Décrochage possible';
      case 'repeated_surprise': return 'Surprise répétée';
      case 'good_momentum': return 'Bonne dynamique';
    }
  }

  decisionLabel(decision: EmotionRecommendationDecision): string {
    switch (decision) {
      case 'accepted': return 'Acceptée';
      case 'later': return 'À revoir';
      case 'ignored': return 'Ignorée';
      case 'expired': return 'Sans réponse';
      default: return 'En attente';
    }
  }

  metric(value: number | null): string {
    return value === null ? '—' : value.toFixed(1);
  }

  duration(seconds: number | null): string {
    if (seconds === null) return '—';
    const totalSeconds = Math.round(seconds);
    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;
    return `${minutes} min ${remainingSeconds} s`;
  }

  progressWidth(value: number | null): number {
    return Math.max(0, Math.min(100, value ?? 0));
  }

  private reloadWithFirstPage(): void {
    this.page.set(1);
    this.reload();
  }

  private query(): TrainerEmotionReportsQuery {
    const courseId = this.courseId();
    const dateFrom = this.dateFrom();
    const dateTo = this.dateTo();
    return {
      page: this.page(),
      pageSize: this.pageSize,
      ...(courseId ? { courseId } : {}),
      ...(dateFrom ? { dateFrom: this.toIsoDate(dateFrom, false) } : {}),
      ...(dateTo ? { dateTo: this.toIsoDate(dateTo, true) } : {}),
    };
  }

  private toIsoDate(date: string, endOfDay: boolean): string {
    const localDate = new Date(`${date}T${endOfDay ? '23:59:59.999' : '00:00:00'}`);
    return localDate.toISOString();
  }
}
