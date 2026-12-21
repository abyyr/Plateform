# Plateforme e-learning EmoClass / DesignLMS

Plateforme d'apprentissage en ligne avec sessions live (LiveKit) et analyse des expressions faciales des participants.

## Structure

| Dossier | Description |
|---|---|
| [`backend/`](backend) | API REST Node.js / TypeScript (Express, Prisma, MySQL), documentation Swagger sur `/api-docs` |
| [`dashboardEtudiant/`](dashboardEtudiant) | Frontend Angular : espaces étudiant, formateur et administrateur |
| [`emotion-agent/`](emotion-agent) | Agent Python (EfficientNet-B0) qui analyse les expressions faciales dans les salles LiveKit et génère des rapports PDF / CSV / JSON |

## Fonctionnalités

- Authentification JWT (accès + refresh), rôles étudiant / formateur / admin
- Cours, inscriptions, progression, quiz et examens, badges, certificats
- Forum, paiements et abonnements, modération, statistiques
- Sessions live en visioconférence avec analyse émotionnelle (avec consentement) et rapports

## Prérequis

- Node.js 20+ et npm
- MySQL
- Python 3 (uniquement pour `emotion-agent`)
- Compte LiveKit Cloud (optionnel, pour le live)

## Démarrage rapide

```bash
# Backend
cd backend
npm install
cp .env.example .env     # puis renseigner les valeurs (MySQL, secrets JWT, LiveKit...)
npm run dev              # http://localhost:3000/api/v1

# Frontend (autre terminal)
cd dashboardEtudiant
npm install
npm start                # http://localhost:4200
```

Voir le README de chaque dossier pour l'initialisation de la base, les commandes de test et la configuration de l'agent d'émotions.
**Le modèle d'analyse (`best_model.pt`) et les secrets (`.env`) sont à fournir localement.**

## Confidentialité

L'analyse faciale n'est active que pour les participants ayant donné leur consentement. Ne versionnez jamais de fichier `.env`, de photos ni de rapports réels.
