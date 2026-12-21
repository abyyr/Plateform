import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Paginated, PaginationQuery } from '../models/api.model';
import { AdminUserCreateRequest, AdminUserUpdateRequest, Role, User, UserStatus } from '../models/user.model';
import { ApiClient } from '../../core/http/api-client';
import { ChangePasswordRequest, OwnerProfileUpdate } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly api = inject(ApiClient);

  /** GET /users/{id} (propriétaire ou admin). Ne renvoie PAS bio/location/skills (voir compte rendu). */
  fetchProfile(id: string): Observable<User> {
    return this.api.get<User>(`/users/${id}`);
  }
  /** PATCH /users/{id} : seuls les champs de la liste blanche du propriétaire. */
  updateProfile(id: string, body: OwnerProfileUpdate): Observable<User> {
    return this.api.patch<User>(`/users/${id}`, body);
  }
  /** PATCH /users/me/password. Le backend renvoie 401 si l'ancien mot de passe est faux. */
  changePassword(body: ChangePasswordRequest): Observable<void> {
    return this.api.patch<void>('/users/me/password', body, { keepSessionOn401: true });
  }

  list(query: PaginationQuery & { role?: Role; status?: UserStatus } = {}): Observable<Paginated<User>> {
    // GET /users : admin uniquement (pageSize max 100).
    return this.api.list<User>('/users', { ...query });
  }
  getById(id: string): Observable<User> {
    return this.api.get<User>(`/users/${id}`);
  }

  create(body: AdminUserCreateRequest): Observable<User> {
    return this.api.post<User>('/users', body);
  }

  update(id: string, body: AdminUserUpdateRequest): Observable<User> {
    return this.api.patch<User>(`/users/${id}`, body);
  }

  updateStatus(id: string, status: UserStatus): Observable<User> {
    return this.api.patch<User>(`/users/${id}/status`, { status });
  }

  activate(id: string): Observable<void> {
    return this.api.post<void>(`/users/${id}/activate`);
  }

  deactivate(id: string): Observable<void> {
    return this.api.post<void>(`/users/${id}/deactivate`);
  }

  remind(id: string): Observable<void> {
    return this.api.post<void>(`/users/${id}/reminder`);
  }

  contactAll(courseId: string, message: string): Observable<void> {
    return this.api.post<void>('/users/contact-all', { courseId, message });
  }
}
