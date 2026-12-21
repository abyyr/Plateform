import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiError } from '../../../data-access/models/api.model';
import { OwnerProfileUpdate, User } from '../../../data-access/models/user.model';
import { UsersApi } from '../../../data-access/users/users.api';
import { AvatarPickerComponent } from '../../../shared/components/avatar-picker/avatar-picker.component';

type ProfileField = 'firstName' | 'lastName' | 'phone' | 'location' | 'bio';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [ReactiveFormsModule, AvatarPickerComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly usersApi = inject(UsersApi);

  readonly editing = signal(false);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly saved = signal(false);
  readonly fieldErrors = signal<Record<string, string[]>>({});
  readonly pendingAvatar = signal<File | null>(null);

  readonly user = signal<User | null>(null);
  // TODO(api) : GET /users/{id} ne renvoie ni bio, ni location, ni expertise. Affichage simulé jusqu'à ce que l'API les expose.
  readonly bio = signal('Formateur expert en UX/UI Design avec 8+ ans d\'expérience dans l\'industrie.');
  readonly location = signal('Tunis, Tunisie');
  readonly skills = signal(['UX Design', 'Figma', 'Design System', 'UX Research', 'Mobile UX', 'Prototypage', 'Accessibilité', 'Copywriting UX']);
  private skillsDirty = false;
  readonly newSkill = signal('');

  readonly initials = computed(() => {
    const u = this.user();
    return u ? `${u.firstName[0] ?? ''}${u.lastName[0] ?? ''}`.toUpperCase() : '';
  });
  readonly memberSince = computed(() => {
    const u = this.user();
    return u ? new Date(u.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';
  });

  readonly form = inject(FormBuilder).nonNullable.group({
    firstName: ['', [Validators.required, Validators.maxLength(100)]],
    lastName: ['', [Validators.required, Validators.maxLength(100)]],
    phone: ['', Validators.maxLength(50)],
    location: ['', Validators.maxLength(255)],
    bio: [''],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const id = this.auth.currentUser()?.id;
    if (!id) return;
    this.loading.set(true);
    this.loadError.set(null);
    this.usersApi.fetchProfile(id).subscribe({
      next: user => {
        this.user.set(user);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.loadError.set(err.status === 403 ? 'Accès refusé à ce profil.' : err.message);
        this.loading.set(false);
      },
    });
  }

  toggleEdit(): void {
    if (this.editing()) this.save();
    else this.startEdit();
  }

  startEdit(): void {
    const u = this.user();
    if (!u) return;
    this.form.reset({ firstName: u.firstName, lastName: u.lastName, phone: u.phone ?? '', location: this.location(), bio: this.bio() });
    this.skillsDirty = false;
    this.fieldErrors.set({});
    this.saveError.set(null);
    this.saved.set(false);
    this.pendingAvatar.set(null);
    this.editing.set(true);
  }

  cancel(): void {
    this.editing.set(false);
    this.pendingAvatar.set(null);
  }

  removeSkill(skill: string): void {
    if (!this.editing()) return;
    this.skills.update(list => list.filter(s => s !== skill));
    this.skillsDirty = true;
  }

  addSkill(): void {
    const value = this.newSkill().trim();
    if (!value || this.skills().includes(value)) return;
    this.skills.update(list => [...list, value]);
    this.skillsDirty = true;
    this.newSkill.set('');
  }

  errorsFor(field: ProfileField): string[] {
    const server = this.fieldErrors()[field] ?? [];
    const control = this.form.controls[field];
    return control.touched && control.errors?.['required'] ? ['Ce champ est obligatoire.', ...server] : server;
  }

  /**
   * Champs de la liste blanche réellement modifiés. `skills` correspond à `expertise` côté backend.
   * title, languages, portfolioUrl, linkedin, behance et dribbble ne sont PAS acceptés par PATCH /users/{id}
   * (schéma strict → 422) : jamais envoyés.
   */
  private buildPatch(): OwnerProfileUpdate {
    const c = this.form.controls;
    const v = this.form.getRawValue();
    const body: OwnerProfileUpdate = {};
    if (c.firstName.dirty) body.firstName = v.firstName.trim();
    if (c.lastName.dirty) body.lastName = v.lastName.trim();
    if (c.phone.dirty) body.phone = v.phone.trim() || null;
    if (c.location.dirty) body.location = v.location.trim() || null;
    if (c.bio.dirty) body.bio = v.bio.trim() || null;
    if (this.skillsDirty) body.skills = this.skills();
    return body;
  }

  save(): void {
    this.form.markAllAsTouched();
    const u = this.user();
    if (!u || this.form.invalid || this.saving()) return;

    const body = this.buildPatch();
    if (Object.keys(body).length === 0) {
      this.editing.set(false);
      return;
    }

    this.saving.set(true);
    this.saveError.set(null);
    this.fieldErrors.set({});
    this.usersApi.updateProfile(u.id, body).subscribe({
      next: updated => {
        this.user.set(updated);
        this.auth.setCurrentUser(updated);
        if (body.bio !== undefined && body.bio !== null) this.bio.set(body.bio);
        if (body.location !== undefined) this.location.set(body.location ?? '');
        this.saving.set(false);
        this.editing.set(false);
        this.saved.set(true);
      },
      error: (err: ApiError) => {
        this.fieldErrors.set(err.status === 422 ? (err.details ?? {}) : {});
        this.saveError.set(err.status === 422 ? 'Veuillez corriger les champs indiqués.' : err.message);
        this.saving.set(false);
      },
    });
  }
}
