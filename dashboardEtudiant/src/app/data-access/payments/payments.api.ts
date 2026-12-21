import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import { ConfirmPaymentRequest, OfflinePaymentRequest, Payment, PaymentListQuery } from '../models/payment.model';

/**
 * Endpoints /payments. GET /exports/payments n'existe pas dans l'API (aucun export disponible).
 * Aucun endpoint de paiement en ligne n'existe non plus : seul le paiement hors ligne est déclaré.
 */
@Injectable({ providedIn: 'root' })
export class PaymentsApi {
  private readonly api = inject(ApiClient);

  list(query: PaymentListQuery = {}): Observable<Paginated<Payment>> {
    return this.api.list<Payment>('/payments', { ...query });
  }
  getById(id: string): Observable<Payment> {
    return this.api.get(`/payments/${id}`);
  }
  /** Étudiant ou admin : déclare un paiement hors ligne (preuve = URL, référence). */
  createOffline(body: OfflinePaymentRequest): Observable<Payment> {
    return this.api.post('/payments/offline', body);
  }
  confirm(id: string, body: ConfirmPaymentRequest): Observable<Payment> {
    return this.api.post(`/payments/${id}/confirm`, body);
  }
  refund(id: string, reason: string): Observable<Payment> {
    return this.api.post(`/payments/${id}/refund`, { reason });
  }
}
