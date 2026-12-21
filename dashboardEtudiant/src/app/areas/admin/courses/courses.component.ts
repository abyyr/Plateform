import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, forkJoin, of, Subject, switchMap, tap } from 'rxjs';
import { actionErrorMessage, availableActions, CourseAction, STATUS_LABELS } from '../../../core/courses/course-status';
import { CategoriesApi } from '../../../data-access/categories/categories.api';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Category, Course, CourseListQuery, CourseStatus } from '../../../data-access/models/course.model';
import { UsersApi } from '../../../data-access/users/users.api';
import { ReasonDialogComponent } from '../../../shared/components/reason-dialog/reason-dialog.component';

type StatusFilter = 'all' | CourseStatus;
interface Counts { total: number; published: number; draft: number; pending: number; rejected: number; unpublished: number }
interface DialogState { action: 'reject' | 'unpublish'; course: Course }

@Component({
  selector: 'app-courses',
  standalone: true,
  imports: [ReasonDialogComponent],
  templateUrl: './courses.component.html',
  styleUrl: './courses.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoursesComponent implements OnInit {
  private readonly coursesApi = inject(CoursesApi);
  private readonly categoriesApi = inject(CategoriesApi);
  private readonly usersApi = inject(UsersApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly tabs: readonly { id: StatusFilter; label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'published', label: 'Publiés' },
    { id: 'pending', label: 'En validation' },
    { id: 'draft', label: 'Brouillons' },
    { id: 'rejected', label: 'Rejetés' },
    { id: 'unpublished', label: 'Dépubliés' },
  ];
  readonly statusLabels = STATUS_LABELS;

  // Filtres envoyés au serveur
  readonly status = signal<StatusFilter>('all');
  readonly category = signal('');
  readonly trainerId = signal('');
  readonly search = signal('');
  readonly sortBy = signal<'createdAt' | 'title' | 'price' | 'status'>('createdAt');
  readonly page = signal(1);
  readonly pageSize = 20;

  // Résultats
  readonly items = signal<Course[]>([]);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  // Données de référence
  readonly categories = signal<Category[]>([]);
  readonly trainers = signal<{ id: string; name: string }[]>([]);
  readonly counts = signal<Counts | null>(null);

  // Actions
  readonly busyId = signal<string | null>(null);
  readonly dialog = signal<DialogState | null>(null);
  readonly dialogError = signal<string | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);

  private readonly load$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  ngOnInit(): void {
    // switchMap annule la requête précédente : pas de réponses dans le désordre.
    this.load$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(() =>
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

    this.categoriesApi.list().subscribe({ next: c => this.categories.set(c), error: () => this.categories.set([]) });
    // Noms des formateurs : GET /users?role=trainer (admin). Le cours ne contient que trainerId.
    this.usersApi.list({ role: 'trainer', pageSize: 100, sortBy: 'name' }).subscribe({
      next: res => this.trainers.set(res.items.map(u => ({ id: u.id, name: u.name }))),
      error: () => this.trainers.set([]),
    });

    this.load$.next();
    this.loadCounts();
  }

  /** Compteurs fournis par l'API (total filtré par statut), jamais calculés sur la page affichée. */
  loadCounts(): void {
    const total = (status?: CourseStatus) =>
      this.coursesApi.list({ pageSize: 1, ...(status ? { status } : {}) }).pipe(catchError(() => of(null)));
    forkJoin([total(), total('published'), total('draft'), total('pending'), total('rejected'), total('unpublished')]).subscribe(r => {
      this.counts.set(r.some(x => x === null) ? null : {
        total: r[0]!.total, published: r[1]!.total, draft: r[2]!.total, pending: r[3]!.total, rejected: r[4]!.total, unpublished: r[5]!.total,
      });
    });
  }

  private buildQuery(): CourseListQuery {
    const status = this.status();
    return {
      page: this.page(),
      pageSize: this.pageSize,
      sortBy: this.sortBy(),
      sortDirection: this.sortBy() === 'createdAt' ? 'desc' : 'asc',
      ...(this.search() ? { search: this.search() } : {}),
      ...(status !== 'all' ? { status } : {}),
      ...(this.category() ? { category: this.category() } : {}),
      ...(this.trainerId() ? { trainerId: this.trainerId() } : {}),
    };
  }

  reload(): void {
    this.load$.next();
  }
  setStatus(status: StatusFilter): void {
    this.status.set(status);
    this.page.set(1);
    this.load$.next();
  }
  setCategory(value: string): void {
    this.category.set(value);
    this.page.set(1);
    this.load$.next();
  }
  setTrainer(value: string): void {
    this.trainerId.set(value);
    this.page.set(1);
    this.load$.next();
  }
  setSort(value: string): void {
    this.sortBy.set(value as 'createdAt' | 'title' | 'price' | 'status');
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

  trainerName(id: string): string {
    return this.trainers().find(t => t.id === id)?.name ?? '—';
  }
  actions(course: Course): CourseAction[] {
    return availableActions('admin', course.status);
  }

  // ── Actions de statut ──
  publish(course: Course): void {
    this.run(course, this.coursesApi.publish(course.id), 'Cours publié.');
  }
  submit(course: Course): void {
    this.run(course, this.coursesApi.submit(course.id), 'Cours soumis pour validation.');
  }
  openDialog(action: 'reject' | 'unpublish', course: Course): void {
    this.dialogError.set(null);
    this.dialog.set({ action, course });
  }
  confirmDialog(reason: string): void {
    const d = this.dialog();
    if (!d) return;
    const request$ = d.action === 'reject' ? this.coursesApi.reject(d.course.id, reason) : this.coursesApi.unpublish(d.course.id, reason);
    this.run(d.course, request$, d.action === 'reject' ? 'Cours rejeté.' : 'Cours dépublié.', true);
  }

  private run(course: Course, request$: ReturnType<CoursesApi['publish']>, successText: string, fromDialog = false): void {
    if (this.busyId()) return;
    this.busyId.set(course.id);
    this.notice.set(null);
    request$.subscribe({
      next: () => {
        this.busyId.set(null);
        this.dialog.set(null);
        this.notice.set({ kind: 'ok', text: successText });
        this.load$.next();
        this.loadCounts();
      },
      error: (err: ApiError) => {
        this.busyId.set(null);
        const text = actionErrorMessage(err);
        if (fromDialog) this.dialogError.set(text);
        else this.notice.set({ kind: 'err', text });
        // L'état serveur a pu changer (409/404) : on resynchronise la liste.
        if (err.status === 409 || err.status === 404) {
          this.load$.next();
          this.loadCounts();
        }
      },
    });
  }
}
