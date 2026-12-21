# API REST et fonctionnalités — DesignLMS

Document produit à partir du code Angular actuellement présent dans `src/app/areas`, `layouts`, `shared`, `core` et `data-access`. Il ne décrit pas de fonctionnalité absente du code.

## 1. État actuel du frontend

- Les trois rôles sont définis : `admin`, `trainer`, `student`.
- Les routes sont protégées par `authGuard` et `roleGuard`.
- L’authentification est simulée dans `AuthService` : trois utilisateurs en dur et stockage local du rôle/token.
- L’application fournit `HttpClient`, avec intercepteur Bearer et intercepteur de déconnexion sur HTTP 401.
- Tous les services de `data-access/` sont actuellement vides.
- Toutes les données métier sont actuellement simulées dans les composants avec des tableaux, objets et `signal()`.
- Aucun fichier `src/environments/environment.ts` n’existe actuellement.
- Décisions retenues : access token 15 minutes, refresh token rotatif 7 jours, WebSocket pour le temps réel, uploads image ≤ 5 Mo et PDF ≤ 20 Mo.
- Décisions retenues : niveau = seuil `100 × niveau²`, certificat à complétion 100 % avec score moyen ≥ 70 %, logs conservés 90 jours, sauvegardes conservées 30 jours.

## 2. Audit par page

| Espace | Page | Données affichées | Actions possibles | API nécessaire |
|---|---|---|---|---|
| Student | Overview | Date, recherche, 4 KPI, cours en cours, progression, enseignant, leçons, activité récente, objectif XP, calendrier mensuel | Recherche des cours, sélection d’un jour, navigation vers cours/profil | Dashboard étudiant, cours inscrit, activité récente, calendrier/planning, objectif XP |
| Student | My courses | Onglets Tous/En cours/Terminés, cours, catégorie, enseignant, progression, nombre de leçons, statut | Filtre onglet, recherche, bascule grille/liste, ouverture des chapitres | Liste des inscriptions/cours, détail cours, progression, chapitres |
| Student | Schedule | Mois, jours, événements de cours/examen, vue Jour/Semaine/Mois, sessions à venir | Changer de vue, sélectionner un événement, ouvrir une modale | Sessions/planning étudiant |
| Student | Progress | Niveau, XP, pourcentage niveau, streak, statistiques, bar chart hebdo, cours/progression, heatmap | Changer période, consulter streak/heatmap | Progression globale, XP, activité, progression cours |
| Student | Quiz | Onglets, statistiques, examens à venir, cartes quiz, questions, options, feedback, résultat, temps | Démarrer, répondre, précédent/suivant, terminer, recommencer, fermer | Quiz, questions, tentatives, soumission, résultat |
| Student | Badges | Hero rang, statistiques, badges obtenus/verrouillés, XP, dates, certificats | Filtrer badges/certificats, ouvrir modale, partager | Badges étudiants, certificats, attribution |
| Student | Forum | Canaux, DMs, recherche, messages, fils, filtres, horodatage | Onglet forum/DM, sélection canal, filtre, envoi message | Threads, canaux, messages, pièces jointes, réactions |
| Student | Profile | Avatar, nom, rôle, date d’inscription, rang, XP, statistiques, contact, bio, compétences, historique cours, badges, certificats, activité | Modifier/sauvegarder le profil, télécharger certificat | Profil étudiant, compétences, historique, statistiques |
| Student | Settings | Notifications, apparence, thème, couleur, sécurité, mot de passe, abonnement | Sauvegarde, changement section, toggles, sélection thème/couleur | Préférences utilisateur, mot de passe, abonnement |
| Admin | Dashboard | Alertes critiques, KPI, revenus mensuels, répartition, top cours, logs récents, validations, derniers inscrits | Export, graphique, période, modale validation, filtres logs, navigation cours/logs | Dashboard admin, KPI, revenus, logs, validations |
| Admin | Users | Total utilisateurs/rôles, utilisateur, email, rôle, cours, inscription, activité, statut | Recherche, filtre rôle/statut, sélection globale, création, visualisation, modification, désactivation, relance, export, pagination | Utilisateurs CRUD, statuts, export, pagination |
| Admin | Courses | 47 cours, publiés/brouillons/validation, formateur, catégorie, inscrits, revenus, note, statut | Filtre statut/catégorie/formateur, création, aperçu, modification, validation, rejet, dépublication, suppression | Cours CRUD, publication, validation, catégories |
| Admin | Enrollments | Étudiant, cours, type, montant, date, statut : attente/validée/hors ligne | Filtre, inscription manuelle, validation, confirmation paiement, refus, export | Inscriptions, paiements, validation |
| Admin | Exams | Quiz/examens/devoirs, cours, type, tentatives, score moyen, réussite | Filtre type, création, statistiques, modification, suppression, export | Quiz/examens CRUD, questions, tentatives |
| Admin | Badges | Certificats émis, badges distribués, taux téléchargement, types de badges, dernière émission | Personnalisation certificat, QR code, nouveau badge, PDF, renvoi email | Badges, attributions, certificat/configuration |
| Admin | Moderation | Avis, auteur, note, date, cours, texte, statut : attente/approuvé/rejeté/signalé | Filtres, approbation, rejet, suppression, réponse, ignorer signalement | Avis/modération CRUD |
| Admin | Reports | Types de rapports, génération, exports, rapports programmés | Générer PDF/CSV, programmation, activer/désactiver | Rapports/génération/export, planifications |
| Admin | Revenue | Revenus mois/cumul, ventes, panier moyen, évolution, répartition cours, transactions | Période, filtre type, export comptable, détail transaction | Revenus, transactions, remboursements, exports |
| Admin | Logs | Niveau, horodatage, source, message, IP/user, erreurs/warnings/info | Filtre niveau/source, analyse, blocage IP, téléchargement | Logs système, incidents, actions de résolution |
| Admin | Backups | Date, type, taille, durée, statut, rétention, destination, notifications | Sauvegarde manuelle, restaurer, téléchargement, config, toggles | Backups CRUD, planification, restauration |
| Admin | Settings | Sections général, emails, langues, paiements, sécurité, mises à jour ; SMTP, HTTPS, 2FA, JWT | Sauvegarde, réinitialisation, test email, édition templates, toggles | Configuration plateforme, SMTP, sécurité, maintenance |
| Trainer | Overview | 128 étudiants, 4 cours, revenus, note, devoirs, live, notifications, cours actifs | Nouveau cours, lancer live, gérer cours, préparer live, navigation | Dashboard formateur, cours, live, notifications, revenus |
| Trainer | My courses | Cours, catégorie, statut, étudiants, note, revenus, complétion | Filtre recherche/statut, modification, stats, aperçu, création | Cours du formateur, recherche, filtre, métriques |
| Trainer | Create course | Étapes, titre, catégorie, langue, niveau, description, couverture, chapitres, type contenu, prix | Wizard, formulaire réactif, niveau/type, ajout chapitre, upload, sauvegarde, publication | Cours, chapitres, médias, prix, workflow validation |
| Trainer | Students | KPIs, étudiant, cours, progression, score, activité, statut | Recherche, filtre statut/cours/tri, contacter tous, sélection détail, messagerie | Étudiants formateur, inscriptions, progression, stats |
| Trainer | Schedule | 5 lives, examens, office hours, séminaires, calendrier, sessions | Vue, navigation mois, modale session, planifier, lancer/rappel, détailler | Sessions, calendrier, participants, notifications |
| Trainer | Quiz | Quiz/examens/devoirs, tentatives, moyenne, corrections, noms, rendu | Filtre type, créer, voir résultats, correction, saisie note, templates | Quiz, devoirs, soumissions, corrections |
| Trainer | Statistics | Revenus, nouveaux inscrits, note, complétion, temps, bar chart, donut, heatmap | Période, export | Dashboard analytics formateur |
| Trainer | Forum | Canaux cours, privés, recherche, messages, date, fils épinglés | Forum/DM, sélection canal, recherche, envoi, fil | Conversations, canaux, messages, fils |
| Trainer | Profile | Avatar, nom, titre, statut, revenus, note, étudiants, contact, langues, localisation, portfolio, réseaux, bio, compétences | Modifier/sauvegarder, supprimer compétence, activités | Profil formateur, compétences, réseaux sociaux |

