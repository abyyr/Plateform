# Backend DesignLMS

## Prérequis

- Node.js 20 ou plus récent
- MySQL local
- npm

## Installation

```powershell
cd C:\Users\abyrk\Desktop\Projet\Plateform\backend
npm install
Copy-Item .env.example .env
npm run dev
```

## Initialisation de MySQL

Ouvrez MySQL comme utilisateur ayant les droits de création de base et exécutez :

```sql
SOURCE C:/Users/abyrk/Desktop/Projet/Plateform/backend/sql/init-mysql.sql;
```

Dans MySQL Workbench, vous pouvez également ouvrir `sql/init-mysql.sql` puis exécuter le script.

L’API est disponible sur `http://localhost:3000/api/v1`.

## Documentation Swagger

Après avoir démarré le serveur avec `npm run dev`, ouvrez `http://localhost:3000/api-docs`.
La spécification OpenAPI au format JSON est disponible sur `http://localhost:3000/api-docs.json`.

Swagger affiche les routes API enregistrées dans `src/config/swagger.ts` (sans l’endpoint de santé).
Quand vous ajoutez une route au backend, ajoutez aussi son chemin et sa méthode dans `apiRoutes` de ce fichier.

## Commandes

```powershell
npm run dev
npm run build
npm start
npm test
npm run lint
npm run format
npm run format:check
```

## Vérification

```powershell
curl http://localhost:3000/api/v1/health
```

## Prisma et base MySQL

Configurer `DATABASE_URL` dans `.env` pour la base `plateformelearning`, puis :

```powershell
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
```

Pour appliquer uniquement une migration déjà versionnée sur un environnement existant :

```powershell
npm run prisma:deploy
```

Le seed utilise les variables locales `SEED_ADMIN_PASSWORD`, `SEED_TRAINER_PASSWORD` et `SEED_STUDENT_PASSWORD`. Elles doivent être présentes dans `.env` mais ne sont jamais commitées.

## Authentification

Le module Auth est disponible sous `/api/v1/auth` :

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`
- `GET /api/v1/auth/me`
