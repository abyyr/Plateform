import { inject, Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { UploadedAttachment } from '../models/attachment.model';

@Injectable({ providedIn: 'root' })
export class AttachmentsApi {
  private readonly api = inject(ApiClient);

  upload(file: File): Observable<UploadedAttachment> {
    const body = new FormData();
    body.append('file', file);
    return this.api.upload('/attachments', body);
  }

  download(url: string): Observable<{ blob: Blob; filename: string | null }> {
    const match = /^\/api\/v1\/attachments\/([^/?#]+)$/.exec(url);
    if (!match) return throwError(() => new Error('URL de pièce jointe invalide.'));
    return this.api.downloadFile(`/attachments/${encodeURIComponent(match[1])}`);
  }
}
