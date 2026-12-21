import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, EMPTY, Subject, switchMap, tap } from 'rxjs';
import { AnalyticsApi } from '../../../data-access/analytics/analytics.api';
import { AnalyticsPeriod } from '../../../data-access/models/analytics.model';
import { ApiError } from '../../../data-access/models/api.model';
import {
  StrugglingReason,
  TrainerStudentDetail,
  TrainerStudentRow,
  TrainerStudentSortField,
  TrainerStudentsAnalyticsDto,
  TrainerStudentsQuery,
  TrainerStudentStatus,
} from '../../../data-access/models/dashboard.model';
import { ProgressApi } from '../../../data-access/progress/progress.api';

@Component({
  selector: 'app-students',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './students.component.html',
  styleUrl: './students.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudentsComponent implements OnInit {
  private readonly analyticsApi = inject(AnalyticsApi);
  private readonly progressApi = inject(ProgressApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly period = signal<AnalyticsPeriod>('month');
  readonly filter = signal<TrainerStudentStatus>('all');
  readonly courseId = signal('');
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = 20;
  readonly sortBy = signal<TrainerStudentSortField>('name');
  readonly sortDirection = signal<'asc' | 'desc'>('asc');
  readonly data = signal<TrainerStudentsAnalyticsDto | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly selected = signal<TrainerStudentRow | null>(null);
  readonly selectedDetail = signal<TrainerStudentDetail | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);
  readonly contactCourseId = signal('');
  readonly contactMessage = signal('');
  readonly contactValidationError = signal<string | null>(null);
  readonly contactConfirmationOpen = signal(false);
  readonly contactBusy = signal(false);
  readonly contactNotice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly statusOptions: readonly { value: TrainerStudentStatus; label: string }[] = [
    { value: 'all', label: 'Tous' },
    { value: 'active', label: 'Actifs' },
    { value: 'struggling', label: 'En difficulté' },
    { value: 'completed', label: 'Terminés' },
  ];

  private readonly reload$ = new Subject<void>();
  private readonly searchChanges$ = new Subject<string>();
  private readonly detailRequest$ = new Subject<string>();

  ngOnInit(): void {
    this.reload$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(() => this.analyticsApi.trainerStudents(this.query()).pipe(
          catchError((err: ApiError) => {
            this.error.set(err.status === 403 ? 'Accès refusé à la liste de vos étudiants.' : err.message);
            this.loading.set(false);
            return EMPTY;
          }),
        )),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(data => {
        this.data.set(data);
        this.loading.set(false);
        if (this.selected()) {
          const current = data.students.items.find(student => student.id === this.selected()?.id);
          if (current) this.selected.set(current);
        }
      });

    this.searchChanges$
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(value => {
        this.search.set(value);
        this.page.set(1);
        this.reload$.next();
      });

    this.detailRequest$
      .pipe(
        tap(() => {
          this.detailLoading.set(true);
          this.detailError.set(null);
          this.selectedDetail.set(null);
        }),
        switchMap(studentId => this.progressApi.trainerStudent(studentId).pipe(
          catchError((err: ApiError) => {
            this.detailError.set(err.status === 403 ? 'Vous ne pouvez pas consulter le dossier de cet étudiant.' : err.message);
            this.detailLoading.set(false);
            return EMPTY;
          }),
        )),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(detail => {
        this.selectedDetail.set(detail);
        this.detailLoading.set(false);
      });

    this.reload$.next();
  }

  private query(): TrainerStudentsQuery {
    return {
      period: this.period(),
      page: this.page(),
      pageSize: this.pageSize,
      search: this.search() || undefined,
      status: this.filter(),
      courseId: this.courseId() || undefined,
      sortBy: this.sortBy(),
      sortDirection: this.sortDirection(),
    };
  }

  setSearch(value: string): void {
    this.searchChanges$.next(value);
  }

  setStatus(value: TrainerStudentStatus): void {
    this.filter.set(value);
    this.page.set(1);
    this.reload$.next();
  }

  setCourse(value: string): void {
    this.courseId.set(value);
    this.contactCourseId.set(value);
    this.page.set(1);
    this.reload$.next();
  }

  toggleSort(field: TrainerStudentSortField): void {
    if (this.sortBy() === field) {
      this.sortDirection.set(this.sortDirection() === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortBy.set(field);
      this.sortDirection.set(field === 'name' || field === 'courseTitle' ? 'asc' : 'desc');
    }
    this.page.set(1);
    this.reload$.next();
  }

  changePage(page: number): void {
    const pagination = this.data()?.students;
    if (!pagination || page < 1 || page > pagination.totalPages || page === this.page()) return;
    this.page.set(page);
    this.reload$.next();
  }

  select(student: TrainerStudentRow): void {
    this.selected.set(student);
    this.detailRequest$.next(student.id);
  }

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  }

  reasonLabel(reason: StrugglingReason): string {
    return {
      inactive: 'Inactif',
      lowProgress: 'Progression faible',
      lowQuizAverage: 'Moyenne des quiz faible',
    }[reason];
  }

  requestContactAll(): void {
    const courseId = this.contactCourseId();
    const message = this.contactMessage().trim();
    if (!courseId || !message) {
      this.contactValidationError.set('Choisissez un cours et rédigez un message.');
      return;
    }
    this.contactValidationError.set(null);
    this.contactNotice.set(null);
    this.contactConfirmationOpen.set(true);
  }

  cancelContactAll(): void {
    if (!this.contactBusy()) this.contactConfirmationOpen.set(false);
  }

  confirmContactAll(): void {
    if (this.contactBusy()) return;
    this.contactBusy.set(true);
    this.contactNotice.set(null);
    this.progressApi.contactAll(this.contactCourseId(), this.contactMessage().trim())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.contactBusy.set(false);
          this.contactConfirmationOpen.set(false);
          this.contactMessage.set('');
          this.contactNotice.set({ kind: 'ok', text: 'Votre message a été envoyé aux étudiants du cours.' });
        },
        error: (err: ApiError) => {
          this.contactBusy.set(false);
          this.contactNotice.set({ kind: 'err', text: err.message });
        },
      });
  }

  reload(): void {
    this.reload$.next();
  }
}
