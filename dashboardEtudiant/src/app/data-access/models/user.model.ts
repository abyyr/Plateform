export type Role = 'admin' | 'trainer' | 'student';
export type UserStatus = 'active' | 'inactive' | 'suspended' | 'pending';

/**
 * Liste blanche du propriétaire pour PATCH /users/{id} (schéma strict côté API).
 * role, status et email ne sont jamais envoyés. `null` efface un champ nullable.
 */
export interface OwnerProfileUpdate {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  location?: string | null;
  skills?: string[];
}

export interface ChangePasswordRequest {
  oldPassword: string;
  newPassword: string;
}

export type UserSortField = 'name' | 'email' | 'role' | 'status' | 'createdAt';

export interface AdminUserCreateRequest {
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  status?: UserStatus;
  temporaryPassword?: string;
  emailWelcome?: boolean;
}

export interface AdminUserUpdateRequest {
  firstName?: string;
  lastName?: string;
  role?: Role;
  status?: UserStatus;
}

/** Utilisateur public renvoyé par l'API (dates en ISO 8601 UTC). */
export interface User {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
  lastActivityAt?: string;
}
