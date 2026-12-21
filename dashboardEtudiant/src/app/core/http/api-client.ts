import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { KEEP_SESSION_ON_401 } from './http-context';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiError, Paginated, PaginationQuery } from '../../data-access/models/api.model';

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

/** Convertit une erreur HTTP (ou réseau) en ApiError. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return { status: 0, code: 'NETWORK_ERROR', message: 'Impossible de joindre le serveur. Vérifiez votre connexion.' };
    }
    const body: unknown = error.error;
    if (body && typeof body === 'object' && 'code' in body && 'message' in body) {
      const b = body as Partial<ApiError>;
      return {
        status: typeof b.status === 'number' ? b.status : error.status,
        code: String(b.code),
        message: String(b.message),
        ...(b.details ? { details: b.details } : {}),
      };
    }
    return { status: error.status, code: 'HTTP_ERROR', message: error.statusText || 'Une erreur est survenue.' };
  }
  return { status: -1, code: 'UNKNOWN_ERROR', message: 'Une erreur inattendue est survenue.' };
}

function filenameFromDisposition(header: string | null): string | null {
  const match = header ? /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header) : null;
  return match ? decodeURIComponent(match[1]) : null;
}

/** Client HTTP commun : préfixe apiUrl, paramètres de pagination, erreurs normalisées en ApiError. */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  readonly baseUrl = environment.apiUrl;

  get<T>(path: string, params?: QueryParams): Observable<T> {
    return this.http.get<T>(this.url(path), { params: this.params(params) }).pipe(this.mapError<T>());
  }

  /** GET d'une liste paginée (page, pageSize, search, sortBy, sortDirection + filtres). */
  list<T>(path: string, query: PaginationQuery & QueryParams = {}): Observable<Paginated<T>> {
    return this.get<Paginated<T>>(path, query);
  }

  post<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.post<T>(this.url(path), body).pipe(this.mapError<T>());
  }

  put<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.put<T>(this.url(path), body).pipe(this.mapError<T>());
  }

  patch<T>(path: string, body: unknown = {}, options: { keepSessionOn401?: boolean } = {}): Observable<T> {
    const context = new HttpContext().set(KEEP_SESSION_ON_401, options.keepSessionOn401 ?? false);
    return this.http.patch<T>(this.url(path), body, { context }).pipe(this.mapError<T>());
  }

  delete<T = void>(path: string, params?: QueryParams): Observable<T> {
    return this.http.delete<T>(this.url(path), { params: this.params(params) }).pipe(this.mapError<T>());
  }

  /** Téléchargement de fichier (CSV, PDF…). */
  download(path: string, params?: QueryParams): Observable<Blob> {
    return this.http
      .get(this.url(path), { params: this.params(params), responseType: 'blob' })
      .pipe(this.mapError<Blob>());
  }

  /** Téléchargement avec nom de fichier (en-tête Content-Disposition, s'il est exposé par le CORS du serveur). */
  downloadFile(path: string, params?: QueryParams): Observable<{ blob: Blob; filename: string | null }> {
    return this.http
      .get(this.url(path), { params: this.params(params), responseType: 'blob', observe: 'response' })
      .pipe(
        map(res => ({ blob: res.body as Blob, filename: filenameFromDisposition(res.headers.get('Content-Disposition')) })),
        this.mapError<{ blob: Blob; filename: string | null }>(),
      );
  }

  /** Envoi multipart (le Content-Type et la boundary sont gérés par le navigateur). */
  upload<T>(path: string, formData: FormData): Observable<T> {
    return this.http.post<T>(this.url(path), formData).pipe(this.mapError<T>());
  }

  private url(path: string): string {
    return `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  private params(query?: QueryParams): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null && value !== '') params = params.set(key, String(value));
    }
    return params;
  }

  private mapError<T>() {
    return catchError<T, Observable<never>>((error: unknown) => throwError(() => toApiError(error)));
  }
}
