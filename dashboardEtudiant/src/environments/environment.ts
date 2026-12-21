// Configuration de production (par défaut). Remplacée par environment.development.ts en développement
// via les fileReplacements d'angular.json.
export const environment = {
  production: true,
  // TODO(déploiement) : adapter à l'URL publique de l'API (ici : même origine via reverse proxy).
  apiUrl: '/api/v1',
  wsUrl: '/',
  /** @deprecated Alias de apiUrl, conservé pour les services data-access pas encore migrés. */
  apiBaseUrl: '/api/v1',
  /** @deprecated Données simulées des pages pas encore reliées. N'affecte pas l'authentification. */
  useMock: true,
};
