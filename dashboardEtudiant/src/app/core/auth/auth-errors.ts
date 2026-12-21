import { ApiError } from '../../data-access/models/api.model';

export interface FormErrors {
  /** Message général (affiché en haut du formulaire). */
  message: string;
  /** Erreurs par champ (HTTP 422, `details`). */
  fields: Record<string, string[]>;
}

const ACCOUNT_MESSAGES: Record<string, string> = {
  suspended: 'Votre compte est suspendu. Contactez un administrateur.',
  inactive: 'Votre compte est désactivé. Contactez un administrateur.',
  pending: 'Votre compte est en attente de validation.',
};

/** Traduit une ApiError d'authentification en message lisible + erreurs par champ. */
export function describeAuthError(error: Partial<ApiError>, context: 'login' | 'other' = 'other'): FormErrors {
  const fields = error.status === 422 ? { ...(error.details ?? {}) } : {};
  switch (error.status) {
    case 0:
      return { message: error.message ?? 'Serveur injoignable.', fields };
    case 400:
      return { message: error.message ?? 'Requête invalide.', fields };
    case 401:
      return {
        message: context === 'login' ? 'E-mail ou mot de passe incorrect.' : (error.message ?? 'Authentification requise.'),
        fields,
      };
    case 403: {
      const status = /(suspended|inactive|pending)/.exec(error.message ?? '')?.[1];
      return { message: (status && ACCOUNT_MESSAGES[status]) || 'Accès refusé pour ce compte.', fields };
    }
    case 422:
      return { message: 'Veuillez corriger les champs indiqués.', fields };
    case 429:
      return { message: error.message ?? 'Trop de tentatives. Réessayez plus tard.', fields };
    default:
      return { message: error.message ?? 'Une erreur est survenue. Réessayez.', fields };
  }
}
