export enum Role {
  Admin = 'admin',
  Trainer = 'trainer',
  Student = 'student',
}

export interface AuthUser {
  id: string;
  role: Role;
  email?: string;
  status?: 'active' | 'inactive' | 'suspended' | 'pending';
}
