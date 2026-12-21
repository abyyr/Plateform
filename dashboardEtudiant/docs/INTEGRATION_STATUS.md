# État de l'intégration Angular

Audit final de l'intégration REST. Les états décrivent l'usage constaté dans l'interface : **relié** = données/actions chargées via REST, **partiel** = REST utilisé mais champs ou actions restent indisponibles, **simulé** = données statiques ou mocks conservés intentionnellement. Aucun endpoint manquant n'est remplacé par une valeur métier calculée dans le navigateur.

## Pages et endpoints

| Page | Endpoints constatés | État | Remarques |
|---|---|---|---|
| Landing | — | partiel | Illustration du tableau de bord avec données de démonstration statiques; ce n'est pas un espace authentifié. |
| Authentification | `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/me` | relié | Refresh partagé, rejoué une fois; échec du refresh déconnecte. |
| Admin > Dashboard | `/dashboard/admin`, `/analytics/admin/revenue`, `/analytics/admin/users` | partiel | KPI et analytics liés. Recherche globale non supportée; logs récents et alertes critiques restent masqués. |
| Admin > Users | `/users`, `GET/PATCH /users/{id}`, `PATCH /users/{id}/status`, `/users/{id}/activate`, `/users/{id}/deactivate`, `/users/{id}/reminder` | relié | Export des pages filtrées côté client; aucun `/exports/users` dans le backend. Conflits 409 affichés. |
| Admin > Courses | `/courses`, `/courses/{id}` | partiel | Le compteur d'inscriptions et les revenus par cours ne sont pas tous exposés par les agrégats consommés. |
| Admin > Enrollments | `/enrollments`, `/enrollments/{id}` | partiel | Le total « ce mois » nécessite un filtre de dates non exposé/consommé. |
| Admin > Live | `/sessions`, `/live-sessions`, `/live-sessions/{id}/start`, `/join`, `/leave`, `/end`, `/participants` | partiel | Les fonctions dépendantes du service live restent soumises aux capacités du backend et de LiveKit. |
| Admin > Exams | `/quizzes`, `/quizzes/{id}/stats`, `/quiz-attempts`, `/submissions/{id}/correct` | partiel | Statistiques disponibles par quiz; agrégats globaux (réussite, certificats, durée moyenne) absents. |
| Admin > Badges | `/badges`, `/badges/{id}`, `/badges/{id}/award` | partiel | Agrégats « badges distribués »/téléchargements et partage public manquants; image téléversée indisponible. |
| Admin > Moderation | `/reviews`, `/reviews/{id}/approve`, `/reviews/{id}/reject`, `/reviews/{id}/ignore-report`, `DELETE /reviews/{id}`, `/reviews/{id}/reply` | relié | Les actions de modération passent par REST. |
| Admin > Reports | aucun endpoint opérationnel utilisé | simulé | Page hors périmètre, données et actions de démonstration. |
| Admin > Revenue | `/payments`, `/payments/{id}/confirm`, `/payments/{id}/refund`, `/analytics/admin/revenue` | partiel | Le filtre de dates de l'écran n'est pas appliqué partout; `/exports/payments` absent. |
| Admin > Logs | aucun endpoint opérationnel utilisé | simulé | Page hors périmètre; contenu de démonstration. |
| Admin > Backups | aucun endpoint opérationnel utilisé | simulé | Page hors périmètre; les branches mock de `BackupsApi` restent présentes. |
| Admin > Settings | aucun endpoint opérationnel utilisé | simulé | Réglages plateforme hors périmètre; `/settings` n'est pas exposé par le backend. |
| Student > Overview | `/dashboard/student`, sessions à venir | relié | KPI et données du tableau de bord viennent de l'API. |
| Student > Progress | `/dashboard/student` | relié | Affichage des métriques API; pas de calcul de moyenne, niveau, XP ou streak côté client. |
| Student > My Courses | `/courses`, `/enrollments`, `/chapters/{id}/lessons`, `/lessons/{id}/complete` | partiel | Le nom du formateur et le listing des leçons de chapitre manquent; le paiement en ligne n'existe pas. |
| Student > Schedule | `/sessions` | relié | Fenêtre demandée à l'API; dates locales et actions selon le statut. |
| Student > Quiz | `/quizzes`, `/quiz-attempts`, soumission/correction | partiel | Les moyennes globales et XP ne sont pas fournis par l'API. Les minuteries de saisie sont des debounces, pas des réponses mock. |
| Student > Badges | `/students/me/badges`, `/dashboard/student` | partiel | XP/niveau disponibles via le dashboard; classement et page publique de badge absents. |
| Student > Forum | `/conversations`, `/conversations/{id}/messages`, `/forum/channels`, `/forum/channels/{channelId}/messages`, `/forum/threads`, `/forum/messages/{id}`, `/messages/{id}/read`, `/notifications` | partiel | Les messages et notifications sont REST/Socket.IO; noms/recherche des destinataires privés et recherche de canaux restent incomplets. |
| Student > Live | `/sessions`, `/live-sessions/{id}`, `/live-sessions/{id}/join`, `/live-sessions/{id}/leave`, API LiveKit | relié | L'autorisation d'accès à une session reste contrôlée par le serveur. |
| Student > Profile | `/users/{id}` | partiel | Le GET ne renvoie pas tous les champs affichés (bio, localisation, skills); avatar non téléversable; historique incomplet. |
| Student > Settings | préférences locales; tentative de souscription via `/subscriptions` | partiel | `/settings/preferences/me` est absent; tarifs et paiement absents. |
| Trainer > Overview | `/dashboard/trainer`, analytics, sessions à venir | partiel | Données reliées; recherche globale sans endpoint. |
| Trainer > My Courses | `/courses`, `/courses/{courseId}/students`, `/analytics/trainer/students` | partiel | Comptages/note disponibles dans les DTO de cours; revenus par cours et devoirs en attente restent à confirmer/indisponibles. |
| Trainer > Create Course | `/courses`, `/courses/{id}` | partiel | URL de couverture possible, upload fichier absent; quiz/devoirs ne sont pas intégrés à ce formulaire. |
| Trainer > Students | `/courses/{courseId}/students`, `/trainer/students/{id}`, `/users/contact-all` | relié | Filtres et segments de difficulté sont fournis par l'API. |
| Trainer > Schedule | `/sessions`, `/sessions/{id}`, `/sessions/{id}/start`, `/sessions/{id}/remind` | relié | Conflits 409 et validation temporelle traités côté formulaire. |
| Trainer > Quiz | `/quizzes`, `/quizzes/{id}/stats`, `/quiz-attempts`, correction des soumissions | partiel | Les moyennes et taux globaux restent absents; statistiques par quiz disponibles. |
| Trainer > Statistics | `/analytics/trainer/revenue`, `/analytics/trainer/students` | relié | Période envoyée à l'API. |
| Trainer > Analyses des séances | `GET /analytics/trainer/emotion-reports`, `GET /emotion-reports/{id}/download` | relié | Agrégats serveur limités au formateur authentifié; filtres de dates/cours, recommandations historisées dans les nouveaux rapports. Les rapports antérieurs au changement n'ont pas d'historique de recommandations. |
| Trainer > Forum | `/conversations`, `/forum/channels`, `/forum/threads`, messages et notifications REST/Socket.IO | relié | L'épinglage est limité par l'autorisation côté serveur. |
| Trainer > Live | `/sessions`, `/live-sessions/{id}`, `/live-sessions/{id}/start`, `/live-sessions/{id}/end`, API LiveKit | partiel | L'enregistrement automatique attend la configuration Egress/webhook backend. |
| Trainer > Profile | `/users/{id}` | partiel | Plusieurs propriétés de profil ne sont pas retournées/acceptées; avatar non téléversable; activité récente absente. |
| Salle `/live/:id` | `/live-sessions/{id}`, `/live-sessions/{id}/join`, `/live-sessions/{id}/leave`, `/live-sessions/{id}/end`, `/live-sessions/{id}/participants`, `/live-sessions/{id}/emotion-analysis`, `/live-sessions/{id}/emotion-reports`, LiveKit | partiel | Timers observés pour reconnexion, attente de traitement et libération d'URL; ils ne simulent pas une réponse API. |

