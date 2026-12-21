/** Enregistre un blob sur le disque de l'utilisateur. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Nom de fichier de repli quand l'en-tête Content-Disposition n'est pas lisible (CORS). */
export function fallbackCertificateName(courseTitle: string | undefined): string {
  const slug = (courseTitle ?? 'certificat').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `certificat-${slug || 'cours'}.pdf`;
}

/** Lien PUBLIC de vérification d'un certificat (jamais le lien de téléchargement privé). */
export function verificationLink(code: string): string {
  return `${window.location.origin}/verify/${encodeURIComponent(code)}`;
}

/** Partage le lien de vérification (feuille de partage native sinon copie dans le presse-papiers). Renvoie le moyen utilisé. */
export async function shareVerificationLink(code: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = verificationLink(code);
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return 'shared';
    }
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch (error) {
    if ((error as DOMException).name === 'AbortError') return 'shared';
    return 'failed';
  }
}
