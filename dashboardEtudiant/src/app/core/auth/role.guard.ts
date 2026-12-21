import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { Role } from '../../data-access/models/user.model';
import { AuthService, homeUrl } from './auth.service';

/** Autorise les rôles de `data.roles` ; sinon renvoie vers l'accueil du rôle réel de l'utilisateur. */
export const roleGuard: CanActivateFn = route => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const roles = route.data['roles'] as Role[] | undefined;
  return auth.ensureSession().pipe(
    map(ok => {
      const user = auth.currentUser();
      if (!ok || !user) return router.createUrlTree(['/login']);
      return roles?.includes(user.role) ? true : router.createUrlTree([homeUrl(user.role)]);
    }),
  );
};
