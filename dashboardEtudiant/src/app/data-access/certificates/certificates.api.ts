import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import { Certificate, CertificateConfig, CertificateConfigRequest, CertificateVerification } from '../models/gamification.model';

/** Endpoints /certificates et /certificate-config. */
@Injectable({ providedIn: 'root' })
export class CertificatesApi {
  private readonly api = inject(ApiClient);

  /** Étudiant : mes certificats ; admin : tous (filtrables par studentId/courseId). */
  list(query: { page?: number; pageSize?: number; studentId?: string; courseId?: string } = {}): Observable<Paginated<Certificate>> {
    return this.api.list<Certificate>('/certificates', { ...query });
  }
  /** PDF en blob ; incrémente le compteur de téléchargements côté serveur. */
  download(id: string): Observable<{ blob: Blob; filename: string | null }> {
    return this.api.downloadFile(`/certificates/${id}/download`);
  }
  /** Route PUBLIQUE (sans authentification). */
  verify(code: string): Observable<CertificateVerification> {
    return this.api.get(`/certificates/verify/${encodeURIComponent(code)}`);
  }
  /** Admin : renvoie le certificat par e-mail (adresse de l'étudiant par défaut). */
  resend(id: string, email?: string): Observable<void> {
    return this.api.post(`/certificates/${id}/resend`, email ? { email } : {});
  }
  getConfig(): Observable<CertificateConfig> {
    return this.api.get('/certificate-config');
  }
  saveConfig(body: CertificateConfigRequest): Observable<CertificateConfig> {
    return this.api.put('/certificate-config', body);
  }
}
