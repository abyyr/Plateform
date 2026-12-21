import { Routes } from '@angular/router';
export const STUDENT_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./overview/overview.component').then(m => m.OverviewComponent) },
  { path: 'my-courses', loadComponent: () => import('./my-courses/my-courses.component').then(m => m.MyCoursesComponent) },
  { path: 'schedule', loadComponent: () => import('./schedule/schedule.component').then(m => m.ScheduleComponent) },
  { path: 'progress', loadComponent: () => import('./progress/progress.component').then(m => m.ProgressComponent) },
  { path: 'quiz', loadComponent: () => import('./quiz/quiz.component').then(m => m.QuizComponent) },
  { path: 'badges', loadComponent: () => import('./badges/badges.component').then(m => m.BadgesComponent) },
  { path: 'forum', loadComponent: () => import('./forum/forum.component').then(m => m.ForumComponent) },
  { path: 'live', loadComponent: () => import('./live/student-live.component').then(m => m.StudentLiveComponent) },
  { path: 'profile', loadComponent: () => import('./profile/profile.component').then(m => m.ProfileComponent) },
  { path: 'settings', loadComponent: () => import('./settings/settings.component').then(m => m.SettingsComponent) },
];
