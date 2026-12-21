import { ChangeDetectionStrategy, Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { AccentColor, Language, PreferencesService, ThemeMode, UserPreferences } from '../../../core/preferences/preferences.service';
import { ApiError } from '../../../data-access/models/api.model';
import { CreateSubscriptionRequest, Subscription, SubscriptionPlan } from '../../../data-access/models/subscription.model';
import { SubscriptionsApi } from '../../../data-access/subscriptions/subscriptions.api';
import { UsersApi } from '../../../data-access/users/users.api';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  return group.get('newPassword')?.value === group.get('confirm')?.value ? null : { mismatch: true };
}

type PasswordField = 'oldPassword' | 'newPassword';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent implements OnInit, OnDestroy {
  private readonly prefsService = inject(PreferencesService);
  private readonly usersApi = inject(UsersApi);
  private readonly subscriptionsApi = inject(SubscriptionsApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly section = signal('notifications');
  readonly saved = signal(false);
  readonly prefs = this.prefsService.preferences;
  readonly accents: readonly { id: AccentColor; cls: string; label: string }[] = [
    { id: 'violet', cls: 'v', label: 'Violet' },
    { id: 'rose', cls: 'r', label: 'Rose' },
    { id: 'blue', cls: 'b', label: 'Bleu' },
    { id: 'green', cls: 'g', label: 'Vert' },
  ];
  private prefsSaved = true;

  // ── Mot de passe ──
  readonly passwordForm = inject(FormBuilder).nonNullable.group(
    { oldPassword: ['', Validators.required], newPassword: ['', Validators.required], confirm: ['', Validators.required] },
    { validators: passwordsMatch },
  );
  readonly pwSubmitting = signal(false);
  readonly pwAttempted = signal(false);
  readonly pwError = signal<string | null>(null);
  readonly pwFieldErrors = signal<Record<string, string[]>>({});

  // ── Abonnement ──
  readonly subLoading = signal(false);
  readonly subError = signal<string | null>(null);
  readonly subscription = signal<Subscription | null>(null);
  readonly subBusy = signal(false);
  readonly subActionError = signal<string | null>(null);
  readonly confirmingCancel = signal(false);

  ngOnInit(): void {
    this.loadSubscription();
  }

  ngOnDestroy(): void {
    // Un aperçu de thème non enregistré est annulé en quittant la page.
    if (!this.prefsSaved) this.prefsService.revert();
  }

  selectSection(section: string): void {
    this.section.set(section);
  }

  // ── Préférences ──
  setTheme(theme: string): void {
    this.change({ theme: theme as ThemeMode });
  }
  setAccent(accent: AccentColor): void {
    this.change({ accent });
  }
  setLanguage(language: string): void {
    // TODO(i18n) : la langue est enregistrée mais l'interface n'est pas encore traduite.
    this.change({ language: language as Language });
  }
  setNotification(key: keyof UserPreferences['notifications'], value: boolean): void {
    this.change({ notifications: { ...this.prefs().notifications, [key]: value } });
  }
  private change(partial: Partial<UserPreferences>): void {
    this.prefsSaved = false;
    this.saved.set(false);
    this.prefsService.preview(partial);
  }
  save(): void {
    this.prefsService.save();
    this.prefsSaved = true;
    this.saved.set(true);
  }

  // ── Mot de passe ──
  pwErrors(field: PasswordField): string[] {
    const local = this.pwAttempted() && this.passwordForm.controls[field].errors?.['required'] ? ['Ce champ est obligatoire.'] : [];
    return [...local, ...(this.pwFieldErrors()[field] ?? [])];
  }
  pwMismatch(): boolean {
    return this.pwAttempted() && !!this.passwordForm.errors?.['mismatch'];
  }
  changePassword(): void {
    this.pwAttempted.set(true);
    if (this.passwordForm.invalid || this.pwSubmitting()) return;

    const { oldPassword, newPassword } = this.passwordForm.getRawValue();
    this.pwSubmitting.set(true);
    this.pwError.set(null);
    this.pwFieldErrors.set({});
    this.usersApi.changePassword({ oldPassword, newPassword }).subscribe({
      next: () => {
        // Le backend révoque tous les refresh tokens (autres sessions ET celle-ci) : on se déconnecte proprement.
        this.auth.logout().subscribe({
          complete: () => void this.router.navigate(['/login'], { queryParams: { passwordChanged: 1 } }),
        });
      },
      error: (err: ApiError) => {
        if (err.status === 401) {
          this.pwFieldErrors.set({ oldPassword: ['Mot de passe actuel incorrect.'] });
          this.pwError.set(null);
        } else if (err.status === 422) {
          this.pwFieldErrors.set(err.details ?? {});
          this.pwError.set('Veuillez corriger les champs indiqués.');
        } else {
          this.pwError.set(err.message);
        }
        this.pwSubmitting.set(false);
      },
    });
  }

  // ── Abonnement ──
  loadSubscription(): void {
    this.subLoading.set(true);
    this.subError.set(null);
    this.subscriptionsApi.me().subscribe({
      next: sub => {
        this.subscription.set(sub);
        this.subLoading.set(false);
      },
      error: (err: ApiError) => {
        // 404 = aucune souscription : état vide, pas une erreur.
        if (err.status === 404) this.subscription.set(null);
        else this.subError.set(err.message);
        this.subLoading.set(false);
      },
    });
  }
  subscribe(plan: SubscriptionPlan): void {
    this.runSubscriptionAction(this.subscriptionsApi.create({ plan, currency: 'EUR' } satisfies CreateSubscriptionRequest));
  }
  cancelSubscription(): void {
    const sub = this.subscription();
    if (!sub) return;
    this.runSubscriptionAction(this.subscriptionsApi.cancel(sub.id));
  }
  private runSubscriptionAction(request$: ReturnType<SubscriptionsApi['create']>): void {
    if (this.subBusy()) return;
    this.subBusy.set(true);
    this.subActionError.set(null);
    request$.subscribe({
      next: sub => {
        this.subscription.set(sub);
        this.confirmingCancel.set(false);
        this.subBusy.set(false);
      },
      error: (err: ApiError) => {
        this.subActionError.set(err.status === 409 ? 'Action impossible : ' + err.message : err.message);
        this.subBusy.set(false);
      },
    });
  }

  planLabel(plan: SubscriptionPlan): string {
    return plan === 'monthly' ? 'Mensuel' : 'Annuel';
  }
  formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  }
}