## 3. Fonctionnalités par espace

### Student

- Consulter un tableau de bord personnalisé.
- Rechercher et poursuivre les cours inscrits.
- Consulter le calendrier et les sessions.
- Suivre XP, niveau, streak, heatmap et progression.
- Passer des quiz, recevoir feedback et résultat.
- Consulter badges et certificats.
- Participer au forum et aux messages privés.
- Modifier profil, notifications, apparence, sécurité et abonnement.

### Trainer

- Consulter les indicateurs pédagogiques.
- Gérer ses cours, brouillons et cours publiés.
- Créer un cours en étapes avec chapitres, médias, niveau, langue et prix.
- Suivre ses étudiants, progression, scores et difficultés.
- Planifier/live des sessions.
- Gérer quiz, examens, devoirs et corrections.
- Consulter revenus, inscriptions et activité.
- Communiquer via forum et messages privés.
- Modifier son profil professionnel.

### Admin

- Superviser utilisateurs, cours, inscriptions, examens, avis, revenus et logs.
- Valider/refuser/dépublier des cours.
- Valider inscriptions et paiements hors ligne.
- Gérer utilisateurs, statuts et relances.
- Modérer les avis.
- Gérer badges/certificats.
- Générer/exporter des rapports.
- Consulter transactions et remboursements.
- Gérer sauvegardes/restaurations.
- Configurer plateforme, SMTP, sécurité, langues, devises et mises à jour.

## 4. Fonctionnalités transversales

- Authentification par email/mot de passe ou ajout futur OAuth.
- JWT Bearer avec refresh à définir.
- Autorisation par rôle et propriété.
- Gestion des utilisateurs actifs/inactifs/suspendus.
- Notifications utilisateur et temps réel (forum, live, modération, corrections).
- Upload média : image de cours, fichiers devoir, logo certificat.
- Export PDF/CSV.
- Journal d’audit pour actions sensibles.
- Pagination standard, recherche, tri et filtres sur toutes les listes.
- Historique de progression et métriques.
- Modération de contenu.

## 5. Modèles de données

Convention : `*` obligatoire, `?` optionnel.

### User

- `id` string *
- `name` string *
- `firstName` string *
- `lastName` string *
- `email` string *
- `phone` string ?
- `avatarUrl` string ?
- `role` `admin | trainer | student` *
- `status` `active | inactive | suspended | pending` *
- `createdAt` string *
- `lastActivityAt` string ?
- Relations : `trainerProfile?`, `studentProfile?`

### StudentProfile

- `userId` string *
- `initials` string *
- `bio` string ?
- `location` string ?
- `joinedAt` string *
- `level` number *
- `xp` number *
- `xpCurrent` number *
- `xpNext` number *
- `streakDays` number *
- `skills` string[] *
- Relations : `enrollments`, `quizAttempts`, `badges`, `certificates`

