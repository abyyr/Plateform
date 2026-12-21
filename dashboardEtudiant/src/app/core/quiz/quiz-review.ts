import { AnswerValue, Question } from '../../data-access/models/quiz.model';
import { isManualQuestion } from './quiz-labels';

/** Index sélectionnés d'une réponse multiple (tolère les valeurs numériques ou textuelles). */
function asIndexList(value: AnswerValue | undefined): string[] {
  if (Array.isArray(value)) return value.map(String).sort();
  return [];
}

function parseCorrectList(correctAnswer: string | null | undefined): string[] {
  if (!correctAnswer) return [];
  try {
    const parsed: unknown = JSON.parse(correctAnswer);
    return Array.isArray(parsed) ? parsed.map(String).sort() : [];
  } catch {
    return [];
  }
}

/** Texte lisible de la réponse de l'étudiant. */
export function answerLabel(question: Question, value: AnswerValue | undefined): string {
  if (value === undefined || value === null || value === '') return '— (sans réponse)';
  switch (question.type) {
    case 'single_choice':
      return question.options?.[Number(value)] ?? String(value);
    case 'multiple_choice':
      return asIndexList(value).map(i => question.options?.[Number(i)] ?? i).join(', ') || '— (sans réponse)';
    case 'true_false':
      return String(value).toLowerCase() === 'true' ? 'Vrai' : 'Faux';
    default:
      return String(value);
  }
}

/** Bonne réponse (disponible uniquement après soumission). */
export function correctLabel(question: Question): string {
  switch (question.type) {
    case 'single_choice':
      return question.correctOptionIndex === null || question.correctOptionIndex === undefined
        ? '—'
        : (question.options?.[question.correctOptionIndex] ?? '—');
    case 'multiple_choice':
      return parseCorrectList(question.correctAnswer).map(i => question.options?.[Number(i)] ?? i).join(', ') || '—';
    case 'true_false':
      return question.correctAnswer ? (question.correctAnswer.toLowerCase() === 'true' ? 'Vrai' : 'Faux') : '—';
    default:
      return question.correctAnswer ?? '—';
  }
}

/** Vrai/faux/null (null = correction manuelle). Même règle de comparaison que le backend. */
export function isCorrect(question: Question, value: AnswerValue | undefined): boolean | null {
  if (isManualQuestion(question.type)) return null;
  if (value === undefined) return false;
  switch (question.type) {
    case 'single_choice':
      return typeof value === 'number' && value === question.correctOptionIndex;
    case 'true_false':
      return String(value).toLowerCase() === String(question.correctAnswer).toLowerCase();
    case 'multiple_choice': {
      const given = asIndexList(value);
      const expected = parseCorrectList(question.correctAnswer);
      return given.length === expected.length && given.every((v, i) => v === expected[i]);
    }
    default:
      return null;
  }
}
