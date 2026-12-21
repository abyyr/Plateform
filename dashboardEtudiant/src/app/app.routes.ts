import { Routes } from '@angular/router';

import { AuthLayout } from './layouts/auth-layout/auth-layout.component';
import { DashboardLayout } from './layouts/dashboard-layout/dashboard-layout.component';
import { authGuard } from './core/auth/auth.guard';
import { roleGuard } from './core/auth/role.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/landing/landing.component').then(m => m.LandingComponent),
  },
  {
    path: '',
    component: AuthLayout,
    loadChildren: () => import('./features/auth/auth.routes').then(m => m.AUTH_ROUTES),
  },
  {
    path: '',
    component: DashboardLayout,
    canActivate: [authGuard],
    children: [
      {
        path: 'admin',
        canActivate: [roleGuard],
        data: { roles: ['admin'] },
        loadChildren: () => import('./areas/admin/admin.routes').then(m => m.ADMIN_ROUTES),
      },
      {
        path: 'trainer',
        canActivate: [roleGuard],
        data: { roles: ['trainer'] },
        loadChildren: () => import('./areas/trainer/trainer.routes').then(m => m.TRAINER_ROUTES),
      },
      {
        path: 'student',
        canActivate: [roleGuard],
        data: { roles: ['student'] },
        loadChildren: () => import('./areas/student/student.routes').then(m => m.STUDENT_ROUTES),
      },
    ],
  },
  {
    // Salle de visioconférence plein écran, accessible à tout utilisateur connecté (l'accès à la session est contrôlé par l'API).
    path: 'live/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./features/live/live-room.component').then(m => m.LiveRoomComponent),
  },
  { path: '**', redirectTo: '', pathMatch: 'full' },
];
