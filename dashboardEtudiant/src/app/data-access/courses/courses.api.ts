import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import { Chapter, ChapterRequest, Course, CourseCreateRequest, CourseListQuery, CourseUpdateRequest } from '../models/course.model';

/**
 * Endpoints /courses et /chapters.
 * N'existent PAS dans l'API : POST /courses/{id}/cover, POST /uploads, /chapters/{id}/lessons, /lessons/{id} (CRUD).
 */
@Injectable({ providedIn: 'root' })
export class CoursesApi {
  private readonly api = inject(ApiClient);

  list(query: CourseListQuery = {}): Observable<Paginated<Course>> {
    return this.api.list<Course>('/courses', { ...query });
  }
  getById(id: string): Observable<Course> {
    return this.api.get(`/courses/${id}`);
  }
  create(body: CourseCreateRequest): Observable<Course> {
    return this.api.post('/courses', body);
  }
  update(id: string, body: CourseUpdateRequest): Observable<Course> {
    return this.api.patch(`/courses/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.api.delete(`/courses/${id}`);
  }

  // Transitions de statut
  submit(id: string): Observable<Course> {
    return this.api.post(`/courses/${id}/submit`);
  }
  publish(id: string): Observable<Course> {
    return this.api.post(`/courses/${id}/publish`);
  }
  reject(id: string, reason: string): Observable<Course> {
    return this.api.post(`/courses/${id}/reject`, { reason });
  }
  unpublish(id: string, reason?: string): Observable<Course> {
    return this.api.post(`/courses/${id}/unpublish`, reason ? { reason } : {});
  }

  // Chapitres
  chapters(courseId: string): Observable<Chapter[]> {
    return this.api.get(`/courses/${courseId}/chapters`);
  }
  addChapter(courseId: string, body: ChapterRequest & Pick<Chapter, 'title' | 'contentType'>): Observable<Chapter> {
    return this.api.post(`/courses/${courseId}/chapters`, body);
  }
  updateChapter(id: string, body: ChapterRequest): Observable<Chapter> {
    return this.api.patch(`/chapters/${id}`, body);
  }
  deleteChapter(id: string): Observable<void> {
    return this.api.delete(`/chapters/${id}`);
  }
  reorderChapters(courseId: string, chapterIds: string[]): Observable<Chapter[]> {
    return this.api.patch(`/courses/${courseId}/chapters/reorder`, { chapterIds });
  }
}