### TrainerProfile

- `userId` string *
- `title` string *
- `bio` string *
- `phone` string ?
- `location` string ?
- `languages` string[] *
- `portfolioUrl` string ?
- `linkedin` string ?
- `behance` string ?
- `dribbble` string ?
- `expertise` string[] *
- `rating` number *
- Relations : `courses`, `sessions`, `students`

### Course

- `id` string *
- `title` string *
- `shortDescription` string ?
- `description` string ?
- `category` string *
- `language` string *
- `level` `beginner | intermediate | advanced | all` *
- `status` `draft | pending | published | unpublished | rejected` *
- `price` number *
- `coverImageUrl` string ?
- `trainerId` string *
- `lessonCount` number * — champ calculé, lecture seule
- `studentCount` number * — champ calculé, lecture seule
- `rating` number ? — champ calculé, lecture seule
- `completionRate` number ? — champ calculé, lecture seule
- `createdAt` string *
- `updatedAt` string *
- Relations : `chapters`, `quizzes`, `sessions`, `enrollments`, `reviews`

### Category

- `id` string *
- `name` string *
- `slug` string *
- `description` string ?
- `sortOrder` number *
- `active` boolean *

### Lesson

- `id` string *
- `chapterId` string *
- `courseId` string *
- `title` string *
- `sortOrder` number *
- `contentType` `video | pdf | quiz | project` *
- `resourceUrl` string ?
- `durationMinutes` number ?
- `isFreePreview` boolean *

### LessonProgress

- `id` string *
- `studentId` string *
- `lessonId` string *
- `courseId` string *
- `status` `not_started | in_progress | completed` *
- `completedAt` string ?
- `timeSpentMinutes` number *

### Chapter

- `id` string *
- `courseId` string *
- `title` string *
- `sortOrder` number *
- `contentType` `video | pdf | quiz | project` *
- `durationMinutes` number ?
- `resourceUrl` string ?
- Relations : `course`

### Enrollment

- `id` string *
- `studentId` string *
- `courseId` string *
- `status` `pending | active | validated | refused | cancelled | completed` *
- `type` `online | offline | manual` *
- `amount` number *
- `currency` string *
- `requestedAt` string *
- `validatedAt` string ?
- Relations : `student`, `course`, `payment?`, `progress`

### Progress

- `id` string *
- `studentId` string *
- `courseId` string *
- `completedLessons` number *
- `totalLessons` number *
- `percentage` number * — champ calculé, lecture seule
- `lastActivityAt` string ?
- `timeSpentMinutes` number *

### Payment / Transaction

- `id` string *
- `enrollmentId` string *
- `studentId` string *
- `courseId` string *
- `amount` number *
- `currency` string *
- `type` `online | offline | refund` *
- `status` `pending | succeeded | failed | refunded | processed` *
- `createdAt` string *
- Relations : `student`, `course`, `enrollment`

### Quiz

- `id` string *
- `courseId` string *
- `title` string *
- `type` `qcm | exam | assignment | quiz` *
- `durationMinutes` number *
- `questionCount` number *
- `attemptLimit` number ?
- `status` `draft | published | archived` *
- Relations : `course`, `questions`, `attempts`

### Question

- `id` string *
- `quizId` string *
- `text` string *
- `type` `single_choice | multiple_choice | true_false | free_text` *
- `options` string[] ?
- `correctOptionIndex` number ?
- `correctAnswer` string ?
- `explanation` string ?

### QuizAttempt / Submission

- `id` string *
- `quizId` string *
- `studentId` string *
- `answers` Array<{questionId:string; answer:string | number}> *
- `score` number *
- `percentage` number *
- `status` `in_progress | submitted | corrected` *
- `startedAt` string *
- `submittedAt` string ?
- `correctedAt` string ?
- `feedback` string ?

### Badge

- `id` string *
- `name` string *
- `description` string *
- `icon` string *
- `xpReward` number *
- `rule` string *
- `isLocked` boolean *

### StudentBadge

- `id` string *
- `studentId` string *
- `badgeId` string *
- `awardedAt` string *

### Certificate

- `id` string *
- `studentId` string *
- `courseId` string *
- `score` number *
- `issuedAt` string *
- `downloadCount` number *
- `pdfUrl` string ?
- `verificationCode` string *

### Conversation

- `id` string *
- `participantIds` string[] * (projection API; stockes dans `ConversationParticipant`)
- `type` `direct | course` *
- `courseId` string ?
- `title` string ?
- `lastMessageAt` string ?
- `createdAt` string *

### DirectMessage

- `id` string *
- `conversationId` string *
- `senderId` string *
- `content` string *
- `attachmentUrls` string[] *
- Les fichiers sont lies par la table `Attachment`, pas stockes comme tableau JSON.
- `readAt` string ?
- `createdAt` string *

### Refund

- `id` string *
- `paymentId` string *
- `amount` number *
- `currency` string *
- `reason` string *
- `status` `pending | processed | rejected` *
- `requestedBy` string *
- `processedAt` string ?

### Review

- `id` string *
- `courseId` string *
- `studentId` string *
- `rating` number *
- `comment` string *
- `status` `pending | approved | rejected | reported` *
- `createdAt` string *

### ForumChannel / Conversation

- `id` string *
- `name` string *
- `type` `course | private` *
- `courseId` string ?
- `participantIds` string[] * (projection API; stockes dans `ForumChannelParticipant`)
- `lastMessageAt` string ?

