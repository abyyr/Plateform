import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { Role } from '../models/user.model';
export const roleGuard: CanActivateFn = route => {
  const user = inject(AuthService).currentUser();
  const roles = route.data['roles'] as Role[] | undefined;
  return user && roles?.includes(user.role) ? true : inject(Router).createUrlTree(['/login']);
};
