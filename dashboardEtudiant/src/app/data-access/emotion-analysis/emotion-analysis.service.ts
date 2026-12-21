import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { EmotionAnalysisStatus, EmotionReportItem } from '../models/emotion.model';

/** Appels HTTP de l'analyse des expressions. Aucun calcul ici : tout se passe dans l'agent côté serveur. */
@Injectable({ providedIn: 'root' })
export class EmotionAnalysisService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/live-sessions`;

  start(sessionId: string): Observable<{ id: string; status: string }> {
    return this.http.post<{ id: string; status: string }>(`${this.base}/${sessionId}/emotion-analysis/start`, {});
  }

  stop(sessionId: string): Observable<{ status: string }> {
    return this.http.post<{ status: string }>(`${this.base}/${sessionId}/emotion-analysis/stop`, {});
  }

  status(sessionId: string): Observable<EmotionAnalysisStatus> {
    return this.http.get<EmotionAnalysisStatus>(`${this.base}/${sessionId}/emotion-analysis`);
  }

  reports(sessionId: string): Observable<EmotionReportItem[]> {
    return this.http.get<EmotionReportItem[]>(`${this.base}/${sessionId}/emotion-reports`);
  }

  downloadReport(reportId: string): Observable<Blob> {
    return this.http.get(`${environment.apiUrl}/emotion-reports/${reportId}/download`, { responseType: 'blob' });
  }
}