import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import {
  TrainerEmotionReportsAnalytics,
  TrainerEmotionReportsQuery,
} from '../models/emotion.model';

@Injectable({ providedIn: 'root' })
export class EmotionReportsApi {
  private readonly api = inject(ApiClient);

  trainerAnalytics(query: TrainerEmotionReportsQuery): Observable<TrainerEmotionReportsAnalytics> {
    return this.api.get('/analytics/trainer/emotion-reports', { ...query });
  }

  download(reportId: string): Observable<Blob> {
    return this.api.download(`/emotion-reports/${encodeURIComponent(reportId)}/download`);
  }
}
