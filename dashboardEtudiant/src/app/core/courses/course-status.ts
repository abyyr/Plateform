import { ApiError } from '../../data-access/models/api.model';
import { CourseLevel, CourseStatus } from '../../data-access/models/course.model';
import { Role } from '../../data-access/models/user.model';

export const STATUS_LABELS: Record<CourseStatus, string> = {
  draft: '🚧 Brouillon',
  pending: '⏳ En validation',
  published: '✅ Publié',
  unpublished: '⏸ Dépublié',
  rejected: '⛔ Rejeté',
};

export const LEVEL_LABELS: Record<CourseLevel, string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Avancé',
  all: 'Tous niveaux',
};

export type CourseAction = 'submit' | 'publish' | 'reject' | 'unpublish';

/**
 * Actions de transition proposées selon le rôle et le statut, alignées sur le backend :
 *  - submit : brouillon uniquement (le backend refuse de resoumettre un cours rejeté) ;
 *  - publish / reject : admin, cours « pending » ;
 *  - unpublish : admin, cours « published ».
 */
export function availableActions(role: Role, status: CourseStatus): CourseAction[] {
  const actions: CourseAction[] = [];
  if ((role === 'trainer' || role === 'admin') && status === 'draft') actions.push('submit');
  if (role === 'admin' && status === 'pending') actions.push('publish', 'reject');
  if (role === 'admin' && status === 'published') actions.push('unpublish');
  return actions;
}

/** Message lisible pour une erreur d'action (409 = transition interdite, 403 = droits, 404 = introuvable). */
export function actionErrorMessage(err: Partial<ApiError>): string {
  switch (err.status) {
    case 409:
      return `Action impossible dans l'état actuel : ${err.message ?? 'conflit'}. Rechargez la liste.`;
    case 403:
      return err.message ?? 'Vous n’avez pas le droit d’effectuer cette action.';
    case 404:
      return 'Ce cours est introuvable ou a été supprimé.';
    default:
      return err.message ?? 'Une erreur est survenue.';
  }
}
