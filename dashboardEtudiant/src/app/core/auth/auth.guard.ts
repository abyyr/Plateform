import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService, homeUrl } from './auth.service';

/** Exige une session valide (restaurée via refresh + /auth/me au rechargement). */
export const authGuard: CanActivateFn = (_route, state) => {
  const router = inject(Router);
  return inject(AuthService)
    .ensureSession()
    .pipe(map(ok => (ok ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } }))));
};

/** Pages publiques (login…) : un utilisateur déjà connecté est renvoyé vers son accueil. */
export const guestGuard: CanActivateFn = () => {
  const router = inject(Router);
  const auth = inject(AuthService);
  return auth.ensureSession().pipe(
    map(ok => {
      const user = auth.currentUser();
      return ok && user ? router.createUrlTree([homeUrl(user.role)]) : true;
    }),
  );
};
