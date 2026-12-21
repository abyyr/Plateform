import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { describeAuthError } from '../../../core/auth/auth-errors';
import { AuthService, homeUrl } from '../../../core/auth/auth.service';
import { ApiError } from '../../../data-access/models/api.model';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly passwordChanged = this.route.snapshot.queryParamMap.has('passwordChanged');
  readonly roleLabel =
    this.route.snapshot.queryParamMap.get('role') === 'student'
      ? 'étudiant'
      : this.route.snapshot.queryParamMap.get('role') === 'trainer'
        ? 'formateur'
        : this.route.snapshot.queryParamMap.get('role') === 'admin'
          ? 'administrateur'
          : null;
  readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string[]>>({});

  errorsFor(field: 'email' | 'password'): string[] {
    const server = this.fieldErrors()[field] ?? [];
    const control = this.form.controls[field];
    if (control.touched && control.errors) {
      if (control.errors['required']) return ['Ce champ est obligatoire.', ...server];
      if (control.errors['email']) return ['Adresse e-mail invalide.', ...server];
    }
    return server;
  }

  hasError(field: 'email' | 'password'): boolean {
    return this.errorsFor(field).length > 0;
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.submitting()) return;

    this.submitting.set(true);
    this.error.set(null);
    this.fieldErrors.set({});

    this.auth.login(this.form.getRawValue()).subscribe({
      next: user => {
        this.submitting.set(false);
        void this.router.navigateByUrl(this.targetUrl(user.role));
      },
      error: (err: ApiError) => {
        const { message, fields } = describeAuthError(err, 'login');
        this.error.set(message);
        this.fieldErrors.set(fields);
        this.submitting.set(false);
      },
    });
  }

  /** returnUrl n'est suivi que s'il reste dans l'espace du rôle (anti open-redirect). */
  private targetUrl(role: Parameters<typeof homeUrl>[0]): string {
    const home = homeUrl(role);
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    return returnUrl && (returnUrl === home || returnUrl.startsWith(`${home}/`)) ? returnUrl : home;
  }
}
