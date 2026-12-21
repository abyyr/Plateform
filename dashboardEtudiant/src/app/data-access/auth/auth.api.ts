import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { AuthSessionResponse, LoginRequest, RegisterRequest, ResetPasswordRequest } from '../models/auth.model';
import { User } from '../models/user.model';

/** Endpoints /auth du backend (aucune logique de session ici : voir AuthService). */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly api = inject(ApiClient);

  login(body: LoginRequest): Observable<AuthSessionResponse> {
    return this.api.post('/auth/login', body);
  }
  register(body: RegisterRequest): Observable<AuthSessionResponse> {
    return this.api.post('/auth/register', body);
  }
  refresh(refreshToken: string): Observable<AuthSessionResponse> {
    return this.api.post('/auth/refresh', { refreshToken });
  }
  logout(refreshToken: string | null): Observable<void> {
    return this.api.post('/auth/logout', refreshToken ? { refreshToken } : {});
  }
  forgotPassword(email: string): Observable<void> {
    return this.api.post('/auth/forgot-password', { email });
  }
  resetPassword(body: ResetPasswordRequest): Observable<void> {
    return this.api.post('/auth/reset-password', body);
  }
  me(): Observable<User> {
    return this.api.get('/auth/me');
  }
}
