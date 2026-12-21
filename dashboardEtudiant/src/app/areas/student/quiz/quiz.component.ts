import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';
import { AnswerQueue } from '../../../core/quiz/answer-queue';
import { ATTEMPT_STATUS_LABELS, isManualQuestion, QUIZ_TYPE_ICONS, QUIZ_TYPE_LABELS } from '../../../core/quiz/quiz-labels';
import { answerLabel, correctLabel, isCorrect } from '../../../core/quiz/quiz-review';
import { toAmount } from '../../../core/utils/money';
import { ApiError } from '../../../data-access/models/api.model';
import { AnswerValue, Question, QuizAttempt, QuizDetail, QuizSummary } from '../../../data-access/models/quiz.model';
import { QuizzesApi } from '../../../data-access/quizzes/quizzes.api';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { RealtimeSubmissionCorrected } from '../../../data-access/models/realtime.model';

/** Question telle qu'affichée pendant une tentative : jamais de bonne réponse ni d'explication. */
interface PlayerQuestion {
  id: string;
  text: string;
  type: Question['type'];
  options: string[];
}

@Component({
  selector: 'app-quiz',
  standalone: true,
  imports: [DecimalPipe, DatePipe],
  templateUrl: './quiz.component.html',
  styleUrl: './quiz.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuizComponent implements OnInit, OnDestroy {
  private readonly api = inject(QuizzesApi);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly typeLabels = QUIZ_TYPE_LABELS;
  readonly typeIcons = QUIZ_TYPE_ICONS;
  readonly statusLabels = ATTEMPT_STATUS_LABELS;
  readonly letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  readonly toNumber = toAmount;

  readonly tab = signal<'list' | 'results'>('list');

  // ── Liste des quiz (GET /quizzes : publiés, cours où je suis inscrit) ──
  readonly quizzes = signal<QuizSummary[]>([]);
  readonly quizPage = signal(1);
  readonly quizPages = signal(0);
  readonly listLoading = signal(true);
  readonly listError = signal<string | null>(null);
  readonly completed = signal<number | null>(null);
  readonly listNotice = signal<string | null>(null);

  // ── Mes résultats (GET /quiz-attempts) ──
  readonly attempts = signal<QuizAttempt[]>([]);
  readonly attemptPage = signal(1);
  readonly attemptPages = signal(0);
  readonly resultsLoading = signal(false);
  readonly resultsError = signal<string | null>(null);

  // ── Lecteur ──
  readonly playerOpen = signal(false);
  readonly playerLoading = signal(false);
  readonly playerError = signal<string | null>(null);
  readonly quiz = signal<QuizSummary | null>(null);
  readonly attempt = signal<QuizAttempt | null>(null);
  readonly questions = signal<PlayerQuestion[]>([]);
  readonly answers = signal<Record<string, AnswerValue>>({});
  readonly current = signal(0);
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly confirmSubmit = signal(false);
  readonly now = signal(Date.now());
  private timerId: ReturnType<typeof setInterval> | null = null;
  private readonly textTimers = new Map<string, ReturnType<typeof setTimeout>>();
  queue: AnswerQueue | null = null;

  // ── Résultat / correction ──
  readonly result = signal<QuizAttempt | null>(null);
  readonly reviewQuiz = signal<QuizDetail | null>(null);
  readonly reviewLoading = signal(false);

  /** Minuteur indicatif : le serveur reste l'autorité (409 « temps imparti expiré »). */
  readonly remainingMs = computed(() => {
    const a = this.attempt();
    const q = this.quiz();
    if (!a || !q) return 0;
    return new Date(a.startedAt).getTime() + q.durationMinutes * 60000 - this.now();
  });
  readonly timeLabel = computed(() => {
    const ms = Math.max(0, this.remainingMs());
    const total = Math.floor(ms / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  });
  readonly expired = computed(() => this.attempt() !== null && this.remainingMs() <= 0);
  readonly unanswered = computed(() => this.questions().filter(q => !this.hasAnswer(q.id)).length);
  readonly reviewItems = computed(() => {
    const quiz = this.reviewQuiz();
    const attempt = this.result();
    if (!quiz || !attempt) return [];
    const stored = new Map(attempt.answers.map(a => [a.questionId, a.answer]));
    return quiz.questions.map(q => ({
      question: q,
      given: answerLabel(q, stored.get(q.id)),
      correct: correctLabel(q),
      verdict: isCorrect(q, stored.get(q.id)),
      manual: isManualQuestion(q.type),
    }));
  });

  ngOnInit(): void {
    this.loadQuizzes();
    this.loadCompleted();
    this.realtime.submissionCorrected$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => this.onSubmissionCorrected(event));
  }

  ngOnDestroy(): void {
    this.stopTimer();
    this.queue?.destroy();
    this.textTimers.forEach(t => clearTimeout(t));
  }

  // ── Listes ──
  loadQuizzes(): void {
    this.listLoading.set(true);
    this.listError.set(null);
    this.api.list({ page: this.quizPage(), pageSize: 9 }).subscribe({
      next: res => {
        this.quizzes.set(res.items);
        this.quizPages.set(res.totalPages);
        this.listLoading.set(false);
      },
      error: (err: ApiError) => {
        this.listError.set(err.message);
        this.listLoading.set(false);
      },
    });
  }
  goToQuizPage(page: number): void {
    if (page < 1 || page > this.quizPages()) return;
    this.quizPage.set(page);
    this.loadQuizzes();
  }

  /** « Quiz complétés » : total (soumis + corrigés) fourni par l'API. */
  private loadCompleted(): void {
    const count = (status: 'submitted' | 'corrected') => this.api.attempts({ status, pageSize: 1 }).pipe(catchError(() => of(null)));
    forkJoin([count('submitted'), count('corrected')]).subscribe(([a, b]) => this.completed.set(a && b ? a.total + b.total : null));
  }

  setTab(tab: 'list' | 'results'): void {
    this.tab.set(tab);
    if (tab === 'results') this.loadResults();
  }
  loadResults(): void {
    this.resultsLoading.set(true);
    this.resultsError.set(null);
    this.api.attempts({ page: this.attemptPage(), pageSize: 10 }).subscribe({
      next: res => {
        this.attempts.set(res.items);
        this.attemptPages.set(res.totalPages);
        this.resultsLoading.set(false);
      },
      error: (err: ApiError) => {
        this.resultsError.set(err.message);
        this.resultsLoading.set(false);
      },
    });
  }
  goToResultsPage(page: number): void {
    if (page < 1 || page > this.attemptPages()) return;
    this.attemptPage.set(page);
    this.loadResults();
  }

  // ── Démarrage / reprise d'une tentative ──
  start(quiz: QuizSummary): void {
    this.resetPlayer();
    this.quiz.set(quiz);
    this.playerOpen.set(true);
    this.playerLoading.set(true);
    this.listNotice.set(null);

    // Reprise d'une tentative en cours (évite de consommer une tentative à chaque rechargement).
    this.api.attempts({ quizId: quiz.id, status: 'in_progress', pageSize: 1 }).subscribe({
      next: res => (res.items[0] ? this.beginWith(quiz, res.items[0]) : this.createAttempt(quiz)),
      error: (err: ApiError) => this.failStart(err),
    });
  }

  private createAttempt(quiz: QuizSummary): void {
    this.api.startAttempt(quiz.id).subscribe({
      next: attempt => this.beginWith(quiz, attempt),
      error: (err: ApiError) => this.failStart(err),
    });
  }

  private beginWith(quiz: QuizSummary, attempt: QuizAttempt): void {
    this.api.getById(quiz.id).subscribe({
      next: detail => {
        // On ne retient que id/texte/type/options : aucune correction n'est jamais lue pendant la tentative.
        this.questions.set(
          [...detail.questions]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map(q => ({ id: q.id, text: q.text, type: q.type, options: q.options ?? [] })),
        );
        this.quiz.set({ ...quiz, durationMinutes: detail.durationMinutes });
        this.attempt.set(attempt);
        this.answers.set(Object.fromEntries(attempt.answers.map(a => [a.questionId, a.answer])));
        this.queue = new AnswerQueue((qid, answer) => this.api.saveAnswer(attempt.id, qid, answer));
        this.now.set(Date.now());
        this.timerId = setInterval(() => this.now.set(Date.now()), 1000);
        this.playerLoading.set(false);
      },
      error: (err: ApiError) => this.failStart(err),
    });
  }

  private failStart(err: ApiError): void {
    this.playerLoading.set(false);
    this.playerError.set(
      err.status === 409
        ? `${err.message}. Vous avez atteint le nombre maximal de tentatives pour ce quiz.`
        : err.status === 403
          ? 'Accès refusé : une inscription active à ce cours est requise.'
          : err.message,
    );
  }

  // ── Réponses ──
  hasAnswer(questionId: string): boolean {
    const v = this.answers()[questionId];
    return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== '';
  }
  isSelected(q: PlayerQuestion, index: number): boolean {
    const v = this.answers()[q.id];
    return Array.isArray(v) ? v.map(Number).includes(index) : v === index;
  }
  isBool(q: PlayerQuestion, value: 'true' | 'false'): boolean {
    return String(this.answers()[q.id]) === value;
  }
  textValue(q: PlayerQuestion): string {
    return String(this.answers()[q.id] ?? '');
  }

  chooseSingle(q: PlayerQuestion, index: number): void {
    this.record(q.id, index);
  }
  toggleMultiple(q: PlayerQuestion, index: number): void {
    const current = (this.answers()[q.id] as number[] | undefined) ?? [];
    const next = current.includes(index) ? current.filter(i => i !== index) : [...current, index].sort((a, b) => a - b);
    this.record(q.id, next);
  }
  chooseBool(q: PlayerQuestion, value: 'true' | 'false'): void {
    this.record(q.id, value);
  }
  typeText(q: PlayerQuestion, value: string): void {
    this.answers.update(a => ({ ...a, [q.id]: value }));
    clearTimeout(this.textTimers.get(q.id));
    this.textTimers.set(q.id, setTimeout(() => this.commitText(q.id), 700));
  }
  private commitText(questionId: string): void {
    clearTimeout(this.textTimers.get(questionId));
    this.textTimers.delete(questionId);
    const value = this.answers()[questionId];
    if (value !== undefined) this.queue?.enqueue(questionId, value);
  }
  /** Enregistre localement puis met en file (sans bloquer la navigation). */
  private record(questionId: string, value: AnswerValue): void {
    this.answers.update(a => ({ ...a, [questionId]: value }));
    this.queue?.enqueue(questionId, value);
  }

  go(index: number): void {
    if (index < 0 || index >= this.questions().length) return;
    this.textTimers.forEach((_t, id) => this.commitText(id));
    this.current.set(index);
  }

  // ── Soumission ──
  async submit(force = false): Promise<void> {
    const attempt = this.attempt();
    if (!attempt || this.submitting()) return;
    if (!force && this.unanswered() > 0) {
      this.confirmSubmit.set(true);
      return;
    }
    this.confirmSubmit.set(false);
    this.submitting.set(true);
    this.submitError.set(null);
    this.textTimers.forEach((_t, id) => this.commitText(id));

    // Toutes les réponses doivent être enregistrées avant la soumission, sinon elles seraient notées « sans réponse ».
    const flushed = (await this.queue?.flush()) ?? true;
    if (!flushed) {
      this.submitting.set(false);
      this.submitError.set('Connexion instable : certaines réponses ne sont pas encore enregistrées. Réessayez dans un instant.');
      return;
    }
    this.api.submit(attempt.id).subscribe({
      next: result => {
        this.stopTimer();
        this.submitting.set(false);
        this.result.set(result);
        this.loadReview(result.quizId);
        this.loadCompleted();
        this.loadQuizzes();
      },
      error: (err: ApiError) => {
        this.submitting.set(false);
        // 409 : temps imparti expiré (le serveur fait foi) ou tentative déjà soumise.
        this.submitError.set(
          err.status === 409 ? `Soumission refusée : ${err.message}.` : err.status === 0 ? 'Réseau indisponible : réessayez.' : err.message,
        );
      },
    });
  }

  private loadReview(quizId: string): void {
    this.reviewLoading.set(true);
    // Après soumission, l'API renvoie les questions avec leur correction et leur explication.
    this.api.getById(quizId).subscribe({
      next: detail => {
        this.reviewQuiz.set(detail);
        this.reviewLoading.set(false);
      },
      error: () => this.reviewLoading.set(false),
    });
  }

  /** Consultation d'une tentative déjà soumise depuis « Mes résultats ». */
  viewResult(attempt: QuizAttempt): void {
    this.resetPlayer();
    this.quiz.set(attempt.quiz ?? null);
    this.playerOpen.set(true);
    this.api.attempt(attempt.id).subscribe({
      next: full => {
        this.result.set(full);
        this.loadReview(full.quizId);
      },
      error: (err: ApiError) => this.playerError.set(err.message),
    });
  }

  resume(attempt: QuizAttempt): void {
    if (attempt.quiz) this.start(attempt.quiz);
  }

  closePlayer(): void {
    this.textTimers.forEach((_t, id) => this.commitText(id));
    this.stopTimer();
    this.queue?.destroy();
    this.queue = null;
    this.playerOpen.set(false);
    if (this.tab() === 'results') this.loadResults();
  }

  private resetPlayer(): void {
    this.stopTimer();
    this.queue?.destroy();
    this.queue = null;
    this.playerError.set(null);
    this.submitError.set(null);
    this.confirmSubmit.set(false);
    this.quiz.set(null);
    this.attempt.set(null);
    this.questions.set([]);
    this.answers.set({});
    this.current.set(0);
    this.result.set(null);
    this.reviewQuiz.set(null);
  }

  private stopTimer(): void {
    if (this.timerId) clearInterval(this.timerId);
    this.timerId = null;
  }

  private onSubmissionCorrected(event: RealtimeSubmissionCorrected): void {
    this.listNotice.set('Une correction de quiz est disponible dans vos résultats.');
    this.loadCompleted();
    if (this.tab() === 'results') this.loadResults();

    const currentResult = this.result();
    if (!currentResult || currentResult.quizId !== event.quizId) return;
    this.api.attempts({ quizId: event.quizId, status: 'corrected', pageSize: 50 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => {
          const correctedAttempt = result.items.find(attempt => attempt.submission?.id === event.submissionId);
          if (!correctedAttempt) return;
          this.result.set(correctedAttempt);
          this.loadReview(correctedAttempt.quizId);
        },
        error: (error: ApiError) => this.listNotice.set(error.message),
      });
  }
}