### ForumThread

- `id` string *
- `channelId` string *
- `authorId` string *
- `title` string *
- `content` string *
- `pinned` boolean *
- `createdAt` string *

### ForumMessage

- `id` string *
- `channelId` string *
- `threadId` string ?
- `authorId` string *
- `content` string *
- `attachmentUrls` string[] *
- Les fichiers sont lies par la table `Attachment`, pas stockes comme tableau JSON.
- `createdAt` string *

### Session

- `id` string *
- `courseId` string *
- `trainerId` string *
- `title` string *
- `type` `live | exam | office_hours | seminar` *
- `startsAt` string *
- `endsAt` string *
- `roomOrUrl` string *
- `participantIds` string[] *
- `status` `scheduled | live | completed | cancelled` *
- Les participants sont stockes dans une table de jointure et initialises depuis les inscriptions actives/validees/terminees du cours ; le trainer peut fournir `participantIds` pour limiter la liste.
- Les dates entrantes doivent inclure un fuseau (`Z` ou un offset ISO 8601), sont normalisees en UTC et renvoyees en ISO 8601.
- Transitions : `scheduled -> live` via `/start`, `scheduled -> cancelled`, puis `live -> completed | cancelled` via PATCH. Les autres transitions renvoient 409.
- `start` et `remind` enregistrent une notification pour chaque participant ciblee et la diffusent en temps reel via `notification:new` ; `start` diffuse egalement `session:started`.

### Notification

- `id` string *
- `userId` string *
- `title` string *
- `message` string *
- `type` `course | quiz | forum | payment | system` *
- `read` boolean *
- `createdAt` string *

### UserPreferences

- `userId` string *
- `emailNotifications` boolean *
- `courseReminders` boolean *
- `forumNotifications` boolean *
- `theme` `light | dark | system` *
- `accentColor` string *
- `language` string *

### Subscription

- `id` string *
- `userId` string *
- `plan` `free | pro | premium` *
- `status` `active | cancelled | expired | pending` *
- `currency` string *
- `price` number *
- `startedAt` string *
- `renewAt` string ?
- `cancelledAt` string ?

### SystemLog

- `id` string *
- `timestamp` string *
- `level` `error | warn | info` *
- `source` string *
- `message` string *
- `ip` string ?
- `userId` string ?

### AuditEvent

- `id` string *
- `actorId` string *
- `action` string *
- `resourceType` string *
- `resourceId` string *
- `metadata` Record<string, unknown> ?
- `ip` string ?
- `createdAt` string *

### IpBlock

- `id` string *
- `ipAddress` string *
- `reason` string *
- `blockedBy` string *
- `blockedAt` string *
- `expiresAt` string ?

### Backup

- `id` string *
- `startedAt` string *
- `completedAt` string ?
- `type` `automatic | manual` *
- `sizeBytes` number ?
- `durationSeconds` number ?
- `status` `success | failed | in_progress` *
- `destination` `local | s3 | gcp` *

### Report

- `id` string *
- `type` `progress | sales | users | satisfaction` *
- `title` string *
- `format` `pdf | csv | both` *
- `scheduled` boolean *
- `scheduleCron` string ?
- `recipientIds` string[] *
- `createdAt` string *

### PlatformSettings

- `platformName` string *
- `platformUrl` string *
- `adminEmail` string *
- `timezone` string *
- `defaultLanguage` string *
- `currency` string *
- `smtpHost` string *
- `smtpPort` number *
- `smtpUser` string *
- `smtpPassword` string ? — écriture seule, jamais renvoyé par les endpoints GET
- `senderEmail` string *
- `senderName` string *
- `twoFactorRequired` boolean *
- `jwtLifetimeMinutes` number *
- `retentionDays` number *
- `backupDestination` `local | s3 | gcp` *

## 6. Pagination commune

Toutes les listes utilisent :

- Query : `page` entier >= 1, défaut 1
- Query : `pageSize` entier, défaut 20
- Query : `search` texte
- Query : `sortBy` champ autorisé
- Query : `sortDirection` `asc | desc`
- Query : filtres propres à la ressource

Format de réponse :

```ts
interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface ApiError {
  status: number;
  code: string;
  message: string;
  details?: Record<string, string[]>;
}
```

Erreurs communes : `400`, `401`, `403`, `404`, `409`, `422`, `500`.

## 7. Catalogue API REST

Toutes les URLs commencent par `/api/v1`.

