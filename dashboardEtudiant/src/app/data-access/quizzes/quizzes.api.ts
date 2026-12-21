import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import {
  AnswerValue, AttemptListQuery, QuizAttempt, QuizCreateRequest, QuizDetail, QuizListQuery, QuizStats, QuizSummary, QuizUpdateRequest,
} from '../models/quiz.model';

/** Endpoints /quizzes, /quiz-attempts et /submissions. */
@Injectable({ providedIn: 'root' })
export class QuizzesApi {
  private readonly api = inject(ApiClient);

  list(query: QuizListQuery = {}): Observable<Paginated<QuizSummary>> {
    return this.api.list<QuizSummary>('/quizzes', { ...query });
  }
  getById(id: string): Observable<QuizDetail> {
    return this.api.get(`/quizzes/${id}`);
  }
  stats(id: string): Observable<QuizStats> {
    return this.api.get(`/quizzes/${id}/stats`);
  }
  create(body: QuizCreateRequest): Observable<QuizDetail> {
    return this.api.post('/quizzes', body);
  }
  update(id: string, body: QuizUpdateRequest): Observable<QuizDetail> {
    return this.api.patch(`/quizzes/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.api.delete(`/quizzes/${id}`);
  }

  // Tentatives
  startAttempt(quizId: string): Observable<QuizAttempt> {
    return this.api.post(`/quizzes/${quizId}/attempts`);
  }
  saveAnswer(attemptId: string, questionId: string, answer: AnswerValue): Observable<QuizAttempt> {
    return this.api.patch(`/quiz-attempts/${attemptId}/answer`, { questionId, answer });
  }
  submit(attemptId: string): Observable<QuizAttempt> {
    return this.api.post(`/quiz-attempts/${attemptId}/submit`);
  }
  attempts(query: AttemptListQuery = {}): Observable<Paginated<QuizAttempt>> {
    return this.api.list<QuizAttempt>('/quiz-attempts', { ...query });
  }
  attempt(id: string): Observable<QuizAttempt> {
    return this.api.get(`/quiz-attempts/${id}`);
  }
  /** Trainer/admin : correction manuelle d'une soumission (score 0–100). */
  correct(submissionId: string, score: number, feedback?: string): Observable<QuizAttempt> {
    return this.api.post(`/submissions/${submissionId}/correct`, feedback ? { score, feedback } : { score });
  }
}
