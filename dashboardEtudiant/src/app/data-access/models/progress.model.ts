/**
 * Progression d'un étudiant sur un cours (GET /progress/me, GET /courses/{id}/progress/me,
 * POST /lessons/{id}/complete). `percentage` est calculé par le backend : lecture seule, jamais recalculé côté client.
 */
export interface CourseProgress {
  studentId: string;
  courseId: string;
  completedLessons: number;
  totalLessons: number;
  timeSpentMinutes: number;
  lastActivityAt: string | null;
  readonly percentage: number;
}
