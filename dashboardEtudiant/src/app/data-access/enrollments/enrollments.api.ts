import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import { Enrollment, EnrollmentListQuery, EnrollmentType, ManualEnrollmentRequest } from '../models/enrollment.model';

/** Endpoints /enrollments. (La progression /progress/me relève de l'étape 5.) */
@Injectable({ providedIn: 'root' })
export class EnrollmentsApi {
  private readonly api = inject(ApiClient);

  list(query: EnrollmentListQuery = {}): Observable<Paginated<Enrollment>> {
    return this.api.list<Enrollment>('/enrollments', { ...query });
  }
  /** Étudiant : crée une demande (statut pending). */
  create(courseId: string, type: Exclude<EnrollmentType, 'manual'> = 'online'): Observable<Enrollment> {
    return this.api.post('/enrollments', { courseId, type });
  }
  /** Admin : inscription directe (statut active). */
  createManual(body: ManualEnrollmentRequest): Observable<Enrollment> {
    return this.api.post('/enrollments/manual', body);
  }
  validate(id: string, reason?: string): Observable<Enrollment> {
    return this.api.patch(`/enrollments/${id}/validate`, reason ? { reason } : {});
  }
  reject(id: string, reason: string): Observable<Enrollment> {
    return this.api.patch(`/enrollments/${id}/reject`, { reason });
  }
  delete(id: string): Observable<void> {
    return this.api.delete(`/enrollments/${id}`);
  }
}
