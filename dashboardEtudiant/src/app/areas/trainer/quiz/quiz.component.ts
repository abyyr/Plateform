import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';
import { ATTEMPT_STATUS_LABELS, isManualQuestion, QUESTION_TYPE_LABELS, QUIZ_STATUS_LABELS, QUIZ_TYPE_ICONS, QUIZ_TYPE_LABELS } from '../../../core/quiz/quiz-labels';
import { answerLabel, correctLabel, isCorrect } from '../../../core/quiz/quiz-review';
import { toAmount } from '../../../core/utils/money';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Course } from '../../../data-access/models/course.model';
import { QuestionInput, QuestionType, QuizAttempt, QuizDetail, QuizStats, QuizStatus, QuizSummary, QuizType } from '../../../data-access/models/quiz.model';
import { QuizzesApi } from '../../../data-access/quizzes/quizzes.api';

interface EditorQuestion {
  text: string;
  type: QuestionType;
  options: string[];
  correctIndex: number | null;
  correctIndexes: number[];
  correctBool: 'true' | 'false' | '';
  modelAnswer: string;
  explanation: string;
}
interface EditorDraft {
  id: string | null;
  courseId: string;
  title: string;
  type: QuizType;
  durationMinutes: number;
  attemptLimit: number | null;
  status: QuizStatus;
  questions: EditorQuestion[];
}

const emptyQuestion = (): EditorQuestion => ({
  text: '', type: 'single_choice', options: ['', ''], correctIndex: null, correctIndexes: [], correctBool: '', modelAnswer: '', explanation: '',
});