| Méthode | Endpoint | Rôle | Paramètres | Réponse | Erreurs | Pages Angular |
|---|---|---|---|---|---|---|
| POST | `/auth/register` | Public | body firstName,lastName,email,password,role? | User + tokens | 400,409,422 | Login |
| POST | `/auth/forgot-password` | Public | body email | 204 | 404 | Login |
| POST | `/auth/reset-password` | Public | body token,newPassword | 204 | 400,401,422 | Login |
| POST | `/auth/login` | Public | body email,password | User + accessToken 15 min + refreshToken 7 jours | 400,401 | Login |
| POST | `/auth/logout` | Tous | - | 204 | 401 | Layout logout |
| POST | `/auth/refresh` | Tous | body refreshToken | token | 401 | Transversal |
| GET | `/auth/me` | Tous | - | User | 401 | Layout |
| PATCH | `/users/me/password` | Tous | body oldPassword,newPassword | 204 | 400,401,422 | Student settings |
| GET | `/users` | admin | pagination,search,sort,role,status | Paginated<User> | 401,403 | Admin users |
| POST | `/users` | admin | body prénom/nom/email/rôle/statut/mot de passe/temporaire/emailWelcome | User | 400,409,422 | Admin users |
| GET | `/users/{id}` | admin, propriétaire | id | User | 401,403,404 | Profiles |
| PATCH | `/users/{id}` | admin, propriétaire | Liste blanche par rôle : propriétaire peut modifier firstName,lastName,phone,avatarUrl,bio,location,skills ; admin peut aussi modifier role,status | User | 400,403,404,422 | Profiles/settings |
| PATCH | `/users/{id}/status` | admin | body status | User | 400,403,404 | Admin users |
| POST | `/users/{id}/activate` | admin | - | User | 403,404,409 | Admin users |
| POST | `/users/{id}/deactivate` | admin | - | User | 403,404,409 | Admin users |
| POST | `/users/{id}/reminder` | admin | - | 204 | 403,404 | Admin users |
| POST | `/users/contact-all` | trainer | body courseId,message | 204 | 400,403,404 | Trainer students |
| GET | `/courses` | Tous | pagination,search,sort,category,status,trainerId,level | Paginated<Course> | 401,403 | Admin/trainer/student lists |
| GET | `/courses/{id}` | Tous | id | Course | 401,403,404 | Details |
| POST | `/courses` | trainer | body title,description,category,language,level,price,coverImage | Course | 400,403,422 | Trainer create-course |
| PATCH | `/courses/{id}` | trainer propriétaire, admin | body Course | Course | 400,403,404,422 | Course edit |
| DELETE | `/courses/{id}` | trainer propriétaire, admin | id | 204 | 403,404,409 | Admin/trainer courses |
| POST | `/courses/{id}/submit` | trainer propriétaire | - | Course | 403,404,409 | Trainer create-course |
| POST | `/courses/{id}/publish` | admin | - | Course | 403,404,409 | Admin courses/dashboard |
| POST | `/courses/{id}/reject` | admin | body reason | Course | 400,403,404,409 | Admin courses |
| POST | `/courses/{id}/unpublish` | admin | body reason | Course | 403,404,409 | Admin courses |
| POST | `/courses/{id}/cover` | trainer propriétaire, admin | multipart image | Course | 400,403,413,422 | Create-course |
| GET | `/courses/{id}/chapters` | Tous autorisés | id | Chapter[] | 401,403,404 | Student my-courses/trainer course |
| POST | `/courses/{id}/chapters` | trainer propriétaire, admin | body title,sortOrder,contentType,resourceUrl,duration | Chapter | 400,403,404,422 | Create-course |
| PATCH | `/chapters/{id}` | trainer propriétaire, admin | body Chapter | Chapter | 403,404,422 | Create-course |
| DELETE | `/chapters/{id}` | trainer propriétaire, admin | id | 204 | 403,404,409 | Create-course |
| PATCH | `/courses/{id}/chapters/reorder` | trainer propriétaire, admin | body chapterIds[] dans l’ordre | Chapter[] | 400,403,404,422 | Create-course |
| POST | `/lessons/{id}/complete` | student inscrit | id, body timeSpentMinutes? | LessonProgress | 403,404,409,422 | Student my-courses |
| GET | `/enrollments` | admin/trainer/student selon scope | pagination,search,sort,status,type,courseId,studentId | Paginated<Enrollment> | 401,403 | Admin/trainer/student |
| POST | `/enrollments` | student, admin, trainer | body courseId,type? | Enrollment | 400,401,409,422 | Student course/admin manual |
| POST | `/enrollments/manual` | admin | body studentId/courseId/motif/notify | Enrollment | 400,403,404,409 | Admin enrollments |
| PATCH | `/enrollments/{id}/validate` | admin | body optional reason | Enrollment | 403,404,409,422 | Admin enrollments/dashboard |
| PATCH | `/enrollments/{id}/reject` | admin | body reason | Enrollment | 403,404,409 | Admin enrollments |
| DELETE | `/enrollments/{id}` | student propriétaire, admin | id | 204 | 403,404,409 | Student/admin |
| GET | `/progress/me` | student | - | Progress[] | 401,403 | Student overview/my-courses/progress |
| GET | `/courses/{courseId}/progress/me` | student | courseId | Progress | 401,403,404 | Student course/progress |
| GET | `/courses/{courseId}/students` | trainer propriétaire, admin | pagination,search,status,sort | Paginated<StudentProgress> | 401,403,404 | Trainer students |
| GET | `/trainer/students/{id}` | trainer propriétaire, admin | id | StudentProgressDetail | 401,403,404 | Trainer students |
| GET | `/payments` | admin | pagination,search,sort,type,status,dateFrom,dateTo | Paginated<Transaction> | 401,403 | Admin revenue |
| GET | `/payments/{id}` | admin | id | Transaction | 401,403,404 | Admin revenue |
| POST | `/payments/{id}/confirm` | admin | body proof/reference | Transaction | 400,403,404,409 | Admin enrollments/revenue |
| POST | `/payments/{id}/refund` | admin | body reason | Transaction | 403,404,409 | Admin revenue |
| POST | `/payments/offline` | admin, étudiant via preuve | body enrollmentId/proofUrl/reference | Transaction | 400,403,404,422 | Admin enrollments |
| POST | `/subscriptions` | student | body plan,currency | Subscription | 400,401,409,422 | Student settings |
| GET | `/subscriptions/me` | student | - | Subscription | 401,404 | Student settings |
| PATCH | `/subscriptions/me/{id}/cancel` | student propriétaire | id | Subscription | 401,403,404,409 | Student settings |
| GET | `/quizzes` | Tous selon scope | pagination,search,sort,type,courseId,status | Paginated<Quiz> | 401,403 | Student/trainer/admin |
| GET | `/quizzes/{id}` | enrolled student, trainer propriétaire, admin | id | Quiz + questions sans réponses pour étudiant | 401,403,404 | Quiz pages |
| POST | `/quizzes` | trainer propriétaire, admin | body Quiz + questions | Quiz | 400,403,422 | Trainer/admin quiz |
| PATCH | `/quizzes/{id}` | trainer propriétaire, admin | body Quiz | Quiz | 403,404,409,422 | Trainer/admin quiz |
| DELETE | `/quizzes/{id}` | trainer propriétaire, admin | id | 204 | 403,404,409 | Admin/trainer quiz |
| POST | `/quizzes/{id}/attempts` | student inscrit | id | QuizAttempt | 403,404,409 | Student quiz |
| PATCH | `/quiz-attempts/{id}/answer` | student propriétaire | body questionId,answer | QuizAttempt | 400,403,404,409 | Student quiz |
| POST | `/quiz-attempts/{id}/submit` | student propriétaire | body answers | QuizAttempt/result | 400,403,404,409,422 | Student quiz |
| GET | `/quiz-attempts` | admin/trainer/student selon scope | pagination,quizId,studentId,status | Paginated<QuizAttempt> | 401,403 | All quiz pages |
| GET | `/quiz-attempts/{id}` | propriétaire/trainer/admin | id | QuizAttempt | 401,403,404 | Quiz |
| POST | `/submissions/{id}/correct` | trainer propriétaire, admin | body score,feedback | Submission | 400,403,404,422 | Trainer quiz |
| GET | `/badges` | Tous | pagination,search,sort | Paginated<Badge> | 401,403 | Student/admin badges |
| POST | `/badges` | admin | body name,description,icon,xpReward,rule | Badge | 400,403,409,422 | Admin badges |
| PATCH | `/badges/{id}` | admin | body Badge | Badge | 403,404,422 | Admin badges |
| DELETE | `/badges/{id}` | admin | id | 204 | 403,404,409 | Admin badges |
| GET | `/students/me/badges` | student | - | StudentBadge[] | 401 | Student badges |
| POST | `/badges/{id}/award` | admin/trainer selon règle | body studentId | StudentBadge | 400,403,404,409 | Admin/trainer |
| GET | `/certificates` | student/admin | pagination,studentId,courseId | Paginated<Certificate> | 401,403 | Student/admin badges |
| GET | `/certificates/{id}/download` | student propriétaire, admin | id | fichier PDF | 403,404 | Student/admin badges |
| GET | `/certificates/verify/{verificationCode}` | Public | code | Certificate verification | 404 | Vérification externe |
| POST | `/certificates/{id}/resend` | admin | body email? | 204 | 403,404 | Admin badges |
| GET | `/certificate-config` | admin | - | Platform certificate config | 401,403 | Admin badges |
| PUT | `/certificate-config` | admin | body organism,subtitle,signatory,logoUrl,qrEnabled | config | 400,403,422 | Admin badges |
| GET | `/reviews` | Tous selon publication | pagination,search,sort,status,courseId | Paginated<Review> | 401,403 | Admin moderation/trainer course |
| POST | `/reviews` | student inscrit | body courseId,rating,comment | Review | 400,403,404,422 | Student course |
| PATCH | `/reviews/{id}/approve` | admin | - | Review | 403,404,409 | Admin moderation |
| PATCH | `/reviews/{id}/reject` | admin | body reason | Review | 403,404,409 | Admin moderation |
| DELETE | `/reviews/{id}` | admin | id | 204 | 403,404 | Admin moderation |
| PATCH | `/reviews/{id}/ignore-report` | admin | - | Review | 403,404,409 | Admin moderation |
| POST | `/reviews/{id}/reply` | trainer propriétaire, admin | body message | Review reply | 403,404,422 | Admin/trainer |
| GET | `/conversations` | Tous authentifiés | pagination,search,type | Paginated<Conversation> | 401,403 | Student/trainer forum |
| POST | `/conversations` | student/trainer/admin | body participantIds[],courseId?,title? | Conversation | 400,401,403,422 | Student/trainer forum |
| GET | `/conversations/{id}/messages` | participants | pagination,before,after | Paginated<DirectMessage> | 401,403,404 | Student/trainer forum |
| POST | `/conversations/{id}/messages` | participants | body content,attachmentIds? | DirectMessage | 400,401,403,413,422 | Student/trainer forum |
| GET | `/forum/channels` | Tous authentifiés | courseId,type | Channel[] | 401,403 | Student/trainer forum |
| POST | `/forum/channels` | trainer propriétaire du cours, admin | body name,type,courseId?,participantIds? | Channel | 403,404,422 | Trainer forum |
| GET | `/forum/channels/{channelId}/messages` | participants | pagination,before,after | Paginated<ForumMessage> | 401,403,404 | Student/trainer forum |
| POST | `/forum/channels/{channelId}/messages` | participants | body content,threadId?,attachmentIds? | ForumMessage | 400,401,403,413,422 | Student/trainer forum |
| GET | `/forum/threads` | Tous selon channel | pagination,channelId,search,pinned | Paginated<ForumThread> | 401,403 | Student/trainer forum |
| POST | `/forum/threads` | Tous authentifiés autorisés | body channelId,title,content,pinned? | ForumThread | 400,403,422 | Student/trainer forum |
| PATCH | `/forum/threads/{id}/pin` | trainer propriétaire/admin | id | ForumThread | 403,404,409 | Trainer/student forum |
| DELETE | `/forum/messages/{id}` | auteur, trainer channel, admin | id | 204 | 403,404 | Forum |
| POST | `/forum/messages/{id}/attachments` | auteur | multipart file | attachment | 400,403,413,422 | Forum |
| POST | `/attachments` | utilisateur authentifié | multipart file | attachment | 401,413,422 | Forum/DM |
| GET | `/attachments/{id}` | propriétaire ou participant au message | id | fichier | 401,403,404 | Forum/DM |
| POST | `/messages/{id}/read` | destinataire | id | 204 | 401,403,404 | Forum |
| GET | `/sessions` | Tous selon scope | pagination,search,sort,type,status,dateFrom,dateTo,courseId | Paginated<Session> | 401,403 | Student/trainer/admin |
| POST | `/sessions` | trainer propriétaire, admin | body title,courseId,type,startsAt,endsAt,roomOrUrl | Session | 400,403,404,422 | Trainer schedule |
| PATCH | `/sessions/{id}` | trainer propriétaire, admin | body Session | Session | 403,404,409,422 | Trainer schedule |
| DELETE | `/sessions/{id}` | trainer propriétaire, admin | id | 204 | 403,404,409 | Trainer schedule |
| POST | `/sessions/{id}/start` | trainer propriétaire | - | Session | 403,404,409 | Trainer schedule/overview |
| POST | `/sessions/{id}/remind` | trainer propriétaire/admin | body participantIds? | 204 | 403,404 | Trainer schedule |
| GET | `/notifications` | utilisateur courant | pagination,type,read | Paginated<Notification> | 401 | Layout/all pages |
| PATCH | `/notifications/{id}/read` | utilisateur courant | id | Notification | 403,404 | Layout |
| POST | `/notifications/read-all` | utilisateur courant | - | 204 | 401 | Layout |

