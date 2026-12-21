import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { describeAuthError } from '../../../core/auth/auth-errors';
import { AuthService, homeUrl } from '../../../core/auth/auth.service';
import { ApiError } from '../../../data-access/models/api.model';

type Field = 'firstName' | 'lastName' | 'email' | 'password';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  styleUrl: './register.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-card">
      <h1>Créer un compte</h1>
      <p class="lead">Rejoignez EmoClass en quelques secondes.</p>

      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (error()) {
          <div class="alert error" role="alert">{{ error() }}</div>
        }

        <div class="row">
          <label>
            Prénom
            <input type="text" formControlName="firstName" autocomplete="given-name" [class.invalid]="errorsFor('firstName').length > 0" />
            @for (msg of errorsFor('firstName'); track msg) { <span class="field-error">{{ msg }}</span> }
          </label>
          <label>
            Nom
            <input type="text" formControlName="lastName" autocomplete="family-name" [class.invalid]="errorsFor('lastName').length > 0" />
            @for (msg of errorsFor('lastName'); track msg) { <span class="field-error">{{ msg }}</span> }
          </label>
        </div>

        <label>
          E-mail
          <input type="email" formControlName="email" autocomplete="email" [class.invalid]="errorsFor('email').length > 0" />
          @for (msg of errorsFor('email'); track msg) { <span class="field-error">{{ msg }}</span> }
        </label>

        <label>
          Je suis
          <select formControlName="role">
            <option value="student">Étudiant</option>
            <option value="trainer">Formateur</option>
          </select>
        </label>

        <label>
          Mot de passe
          <input type="password" formControlName="password" autocomplete="new-password" [class.invalid]="errorsFor('password').length > 0" />
          <span class="lead">10 caractères minimum, avec majuscule, minuscule, chiffre et caractère spécial.</span>
          @for (msg of errorsFor('password'); track msg) { <span class="field-error">{{ msg }}</span> }
        </label>

        <button class="primary" type="submit" [disabled]="submitting()">
          {{ submitting() ? 'Création…' : 'Créer mon compte' }}
        </button>
      </form>

      <div class="links"><span>Déjà inscrit ?</span><a routerLink="/login">Se connecter</a></div>
    </div>
  `,
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly initialRole: 'student' | 'trainer' =
    this.route.snapshot.queryParamMap.get('role') === 'trainer' ? 'trainer' : 'student';

  readonly form = inject(FormBuilder).nonNullable.group({
    firstName: ['', [Validators.required, Validators.maxLength(100)]],
    lastName: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email]],
    role: [this.initialRole],
    password: ['', Validators.required],
  });
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string[]>>({});

  errorsFor(field: Field): string[] {
    const server = this.fieldErrors()[field] ?? [];
    const control = this.form.controls[field];
    if (control.touched && control.errors) {
      if (control.errors['required']) return ['Ce champ est obligatoire.', ...server];
      if (control.errors['email']) return ['Adresse e-mail invalide.', ...server];
    }
    return server;
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.submitting()) return;

    this.submitting.set(true);
    this.error.set(null);
    this.fieldErrors.set({});

    this.auth.register(this.form.getRawValue()).subscribe({
      next: user => {
        this.submitting.set(false);
        void this.router.navigateByUrl(homeUrl(user.role));
      },
      error: (err: ApiError) => {
        const { message, fields } = describeAuthError(err);
        if (err.status === 409) fields['email'] = ['Cette adresse e-mail est déjà utilisée.'];
        this.error.set(err.status === 409 ? null : message);
        this.fieldErrors.set(fields);
        this.submitting.set(false);
      },
    });
  }
}
