import { HttpContextToken } from '@angular/common/http';

/**
 * Requête dont un 401 n'est PAS forcément une session expirée (ex. mauvais ancien mot de passe,
 * que le backend renvoie en 401). L'intercepteur tente quand même un refresh/rejeu normal, mais un
 * 401 persistant est renvoyé tel quel au lieu de déconnecter l'utilisateur.
 */
export const KEEP_SESSION_ON_401 = new HttpContextToken<boolean>(() => false);
