import { AttemptStatus, QuestionType, QuizStatus, QuizType } from '../../data-access/models/quiz.model';

export const QUIZ_TYPE_LABELS: Record<QuizType, string> = { qcm: 'QCM', exam: 'Examen', assignment: 'Devoir', quiz: 'Quiz' };
export const QUIZ_TYPE_ICONS: Record<QuizType, string> = { qcm: '🧠', exam: '🎓', assignment: '📋', quiz: '📝' };
export const QUIZ_STATUS_LABELS: Record<QuizStatus, string> = { draft: 'Brouillon', published: 'Publié', archived: 'Archivé' };
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: 'Choix unique',
  multiple_choice: 'Choix multiple',
  true_false: 'Vrai / Faux',
  free_text: 'Réponse libre',
  assignment: 'Devoir (rendu)',
};
export const ATTEMPT_STATUS_LABELS: Record<AttemptStatus, string> = {
  in_progress: 'En cours',
  submitted: 'En attente de correction',
  corrected: 'Corrigé',
};

/** Question corrigée manuellement (réponse libre ou devoir). */
export function isManualQuestion(type: QuestionType): boolean {
  return type === 'free_text' || type === 'assignment';
}

/** Seuil de réussite utilisé par le backend pour ses statistiques. */
export const PASS_MARK = 70;
