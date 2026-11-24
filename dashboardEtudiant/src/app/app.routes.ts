import { Routes } from '@angular/router';

import { AuthLayout } from './layouts/auth-layout/auth-layout.component';
import { DashboardLayout } from './layouts/dashboard-layout/dashboard-layout.component';
import { authGuard } from './core/auth/auth.guard';
import { roleGuard } from './core/auth/role.guard';

export const routes: Routes = [
  {
    path: 'login',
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
  { path: '**', redirectTo: 'login', pathMatch: 'full' },
];
