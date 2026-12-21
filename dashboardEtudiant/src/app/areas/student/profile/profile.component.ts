import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiError } from '../../../data-access/models/api.model';
import { OwnerProfileUpdate, User } from '../../../data-access/models/user.model';
import { UsersApi } from '../../../data-access/users/users.api';
import { BadgesApi } from '../../../data-access/badges/badges.api';
import { DashboardApi } from '../../../data-access/dashboard/dashboard.api';
import { XpGoal } from '../../../data-access/models/gamification.model';
import { AvatarPickerComponent } from '../../../shared/components/avatar-picker/avatar-picker.component';

type ProfileField = 'firstName' | 'lastName' | 'phone' | 'location' | 'skills' | 'bio';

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
  private readonly dashboardApi = inject(DashboardApi);
  private readonly badgesApi = inject(BadgesApi);

  readonly editing = signal(false);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly saved = signal(false);
  readonly fieldErrors = signal<Record<string, string[]>>({});
  readonly pendingAvatar = signal<File | null>(null);

  readonly user = signal<User | null>(null);
  // TODO(api) : GET /users/{id} ne renvoie pas bio, location ni skills (seul PATCH les accepte).
  // Valeurs d'affichage simulées tant que l'API ne les expose pas ; elles sont remplacées par ce que l'utilisateur enregistre.
  readonly bio = signal('Étudiante passionnée par le design d’expérience et le développement web. J’aime créer des interfaces utiles, accessibles et élégantes.');
  readonly location = signal('Casablanca, Maroc');
  readonly skills = signal(['UX Research', 'UI Design', 'Figma', 'HTML/CSS']);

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
    skills: [''],
    bio: [''],
  });

  // Niveau, XP et badges : valeurs de l'API (jamais recalculées dans Angular).
  readonly xpGoal = signal<XpGoal | null>(null);
  readonly badgeCount = signal<number | null>(null);

  ngOnInit(): void {
    this.load();
    this.dashboardApi.studentXpGoal().subscribe({ next: g => this.xpGoal.set(g), error: () => this.xpGoal.set(null) });
    this.badgesApi.mine().subscribe({ next: b => this.badgeCount.set(b.length), error: () => this.badgeCount.set(null) });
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

  startEdit(): void {
    const u = this.user();
    if (!u) return;
    this.form.reset({
      firstName: u.firstName,
      lastName: u.lastName,
      phone: u.phone ?? '',
      location: this.location(),
      skills: this.skills().join(', '),
      bio: this.bio(),
    });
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

  errorsFor(field: ProfileField): string[] {
    const server = this.fieldErrors()[field] ?? [];
    const control = this.form.controls[field];
    return control.touched && control.errors?.['required'] ? ['Ce champ est obligatoire.', ...server] : server;
  }

  /** N'envoie que les champs de la liste blanche réellement modifiés (role, status et email jamais). */
  private buildPatch(): OwnerProfileUpdate {
    const c = this.form.controls;
    const v = this.form.getRawValue();
    const body: OwnerProfileUpdate = {};
    if (c.firstName.dirty) body.firstName = v.firstName.trim();
    if (c.lastName.dirty) body.lastName = v.lastName.trim();
    if (c.phone.dirty) body.phone = v.phone.trim() || null;
    if (c.location.dirty) body.location = v.location.trim() || null;
    if (c.bio.dirty) body.bio = v.bio.trim() || null;
    if (c.skills.dirty) body.skills = v.skills.split(',').map(s => s.trim()).filter(Boolean);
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
        if (body.bio !== undefined) this.bio.set(body.bio ?? '');
        if (body.location !== undefined) this.location.set(body.location ?? '');
        if (body.skills !== undefined) this.skills.set(body.skills);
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
