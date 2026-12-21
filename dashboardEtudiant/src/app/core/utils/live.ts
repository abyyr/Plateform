import { ApiError } from '../../data-access/models/api.model';
import { LiveSessionStatus } from '../../data-access/models/live-session.model';

export const LIVE_STATUS_LABELS: Record<LiveSessionStatus, string> = {
  scheduled: 'Planifiée',
  live: 'En cours',
  ended: 'Terminée',
  cancelled: 'Annulée',
};

/** Message lisible pour une erreur d'action ou d'accès sur une session live. */
export function liveErrorMessage(err: Partial<ApiError>): string {
  switch (err.code) {
    case 'SESSION_NOT_STARTED': return 'La session n’a pas encore démarré.';
    case 'SESSION_ENDED': return 'Cette session est terminée ou annulée.';
    case 'SESSION_FULL': return 'La session est complète : plus aucune place disponible.';
    case 'VIDEO_PROVIDER_NOT_CONFIGURED': return 'La visioconférence n’est pas configurée sur le serveur.';
    case 'VIDEO_PROVIDER_ERROR': return 'Le service de visioconférence est momentanément indisponible. Réessayez dans un instant.';
  }
  if (err.status === 403) return 'Accès refusé : vous n’avez pas accès à cette session (inscription active requise).';
  if (err.status === 404) return 'Session introuvable.';
  if (err.status === 409) return `Action impossible dans l'état actuel : ${err.message ?? 'conflit'}.`;
  return err.message ?? 'Une erreur est survenue.';
}

/** Compte à rebours lisible (« 2 j 03:15:09 » / « 12:30 »). */
export function countdownLabel(targetIso: string, now: number): string {
  const diff = Math.max(0, new Date(targetIso).getTime() - now);
  const total = Math.floor(diff / 1000);
  const days = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${days > 0 ? `${days} j ` : ''}${h > 0 || days > 0 ? `${two(h)}:` : ''}${two(m)}:${two(s)}`;
}

/** Convertit une valeur <input type="datetime-local"> (heure locale) en ISO UTC, et inversement. */
export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
