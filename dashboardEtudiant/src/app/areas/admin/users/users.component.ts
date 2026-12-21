import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  catchError,
  concatMap,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  finalize,
  from,
  map,
  Observable,
  of,
  reduce,
  Subject,
  switchMap,
  toArray,
} from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiError, PaginationQuery } from '../../../data-access/models/api.model';
import { AdminUsersAnalytics } from '../../../data-access/models/analytics.model';
import {
  AdminUserCreateRequest,
  AdminUserUpdateRequest,
  Role,
  User,
  UserSortField,
  UserStatus,
} from '../../../data-access/models/user.model';
import { AnalyticsApi } from '../../../data-access/analytics/analytics.api';
import { UsersApi } from '../../../data-access/users/users.api';

type UserQuery = PaginationQuery & { role?: Role; status?: UserStatus };
type UserAction = 'activate' | 'deactivate' | 'reminder';
type ConfirmationAction = Exclude<UserAction, 'activate'>;

interface ActionResult {
  userId: string;
  success: boolean;
  message?: string;
}

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './users.component.html',
  styleUrl: './users.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersComponent implements OnInit {
  private readonly usersApi = inject(UsersApi);
  private readonly analyticsApi = inject(AnalyticsApi);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly load$ = new Subject<UserQuery>();
  private readonly search$ = new Subject<string>();

  readonly currentUser = this.auth.currentUser;
  readonly users = signal<User[]>([]);
  readonly loading = signal(true);
  readonly listError = signal<string | null>(null);
  readonly total = signal(0);
  readonly totalPages = signal(0);
  readonly page = signal(1);
  readonly pageSize = 20;
  readonly searchText = signal('');
  readonly roleFilter = signal<Role | 'all'>('all');
  readonly statusFilter = signal<UserStatus | 'all'>('all');
  readonly sortField = signal<UserSortField>('createdAt');
  readonly sortDirection = signal<'asc' | 'desc'>('desc');
  readonly selectedIds = signal<Set<string>>(new Set());
  readonly busyIds = signal<Set<string>>(new Set());
  readonly actionBusy = signal(false);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);

  readonly analytics = signal<AdminUsersAnalytics | null>(null);
  readonly analyticsLoading = signal(true);
  readonly analyticsError = signal<string | null>(null);

  readonly createModalOpen = signal(false);
  readonly createSaving = signal(false);
  readonly createError = signal<string | null>(null);
  readonly createFieldErrors = signal<Record<string, string[]>>({});

  readonly detailModalOpen = signal(false);
  readonly detailTargetId = signal<string | null>(null);
  readonly detailUser = signal<User | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);

  readonly editModalOpen = signal(false);
  readonly editTargetId = signal<string | null>(null);
  readonly editingUser = signal<User | null>(null);
  readonly editLoading = signal(false);
  readonly editSaving = signal(false);
  readonly editError = signal<string | null>(null);
  readonly editFieldErrors = signal<Record<string, string[]>>({});

  readonly confirmation = signal<{ action: ConfirmationAction; ids: string[]; label: string } | null>(null);
  readonly confirmationBusy = signal(false);

  readonly createForm = this.fb.group({
    firstName: ['', [Validators.required, Validators.maxLength(100)]],
    lastName: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email]],
    role: ['student' as Role, Validators.required],
    status: ['active' as UserStatus, Validators.required],
    temporaryPassword: [''],
    emailWelcome: [false],
  });

  readonly editForm = this.fb.group({
    firstName: ['', [Validators.required, Validators.maxLength(100)]],
    lastName: ['', [Validators.required, Validators.maxLength(100)]],
    role: ['student' as Role, Validators.required],
    status: ['active' as UserStatus, Validators.required],
  });

  ngOnInit(): void {
    this.load$
      .pipe(
        switchMap(query => {
          this.loading.set(true);
          this.listError.set(null);
          return this.usersApi.list(query).pipe(
            catchError((error: ApiError) => {
              this.listError.set(this.errorMessage(error));
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        this.users.set(result.items);
        this.total.set(result.total);
        this.totalPages.set(result.totalPages);
      });

    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.page.set(1);
        this.clearSelection();
        this.loadUsers();
      });

    this.loadUsers();
    this.loadAnalytics();
  }

  loadUsers(): void {
    this.load$.next(this.buildQuery());
  }

  loadAnalytics(): void {
    this.analyticsLoading.set(true);
    this.analyticsError.set(null);
    this.analyticsApi
      .adminUsers('month')
      .pipe(
        catchError((error: ApiError) => {
          this.analyticsError.set(this.errorMessage(error));
          return EMPTY;
        }),
        finalize(() => this.analyticsLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(stats => this.analytics.set(stats));
  }

  onSearchChange(event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    this.searchText.set(event.currentTarget.value);
    this.search$.next(event.currentTarget.value);
  }

  onRoleFilterChange(event: Event): void {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    const value = event.currentTarget.value;
    if (value !== 'all' && !this.isRole(value)) return;
    this.roleFilter.set(value);
    this.resetPageAndLoad();
  }

  onRoleFilterChangeFromButton(role: Role | 'all'): void {
    this.roleFilter.set(role);
    this.resetPageAndLoad();
  }

  onStatusFilterChange(event: Event): void {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    const value = event.currentTarget.value;
    if (value !== 'all' && !this.isUserStatus(value)) return;
    this.statusFilter.set(value);
    this.resetPageAndLoad();
  }

  toggleSort(field: UserSortField): void {
    const direction = this.sortField() === field && this.sortDirection() === 'asc' ? 'desc' : 'asc';
    this.sortField.set(field);
    this.sortDirection.set(direction);
    this.resetPageAndLoad();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.page()) return;
    this.page.set(page);
    this.clearSelection();
    this.loadUsers();
  }

  onRowSelectionChange(id: string, event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    this.setSelected(id, event.currentTarget.checked);
  }

  onPageSelectionChange(event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    const selected = new Set(this.selectedIds());
    for (const user of this.users()) {
      if (event.currentTarget.checked) selected.add(user.id);
      else selected.delete(user.id);
    }
    this.selectedIds.set(selected);
  }

  isSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }

  isBusy(id: string): boolean {
    return this.busyIds().has(id);
  }

  isPageSelected(): boolean {
    const users = this.users();
    return users.length > 0 && users.every(user => this.selectedIds().has(user.id));
  }

  isSomePageSelected(): boolean {
    const selectedCount = this.users().filter(user => this.selectedIds().has(user.id)).length;
    return selectedCount > 0 && selectedCount < this.users().length;
  }

  clearPageSelection(): void {
    this.clearSelection();
  }

  roleLabel(role: Role): string {
    return { admin: 'Administrateur', trainer: 'Formateur', student: 'Étudiant' }[role];
  }

  statusLabel(status: UserStatus): string {
    return { active: 'Actif', inactive: 'Inactif', suspended: 'Suspendu', pending: 'En attente' }[status];
  }

  initials(user: User): string {
    return `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase();
  }

  formatDate(date: string | undefined): string {
    return date ? new Date(date).toLocaleString() : '—';
  }

  isSelf(id: string): boolean {
    return id === this.currentUser()?.id;
  }

  createFieldError(field: keyof AdminUserCreateRequest): string | null {
    const serverError = this.createFieldErrors()[field]?.[0];
    if (serverError) return serverError;
    const control = this.createForm.controls[field];
    if (!control.touched) return null;
    if (control.hasError('required')) return 'Ce champ est obligatoire.';
    if (control.hasError('email')) return 'Adresse e-mail invalide.';
    if (control.hasError('maxlength')) return 'La valeur est trop longue.';
    return null;
  }

  editFieldError(field: keyof AdminUserUpdateRequest): string | null {
    const serverError = this.editFieldErrors()[field]?.[0];
    if (serverError) return serverError;
    const control = this.editForm.get(field);
    if (!control?.touched) return null;
    if (control.hasError('required')) return 'Ce champ est obligatoire.';
    if (control.hasError('maxlength')) return 'La valeur est trop longue.';
    return null;
  }

  openCreateModal(): void {
    this.createError.set(null);
    this.createFieldErrors.set({});
    this.createForm.reset({
      firstName: '',
      lastName: '',
      email: '',
      role: 'student',
      status: 'active',
      temporaryPassword: '',
      emailWelcome: false,
    });
    this.createModalOpen.set(true);
  }

  closeCreateModal(): void {
    if (!this.createSaving()) this.createModalOpen.set(false);
  }

  submitCreate(): void {
    this.createForm.markAllAsTouched();
    if (this.createForm.invalid || this.createSaving()) return;

    const values = this.createForm.getRawValue();
    const body: AdminUserCreateRequest = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      email: values.email.trim(),
      role: values.role,
      status: values.status,
      emailWelcome: values.emailWelcome,
      ...(values.temporaryPassword.trim() ? { temporaryPassword: values.temporaryPassword } : {}),
    };

    this.createSaving.set(true);
    this.createError.set(null);
    this.createFieldErrors.set({});
    this.usersApi
      .create(body)
      .pipe(
        catchError((error: ApiError) => {
          if (error.status === 409) {
            this.createFieldErrors.set({ ...(error.details ?? {}), email: [error.message] });
          } else if (error.status === 422) {
            this.createFieldErrors.set(error.details ?? {});
            this.createError.set('Veuillez corriger les champs indiqués.');
          } else {
            this.createError.set(this.errorMessage(error));
          }
          return EMPTY;
        }),
        finalize(() => this.createSaving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(user => {
        this.createModalOpen.set(false);
        this.createForm.reset({
          firstName: '',
          lastName: '',
          email: '',
          role: 'student',
          status: 'active',
          temporaryPassword: '',
          emailWelcome: false,
        });
        this.notice.set({ kind: 'ok', text: `Le compte de ${user.name} a été créé.` });
        this.loadUsers();
        this.loadAnalytics();
      });
  }

  openDetails(user: User): void {
    this.detailTargetId.set(user.id);
    this.detailUser.set(null);
    this.detailError.set(null);
    this.detailModalOpen.set(true);
    this.loadDetails(user.id);
  }

  retryDetails(): void {
    const id = this.detailTargetId();
    if (id) this.loadDetails(id);
  }

  closeDetails(): void {
    this.detailModalOpen.set(false);
    this.detailTargetId.set(null);
  }

  private loadDetails(id: string): void {
    this.detailLoading.set(true);
    this.detailError.set(null);
    this.usersApi
      .getById(id)
      .pipe(
        catchError((error: ApiError) => {
          this.detailError.set(this.errorMessage(error));
          return EMPTY;
        }),
        finalize(() => this.detailLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(user => this.detailUser.set(user));
  }

  openEdit(user: User): void {
    this.editTargetId.set(user.id);
    this.editingUser.set(null);
    this.editError.set(null);
    this.editFieldErrors.set({});
    this.editModalOpen.set(true);
    this.loadEditUser(user.id);
  }

  retryEditLoad(): void {
    const id = this.editTargetId();
    if (id) this.loadEditUser(id);
  }

  closeEdit(): void {
    if (this.editSaving()) return;
    this.editModalOpen.set(false);
    this.editTargetId.set(null);
    this.editingUser.set(null);
  }

  private loadEditUser(id: string): void {
    this.editLoading.set(true);
    this.editError.set(null);
    this.usersApi
      .getById(id)
      .pipe(
        catchError((error: ApiError) => {
          this.editError.set(this.errorMessage(error));
          return EMPTY;
        }),
        finalize(() => this.editLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(user => {
        this.editingUser.set(user);
        this.editForm.reset({
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          status: user.status,
        });
      });
  }

  submitEdit(): void {
    const user = this.editingUser();
    if (!user || this.editForm.invalid || this.editSaving()) {
      this.editForm.markAllAsTouched();
      return;
    }
    const values = this.editForm.getRawValue();
    if (this.isSelf(user.id) && values.status !== 'active') {
      this.editError.set('Un administrateur ne peut pas désactiver son propre compte.');
      return;
    }

    const body: AdminUserUpdateRequest = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      role: values.role,
      status: values.status,
    };
    this.editSaving.set(true);
    this.editError.set(null);
    this.editFieldErrors.set({});
    this.usersApi
      .update(user.id, body)
      .pipe(
        catchError((error: ApiError) => {
          if (error.status === 422) {
            this.editFieldErrors.set(error.details ?? {});
            this.editError.set('Veuillez corriger les champs indiqués.');
          } else {
            this.editError.set(this.errorMessage(error));
          }
          return EMPTY;
        }),
        finalize(() => this.editSaving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(updated => {
        if (updated.id === this.currentUser()?.id) this.auth.setCurrentUser(updated);
        this.editModalOpen.set(false);
        this.editTargetId.set(null);
        this.editingUser.set(null);
        this.notice.set({ kind: 'ok', text: `Le compte de ${updated.name} a été modifié.` });
        this.loadUsers();
        this.loadAnalytics();
      });
  }

  requestUserAction(action: UserAction, id: string): void {
    if (action === 'activate') {
      this.executeAction(action, [id]);
      return;
    }
    this.askForConfirmation(action, [id]);
  }

  activateSelected(): void {
    this.executeAction('activate', [...this.selectedIds()]);
  }

  deactivateSelected(): void {
    this.askForConfirmation('deactivate', [...this.selectedIds()]);
  }

  remindSelected(): void {
    this.askForConfirmation('reminder', [...this.selectedIds()]);
  }

  confirmRequestedAction(): void {
    const request = this.confirmation();
    if (!request || this.confirmationBusy()) return;
    this.confirmation.set(null);
    this.confirmationBusy.set(true);
    this.executeAction(request.action, request.ids, true);
  }

  cancelConfirmation(): void {
    if (!this.confirmationBusy()) this.confirmation.set(null);
  }

  private askForConfirmation(action: ConfirmationAction, ids: string[]): void {
    if (!ids.length || this.actionBusy()) return;
    const names = ids
      .map(id => this.users().find(user => user.id === id)?.name)
      .filter((name): name is string => !!name);
    const label = ids.length === 1 ? names[0] ?? 'cet utilisateur' : `${ids.length} utilisateurs`;
    this.confirmation.set({ action, ids, label });
  }

  private executeAction(action: UserAction, ids: string[], confirmed = false): void {
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length || this.actionBusy()) {
      this.confirmationBusy.set(false);
      return;
    }
    if ((action === 'deactivate' || action === 'reminder') && !confirmed) return;

    this.actionBusy.set(true);
    this.busyIds.update(current => new Set([...current, ...uniqueIds]));

    from(uniqueIds)
      .pipe(
        concatMap(userId => {
          if (action === 'deactivate' && this.isSelf(userId)) {
            return of({
              userId,
              success: false,
              message: 'Un administrateur ne peut pas désactiver son propre compte.',
            } satisfies ActionResult);
          }
          const request: Observable<void> =
            action === 'activate'
              ? this.usersApi.activate(userId)
              : action === 'deactivate'
                ? this.usersApi.deactivate(userId)
                : this.usersApi.remind(userId);
          return request.pipe(
            map(() => ({ userId, success: true }) satisfies ActionResult),
            catchError((error: ApiError) =>
              of({ userId, success: false, message: this.errorMessage(error) } satisfies ActionResult),
            ),
          );
        }),
        toArray(),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.actionBusy.set(false);
          this.confirmationBusy.set(false);
          this.busyIds.update(current => {
            const next = new Set(current);
            uniqueIds.forEach(id => next.delete(id));
            return next;
          });
          this.loadUsers();
          if (action !== 'reminder') this.loadAnalytics();
        }),
      )
      .subscribe(results => {
        const failures = results.filter(result => !result.success);
        const succeeded = results.length - failures.length;
        const summary = `${succeeded} réussite(s), ${failures.length} échec(s).`;
        const failureDetails = failures
          .map(result => {
            const name = this.users().find(user => user.id === result.userId)?.name ?? result.userId;
            return `${name} : ${result.message ?? 'Échec de l’action.'}`;
          })
          .join(' ');
        this.notice.set({
          kind: failures.length ? 'err' : 'ok',
          text: failureDetails ? `${summary} ${failureDetails}` : summary,
        });
        this.selectedIds.set(new Set());
      });
  }

  private resetPageAndLoad(): void {
    this.page.set(1);
    this.clearSelection();
    this.loadUsers();
  }

  private buildQuery(): UserQuery {
    const query: UserQuery = {
      page: this.page(),
      pageSize: this.pageSize,
      sortBy: this.sortField(),
      sortDirection: this.sortDirection(),
    };
    const search = this.searchText().trim();
    const role = this.roleFilter();
    const status = this.statusFilter();
    if (search) query.search = search;
    if (role !== 'all') query.role = role;
    if (status !== 'all') query.status = status;
    return query;
  }

  private clearSelection(): void {
    this.selectedIds.set(new Set());
  }

  private setSelected(id: string, selected: boolean): void {
    this.selectedIds.update(current => {
      const next = new Set(current);
      if (selected) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  private isRole(value: string): value is Role {
    return value === 'admin' || value === 'trainer' || value === 'student';
  }

  private isUserStatus(value: string): value is UserStatus {
    return value === 'active' || value === 'inactive' || value === 'suspended' || value === 'pending';
  }

  private errorMessage(error: ApiError): string {
    if (error.status === 403) return 'Accès réservé à un administrateur.';
    if (error.status === 0) return 'Serveur indisponible. Vérifiez la connexion puis réessayez.';
    return error.message;
  }

  // TODO(api) : aucun GET /exports/users n’est exposé par le backend; l’export récupère les pages filtrées via GET /users.
  exportUsers(format: 'csv' | 'xlsx'): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    const query = { ...this.buildQuery(), page: 1, pageSize: 100 };
    this.usersApi
      .list(query)
      .pipe(
        switchMap(firstPage => {
          const remainingPages = Array.from({ length: Math.max(0, firstPage.totalPages - 1) }, (_, index) => index + 2);
          if (!remainingPages.length) return of(firstPage.items);
          return from(remainingPages).pipe(
            concatMap(page => this.usersApi.list({ ...query, page })),
            reduce((items, result) => [...items, ...result.items], [...firstPage.items]),
          );
        }),
        catchError((error: ApiError) => {
          this.notice.set({ kind: 'err', text: this.errorMessage(error) });
          this.exporting.set(false);
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(users => {
        const rows = this.exportRows(users);
        if (format === 'csv') {
          this.downloadBlob(new Blob(['\uFEFF', this.toCsv(rows)], { type: 'text/csv;charset=utf-8' }), 'csv', users.length);
          this.exporting.set(false);
          return;
        }
        void this.downloadXlsx(rows, users.length);
      });
  }

  readonly exporting = signal(false);

  private exportRows(users: User[]): string[][] {
    const headers = ['Prénom', 'Nom', 'E-mail', 'Rôle', 'Statut', 'Créé le', 'Dernière activité'];
    const rows = users.map(user => [
      user.firstName,
      user.lastName,
      user.email,
      this.roleLabel(user.role),
      this.statusLabel(user.status),
      this.formatDate(user.createdAt),
      this.formatDate(user.lastActivityAt),
    ]);
    return [headers, ...rows];
  }

  private toCsv(rows: string[][]): string {
    return rows
      .map(row => row.map(value => `"${this.safeCellValue(value).replace(/"/g, '""')}"`).join(';'))
      .join('\r\n');
  }

  private async downloadXlsx(rows: string[][], recordCount: number): Promise<void> {
    try {
      const { strToU8, zipSync } = await import('fflate');
      const xmlRows = rows
        .map(
          (row, rowIndex) =>
            `<row r="${rowIndex + 1}">${row
              .map(
                (value, columnIndex) =>
                  `<c r="${this.columnName(columnIndex + 1)}${rowIndex + 1}" t="inlineStr"><is><t xml:space="preserve">${this.xmlEscape(this.safeCellValue(value))}</t></is></c>`,
              )
              .join('')}</row>`,
        )
        .join('');
      const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`;
      const files = {
        '[Content_Types].xml': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        ),
        '_rels/.rels': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        ),
        'xl/workbook.xml': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Utilisateurs" sheetId="1" r:id="rId1"/></sheets></workbook>',
        ),
        'xl/_rels/workbook.xml.rels': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        ),
        'xl/worksheets/sheet1.xml': strToU8(worksheet),
      };
      this.downloadBlob(
        new Blob([zipSync(files)], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        'xlsx',
        recordCount,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Impossible de générer le fichier XLSX.';
      this.notice.set({ kind: 'err', text: message });
    } finally {
      this.exporting.set(false);
    }
  }

  private downloadBlob(blob: Blob, extension: 'csv' | 'xlsx', recordCount: number): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `utilisateurs-${new Date().toISOString().slice(0, 10)}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    this.notice.set({ kind: 'ok', text: `Export ${extension.toUpperCase()} prêt (${recordCount} résultat(s) filtré(s)).` });
  }

  private safeCellValue(value: string): string {
    return /^[\t\r ]*[=+\-@]/.test(value) ? `'${value}` : value;
  }

  private xmlEscape(value: string): string {
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[<>&"']/g, character => {
      const entities: Record<string, string> = {
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        '"': '&quot;',
        "'": '&apos;',
      };
      return entities[character];
    });
  }

  private columnName(column: number): string {
    let remaining = column;
    let name = '';
    while (remaining > 0) {
      const remainder = (remaining - 1) % 26;
      name = String.fromCharCode(65 + remainder) + name;
      remaining = Math.floor((remaining - 1) / 26);
    }
    return name;
  }
}
