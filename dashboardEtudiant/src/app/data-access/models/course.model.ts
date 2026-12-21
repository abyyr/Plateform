export type CourseStatus = 'draft' | 'pending' | 'published' | 'unpublished' | 'rejected';
export type CourseLevel = 'beginner' | 'intermediate' | 'advanced' | 'all';
export type ContentType = 'video' | 'pdf' | 'quiz' | 'project';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  active: boolean;
}

/** Profil formateur imbriqué dans un cours (ne contient PAS le nom de l'utilisateur). */
export interface CourseTrainer {
  userId: string;
  title: string;
  rating: string | number;
}

/**
 * Cours tel que renvoyé par /courses. `lessonCount`, `studentCount`, `rating` et `completionRate`
 * sont calculés par le backend (lecture seule, jamais envoyés).
 */
export interface Course {
  id: string;
  title: string;
  shortDescription: string | null;
  description: string | null;
  categoryId: string;
  category: Category | null;
  language: string;
  level: CourseLevel;
  status: CourseStatus;
  price: number;
  coverImageUrl: string | null;
  trainerId: string;
  trainer: CourseTrainer | null;
  createdAt: string;
  updatedAt: string;
  readonly lessonCount: number;
  readonly studentCount: number;
  readonly rating: number | null;
  readonly completionRate: number;
}

export interface Chapter {
  id: string;
  courseId: string;
  title: string;
  sortOrder: number;
  contentType: ContentType;
  durationMinutes: number | null;
  resourceUrl: string | null;
}

/** Corps de POST /courses (schéma strict). */
export interface CourseCreateRequest {
  title: string;
  shortDescription?: string | null;
  description?: string | null;
  categoryId: string;
  language: string;
  level?: CourseLevel;
  price?: number;
  coverImageUrl?: string | null;
}

/** Corps de PATCH /courses/{id} (schéma strict, tous les champs optionnels). */
export type CourseUpdateRequest = Partial<CourseCreateRequest>;

export interface ChapterRequest {
  title?: string;
  sortOrder?: number;
  contentType?: ContentType;
  resourceUrl?: string | null;
  durationMinutes?: number | null;
}

export interface CourseListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: 'title' | 'createdAt' | 'price' | 'status';
  sortDirection?: 'asc' | 'desc';
  /** id, slug ou nom de la catégorie. */
  category?: string;
  status?: CourseStatus;
  trainerId?: string;
  level?: CourseLevel;
}
