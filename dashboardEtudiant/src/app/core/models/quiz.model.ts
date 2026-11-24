export type QuizType = 'qcm' | 'exam' | 'assignment' | 'quiz';

export interface Quiz {
  id: string;
  courseId: string;
  title: string;
  type: QuizType;
  durationMinutes: number;
  questionCount: number;
  attemptLimit?: number;
  status: 'draft' | 'published' | 'archived';
}

export interface Question {
  id: string;
  quizId: string;
  text: string;
  type: 'single_choice' | 'multiple_choice' | 'true_false' | 'free_text';
  options?: string[];
  correctOptionIndex?: number;
  correctAnswer?: string;
  explanation?: string;
}

export interface QuizAnswer {
  questionId: string;
  answer: string | number;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  studentId: string;
  answers: QuizAnswer[];
  score: number;
  percentage: number;
  status: 'in_progress' | 'submitted' | 'corrected';
  startedAt: string;
  submittedAt?: string;
  correctedAt?: string;
  feedback?: string;
}
