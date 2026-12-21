import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, finalize, map, Observable, of, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { AuthApi } from '../../data-access/auth/auth.api';
import { ApiError } from '../../data-access/models/api.model';
import { AuthSessionResponse, LoginRequest, RegisterRequest, ResetPasswordRequest } from '../../data-access/models/auth.model';
import { Role, User } from '../../data-access/models/user.model';
import { RealtimeService } from '../realtime/realtime.service';

const REFRESH_TOKEN_KEY = 'dlms.refreshToken';

/** Page d'accueil de chaque rôle. */
export function homeUrl(role: Role): string {
  return `/${role}`;
}

/**
 * Session utilisateur.
 *
 * Stockage des jetons (voir compte rendu) :
 *  - access token (15 min) : mémoire uniquement, jamais persisté ;
 *  - refresh token (7 jours, rotatif) : sessionStorage (survit au rechargement, isolé par onglet,
 *    effacé à la fermeture de l'onglet).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly realtime = inject(RealtimeService);

  private accessToken: string | null = null;
  private refreshInFlight$: Observable<string> | null = null;
  private sessionCheck$: Observable<boolean> | null = null;

  readonly currentUser = signal<User | null>(null);
  readonly isAuthenticated = computed(() => this.currentUser() !== null);

  constructor() {
    this.realtime.setTokenRefreshHandler(() =>
      this.refreshSession().pipe(
        catchError(error => {
          this.expireSession();
          return throwError(() => error);
        }),
      ),
    );
  }

  // ── Session ──────────────────────────────────────────────

  login(body: LoginRequest): Observable<User> {
    return this.api.login(body).pipe(map(res => this.applySession(res)));
  }

  register(body: RegisterRequest): Observable<User> {
    return this.api.register(body).pipe(map(res => this.applySession(res)));
  }

  /** Révoque la session côté serveur (best effort) puis vide toujours la session locale. */
  logout(): Observable<void> {
    this.realtime.disconnect();
    const refreshToken = this.getRefreshToken();
    const remote$ = this.accessToken || refreshToken ? this.api.logout(refreshToken) : of(undefined);
    return remote$.pipe(
      catchError(() => of(undefined)),
      map(() => undefined),
      finalize(() => this.clearSession()),
    );
  }

  forgotPassword(email: string): Observable<void> {
    return this.api.forgotPassword(email);
  }

  resetPassword(body: ResetPasswordRequest): Observable<void> {
    return this.api.resetPassword(body);
  }

  /** Met à jour l'utilisateur courant (ex. après un PATCH /users/{id} de son propre profil). */
  setCurrentUser(user: User): void {
    this.currentUser.set(user);
  }

  me(): Observable<User> {
    return this.api.me().pipe(tap(user => this.currentUser.set(user)));
  }

  /**
   * Refresh unique : tous les appelants simultanés partagent la même requête.
   * En cas d'échec, la session locale est vidée.
   */
  refreshSession(): Observable<string> {
    if (!this.refreshInFlight$) {
      const refreshToken = this.getRefreshToken();
      const request$ = refreshToken
        ? this.api.refresh(refreshToken)
        : new Observable<never>(subscriber =>
            subscriber.error({ status: 401, code: 'UNAUTHORIZED', message: 'Session expirée' } as ApiError),
          );
      this.refreshInFlight$ = request$.pipe(
        map(res => {
          this.applySession(res);
          return res.accessToken;
        }),
        catchError((error: unknown) => {
          this.clearSession();
          throw error;
        }),
        finalize(() => (this.refreshInFlight$ = null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.refreshInFlight$;
  }

  /**
   * Garantit qu'une session valide est chargée (utilisé par les guards).
   * Au rechargement : refresh token → /auth/refresh → /auth/me.
   */
  ensureSession(): Observable<boolean> {
    if (this.currentUser()) return of(true);
    if (!this.accessToken && !this.getRefreshToken()) return of(false);
    if (!this.sessionCheck$) {
      const token$ = this.accessToken ? of(this.accessToken) : this.refreshSession();
      this.sessionCheck$ = token$.pipe(
        switchMap(() => this.me()),
        map(() => true),
        catchError((error: Partial<ApiError>) => {
          if (error.status === 401) this.clearSession();
          return of(false);
        }),
        finalize(() => (this.sessionCheck$ = null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.sessionCheck$;
  }

  /** Session expirée (refresh impossible) : vide tout et redirige vers /login. */
  expireSession(): void {
    this.clearSession();
    if (!this.router.url.startsWith('/login')) void this.router.navigate(['/login']);
  }

  // ── Jetons ───────────────────────────────────────────────

  getToken(): string | null {
    return this.accessToken;
  }

  hasRefreshToken(): boolean {
    return this.getRefreshToken() !== null;
  }

  private getRefreshToken(): string | null {
    try {
      return sessionStorage.getItem(REFRESH_TOKEN_KEY);
    } catch {
      return null;
    }
  }

  private applySession(res: AuthSessionResponse): User {
    this.accessToken = res.accessToken;
    this.realtime.connect(res.accessToken);
    try {
      sessionStorage.setItem(REFRESH_TOKEN_KEY, res.refreshToken);
    } catch {
      /* stockage indisponible : la session ne survivra pas au rechargement */
    }
    this.currentUser.set(res.user);
    return res.user;
  }

  private clearSession(): void {
    this.realtime.disconnect();
    this.accessToken = null;
    this.currentUser.set(null);
    try {
      sessionStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch {
      /* ignoré */
    }
  }
}
