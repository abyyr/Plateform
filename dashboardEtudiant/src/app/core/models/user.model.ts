export type Role = 'admin' | 'trainer' | 'student';
export type UserStatus = 'active' | 'inactive' | 'suspended' | 'pending';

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

export interface StudentProfile {
  userId: string;
  initials: string;
  bio?: string;
  location?: string;
  joinedAt: string;
  level: number;
  xp: number;
  xpCurrent: number;
  xpNext: number;
  streakDays: number;
  skills: string[];
}

export interface TrainerProfile {
  userId: string;
  title: string;
  bio: string;
  phone?: string;
  location?: string;
  languages: string[];
  portfolioUrl?: string;
  linkedin?: string;
  behance?: string;
  dribbble?: string;
  expertise: string[];
  rating: number;
}
