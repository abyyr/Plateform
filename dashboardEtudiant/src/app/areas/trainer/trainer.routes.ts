import { Routes } from '@angular/router';
export const TRAINER_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./overview/overview.component').then(m => m.OverviewComponent) },
  { path: 'my-courses', loadComponent: () => import('./my-courses/my-courses.component').then(m => m.MyCoursesComponent) },
  { path: 'create-course', loadComponent: () => import('./create-course/create-course.component').then(m => m.CreateCourseComponent) },
  { path: 'students', loadComponent: () => import('./students/students.component').then(m => m.StudentsComponent) },
  { path: 'schedule', loadComponent: () => import('./schedule/schedule.component').then(m => m.ScheduleComponent) },
  { path: 'quiz', loadComponent: () => import('./quiz/quiz.component').then(m => m.QuizComponent) },
  { path: 'statistics', loadComponent: () => import('./statistics/statistics.component').then(m => m.StatisticsComponent) },
  { path: 'session-analytics', loadComponent: () => import('./session-analytics/session-analytics.component').then(m => m.SessionAnalyticsComponent) },
  { path: 'forum', loadComponent: () => import('./forum/forum.component').then(m => m.TrainerForumComponent) },
  { path: 'live', loadComponent: () => import('./live/trainer-live.component').then(m => m.TrainerLiveComponent) },
  { path: 'profile', loadComponent: () => import('./profile/profile.component').then(m => m.ProfileComponent) },
];
