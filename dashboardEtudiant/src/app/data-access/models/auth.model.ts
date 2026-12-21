import { Role, User } from './user.model';

/** Réponse de /auth/login, /auth/register et /auth/refresh. */
export interface AuthSessionResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  /** L'API n'accepte que student ou trainer à l'inscription. */
  role?: Exclude<Role, 'admin'>;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}