@Component({
  selector: 'app-quiz',
  standalone: true,
  imports: [DecimalPipe, DatePipe],
  templateUrl: './quiz.component.html',
  styleUrl: './quiz.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuizComponent implements OnInit {
  private readonly api = inject(QuizzesApi);
  private readonly coursesApi = inject(CoursesApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly typeLabels = QUIZ_TYPE_LABELS;
  readonly typeIcons = QUIZ_TYPE_ICONS;
  readonly statusLabels = QUIZ_STATUS_LABELS;
  readonly attemptLabels = ATTEMPT_STATUS_LABELS;
  readonly questionTypeLabels = QUESTION_TYPE_LABELS;
  readonly questionTypes = Object.keys(QUESTION_TYPE_LABELS) as QuestionType[];
  readonly quizTypes = Object.keys(QUIZ_TYPE_LABELS) as QuizType[];
  readonly quizStatuses = Object.keys(QUIZ_STATUS_LABELS) as QuizStatus[];
  readonly tabs: readonly { id: 'all' | QuizType; label: string }[] = [
    { id: 'all', label: 'Tous' }, { id: 'qcm', label: 'QCM' }, { id: 'quiz', label: 'Quiz' }, { id: 'exam', label: 'Examens' }, { id: 'assignment', label: 'Devoirs' },
  ];
  readonly letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  readonly toNumber = toAmount;

  // ── Liste (GET /quizzes : uniquement les quiz de MES cours, filtré par le backend) ──
  readonly filter = signal<'all' | QuizType>('all');
  readonly quizzes = signal<QuizSummary[]>([]);
  readonly stats = signal<Record<string, QuizStats>>({});
  readonly page = signal(1);
  readonly totalPages = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly counts = signal<{ quizzes: number; attempts: number; toCorrect: number } | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly confirmDeleteId = signal<string | null>(null);

  // ── Devoirs à corriger ──
  readonly pendingAttempts = signal<QuizAttempt[]>([]);
  readonly pendingLoading = signal(false);

  // ── Correction ──
  readonly correcting = signal<QuizAttempt | null>(null);
  readonly correctingQuiz = signal<QuizDetail | null>(null);
  readonly correctionLoading = signal(false);
  readonly score = signal(0);
  readonly feedback = signal('');
  readonly correctionBusy = signal(false);
  readonly correctionError = signal<string | null>(null);

  // ── Résultats d'un quiz ──
  readonly resultsFor = signal<QuizSummary | null>(null);
  readonly resultAttempts = signal<QuizAttempt[]>([]);
  readonly resultPage = signal(1);
  readonly resultPages = signal(0);
  readonly resultsLoading = signal(false);
  readonly resultsError = signal<string | null>(null);

  // ── Éditeur ──
  readonly editor = signal<EditorDraft | null>(null);
  readonly courses = signal<Course[]>([]);
  readonly editorLoading = signal(false);
  readonly editorBusy = signal(false);
  readonly editorErrors = signal<string[]>([]);
  readonly editorHasAttempts = signal(false);

  ngOnInit(): void {
    this.load();
    this.loadCounts();
    this.loadPending();
    this.coursesApi.list({ pageSize: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: r => this.courses.set(r.items), error: () => this.courses.set([]) });
  }

  // ── Chargements ──
  load(): void {
    this.loading.set(true);
    this.error.set(null);
    const type = this.filter();
    this.api.list({ page: this.page(), pageSize: 9, ...(type !== 'all' ? { type } : {}) }).subscribe({
      next: res => {
        this.quizzes.set(res.items);
        this.totalPages.set(res.totalPages);
        this.loading.set(false);
        // Statistiques fiables par quiz (GET /quizzes/{id}/stats : tentatives soumises/corrigées uniquement).
        if (res.items.length > 0) {
          forkJoin(res.items.map(q => this.api.stats(q.id).pipe(catchError(() => of(null))))).subscribe(list =>
            this.stats.set(Object.fromEntries(list.filter((s): s is QuizStats => s !== null).map(s => [s.quizId, s]))),
          );
        }
      },
      error: (err: ApiError) => {
        this.error.set(err.message);
        this.loading.set(false);
      },
    });
  }
  loadCounts(): void {
    forkJoin([
      this.api.list({ pageSize: 1 }).pipe(catchError(() => of(null))),
      this.api.attempts({ pageSize: 1 }).pipe(catchError(() => of(null))),
      this.api.attempts({ status: 'submitted', pageSize: 1 }).pipe(catchError(() => of(null))),
    ]).subscribe(([q, a, c]) => this.counts.set(q && a && c ? { quizzes: q.total, attempts: a.total, toCorrect: c.total } : null));
  }
  loadPending(): void {
    this.pendingLoading.set(true);
    this.api.attempts({ status: 'submitted', pageSize: 5 }).subscribe({
      next: res => {
        this.pendingAttempts.set(res.items);
        this.pendingLoading.set(false);
      },
      error: () => this.pendingLoading.set(false),
    });
  }
  setFilter(f: 'all' | QuizType): void {
    this.filter.set(f);
    this.page.set(1);
    this.load();
  }
  goToPage(p: number): void {
    if (p < 1 || p > this.totalPages()) return;
    this.page.set(p);
    this.load();
  }
  private refreshAll(): void {
    this.load();
    this.loadCounts();
    this.loadPending();
  }

  // ── Suppression ──
  deleteQuiz(q: QuizSummary): void {
    this.api.delete(q.id).subscribe({
      next: () => {
        this.confirmDeleteId.set(null);
        this.notice.set({ kind: 'ok', text: 'Quiz supprimé.' });
        this.refreshAll();
      },
      error: (err: ApiError) => {
        this.confirmDeleteId.set(null);
        this.notice.set({ kind: 'err', text: err.status === 409 ? 'Suppression impossible : ce quiz contient des tentatives. Archivez-le à la place.' : err.message });
      },
    });
  }

  // ── Correction manuelle ──
  openCorrection(attempt: QuizAttempt): void {
    this.correcting.set(attempt);
    this.correctingQuiz.set(null);
    this.correctionError.set(null);
    this.correctionLoading.set(true);
    this.score.set(toAmount(attempt.percentage));
    this.feedback.set('');
    forkJoin({ attempt: this.api.attempt(attempt.id), quiz: this.api.getById(attempt.quizId) }).subscribe({
      next: ({ attempt: full, quiz }) => {
        this.correcting.set(full);
        this.correctingQuiz.set(quiz);
        this.correctionLoading.set(false);
      },
      error: (err: ApiError) => {
        this.correctionError.set(err.message);
        this.correctionLoading.set(false);
      },
    });
  }
  correctionItems(): { question: QuizDetail['questions'][number]; given: string; correct: string; verdict: boolean | null; manual: boolean }[] {
    const quiz = this.correctingQuiz();
    const attempt = this.correcting();
    if (!quiz || !attempt) return [];
    const stored = new Map(attempt.answers.map(a => [a.questionId, a.answer]));
    return quiz.questions.map(q => ({
      question: q, given: answerLabel(q, stored.get(q.id)), correct: correctLabel(q), verdict: isCorrect(q, stored.get(q.id)), manual: isManualQuestion(q.type),
    }));
  }
  sendCorrection(): void {
    const attempt = this.correcting();
    const submissionId = attempt?.submission?.id;
    if (!attempt || this.correctionBusy()) return;
    if (!submissionId) {
      this.correctionError.set('Aucune soumission à corriger pour cette tentative.');
      return;
    }
    const score = Number(this.score());
    if (Number.isNaN(score) || score < 0 || score > 100) {
      this.correctionError.set('La note doit être comprise entre 0 et 100.');
      return;
    }
    this.correctionBusy.set(true);
    this.correctionError.set(null);
    this.api.correct(submissionId, score, this.feedback().trim() || undefined).subscribe({
      next: () => {
        this.correctionBusy.set(false);
        this.correcting.set(null);
        this.notice.set({ kind: 'ok', text: 'Correction envoyée.' });
        this.refreshAll();
        if (this.resultsFor()) this.loadResults();
      },
      error: (err: ApiError) => {
        this.correctionBusy.set(false);
        // 409 : déjà corrigée (par vous ou un administrateur) → on resynchronise sans casser la page.
        this.correctionError.set(err.status === 409 ? 'Cette soumission a déjà été corrigée.' : err.message);
        if (err.status === 409) this.refreshAll();
      },
    });
  }

  // ── Résultats d'un quiz ──
  openResults(q: QuizSummary): void {
    this.resultsFor.set(q);
    this.resultPage.set(1);
    this.loadResults();
  }
  loadResults(): void {
    const q = this.resultsFor();
    if (!q) return;
    this.resultsLoading.set(true);
    this.resultsError.set(null);
    this.api.attempts({ quizId: q.id, page: this.resultPage(), pageSize: 10 }).subscribe({
      next: res => {
        this.resultAttempts.set(res.items);
        this.resultPages.set(res.totalPages);
        this.resultsLoading.set(false);
      },
      error: (err: ApiError) => {
        this.resultsError.set(err.message);
        this.resultsLoading.set(false);
      },
    });
  }
  goToResultPage(p: number): void {
    if (p < 1 || p > this.resultPages()) return;
    this.resultPage.set(p);
    this.loadResults();
  }

  // ── Éditeur ──
  openCreate(): void {
    this.editorErrors.set([]);
    this.editorHasAttempts.set(false);
    this.editor.set({ id: null, courseId: this.courses()[0]?.id ?? '', title: '', type: 'quiz', durationMinutes: 15, attemptLimit: null, status: 'draft', questions: [emptyQuestion()] });
  }
  openEdit(q: QuizSummary): void {
    this.editorErrors.set([]);
    this.editorLoading.set(true);
    this.editor.set({ id: q.id, courseId: q.courseId, title: q.title, type: q.type, durationMinutes: q.durationMinutes, attemptLimit: q.attemptLimit, status: q.status, questions: [] });
    forkJoin({ detail: this.api.getById(q.id), attempts: this.api.attempts({ quizId: q.id, pageSize: 1 }).pipe(catchError(() => of(null))) }).subscribe({
      next: ({ detail, attempts }) => {
        this.editorHasAttempts.set((attempts?.total ?? 0) > 0);
        this.editor.update(d => (d ? { ...d, questions: detail.questions.map(x => this.toEditorQuestion(x)) } : d));
        this.editorLoading.set(false);
      },
      error: (err: ApiError) => {
        this.editor.set(null);
        this.editorLoading.set(false);
        this.notice.set({ kind: 'err', text: err.message });
      },
    });
  }
  private toEditorQuestion(x: QuizDetail['questions'][number]): EditorQuestion {
    let indexes: number[] = [];
    if (x.type === 'multiple_choice' && x.correctAnswer) {
      try { indexes = (JSON.parse(x.correctAnswer) as unknown[]).map(Number); } catch { indexes = []; }
    }
    return {
      text: x.text, type: x.type, options: x.options ?? ['', ''], correctIndex: x.correctOptionIndex ?? null, correctIndexes: indexes,
      correctBool: x.type === 'true_false' ? (String(x.correctAnswer).toLowerCase() === 'true' ? 'true' : 'false') : '',
      modelAnswer: x.type === 'free_text' || x.type === 'assignment' ? (x.correctAnswer ?? '') : '', explanation: x.explanation ?? '',
    };
  }
  closeEditor(): void {
    this.editor.set(null);
  }
  patchDraft(patch: Partial<EditorDraft>): void {
    this.editor.update(d => (d ? { ...d, ...patch } : d));
  }
  patchQuestion(i: number, patch: Partial<EditorQuestion>): void {
    this.editor.update(d => (d ? { ...d, questions: d.questions.map((q, idx) => (idx === i ? { ...q, ...patch } : q)) } : d));
  }
  setQuestionType(i: number, type: string): void {
    this.patchQuestion(i, { type: type as QuestionType, correctIndex: null, correctIndexes: [], correctBool: '' });
  }
  addQuestion(): void {
    this.editor.update(d => (d ? { ...d, questions: [...d.questions, emptyQuestion()] } : d));
  }
  removeQuestion(i: number): void {
    this.editor.update(d => (d ? { ...d, questions: d.questions.filter((_q, idx) => idx !== i) } : d));
  }
  addOption(i: number): void {
    const q = this.editor()?.questions[i];
    if (q && q.options.length < 8) this.patchQuestion(i, { options: [...q.options, ''] });
  }
  setOption(i: number, j: number, value: string): void {
    const q = this.editor()?.questions[i];
    if (q) this.patchQuestion(i, { options: q.options.map((o, idx) => (idx === j ? value : o)) });
  }
  removeOption(i: number, j: number): void {
    const q = this.editor()?.questions[i];
    if (!q || q.options.length <= 2) return;
    this.patchQuestion(i, {
      options: q.options.filter((_o, idx) => idx !== j),
      correctIndex: q.correctIndex === null ? null : q.correctIndex === j ? null : q.correctIndex > j ? q.correctIndex - 1 : q.correctIndex,
      correctIndexes: q.correctIndexes.filter(k => k !== j).map(k => (k > j ? k - 1 : k)),
    });
  }
  toggleCorrect(i: number, j: number): void {
    const q = this.editor()?.questions[i];
    if (!q) return;
    if (q.type === 'single_choice') this.patchQuestion(i, { correctIndex: j });
    else this.patchQuestion(i, { correctIndexes: q.correctIndexes.includes(j) ? q.correctIndexes.filter(k => k !== j) : [...q.correctIndexes, j].sort((a, b) => a - b) });
  }
  isCorrectOption(q: EditorQuestion, j: number): boolean {
    return q.type === 'single_choice' ? q.correctIndex === j : q.correctIndexes.includes(j);
  }
  hasChoices(q: EditorQuestion): boolean {
    return q.type === 'single_choice' || q.type === 'multiple_choice';
  }

  private validate(d: EditorDraft): string[] {
    const errors: string[] = [];
    if (!d.title.trim()) errors.push('Le titre est obligatoire.');
    if (!d.id && !d.courseId) errors.push('Choisissez un cours.');
    if (!Number.isInteger(d.durationMinutes) || d.durationMinutes < 1 || d.durationMinutes > 1440) errors.push('La durée doit être un entier entre 1 et 1440 minutes.');
    if (d.attemptLimit !== null && (!Number.isInteger(d.attemptLimit) || d.attemptLimit < 1 || d.attemptLimit > 100)) errors.push('La limite de tentatives doit être un entier entre 1 et 100 (ou vide).');
    if (d.questions.length === 0) errors.push('Ajoutez au moins une question.');
    d.questions.forEach((q, i) => {
      const n = `Question ${i + 1}`;
      if (!q.text.trim()) errors.push(`${n} : l'énoncé est obligatoire.`);
      if (this.hasChoices(q)) {
        if (q.options.length < 2 || q.options.some(o => !o.trim())) errors.push(`${n} : au moins 2 options, toutes renseignées.`);
        if (q.type === 'single_choice' && q.correctIndex === null) errors.push(`${n} : indiquez la bonne réponse.`);
        if (q.type === 'multiple_choice' && q.correctIndexes.length === 0) errors.push(`${n} : indiquez au moins une bonne réponse.`);
      }
      if (q.type === 'true_false' && !q.correctBool) errors.push(`${n} : indiquez si l'énoncé est vrai ou faux.`);
    });
    return errors;
  }

  private toInput(q: EditorQuestion): QuestionInput {
    const base: QuestionInput = { text: q.text.trim(), type: q.type, ...(q.explanation.trim() ? { explanation: q.explanation.trim() } : {}) };
    if (q.type === 'single_choice') return { ...base, options: q.options.map(o => o.trim()), correctOptionIndex: q.correctIndex as number };
    if (q.type === 'multiple_choice') return { ...base, options: q.options.map(o => o.trim()), correctAnswer: JSON.stringify(q.correctIndexes) };
    if (q.type === 'true_false') return { ...base, correctAnswer: q.correctBool };
    return q.modelAnswer.trim() ? { ...base, correctAnswer: q.modelAnswer.trim() } : base;
  }

  saveQuiz(): void {
    const d = this.editor();
    if (!d || this.editorBusy()) return;
    const errors = this.validate(d);
    this.editorErrors.set(errors);
    if (errors.length > 0) return;
    this.editorBusy.set(true);
    const questions = d.questions.map(q => this.toInput(q));
    const common = { title: d.title.trim(), type: d.type, durationMinutes: d.durationMinutes, attemptLimit: d.attemptLimit, status: d.status, questions };
    const request$ = d.id ? this.api.update(d.id, common) : this.api.create({ courseId: d.courseId, ...common });
    request$.subscribe({
      next: () => {
        this.editorBusy.set(false);
        this.editor.set(null);
        this.notice.set({ kind: 'ok', text: d.id ? 'Quiz modifié.' : 'Quiz créé.' });
        this.refreshAll();
      },
      error: (err: ApiError) => {
        this.editorBusy.set(false);
        this.editorErrors.set(
          err.status === 422 ? Object.entries(err.details ?? {}).flatMap(([field, msgs]) => msgs.map(m => `${field} : ${m}`)) : [err.status === 403 ? 'Ce cours ne vous appartient pas.' : err.message],
        );
      },
    });
  }
}
