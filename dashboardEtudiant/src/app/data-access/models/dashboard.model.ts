import { Paginated } from './api.model';
import { AnalyticsPeriod } from './analytics.model';

export interface DashboardPeriod {
  value: AnalyticsPeriod;
  from: string;
  to: string;
}

export interface StudentDashboardDto {
  period: DashboardPeriod;
  displayDate: string;
  kpis: {
    coursesInProgress: number;
    coursesCompleted: number;
    studyTimeMinutes: number;
    xpEarned: number;
  };
  currentCourses: {
    courseId: string;
    title: string;
    trainerName: string;
    completedLessons: number;
    totalLessons: number;
    completionPercent: number;
  }[];
  recentActivity: {
    id: string;
    type: 'lesson_completed' | 'quiz_submitted' | 'badge_awarded';
    title: string;
    courseTitle: string | null;
    occurredAt: string;
    score?: number;
    xp?: number;
  }[];
  xpGoal: {
    level: number;
    xp: number;
    xpCurrent: number;
    xpNext: number;
    nextLevel: number;
    percent: number;
    remainingXp: number;
  };
  monthlyCalendar: {
    year: number;
    month: number;
    days: {
      date: string;
      events: { id: string; type: string; title: string; startsAt: string }[];
    }[];
  };
  learningProgress: {
    streakDays: number;
    completedLessons: number;
    quizSuccessRate: number;
    studyTimeMinutes: number;
    badgesEarned: number;
    weeklyActivity: { date: string; value: number }[];
    courses: { courseId: string; title: string; completionPercent: number }[];
    heatmap: { date: string; value: number }[];
  };
}

export interface StudentOverviewData {
  displayDate: string;
  kpis: StudentDashboardDto['kpis'];
  courses: StudentDashboardDto['currentCourses'];
  recentActivity: StudentDashboardDto['recentActivity'];
  xpGoal: StudentDashboardDto['xpGoal'];
  calendar: StudentDashboardDto['monthlyCalendar'];
}

export interface StudentProgressData {
  period: DashboardPeriod;
  xpGoal: StudentDashboardDto['xpGoal'];
  summary: StudentDashboardDto['learningProgress'];
}

export interface TrainerDashboardDto {
  period: DashboardPeriod;
  kpis: {
    activeStudents: number;
    publishedCourses: number;
    periodRevenue: number;
    averageRating: number;
    submissionsToReview: number;
  };
  upcomingSessions: {
    id: string;
    title: string;
    courseId: string;
    courseTitle: string;
    startsAt: string;
    endsAt: string;
    participantCount: number;
  }[];
  unreadNotifications: number;
  recentNotifications: { id: string; title: string; message: string; createdAt: string }[];
  activeCourses: {
    courseId: string;
    title: string;
    studentCount: number;
    rating: number | null;
    completionPercent: number;
  }[];
}

export interface TrainerOverviewData {
  period: DashboardPeriod;
  kpis: TrainerDashboardDto['kpis'];
  upcomingSessions: TrainerDashboardDto['upcomingSessions'];
  unreadNotifications: number;
  recentNotifications: TrainerDashboardDto['recentNotifications'];
  activeCourses: TrainerDashboardDto['activeCourses'];
}

export interface AdminDashboardDto {
  period: DashboardPeriod;
  kpis: {
    totalUsers: number;
    publishedCourses: number;
    periodRevenue: number;
    pendingItems: number;
    pendingEnrollments: number;
    pendingReviews: number;
  };
  revenueSeries: { period: string; amount: number }[];
  userDistributionByRole: { role: 'student' | 'trainer' | 'admin'; count: number; percent: number }[];
  topCourses: {
    courseId: string;
    title: string;
    trainerName: string;
    studentCount: number;
    revenue: number;
    rating: number | null;
    status: string;
  }[];
  pendingItems: {
    id: string;
    type: 'enrollment' | 'payment' | 'course';
    userId: string;
    userName: string;
    objectId: string;
    objectTitle: string;
    amount: number | null;
    createdAt: string;
  }[];
  recentUsers: { id: string; name: string; role: string; createdAt: string }[];
}

export interface TrainerRevenueAnalyticsDto {
  period: DashboardPeriod;
  summary: { revenue: number; previousPeriodRevenue: number; changePercent: number | null };
  series: { period: string; amount: number }[];
  byCourse: { courseId: string; title: string; revenue: number }[];
}

export type StrugglingReason = 'inactive' | 'lowProgress' | 'lowQuizAverage';

export type TrainerStudentStatus = 'all' | 'active' | 'struggling' | 'completed';

export type TrainerStudentSortField =
  | 'name'
  | 'courseTitle'
  | 'progressPercent'
  | 'score'
  | 'lastActivityAt';

export interface TrainerStudentsQuery {
  period: AnalyticsPeriod;
  page?: number;
  pageSize?: number;
  search?: string;
  status?: TrainerStudentStatus;
  courseId?: string;
  sortBy?: TrainerStudentSortField;
  sortDirection?: 'asc' | 'desc';
}

export interface TrainerStudentsAnalyticsDto {
  period: DashboardPeriod;
  summary: {
    totalStudents: number;
    activeStudents: number;
    studentsInDifficulty: number;
    certifiedStudents: number;
    averageCompletionPercent: number;
    newEnrollments: number;
    averageRating: number;
    teachingTimeMinutes: number;
  };
  enrollmentsByCourse: { courseId: string; title: string; count: number; percent: number }[];
  activityHeatmap: { date: string; activityCount: number; intensity: number }[];
  students: Paginated<TrainerStudentRow>;
}

export interface TrainerStudentRow {
  id: string;
  name: string;
  email: string;
  courseId: string;
  courseTitle: string;
  enrollmentStatus: string;
  progressPercent: number;
  score: number | null;
  lastActivityAt: string | null;
  isStruggling: boolean;
  strugglingReasons: StrugglingReason[];
}

export interface TrainerStudentCourseRoster {
  student: { id: string; name: string; email: string };
  status: string;
  progress: {
    studentId: string;
    courseId: string;
    completedLessons: number;
    totalLessons: number;
    timeSpentMinutes: number;
    lastActivityAt: string | null;
    percentage: number;
  } | null;
}

export interface TrainerStudentDetail {
  id: string;
  name: string;
  email: string;
  enrollments: {
    id: string;
    courseId: string;
    status: string;
    requestedAt: string;
    course: { id: string; title: string };
  }[];
  progress: {
    studentId: string;
    courseId: string;
    completedLessons: number;
    totalLessons: number;
    timeSpentMinutes: number;
    lastActivityAt: string | null;
    percentage: number;
  }[];
}

export interface TrainerStatisticsData {
  period: DashboardPeriod;
  revenue: TrainerRevenueAnalyticsDto['summary'];
  revenueSeries: TrainerRevenueAnalyticsDto['series'];
  students: TrainerStudentsAnalyticsDto['summary'];
  enrollmentsByCourse: TrainerStudentsAnalyticsDto['enrollmentsByCourse'];
  activityHeatmap: TrainerStudentsAnalyticsDto['activityHeatmap'];
}
