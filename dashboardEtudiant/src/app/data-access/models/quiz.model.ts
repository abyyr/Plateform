export type QuizType = 'qcm' | 'exam' | 'assignment' | 'quiz';
export type QuizStatus = 'draft' | 'published' | 'archived';
export type QuestionType = 'single_choice' | 'multiple_choice' | 'true_false' | 'free_text' | 'assignment';
export type AttemptStatus = 'in_progress' | 'submitted' | 'corrected';

/** Réponse d'un étudiant : index (single_choice), tableau d'index (multiple_choice), 'true'/'false', ou texte. */
export type AnswerValue = string | number | Array<string | number>;
export interface StoredAnswer {
  questionId: string;
  answer: AnswerValue;
}

/**
 * Question. Pour un étudiant qui n'a pas encore soumis, l'API ne renvoie que id/text/type/options/sortOrder.
 * Les champs `correct*` et `explanation` ne doivent JAMAIS être affichés pendant une tentative.
 */
export interface Question {
  id: string;
  text: string;
  type: QuestionType;
  options: string[] | null;
  sortOrder: number;
  correctOptionIndex?: number | null;
  correctAnswer?: string | null;
  explanation?: string | null;
}

/** Élément de GET /quizzes. Les relations brutes `questions` et `attempts` renvoyées par l'API sont volontairement ignorées. */
export interface QuizSummary {
  id: string;
  courseId: string;
  title: string;
  type: QuizType;
  durationMinutes: number;
  questionCount: number;
  attemptLimit: number | null;
  status: QuizStatus;
  createdAt: string;
  /** Présent uniquement parce que l'API inclut `attempts` dans la liste (ne pas s'y fier). */
  attempts?: unknown[];
}

/** GET /quizzes/{id}. */
export interface QuizDetail extends QuizSummary {
  questions: Question[];
}

export interface QuizStats {
  quizId: string;
  averageScore: number;
  successRate: number;
}

export interface SubmissionRef {
  id: string;
  status: 'submitted' | 'corrected';
  score: number | string | null;
  percentage: number | string | null;
  feedback: string | null;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  studentId: string;
  answers: StoredAnswer[];
  /** Decimal sérialisé en chaîne par Prisma. */
  score: number | string;
  percentage: number | string;
  status: AttemptStatus;
  startedAt: string;
  submittedAt: string | null;
  correctedAt: string | null;
  feedback: string | null;
  quiz?: QuizSummary;
  student?: { id: string; name: string; email: string };
  submission?: SubmissionRef | null;
}

export interface QuizListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  courseId?: string;
  type?: QuizType;
  status?: QuizStatus;
}

export interface AttemptListQuery {
  page?: number;
  pageSize?: number;
  quizId?: string;
  studentId?: string;
  status?: AttemptStatus;
}

/** Question envoyée à la création/modification (schéma strict). */
export interface QuestionInput {
  text: string;
  type: QuestionType;
  options?: string[];
  correctOptionIndex?: number;
  correctAnswer?: string;
  explanation?: string;
}

export interface QuizCreateRequest {
  courseId: string;
  title: string;
  type: QuizType;
  durationMinutes: number;
  attemptLimit?: number | null;
  status?: QuizStatus;
  questions: QuestionInput[];
}

export type QuizUpdateRequest = Partial<Omit<QuizCreateRequest, 'courseId'>>;
