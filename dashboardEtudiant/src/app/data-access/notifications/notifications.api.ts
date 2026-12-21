import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import { Notification, NotificationQuery } from '../models/notifications.model';

@Injectable({ providedIn: 'root' })
export class NotificationsApi {
  private readonly api = inject(ApiClient);

  list(query: NotificationQuery = {}): Observable<Paginated<Notification>> {
    return this.api.list('/notifications', { ...query });
  }

  markRead(id: string): Observable<Notification> {
    return this.api.patch(`/notifications/${id}/read`);
  }

  markAllRead(): Observable<void> {
    return this.api.post('/notifications/read-all');
  }
}
