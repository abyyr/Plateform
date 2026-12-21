import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import {
  TrainerStudentCourseRoster,
  TrainerStudentDetail,
} from '../models/dashboard.model';
import { CourseProgress } from '../models/progress.model';

/**
 * Endpoints de progression (étudiant). GET /chapters/{id}/lessons n'existe pas dans l'API : aucun moyen d'obtenir
 * l'id d'une leçon, donc completeLesson() n'est pas encore appelable depuis l'interface (voir compte rendu).
 */
@Injectable({ providedIn: 'root' })
export class ProgressApi {
  private readonly api = inject(ApiClient);

  /** Toutes mes progressions (tableau non paginé). */
  me(): Observable<CourseProgress[]> {
    return this.api.get('/progress/me');
  }
  /** 404 si aucune progression n'existe pour ce cours (étudiant non inscrit). */
  course(courseId: string): Observable<CourseProgress> {
    return this.api.get(`/courses/${courseId}/progress/me`);
  }
  /** Renvoie la progression recalculée par le backend. 403 sans inscription active. */
  completeLesson(lessonId: string, timeSpentMinutes?: number): Observable<CourseProgress> {
    return this.api.post(`/lessons/${lessonId}/complete`, timeSpentMinutes === undefined ? {} : { timeSpentMinutes });
  }

  courseStudents(
    courseId: string,
    query: { page?: number; pageSize?: number; search?: string } = {},
  ): Observable<Paginated<TrainerStudentCourseRoster>> {
    return this.api.list(`/courses/${courseId}/students`, { ...query });
  }

  trainerStudent(studentId: string): Observable<TrainerStudentDetail> {
    return this.api.get(`/trainer/students/${studentId}`);
  }

  contactAll(courseId: string, message: string): Observable<void> {
    return this.api.post(`/users/contact-all`, { courseId, message });
  }
}
