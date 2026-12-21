export const AVATAR_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

/** Vérifie type (jpeg/png/webp) et taille (≤ 5 Mo) avant tout envoi. Renvoie un message d'erreur ou null. */
export function validateAvatarFile(file: File): string | null {
  if (!(AVATAR_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return 'Format non pris en charge. Utilisez une image JPEG, PNG ou WebP.';
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return 'Image trop lourde : 5 Mo maximum.';
  }
  return null;
}
