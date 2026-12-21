import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { actionErrorMessage, availableActions, STATUS_LABELS } from '../../../core/courses/course-status';
import { CategoriesApi } from '../../../data-access/categories/categories.api';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Category, Chapter, ContentType, Course, CourseLevel, CourseUpdateRequest } from '../../../data-access/models/course.model';
import { validateAvatarFile } from '../../../shared/utils/avatar-validation';

/** Le prix doit être un nombre à 2 décimales maximum. */
function twoDecimals(control: AbstractControl): ValidationErrors | null {
  const v = control.value as number | null;
  if (v === null || v === undefined || Number.isNaN(v)) return { required: true };
  return Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? null : { decimals: true };
}

type CourseField = 'title' | 'categoryId' | 'language' | 'shortDescription' | 'description' | 'coverImageUrl' | 'price';
type ChapterField = 'title' | 'resourceUrl' | 'durationMinutes';

@Component({
  selector: 'app-create-course',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DecimalPipe],
  templateUrl: './create-course.component.html',
  styleUrl: './create-course.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateCourseComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(CoursesApi);
  private readonly categoriesApi = inject(CategoriesApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly steps = [
    { n: 1, l: 'Informations' },
    { n: 2, l: 'Contenu' },
    { n: 3, l: 'Quiz & Devoirs' },
    { n: 4, l: 'Prix & Publication' },
  ];
  readonly levels: readonly { id: CourseLevel; label: string }[] = [
    { id: 'beginner', label: 'Débutant' },
    { id: 'intermediate', label: 'Intermédiaire' },
    { id: 'advanced', label: 'Avancé' },
    { id: 'all', label: 'Tous niveaux' },
  ];
  readonly contentTypes: readonly { id: ContentType; label: string }[] = [
    { id: 'video', label: 'Vidéo' },
    { id: 'pdf', label: 'PDF' },
    { id: 'quiz', label: 'Quiz' },
    { id: 'project', label: 'Projet' },
  ];
  readonly statusLabels = STATUS_LABELS;

  readonly step = signal(1);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly categories = signal<Category[]>([]);
  readonly categoriesError = signal(false);

  readonly course = signal<Course | null>(null);
  readonly chapters = signal<Chapter[]>([]);
  readonly saving = signal(false);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly fieldErrors = signal<Record<string, string[]>>({});
  readonly attempted = signal(false);

  readonly courseId = computed(() => this.course()?.id ?? null);
  readonly canSubmit = computed(() => {
    const c = this.course();
    return !!c && availableActions('trainer', c.status).includes('submit');
  });

  // Couverture
  readonly coverPreview = signal<string | null>(null);
  readonly coverFile = signal<File | null>(null);
  readonly coverError = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(255)]],
    categoryId: ['', Validators.required],
    language: ['Français', Validators.required],
    level: ['all' as CourseLevel],
    shortDescription: ['', Validators.maxLength(1000)],
    description: [''],
    coverImageUrl: ['', Validators.pattern(/^$|^https?:\/\/\S+$/)],
    price: [0, [Validators.required, Validators.min(0), Validators.max(99999999), twoDecimals]],
  });

  // Chapitres
  readonly chapterForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(255)]],
    contentType: ['video' as ContentType],
    resourceUrl: ['', Validators.pattern(/^$|^https?:\/\/\S+$/)],
    durationMinutes: [null as number | null, [Validators.min(0), Validators.pattern(/^\d*$/)]],
  });
  readonly editingChapterId = signal<string | null>(null);
  readonly chapterErrors = signal<Record<string, string[]>>({});
  readonly chapterBusy = signal(false);
  readonly confirmDeleteChapterId = signal<string | null>(null);
  readonly dragIndex = signal<number | null>(null);

  ngOnInit(): void {
    this.categoriesApi.list().subscribe({
      next: c => this.categories.set(c),
      error: () => this.categoriesError.set(true),
    });
    const id = this.route.snapshot.queryParamMap.get('courseId');
    if (id) this.loadCourse(id);
  }

  ngOnDestroy(): void {
    this.revokeCover();
  }

  // ── Chargement d'un cours existant ──
  loadCourse(id: string): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.getById(id).subscribe({
      next: course => {
        this.applyCourse(course);
        this.api.chapters(id).subscribe({
          next: chapters => {
            this.chapters.set(chapters);
            this.loading.set(false);
          },
          error: (err: ApiError) => {
            this.loadError.set(actionErrorMessage(err));
            this.loading.set(false);
          },
        });
      },
      error: (err: ApiError) => {
        this.loadError.set(err.status === 403 ? 'Ce cours appartient à un autre formateur.' : actionErrorMessage(err));
        this.loading.set(false);
      },
    });
  }

  private applyCourse(course: Course): void {
    this.course.set(course);
    this.form.reset({
      title: course.title,
      categoryId: course.categoryId,
      language: course.language,
      level: course.level,
      shortDescription: course.shortDescription ?? '',
      description: course.description ?? '',
      coverImageUrl: course.coverImageUrl ?? '',
      price: course.price,
    });
  }

  // ── Navigation ──
  setStep(n: number): void {
    if (n > 1 && !this.courseId()) {
      this.notice.set({ kind: 'err', text: 'Enregistrez d’abord les informations générales (étape 1).' });
      return;
    }
    this.notice.set(null);
    this.step.set(n);
  }

  // ── Champs ──
  setLevel(level: CourseLevel): void {
    this.form.controls.level.setValue(level);
    this.form.controls.level.markAsDirty();
  }

  errorsFor(field: CourseField): string[] {
    const control = this.form.controls[field];
    const local: string[] = [];
    if (this.attempted() || control.touched) {
      if (control.errors?.['required']) local.push('Ce champ est obligatoire.');
      if (control.errors?.['min'] || control.errors?.['max']) local.push('Valeur hors limites.');
      if (control.errors?.['decimals']) local.push('Le prix doit avoir 2 décimales au maximum.');
      if (control.errors?.['pattern']) local.push('URL invalide (http:// ou https://).');
    }
    return [...local, ...(this.fieldErrors()[field] ?? [])];
  }

  // ── Couverture ──
  onCoverFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const problem = validateAvatarFile(file);
    if (problem) {
      this.coverError.set(problem);
      return;
    }
    this.coverError.set(null);
    this.revokeCover();
    this.coverFile.set(file);
    this.coverPreview.set(URL.createObjectURL(file));
  }
  clearCover(): void {
    this.revokeCover();
    this.coverFile.set(null);
    this.coverPreview.set(null);
  }
  private revokeCover(): void {
    const url = this.coverPreview();
    if (url) URL.revokeObjectURL(url);
  }

  // ── Enregistrement des informations (POST puis PATCH) ──
  /** Étape 1 : crée le brouillon au premier enregistrement, puis PATCH uniquement les champs modifiés. */
  saveInfo(next?: number): void {
    this.attempted.set(true);
    const c = this.form.controls;
    const infoControls = [c.title, c.categoryId, c.language, c.shortDescription, c.description, c.coverImageUrl];
    if (infoControls.some(x => x.invalid) || this.saving()) return;

    const v = this.form.getRawValue();
    const existing = this.course();
    this.saving.set(true);
    this.notice.set(null);
    this.fieldErrors.set({});

    if (!existing) {
      this.api
        .create({
          title: v.title.trim(),
          categoryId: v.categoryId,
          language: v.language,
          level: v.level,
          ...(v.shortDescription.trim() ? { shortDescription: v.shortDescription.trim() } : {}),
          ...(v.description.trim() ? { description: v.description.trim() } : {}),
          ...(v.coverImageUrl.trim() ? { coverImageUrl: v.coverImageUrl.trim() } : {}),
        })
        .subscribe({
          next: course => this.afterSave(course, 'Brouillon enregistré.', next),
          error: (err: ApiError) => this.saveFailed(err),
        });
      return;
    }

    const body: CourseUpdateRequest = {};
    if (c.title.dirty) body.title = v.title.trim();
    if (c.categoryId.dirty) body.categoryId = v.categoryId;
    if (c.language.dirty) body.language = v.language;
    if (c.level.dirty) body.level = v.level;
    if (c.shortDescription.dirty) body.shortDescription = v.shortDescription.trim() || null;
    if (c.description.dirty) body.description = v.description.trim() || null;
    if (c.coverImageUrl.dirty) body.coverImageUrl = v.coverImageUrl.trim() || null;
    this.patch(body, 'Informations enregistrées.', next);
  }

  /** Étape 4 : prix à 2 décimales. */
  savePrice(): void {
    this.attempted.set(true);
    const control = this.form.controls.price;
    if (control.invalid || this.saving()) return;
    const price = Math.round(control.value * 100) / 100;
    control.setValue(price);
    this.patch(control.dirty ? { price } : {}, 'Prix enregistré.');
  }

  private patch(body: CourseUpdateRequest, okText: string, next?: number): void {
    const course = this.course();
    if (!course) return;
    if (Object.keys(body).length === 0) {
      this.saving.set(false);
      this.notice.set({ kind: 'ok', text: 'Aucune modification à enregistrer.' });
      if (next) this.step.set(next);
      return;
    }
    this.saving.set(true);
    this.api.update(course.id, body).subscribe({
      next: updated => this.afterSave(updated, okText, next),
      error: (err: ApiError) => this.saveFailed(err),
    });
  }

  private afterSave(course: Course, text: string, next?: number): void {
    const wasNew = !this.course();
    this.saving.set(false);
    this.applyCourse(course);
    this.notice.set({ kind: 'ok', text });
    if (wasNew) {
      // Le brouillon existe : l'URL pointe désormais sur le cours (un rechargement reprend l'édition).
      void this.router.navigate([], { queryParams: { courseId: course.id }, replaceUrl: true });
    }
    if (next) this.step.set(next);
  }

  private saveFailed(err: ApiError): void {
    this.saving.set(false);
    if (err.status === 422) {
      this.fieldErrors.set(err.details ?? {});
      this.notice.set({ kind: 'err', text: 'Veuillez corriger les champs indiqués.' });
    } else {
      this.notice.set({ kind: 'err', text: actionErrorMessage(err) });
    }
  }

  // ── Soumission ──
  submitCourse(): void {
    const course = this.course();
    if (!course || this.saving()) return;
    this.saving.set(true);
    this.notice.set(null);
    this.api.submit(course.id).subscribe({
      next: updated => {
        this.saving.set(false);
        this.course.set(updated);
        this.notice.set({ kind: 'ok', text: 'Cours soumis pour validation.' });
      },
      error: (err: ApiError) => {
        this.saving.set(false);
        this.notice.set({ kind: 'err', text: actionErrorMessage(err) });
        // 409 : le statut a changé côté serveur → recharge.
        if (err.status === 409) this.api.getById(course.id).subscribe(c => this.course.set(c));
      },
    });
  }

  // ── Chapitres ──
  chapterErrorsFor(field: ChapterField): string[] {
    const control = this.chapterForm.controls[field];
    const local: string[] = [];
    if (control.touched) {
      if (control.errors?.['required']) local.push('Ce champ est obligatoire.');
      if (control.errors?.['pattern']) local.push(field === 'resourceUrl' ? 'URL invalide (http:// ou https://).' : 'Nombre entier attendu.');
      if (control.errors?.['min']) local.push('La durée ne peut pas être négative.');
    }
    return [...local, ...(this.chapterErrors()[field] ?? [])];
  }

  setChapterType(type: ContentType): void {
    this.chapterForm.controls.contentType.setValue(type);
    this.chapterForm.controls.contentType.markAsDirty();
  }

  typeLabel(type: ContentType): string {
    return this.contentTypes.find(t => t.id === type)?.label ?? type;
  }

  startEditChapter(chapter: Chapter): void {
    this.editingChapterId.set(chapter.id);
    this.chapterErrors.set({});
    this.chapterForm.reset({
      title: chapter.title,
      contentType: chapter.contentType,
      resourceUrl: chapter.resourceUrl ?? '',
      durationMinutes: chapter.durationMinutes,
    });
  }

  cancelEditChapter(): void {
    this.editingChapterId.set(null);
    this.chapterErrors.set({});
    this.chapterForm.reset({ title: '', contentType: 'video', resourceUrl: '', durationMinutes: null });
  }

  saveChapter(): void {
    const course = this.course();
    this.chapterForm.markAllAsTouched();
    if (!course || this.chapterForm.invalid || this.chapterBusy()) return;

    const v = this.chapterForm.getRawValue();
    const duration = v.durationMinutes === null || (v.durationMinutes as unknown) === '' ? null : Number(v.durationMinutes);
    const resourceUrl = v.resourceUrl.trim() || null;
    this.chapterBusy.set(true);
    this.chapterErrors.set({});
    const editingId = this.editingChapterId();

    const request$ = editingId
      ? this.api.updateChapter(editingId, { title: v.title.trim(), contentType: v.contentType, resourceUrl, durationMinutes: duration })
      : this.api.addChapter(course.id, {
          title: v.title.trim(),
          contentType: v.contentType,
          resourceUrl,
          durationMinutes: duration,
          sortOrder: this.chapters().reduce((max, c) => Math.max(max, c.sortOrder + 1), 0),
        });

    request$.subscribe({
      next: saved => {
        this.chapters.update(list => (editingId ? list.map(c => (c.id === saved.id ? saved : c)) : [...list, saved]));
        this.chapterBusy.set(false);
        this.cancelEditChapter();
        this.notice.set({ kind: 'ok', text: editingId ? 'Chapitre modifié.' : 'Chapitre ajouté.' });
      },
      error: (err: ApiError) => {
        this.chapterBusy.set(false);
        if (err.status === 422) this.chapterErrors.set(err.details ?? {});
        this.notice.set({ kind: 'err', text: err.status === 422 ? 'Veuillez corriger les champs du chapitre.' : actionErrorMessage(err) });
      },
    });
  }

  deleteChapter(chapter: Chapter): void {
    if (this.chapterBusy()) return;
    this.chapterBusy.set(true);
    this.api.deleteChapter(chapter.id).subscribe({
      next: () => {
        this.chapters.update(list => list.filter(c => c.id !== chapter.id));
        this.chapterBusy.set(false);
        this.confirmDeleteChapterId.set(null);
        if (this.editingChapterId() === chapter.id) this.cancelEditChapter();
        this.notice.set({ kind: 'ok', text: 'Chapitre supprimé.' });
      },
      error: (err: ApiError) => {
        this.chapterBusy.set(false);
        this.confirmDeleteChapterId.set(null);
        this.notice.set({ kind: 'err', text: actionErrorMessage(err) });
      },
    });
  }

  // Glisser-déposer (HTML5) + boutons ↑/↓ : appellent PATCH /courses/{id}/chapters/reorder avec la liste ordonnée.
  onDragStart(index: number): void {
    this.dragIndex.set(index);
  }
  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }
  onDrop(target: number): void {
    const from = this.dragIndex();
    this.dragIndex.set(null);
    if (from === null || from === target) return;
    this.move(from, target);
  }
  move(from: number, to: number): void {
    const course = this.course();
    const previous = this.chapters();
    if (!course || to < 0 || to >= previous.length || this.chapterBusy()) return;
    const reordered = [...previous];
    const [item] = reordered.splice(from, 1);
    reordered.splice(to, 0, item);
    this.chapters.set(reordered);
    this.chapterBusy.set(true);
    this.api.reorderChapters(course.id, reordered.map(c => c.id)).subscribe({
      next: saved => {
        this.chapters.set(saved);
        this.chapterBusy.set(false);
      },
      error: (err: ApiError) => {
        this.chapters.set(previous);
        this.chapterBusy.set(false);
        this.notice.set({ kind: 'err', text: actionErrorMessage(err) });
      },
    });
  }
}
