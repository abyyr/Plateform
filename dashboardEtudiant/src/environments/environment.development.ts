// Configuration de développement (remplace environment.ts, voir angular.json).
// L'API et les WebSockets passent par le proxy du serveur de dev (proxy.conf.json → http://localhost:3000) :
// même origine pour le navigateur, donc utilisable depuis un autre PC du réseau (npm run start:lan).
export const environment = {
  production: false,
  apiUrl: '/api/v1',
  wsUrl: '/',
  /** @deprecated Alias de apiUrl, conservé pour les services data-access pas encore migrés. */
  apiBaseUrl: '/api/v1',
  /** @deprecated Données simulées des pages pas encore reliées. N'affecte pas l'authentification. */
  useMock: true,
};
