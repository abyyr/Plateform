import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { describeAuthError } from '../../../core/auth/auth-errors';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiError } from '../../../data-access/models/api.model';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  return group.get('newPassword')?.value === group.get('confirm')?.value ? null : { mismatch: true };
}

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  styleUrl: './reset-password.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-card">
      <h1>Nouveau mot de passe</h1>

      @if (!token) {
        <div class="alert error" role="alert">Lien de réinitialisation invalide : jeton manquant.</div>
        <div class="links"><a routerLink="/forgot-password">Demander un nouveau lien</a></div>
      } @else if (done()) {
        <div class="alert success" role="status">Mot de passe mis à jour. Vous pouvez vous connecter.</div>
        <div class="links"><a routerLink="/login">Se connecter</a></div>
      } @else {
        <p class="lead">10 caractères minimum, avec majuscule, minuscule, chiffre et caractère spécial.</p>
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          @if (error()) {
            <div class="alert error" role="alert">{{ error() }}</div>
          }
          <label>
            Nouveau mot de passe
            <input type="password" formControlName="newPassword" autocomplete="new-password" [class.invalid]="passwordErrors().length > 0" />
            @for (msg of passwordErrors(); track msg) {
              <span class="field-error">{{ msg }}</span>
            }
          </label>
          <label>
            Confirmation
            <input type="password" formControlName="confirm" autocomplete="new-password" [class.invalid]="mismatch()" />
            @if (mismatch()) {
              <span class="field-error">Les mots de passe ne correspondent pas.</span>
            }
          </label>
          <button class="primary" type="submit" [disabled]="submitting()">
            {{ submitting() ? 'Enregistrement…' : 'Réinitialiser' }}
          </button>
        </form>
        <div class="links"><a routerLink="/login">Retour à la connexion</a></div>
      }
    </div>
  `,
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);

  /** Jeton reçu par e-mail : /reset-password?token=… */
  readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token');
  readonly form = inject(FormBuilder).nonNullable.group(
    { newPassword: ['', Validators.required], confirm: ['', Validators.required] },
    { validators: passwordsMatch },
  );
  readonly submitting = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  readonly serverErrors = signal<Record<string, string[]>>({});
  readonly attempted = signal(false);

  passwordErrors(): string[] {
    const local = this.attempted() && this.form.controls.newPassword.errors?.['required'] ? ['Ce champ est obligatoire.'] : [];
    return [...local, ...(this.serverErrors()['newPassword'] ?? [])];
  }

  mismatch(): boolean {
    return this.attempted() && !!this.form.errors?.['mismatch'];
  }

  submit(): void {
    this.attempted.set(true);
    if (!this.token || this.submitting() || this.form.invalid) return;

    this.submitting.set(true);
    this.error.set(null);
    this.serverErrors.set({});

    this.auth.resetPassword({ token: this.token, newPassword: this.form.getRawValue().newPassword }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.done.set(true);
      },
      error: (err: ApiError) => {
        const { message, fields } = describeAuthError(err);
        this.error.set(err.status === 401 ? 'Ce lien est invalide ou expiré. Demandez un nouveau lien.' : message);
        this.serverErrors.set(fields);
        this.submitting.set(false);
      },
    });
  }
}