Socket.IO authentifie le handshake avec le JWT d'accès. Les rooms utilisent `user:{id}`, `forum:{channelId}` et `conversation:{id}`; `room:join` est autorisé uniquement après vérification des participants. Le serveur diffuse `message:new`, `notification:new`, `session:started`, `review:moderated` et `submission:corrected`.
| GET | `/exports/users` | admin | query filters,format=csv|xlsx | fichier CSV/XLSX | 401,403 | Admin users |
| GET | `/exports/payments` | admin | query filters,dateFrom,dateTo,format=csv|xlsx | fichier CSV/XLSX | 401,403 | Admin revenue |
| GET | `/exports/logs` | admin | query filters,dateFrom,dateTo,level,format=csv|xlsx | fichier CSV/XLSX | 401,403 | Admin logs |
| GET | `/dashboard/student` | student | period | DTO dashboard | 401,403 | Student overview/progress |
| GET | `/dashboard/trainer` | trainer | period | DTO dashboard | 401,403 | Trainer overview/statistics |
| GET | `/dashboard/admin` | admin | period | DTO dashboard | 401,403 | Admin dashboard |
| GET | `/analytics/trainer/revenue` | trainer propriétaire, admin | period,dateFrom,dateTo | revenue series | 401,403 | Trainer statistics/revenue |
| GET | `/analytics/trainer/students` | trainer propriétaire, admin | period,courseId | distribution/heatmap | 401,403 | Trainer students/statistics |
| GET | `/analytics/admin/revenue` | admin | period,dateFrom,dateTo | revenue series | 401,403 | Admin dashboard/revenue |
| GET | `/analytics/admin/users` | admin | period | user distribution | 401,403 | Admin dashboard/users |
| GET | `/reports` | admin | pagination,type,status | Paginated<Report> | 401,403 | Admin reports |
| POST | `/reports/generate` | admin | body type,period,format | Report/file | 400,403,422 | Admin reports |
| GET | `/reports/{id}/download` | admin | id | PDF/CSV | 403,404 | Admin reports |
| POST | `/reports/schedule` | admin | body type,format,cron,recipientIds | Report | 400,403,422 | Admin reports |
| PATCH | `/reports/{id}/schedule` | admin | body enabled,cron,recipients | Report | 400,403,404,422 | Admin reports |
| GET | `/logs` | admin | pagination,level,source,dateFrom,dateTo,search | Paginated<SystemLog> | 401,403 | Admin logs/dashboard |
| POST | `/logs/{id}/analyze` | admin | id | incident/result | 403,404 | Admin logs |
| POST | `/logs/block-ip` | admin | body ip,reason,duration | 204 | 400,403,404 | Admin logs |
| POST | `/backups` | admin | body type,destination | Backup | 400,403,409 | Admin backups |
| GET | `/backups` | admin | pagination,status,type,dateFrom,dateTo | Paginated<Backup> | 401,403 | Admin backups |
| GET | `/backups/{id}/download` | admin | id | fichier | 403,404 | Admin backups |
| POST | `/backups/{id}/restore` | admin | id/body confirmation | 202 | 403,404,409 | Admin backups |
| GET | `/settings` | admin | - | PlatformSettings sans smtpPassword | 401,403 | Admin settings |
| PATCH | `/settings` | admin | body settings | PlatformSettings | 400,403,422 | Admin settings |
| POST | `/settings/smtp/test` | admin | body recipient | 204 | 400,403,422,503 | Admin settings |
| GET | `/settings/preferences/me` | Tous | - | UserPreferences | 401 | Student settings |
| PATCH | `/settings/preferences/me` | Tous | body notifications,theme,accent,language | UserPreferences | 400,401,422 | Student settings |
| POST | `/uploads` | Tous autorisés | multipart file,purpose | Upload | 400,401,413,422 | Profiles/courses/devoirs |
| GET | `/audit` | admin | pagination,search,userId,action,dateFrom,dateTo | Paginated<AuditEvent> | 401,403 | Admin settings/logs |

