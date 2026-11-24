export type CourseStatus = 'draft' | 'pending' | 'published' | 'unpublished' | 'rejected';
export type CourseLevel = 'beginner' | 'intermediate' | 'advanced' | 'all';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  sortOrder: number;
  active: boolean;
}

export interface Course {
  id: string;
  title: string;
  shortDescription?: string;
  description?: string;
  categoryId: string;
  category: string;
  language: string;
  level: CourseLevel;
  status: CourseStatus;
  price: number;
  coverImageUrl?: string;
  trainerId: string;
  readonly lessonCount: number;
  readonly studentCount: number;
  readonly rating?: number;
  readonly completionRate?: number;
  createdAt: string;
  updatedAt: string;
}
