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
