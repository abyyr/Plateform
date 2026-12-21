import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { KEEP_SESSION_ON_401 } from '../http/http-context';

/** Endpoints sans Bearer et sans refresh (évite toute boucle). */
const PUBLIC_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/forgot-password', '/auth/reset-password'];

function isApiUrl(url: string): boolean {
  return url.startsWith(environment.apiUrl);
}

function isPublicPath(url: string): boolean {
  const path = url.slice(environment.apiUrl.length).split('?')[0];
  // La vérification publique d'un certificat n'exige aucune authentification.
  return PUBLIC_PATHS.includes(path) || path.startsWith('/certificates/verify/');
}

/**
 * Ajoute le Bearer et gère le 401 : un seul refresh partagé entre toutes les requêtes
 * simultanées, puis rejeu unique. Échec du refresh → déconnexion + redirection /login.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isApiUrl(request.url) || isPublicPath(request.url)) return next(request);

  const auth = inject(AuthService);
  const send = (req: HttpRequest<unknown>, token: string | null) =>
    next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req);

  const usedToken = auth.getToken();
  return send(request, usedToken).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) return throwError(() => error);

      // Un refresh a déjà abouti pendant que cette requête était en vol : on rejoue avec le nouveau jeton.
      const current = auth.getToken();
      if (current && current !== usedToken) return replay(current);

      if (!auth.hasRefreshToken()) {
        auth.expireSession();
        return throwError(() => error);
      }
      return auth.refreshSession().pipe(
        catchError(() => {
          auth.expireSession();
          return throwError(() => error);
        }),
        switchMap(token => replay(token)),
      );
    }),
  );

  /** Rejeu unique : un nouveau 401 ici n'entraîne jamais un second refresh. */
  function replay(token: string) {
    return send(request, token).pipe(
      catchError((error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 401 && !request.context.get(KEEP_SESSION_ON_401)) {
          auth.expireSession();
        }
        return throwError(() => error);
      }),
    );
  }
};