## Données simulées restantes

### Pages hors périmètre, volontairement simulées

- **Admin > Logs** : entrées de logs et actions de démonstration dans `LogsComponent`.
- **Admin > Backups** : historique et action de sauvegarde factices dans `BackupsComponent`.
- **Admin > Settings plateforme** : formulaire non connecté; le backend n'expose pas `/settings`.
- **Admin > Reports** : rapports statiques et génération de démonstration; aucune route correspondante dans l'API active.

Les services `LogsApi`, `BackupsApi`, `ReportsApi` et `SettingsApi` conservent aussi des branches `environment.useMock`. Les environnements de développement **et** de production définissent actuellement `useMock: true`; ne pas désactiver globalement ce drapeau sans retirer/adapter les appels legacy, au risque de remplacer ces pages par des erreurs d'endpoints inexistants.

### Simulations/partiels hors de ces pages

- `Student > Profile` et `Trainer > Profile` ont des listes de skills codées en dur; l'API utilisateur ne retourne pas les champs de profil nécessaires. Le TODO est valide jusqu'à évolution du DTO.
- `Landing` montre une maquette marketing avec un profil/cours fictifs; elle est illustrative, pas une vue de données connectée.
- `Student > Settings` conserve les préférences localement car `/settings/preferences/me` n'existe pas. Les fonctions de souscription n'ont ni tarifs ni paiement API.
- `ExamsApi` et `RevenueApi` contiennent encore des réponses `useMock`, mais aucun composant ne les injecte actuellement : les écrans utilisent les clients Quizzes/Payments/Analytics. Ces branches sont legacy et peuvent être supprimées lors d'un nettoyage dédié.
- Les constantes de lettres de réponses, étapes de formulaire et couleurs de badges sont des constantes d'interface, pas des données métier simulées.
- Les `setTimeout` repérés concernent des debounces, feedback UI, reconnexion, analyse live, attente du rapport ou libération d'URL. Aucun `setTimeout` n'est utilisé pour produire un faux résultat d'appel HTTP.

