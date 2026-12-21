import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { CreateSubscriptionRequest, Subscription } from '../models/subscription.model';

/** Endpoints /subscriptions (étudiant uniquement). GET /subscriptions (liste) n'existe pas dans l'API. */
@Injectable({ providedIn: 'root' })
export class SubscriptionsApi {
  private readonly api = inject(ApiClient);

  /** 404 si l'étudiant n'a jamais souscrit. */
  me(): Observable<Subscription> {
    return this.api.get('/subscriptions/me');
  }
  create(body: CreateSubscriptionRequest): Observable<Subscription> {
    return this.api.post('/subscriptions', body);
  }
  cancel(id: string): Observable<Subscription> {
    return this.api.patch(`/subscriptions/me/${id}/cancel`);
  }
}
