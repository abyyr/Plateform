import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { describeAuthError } from '../../../core/auth/auth-errors';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiError } from '../../../data-access/models/api.model';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  styleUrl: './forgot-password.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-card">
      <h1>Mot de passe oublié</h1>
      <p class="lead">Saisissez votre e-mail pour recevoir un lien de réinitialisation.</p>

      @if (sent()) {
        <div class="alert success" role="status">
          Si un compte existe pour cette adresse, un e-mail de réinitialisation vient d'être envoyé.
        </div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          @if (error()) {
            <div class="alert error" role="alert">{{ error() }}</div>
          }
          <label>
            E-mail
            <input type="email" formControlName="email" autocomplete="email" [class.invalid]="errors().length > 0" />
            @for (msg of errors(); track msg) {
              <span class="field-error">{{ msg }}</span>
            }
          </label>
          <button class="primary" type="submit" [disabled]="submitting()">
            {{ submitting() ? 'Envoi…' : 'Envoyer le lien' }}
          </button>
        </form>
      }

      <div class="links"><a routerLink="/login">Retour à la connexion</a></div>
    </div>
  `,
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);

  readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });
  readonly submitting = signal(false);
  readonly sent = signal(false);
  readonly error = signal<string | null>(null);
  readonly errors = signal<string[]>([]);

  submit(): void {
    this.form.markAllAsTouched();
    if (this.submitting()) return;
    if (this.form.invalid) {
      this.errors.set(['Saisissez une adresse e-mail valide.']);
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.errors.set([]);

    this.auth.forgotPassword(this.form.getRawValue().email).subscribe({
      next: () => {
        this.submitting.set(false);
        this.sent.set(true);
      },
      error: (err: ApiError) => {
        const { message, fields } = describeAuthError(err);
        this.error.set(message);
        this.errors.set(fields['email'] ?? []);
        this.submitting.set(false);
      },
    });
  }
}
