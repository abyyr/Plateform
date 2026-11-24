import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Category, Course } from '../../core/models/course.model';
import { Chapter, LessonProgress } from '../../core/models/lesson.model';

@Injectable({ providedIn: 'root' })
export class CoursesApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/courses`;

  list(query: PaginationQuery & { category?: string; status?: string; trainerId?: string; level?: string } = {}): Observable<Paginated<Course>> { return environment.useMock ? of({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 }) : this.http.get<Paginated<Course>>(this.baseUrl, { params: this.params(query) }); }
  getById(id: string): Observable<Course> { return environment.useMock ? of(this.mockCourse(id)) : this.http.get<Course>(`${this.baseUrl}/${id}`); }
  create(body: Partial<Course>): Observable<Course> { return environment.useMock ? of(this.mockCourse('new')) : this.http.post<Course>(this.baseUrl, body); }
  update(id: string, body: Partial<Course>): Observable<Course> { return environment.useMock ? of(this.mockCourse(id)) : this.http.patch<Course>(`${this.baseUrl}/${id}`, body); }
  delete(id: string): Observable<void> { return environment.useMock ? of(undefined) : this.http.delete<void>(`${this.baseUrl}/${id}`); }
  submit(id: string): Observable<Course> { return environment.useMock ? of(this.mockCourse(id)) : this.http.post<Course>(`${this.baseUrl}/${id}/submit`, {}); }
  publish(id: string): Observable<Course> { return environment.useMock ? of(this.mockCourse(id)) : this.http.post<Course>(`${this.baseUrl}/${id}/publish`, {}); }
  reject(id: string, reason: string): Observable<Course> { return environment.useMock ? of(this.mockCourse(id)) : this.http.post<Course>(`${this.baseUrl}/${id}/reject`, { reason }); }
  unpublish(id: string, reason: string): Observable<Course> { return environment.useMock ? of(this.mockCourse(id)) : this.http.post<Course>(`${this.baseUrl}/${id}/unpublish`, { reason }); }
  uploadCover(id: string, file: File): Observable<Course> { const form = new FormData(); form.append('file', file); return environment.useMock ? of(this.mockCourse(id)) : this.http.post<Course>(`${this.baseUrl}/${id}/cover`, form); }
  chapters(courseId: string): Observable<Chapter[]> { return environment.useMock ? of([]) : this.http.get<Chapter[]>(`${this.baseUrl}/${courseId}/chapters`); }
  addChapter(courseId: string, body: Partial<Chapter>): Observable<Chapter> { return environment.useMock ? of({ id:'new', courseId, title:body.title ?? 'Nouveau chapitre', sortOrder:body.sortOrder ?? 1, contentType:body.contentType ?? 'video' }) : this.http.post<Chapter>(`${this.baseUrl}/${courseId}/chapters`, body); }
  updateChapter(id: string, body: Partial<Chapter>): Observable<Chapter> { return environment.useMock ? of({ id, courseId:'', title:body.title ?? '', sortOrder:body.sortOrder ?? 1, contentType:body.contentType ?? 'video' }) : this.http.patch<Chapter>(`${environment.apiBaseUrl}/chapters/${id}`, body); }
  deleteChapter(id: string): Observable<void> { return environment.useMock ? of(undefined) : this.http.delete<void>(`${environment.apiBaseUrl}/chapters/${id}`); }
  reorderChapters(courseId: string, chapterIds: string[]): Observable<Chapter[]> { return environment.useMock ? of([]) : this.http.patch<Chapter[]>(`${this.baseUrl}/${courseId}/chapters/reorder`, { chapterIds }); }
  completeLesson(lessonId: string, timeSpentMinutes?: number): Observable<LessonProgress> { return environment.useMock ? of({ id:'progress', studentId:'me', lessonId, courseId:'', status:'completed', timeSpentMinutes:timeSpentMinutes ?? 0 }) : this.http.post<LessonProgress>(`${environment.apiBaseUrl}/lessons/${lessonId}/complete`, { timeSpentMinutes }); }
  categories(): Observable<Category[]> { return environment.useMock ? of([]) : this.http.get<Category[]>(`${environment.apiBaseUrl}/categories`); }

  private params(query: object): HttpParams { let params=new HttpParams(); Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)params=params.set(k,String(v));}); return params; }
  private mockCourse(id: string): Course { return { id,title:'Cours simulé',categoryId:'design',category:'Design',language:'Français',level:'beginner',status:'draft',price:0,trainerId:'trainer',lessonCount:0,studentCount:0,createdAt:'2026-03-01T00:00:00Z',updatedAt:'2026-03-01T00:00:00Z' }; }
}
