import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { User, UserStatus } from '../../core/models/user.model';

@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/users`;

  list(query: PaginationQuery & { role?: string; status?: UserStatus } = {}): Observable<Paginated<User>> {
    if (environment.useMock) return of({ items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 });
    return this.http.get<Paginated<User>>(this.baseUrl, { params: this.params(query) });
  }
  getById(id: string): Observable<User> { return environment.useMock ? of(this.mockUser(id)) : this.http.get<User>(`${this.baseUrl}/${id}`); }
  create(body: Partial<User> & { password?: string; sendWelcomeEmail?: boolean }): Observable<User> { return environment.useMock ? of(this.mockUser(body.id ?? 'new')) : this.http.post<User>(this.baseUrl, body); }
  update(id: string, body: Partial<User>): Observable<User> { return environment.useMock ? of(this.mockUser(id)) : this.http.patch<User>(`${this.baseUrl}/${id}`, body); }
  updateStatus(id: string, status: UserStatus): Observable<User> { return environment.useMock ? of(this.mockUser(id)) : this.http.patch<User>(`${this.baseUrl}/${id}/status`, { status }); }
  activate(id: string): Observable<User> { return environment.useMock ? of(this.mockUser(id)) : this.http.post<User>(`${this.baseUrl}/${id}/activate`, {}); }
  deactivate(id: string): Observable<User> { return environment.useMock ? of(this.mockUser(id)) : this.http.post<User>(`${this.baseUrl}/${id}/deactivate`, {}); }
  remind(id: string): Observable<void> { return environment.useMock ? of(undefined) : this.http.post<void>(`${this.baseUrl}/${id}/reminder`, {}); }
  contactAll(courseId: string, message: string): Observable<void> { return environment.useMock ? of(undefined) : this.http.post<void>(`${environment.apiBaseUrl}/users/contact-all`, { courseId, message }); }
  export(format: 'csv' | 'xlsx', query: PaginationQuery = {}): Observable<Blob> { return environment.useMock ? of(new Blob()) : this.http.get(`${environment.apiBaseUrl}/exports/users`, { params: this.params({ ...query, format }), responseType: 'blob' }); }

  private params(query: object): HttpParams {
    let params = new HttpParams();
    Object.entries(query).forEach(([key, value]) => { if (value !== undefined && value !== null) params = params.set(key, String(value)); });
    return params;
  }
  private mockUser(id: string): User {
    return { id, name: 'Utilisateur', firstName: 'Utilisateur', lastName: 'Simulé', email: 'user@example.com', role: 'student', status: 'active', createdAt: '2026-03-01T00:00:00Z' };
  }
}