## TODO(api) restants

| Page/fichier | Besoin non couvert | Endpoint/correction proposée |
|---|---|---|
| Admin > Badges | Agrégats badges distribués/téléchargements | Créer un endpoint analytics si ces KPI sont requis. |
| Admin > Badges; Student/Trainer Profile; composant AvatarPicker | Upload badge/avatar/couverture | Aucun `POST /uploads`; définir un endpoint d'upload sécurisé, puis remplacer les prévisualisations locales. |
| Admin > Courses; Trainer > My Courses | Inscriptions et revenus par cours | Étendre les DTO/analytics cours; vérifier le mapping de `studentCount` et `rating` déjà disponibles avant d'ajouter un endpoint. |
| Admin Dashboard; Trainer Overview | Recherche globale | Endpoint de recherche transversal absent; masquer le contrôle ou concevoir une route de recherche. |
| Admin Dashboard | Logs récents et alertes critiques | Endpoints logs/alertes absents; blocs conservés masqués. |
| Admin > Enrollments | Total mensuel | Ajouter/consommer un filtre `dateFrom`/`dateTo` sur `GET /enrollments`. |
| Admin > Exams; Trainer > Quiz | Moyennes/taux/réussite globaux | Endpoint analytics global absent; les stats par quiz existent. |
| Admin > Revenue | Filtre dates et export | Appliquer `dateFrom`/`dateTo` à `GET /payments`; créer `/exports/payments` si export requis. |
| Admin > Users | Export dédié | `/exports/users` absent; l'interface exporte les pages de `/users` avec les filtres courants. |
| Student > Badges | Classement et partage public de badge | Endpoints classement/page publique absents. |
| Student > Forum | Noms et recherche de destinataires privés | Ajouter noms dans `GET /conversations` ou un endpoint de recherche utilisateurs; le client ne doit pas inférer les noms. |
| Student > My Courses | Nom du formateur | Ajouter les champs publics du formateur au DTO de cours ou fournir un endpoint de profil autorisé. |
| Student > My Courses | Leçons associées aux chapitres | `GET /chapters/{id}/lessons` absent; sans liste d'IDs, `POST /lessons/{id}/complete` ne peut pas être appelé. |
| Student > My Courses; Student > Settings | Paiement en ligne et tarifs | API de paiement/tarification absente; souscriptions seules ne remplacent pas un paiement. |
| Student > Profile | Rank/classement, upload, historique, bio/location/skills | Endpoints/DTO manquants : upload avatar, données d'historique, champs utilisateur. `PATCH /users/{id}` accepte certains champs sans les retourner via GET. |
| Student > Quiz | Séance à venir, moyennes et XP | Sessions existent pour les séances; agrégats globaux/gamification manquants. Vérifier si l'indicateur de séance doit être remappé à `GET /sessions`. |
| Student > Settings; `PreferencesService` | Persistance des préférences | `/settings/preferences/me` absent; conserver localement jusqu'à endpoint utilisateur. |
| Trainer > Create Course | Upload couverture; quiz/devoirs | Upload absent; quiz/devoirs demandent le raccordement aux endpoints quiz/submission dans un parcours distinct. |
| Trainer > Live | Enregistrement automatique | Egress LiveKit/webhook de stockage non configuré côté backend. |
| Trainer > My Courses | Devoirs en attente / revenu par cours | Agrégat devoirs et revenu par cours absent ou non consommé; les étudiants et note sont déjà présents dans les API de cours/analytics. |
| Trainer > Profile | Titre, badges, note/revenus, upload, activité et liens sociaux | DTO/analytics/upload manquants; `title` et certains liens ne sont pas acceptés par l'API utilisateur. |
| `ForumApi` | Recherche de canaux | `ChannelQuerySchema` n'accepte pas `search`; ajouter le filtre au backend puis le passer depuis le client. |
| `AvatarPicker` | Envoi du fichier choisi | Pas de `POST /uploads`; le composant ne fait actuellement qu'émettre/prévisualiser le fichier. |

