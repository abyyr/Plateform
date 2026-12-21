import { Routes } from '@angular/router';
export const ADMIN_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./dashboard/dashboard.component').then(m => m.DashboardComponent) },
  { path: 'users', loadComponent: () => import('./users/users.component').then(m => m.UsersComponent) },
  { path: 'courses', loadComponent: () => import('./courses/courses.component').then(m => m.CoursesComponent) },
  { path: 'enrollments', loadComponent: () => import('./enrollments/enrollments.component').then(m => m.EnrollmentsComponent) },
  { path: 'live', loadComponent: () => import('./live/admin-live.component').then(m => m.AdminLiveComponent) },
  { path: 'exams', loadComponent: () => import('./exams/exams.component').then(m => m.ExamsComponent) },
  { path: 'badges', loadComponent: () => import('./badges/badges.component').then(m => m.BadgesComponent) },
  { path: 'moderation', loadComponent: () => import('./moderation/moderation.component').then(m => m.ModerationComponent) },
  { path: 'reports', loadComponent: () => import('./reports/reports.component').then(m => m.ReportsComponent) },
  { path: 'revenue', loadComponent: () => import('./revenue/revenue.component').then(m => m.RevenueComponent) },
  { path: 'logs', loadComponent: () => import('./logs/logs.component').then(m => m.LogsComponent) },
  { path: 'backups', loadComponent: () => import('./backups/backups.component').then(m => m.BackupsComponent) },
  { path: 'settings', loadComponent: () => import('./settings/settings.component').then(m => m.SettingsComponent) },
];
