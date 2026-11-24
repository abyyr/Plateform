export type ContentType = 'video' | 'pdf' | 'quiz' | 'project';

export interface Chapter {
  id: string;
  courseId: string;
  title: string;
  sortOrder: number;
  contentType: ContentType;
  durationMinutes?: number;
  resourceUrl?: string;
}

export interface Lesson {
  id: string;
  chapterId: string;
  courseId: string;
  title: string;
  sortOrder: number;
  contentType: ContentType;
  resourceUrl?: string;
  durationMinutes?: number;
  isFreePreview: boolean;
}

export interface LessonProgress {
  id: string;
  studentId: string;
  lessonId: string;
  courseId: string;
  status: 'not_started' | 'in_progress' | 'completed';
  completedAt?: string;
  timeSpentMinutes: number;
}
