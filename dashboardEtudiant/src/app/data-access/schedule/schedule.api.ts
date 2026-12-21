import { inject, Injectable } from '@angular/core';
import { EMPTY, expand, Observable, reduce } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import {
  Session,
  SessionCreateRequest,
  SessionListQuery,
  SessionReminderRequest,
  SessionUpdateRequest,
} from '../models/session.model';

@Injectable({ providedIn: 'root' })
export class ScheduleApi {
  private readonly api = inject(ApiClient);

  list(query: SessionListQuery = {}): Observable<Paginated<Session>> {
    return this.api.list<Session>('/sessions', { ...query });
  }

  listAll(query: SessionListQuery = {}): Observable<Session[]> {
    const pageSize = 100;
    return this.list({ ...query, page: 1, pageSize }).pipe(
      expand(page =>
        page.page < page.totalPages
          ? this.list({ ...query, page: page.page + 1, pageSize })
          : EMPTY,
      ),
      reduce((sessions, page) => sessions.concat(page.items), [] as Session[]),
    );
  }

  create(body: SessionCreateRequest): Observable<Session> {
    return this.api.post('/sessions', body);
  }

  update(id: string, body: SessionUpdateRequest): Observable<Session> {
    return this.api.patch(`/sessions/${id}`, body);
  }

  delete(id: string): Observable<void> {
    return this.api.delete(`/sessions/${id}`);
  }

  start(id: string): Observable<Session> {
    return this.api.post(`/sessions/${id}/start`);
  }

  remind(id: string, participantIds?: string[]): Observable<void> {
    const body: SessionReminderRequest = participantIds ? { participantIds } : {};
    return this.api.post(`/sessions/${id}/remind`, body);
  }
}