## 8. Matrice rôles / permissions

| Ressource/action | Student | Trainer | Admin |
|---|---|---|---|
| Lire les cours publiés | Oui | Oui | Oui |
| Voir les cours privés/brouillons | Inscrit seulement | Propriétaires | Oui |
| Créer/modifier/supprimer cours | Non | Oui, ses cours | Oui |
| Soumettre cours | Non | Oui | Oui |
| Publier/rejeter/dépublier | Non | Non | Oui |
| Lire utilisateurs | Propre profil | Ses étudiants | Oui |
| Créer/modifier/désactiver utilisateur | Non | Non | Oui |
| S’inscrire à un cours | Oui | Non indiqué | Oui manuellement |
| Valider/refuser inscription | Non | Non | Oui |
| Confirmer paiement hors ligne | Non | Non | Oui |
| Passer quiz | Oui, si inscrit | Non indiqué | Oui supervision |
| Corriger devoir | Non | Oui, ses cours | Oui |
| Créer/modifier quiz | Non | Ses cours | Oui |
| Attribuer badge/certificat | Non | Via règle/cours | Oui |
| Modérer avis | Non | Répondre sur ses cours | Oui |
| Lire forum privé | Participants | Participants | Administration |
| Planifier/live/session | Non | Ses cours | Oui |
| Voir revenus | Non | Ses cours | Globaux |
| Lire logs/backups/paramètres | Non | Non | Oui |
| Exporter PDF/CSV | Ses données | Ses rapports | Tous |
| Gérer sauvegardes | Non | Non | Oui |