Les mentions « étapes suivantes » qui sont désormais couvertes par les endpoints Analytics/Courses doivent être retirées au prochain nettoyage de commentaires après confirmation du mapping; elles ne justifient pas de recalcul local.

## Rôles et autorisations

- Toutes les routes `/admin/**`, `/trainer/**` et `/student/**` sont sous `authGuard` puis `roleGuard` avec respectivement `admin`, `trainer` et `student` dans `app.routes.ts`.
- `/live/:id` exige une session authentifiée; l'autorisation d'accès à la session est revalidée par le backend.
- La matrice décrite dans `docs/API-ET-FONCTIONNALITES.md` section 8 concorde pour ces préfixes; le fichier demandé `docs/API_REST.md` est absent du dépôt. Les gardes client ne remplacent pas l'autorisation backend.
- Vérification statique des routes uniquement; aucun test navigateur avec trois rôles n'a été exécuté dans cet audit.

## Gestion des erreurs

| Cas | Vérification de code | Pages représentatives |
|---|---|---|
| 401 | Interceptor fait un refresh unique, rejoue la requête une fois, puis déconnecte si refresh échoue. | Authentification, Users, Schedule |
| 403 | Message d'erreur conservé; `ensureSession()` ne détruit plus la session sur 403. | Admin Users, pages protégées |
| 404 | Erreur API normalisée et affichable; absence de ressource doit rester un état distinct. | Users, My Courses, Moderation |
| 409 | Conflit affiché explicitement dans les formulaires/actions. | Admin Users (email/auto-désactivation), Schedule (conflit d'horaire), Student Quiz |
| 422 | Détails de validation mappés aux champs lorsque le formulaire expose les erreurs de l'API. | Admin Users, Schedule, formulaires Reviews |
| 500 | Erreur API normalisée, message visible et action de réessai sur les écrans de liste concernés. | Users, My Courses, Schedule, Moderation, Quiz |
| Réseau coupé | Statut 0 traduit en message réseau; écrans représentatifs offrent Réessayer. | Users, My Courses, Schedule, Moderation, Quiz |

Ces chemins ont été revus statiquement; les statuts n'ont pas été injectés en runtime contre un serveur de test. Vérifier manuellement 401/403/404/409/422/500 et coupure réseau avant mise en production.

## Sécurité, appels et performance

- Aucun `HttpClient` hors de `data-access/` et du client HTTP central (`core/http/ApiClient`) n'a été relevé.
- Aucun token n'est journalisé. Les deux logs live exposant identité/message ont été retirés; aucun `console.*` restant n'a été trouvé dans le frontend audité.
- Aucun `any` n'a été introduit par cet audit. Une occurrence existante `visible(l: any)` subsiste dans Admin Logs, page simulée hors périmètre.
- Les appels de liste intégrés utilisent la pagination API; le forum utilise des curseurs. Les appels HTTP d'actions sont finis; les flux long-vivants utilisent le nettoyage de cycle de vie. Pas de test de fuite mémoire automatisé ni de profil de requêtes navigateur dans cet audit.
- Les dashboards chargent leurs données dans les services de mapping; le changement de période doit rester un seul déclenchement de chargement, sans calcul métier côté client.

## Validation

- `npm run build -- --configuration production` : **réussi**. Avertissements de budgets CSS sur plusieurs composants, notamment live, Admin Users, Student Quiz et Trainer Students.
- `npm run lint` : **échec, 169 erreurs, 0 avertissement**; principalement accessibilité des templates (clic sans clavier/élément non focusable). Une erreur `no-explicit-any` préexistante est dans Admin Logs. La configuration Angular ESLint a été ajoutée pour rendre la commande disponible; corriger progressivement les erreurs, sans désactiver globalement les règles.
- `npm test -- --watch=false` : échec antérieur connu de l'assertion de titre obsolète dans `src/app/app.spec.ts`; ce test n'a pas été modifié dans l'audit.
- `git diff --check` sur les fichiers modifiés : réussi; seuls des avertissements de conversion LF/CRLF Windows sont rapportés.
