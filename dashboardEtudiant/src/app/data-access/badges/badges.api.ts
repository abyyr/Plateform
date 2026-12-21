import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import { Badge, BadgeRequest, StudentBadge } from '../models/gamification.model';

/** Endpoints /badges et /students/me/badges. */
@Injectable({ providedIn: 'root' })
export class BadgesApi {
  private readonly api = inject(ApiClient);

  /** Catalogue des badges (pageSize max 100). */
  list(query: { page?: number; pageSize?: number; search?: string; sortBy?: 'name' | 'xpReward'; sortDirection?: 'asc' | 'desc' } = {}): Observable<Paginated<Badge>> {
    return this.api.list<Badge>('/badges', { ...query });
  }
  create(body: BadgeRequest): Observable<Badge> {
    return this.api.post('/badges', body);
  }
  update(id: string, body: Partial<BadgeRequest>): Observable<Badge> {
    return this.api.patch(`/badges/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.api.delete(`/badges/${id}`);
  }
  /** Mes badges obtenus (tableau non paginé). */
  mine(): Observable<StudentBadge[]> {
    return this.api.get('/students/me/badges');
  }
  /** Admin/formateur : n'aboutit que si la règle du badge est satisfaite par l'étudiant (sinon 409). */
  award(badgeId: string, studentId: string): Observable<StudentBadge> {
    return this.api.post(`/badges/${badgeId}/award`, { studentId });
  }
}