## 9. Règles métier visibles ou déduites

- Un utilisateur peut avoir exactement un rôle courant : `student`, `trainer` ou `admin`.
- Un étudiant ne peut pas accéder aux contenus d’un cours publié sans inscription active.
- Un formateur ne peut gérer que ses cours, étudiants, quiz et sessions.
- Un cours passe par `draft`, `pending`, `published`, `unpublished` ou `rejected`.
- Une inscription passe par `pending`, `active/validated`, `refused/cancelled/completed`.
- Le paiement hors ligne reste `pending` jusqu’à confirmation admin.
- Une transaction réussie doit créer ou valider l’inscription correspondante.
- Remboursement : annule/reviens à l’état approprié de l’inscription et régularise les revenus.
- Progression cours = nombre de leçons terminées / nombre total de leçons.
- XP étudiant = somme des récompenses de leçons, quiz, streak et badges selon règles à définir.
- Niveau = seuil XP à définir.
- Moyenne quiz = somme des scores / nombre de tentatives.
- Taux de réussite = tentatives réussies / tentatives soumises.
- Moyenne cours = moyenne des notes étudiant pour les avis approuvés.
- Certificat émis après complétion/course + seuil de validation à définir.
- Badge attribué uniquement lorsque sa règle est satisfaite.
- Avis noté sur une échelle visible de 1 à 5.
- Avis reste `pending` jusqu’à approbation admin.
- 401 déconnecte et redirige vers `/login`.
- 403 interdit l’action.

## 10. Écarts et questions à poser

Les éléments suivants sont visibles dans l’interface mais leur comportement exact n’est pas suffisamment défini :

- Format exact du refresh token.
- Règles des niveaux/XP et seuil pour chaque niveau.
- Règle exacte d’attribution des badges.
- Score minimum d’obtention d’un certificat.
- Statut final d’un étudiant après 100 % du cours.
- Notification temps réel : WebSocket, SSE ou rafraîchissement.
- Intégration de paiement : fournisseur, devise, montant, taxes, remboursement.
- Paiement hors ligne : preuve/ticket/référence attendus.
- Durée de validité JWT et choix 2FA.
- Format des fichiers uploadés, taille max et stockage.
- Export PDF/CSV : modèle, colonnes, nom de fichier.
- Modèle complet des questions quiz : gratuit, Vrai/Faux, images.
- Sauvegarde/restauration : chiffrement, durée, quota.
- Logs : niveau de stockage et politique de purge.
- Configuration SMTP : secrets et gestion des templates.
- Temps réel du forum : auteur, présence, lecture, réactions.
- Pagination actuelle non présente dans les composants : seuil à définir.
- Détails des filtres admin non liés à des datasets complets.
- Téléchargement de certificat : URL publique et vérification QR.
- Backups : type, destination et stratégie de rétention.
- Rapport bimensuel/satisfaction : NPS/indicateurs exacts.

## 11. Ordre de développement conseillé

1. Authentification JWT, refresh, rôles et guards serveur.
2. Modèles utilisateur, profil étudiant/formateur et permissions.
3. Cours, chapitres, statuts, publication et upload couverture.
4. Inscriptions, paiement, progression et complétion.
5. Quiz, questions, tentatives, correction et résultats.
6. Badges, certificats et règles d’attribution.
7. Forum/messages/notifications en temps réel.
8. Planning/sessions live.
9. Dashboard KPI et analytics.
10. Avis/modération.
11. Rapports/export PDF/CSV.
12. Logs, sauvegardes, settings SMTP/sécurité.
13. Tests e2e, audit, quotas et durées de rétention.
