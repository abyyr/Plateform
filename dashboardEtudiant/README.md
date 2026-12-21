# EmoClass — frontend Angular

Ce dossier contient le frontend Angular. Le backend se trouve dans `..\backend`.

## Prérequis

- Node.js compatible avec les dépendances du projet et npm.
- MySQL pour le backend.
- (Optionnel) LiveKit pour les fonctionnalités vidéo.

## Configuration du backend

Depuis `..\backend`, copiez `.env.example` vers `.env`, puis renseignez les valeurs locales :

| Variable | Usage |
|---|---|
| `DATABASE_URL` | Connexion MySQL |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Signatures JWT (secrets d’au moins 32 caractères) |
| `PORT` | Port API (défaut : `3000`) |
| `CORS_ORIGIN` | Origine du frontend (développement : `http://localhost:4200`) |
| `NODE_ENV` | Environnement (`development`, `test` ou `production`) |
| `SEED_ADMIN_PASSWORD`, `SEED_TRAINER_PASSWORD`, `SEED_STUDENT_PASSWORD` | Mots de passe locaux des comptes créés par le seed |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Optionnel : fournisseur vidéo; secrets exclusivement côté backend |
| `EMOTION_AGENT_DIR`, `EMOTION_AGENT_PYTHON`, `EMOTION_WEBHOOK_SECRET`, `EMOTION_REPORTS_DIR`, `EMOTION_REPORT_RETENTION_DAYS` | Optionnel : agent d’analyse et rétention des rapports |
| `PUBLIC_BACKEND_URL` | URL publique du backend, notamment pour les webhooks |

Ne mettez jamais les secrets backend dans les fichiers Angular, dans Git ou dans des captures/logs. Le frontend n’a pas de secrets d’environnement : en développement il appelle `/api/v1` via `proxy.conf.json`; en production, configurez le reverse proxy pour transmettre `/api/v1` et `/socket.io` au backend.

## Démarrer l’application

Dans un premier terminal PowerShell, depuis ce dossier :

```powershell
Set-Location ..\backend
Copy-Item .env.example .env
# Renseigner .env et initialiser MySQL avec sql\init-mysql.sql.
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
npm run dev
```

Le backend écoute par défaut sur `http://localhost:3000`; Swagger est disponible sur `http://localhost:3000/api-docs`.

Dans un second terminal, depuis ce dossier :

```powershell
npm ci
npm start
```

Le frontend est servi sur `http://localhost:4200` et le proxy de développement redirige l’API et Socket.IO vers le backend local.

Commandes frontend :

```powershell
npm run build -- --configuration production
npm run lint
npm test -- --watch=false
```

Le lint Angular est configuré avec Angular ESLint. Le rapport d’audit (`docs/INTEGRATION_STATUS.md`) documente les violations existantes qui restent à traiter.

## Comptes de test

Le seed crée les comptes suivants :

| E-mail | Rôle |
|---|---|
| `admin@designlms.local` | Administrateur |
| `trainer@designlms.local` | Formateur |
| `student@designlms.local` | Étudiant |

Les mots de passe ne sont pas publiés dans le dépôt. Définissez les variables `SEED_*_PASSWORD` dans `backend/.env` avant `npm run prisma:seed`.

## Documents

- Règles d’intégration : [`docs/ANGULAR_INTEGRATION_RULES.md`](./docs/ANGULAR_INTEGRATION_RULES.md)
- État de l’intégration : [`docs/INTEGRATION_STATUS.md`](./docs/INTEGRATION_STATUS.md)
- Référence API présente dans ce dépôt : [`docs/API-ET-FONCTIONNALITES.md`](./docs/API-ET-FONCTIONNALITES.md)

La référence `docs/API_REST.md` citée par les règles n’est pas présente dans le dépôt actuel; vérifier Swagger et le code backend en cas d’écart.
