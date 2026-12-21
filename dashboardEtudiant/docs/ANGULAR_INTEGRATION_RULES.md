# Règles d’intégration Angular / API

## Comptes de test du seed

| E-mail | Rôle |
| --- | --- |
| `admin@designlms.local` | Admin |
| `trainer@designlms.local` | Formateur |
| `student@designlms.local` | Étudiant |

Ne pas ajouter les mots de passe au dépôt ni à ce document. Ils sont configurés localement dans l’environnement du backend.

## Référence de travail

Relire et appliquer ce document avant chaque étape d’intégration.

- **Rapport :** `docs/API_REST.md` (à la racine de Plateform), à lire en cas de doute sur un modèle ou une règle métier.
- **Swagger :** `http://localhost:<PORT>/api-docs` et JSON sur `http://localhost:<PORT>/api-docs.json`.
- **Priorité de la source de vérité :** 1) le JSON Swagger, 2) le code du backend, 3) `docs/API_REST.md`.

## Règles

1. **Périmètre** — Ne modifier que les pages explicitement demandées pour l’étape. Conserver le design et le HTML/CSS existants.
2. **Source de vérité** — Respecter exactement le contrat de l’API : noms des champs, enums et endpoints. Si le frontend et l’API divergent, ne pas contourner le problème en silence : adapter le mapping dans le service `data-access` et signaler l’écart dans le compte rendu.
3. **Architecture** — Créer un service par ressource dans `data-access/`, utilisant l’`ApiClient` commun. Les composants n’appellent jamais `HttpClient` directement. Centraliser les modèles TypeScript dans `data-access/models` et les typer strictement, sans `any`.
4. **Données simulées** — Supprimer du composant toute donnée simulée remplacée par l’API. Si une partie ne peut pas être reliée faute d’endpoint ou de champ, la conserver en simulé avec un commentaire `// TODO(api) : <raison>` et la mentionner dans le compte rendu.
5. **États de page** — Gérer le chargement avec un skeleton ou spinner, l’erreur avec un message lisible provenant de `ApiError` et un bouton « Réessayer », ainsi que l’état vide.
6. **Listes** — Envoyer pagination, recherche, tri et filtres au serveur. Appliquer un debounce de 300 ms à la recherche et utiliser `switchMap` pour annuler la requête précédente et éviter les réponses dans le désordre.
7. **Actions et formulaires** — Désactiver les boutons pendant l’appel, afficher un retour de succès ou d’erreur et rafraîchir les données ensuite. Afficher les erreurs HTTP 422 champ par champ à partir de `details`.
8. **Champs calculés** — Les champs en lecture seule `lessonCount`, `studentCount`, `rating`, `completionRate` et `percentage` ne sont jamais envoyés au backend.
9. **Rôles et authentification** — Une page n’appelle que les endpoints autorisés pour son rôle. Un 403 affiche un message clair sans déconnecter l’utilisateur. Un 401 déclenche un seul refresh ; en cas d’échec du refresh, déconnecter l’utilisateur.
10. **Dates** — Le backend renvoie des dates ISO 8601 en UTC. Les afficher dans le fuseau local de l’utilisateur et envoyer des dates ISO 8601 depuis les formulaires.
11. **Sécurité** — Ne jamais écrire de token ni de mot de passe dans les logs. Ne pas injecter avec `innerHTML` des données API non assainies. Utiliser les URLs de fichiers renvoyées par l’API.
12. **Qualité** — Après chaque étape, vérifier que `ng build` et `ng lint` passent si la commande `ng lint` existe. Éviter toute régression sur les pages déjà reliées.
13. **Hors périmètre** — Laisser simulées et ne pas relier pour l’instant les pages Admin Logs, Admin Backups, Admin Settings (plateforme) et Admin Reports.
14. **Compte rendu obligatoire** — À la fin de chaque étape, fournir :
    - les fichiers modifiés ;
    - un tableau page → endpoints utilisés ;
    - la liste des `// TODO(api)` et des écarts frontend/API ;
    - les scénarios à tester manuellement avec les comptes du seed ci-dessus.
15. **Backend intouchable** — Ne jamais modifier le backend pendant l’intégration. Si un bug ou un écart bloque une page, ne le contourne pas : décris-le (endpoint, requête, réponse attendue vs reçue) et propose le correctif backend séparément, que je validerai.
16. **Gardes et tests** — Ne jamais supprimer ni assouplir un garde, une validation ou un test pour faire passer une page.
