export type { Role, User, UserStatus } from '../../data-access/models/user.model';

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
