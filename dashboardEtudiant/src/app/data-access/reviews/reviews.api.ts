import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import {
  CreateReviewRequest,
  Review,
  ReviewListQuery,
  ReviewReasonRequest,
  ReviewReplyRequest,
} from '../models/review.model';

@Injectable({ providedIn: 'root' })
export class ReviewsApi {
  private readonly api = inject(ApiClient);

  list(query: ReviewListQuery = {}): Observable<Paginated<Review>> {
    return this.api.list<Review>('/reviews', { ...query });
  }

  create(body: CreateReviewRequest): Observable<Review> {
    return this.api.post('/reviews', body);
  }

  approve(id: string): Observable<Review> {
    return this.api.patch(`/reviews/${id}/approve`);
  }

  reject(id: string, reason: string): Observable<Review> {
    return this.api.patch(`/reviews/${id}/reject`, { reason } satisfies ReviewReasonRequest);
  }

  ignoreReport(id: string): Observable<Review> {
    return this.api.patch(`/reviews/${id}/ignore-report`);
  }

  delete(id: string): Observable<void> {
    return this.api.delete(`/reviews/${id}`);
  }

  reply(id: string, reply: string): Observable<Review> {
    return this.api.post(`/reviews/${id}/reply`, { reply } satisfies ReviewReplyRequest);
  }

  report(id: string, reason: string): Observable<Review> {
    return this.api.post(`/reviews/${id}/report`, { reason } satisfies ReviewReasonRequest);
  }
}
