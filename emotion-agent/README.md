# Intégration LiveKit — analyse des expressions faciales

Un **agent Python** rejoint la salle LiveKit de votre séance comme participant **invisible**, reçoit le
flux caméra de **chaque participant séparément**, applique votre modèle (EfficientNet-B0, notebooks 01-03),
envoie des **statistiques en direct** à l'enseignant et génère le **rapport** (PDF, CSV, JSON) à la fin.

```
 Navigateurs (votre plateforme + livekit-client)          Serveur LiveKit            Serveur d'analyse
 ┌───────────────────────────────┐                      ┌──────────────┐          ┌────────────────────────┐
 │ Étudiant : caméra publiée      │ ───── vidéo ──────▶ │              │ ── vidéo ▶│ emotion_agent.py        │
 │ attribut emotion_consent=true  │                      │   salle      │          │  1 visage par flux     │
 │ Enseignant : role=teacher      │ ◀── statistiques ─── │  "cours-123" │ ◀─ data ─ │  modèle + lissage      │
 │  bouton « Terminer l'analyse »  │ ───── "end" ──────▶ │              │ ── data ─▶│  rapport (src/report)  │
 └───────────────────────────────┘                      └──────────────┘          └──────────┬─────────────┘
                                                                                             │ webhook (PDF + JSON)
                                                                                             ▼
                                                                                  Backend de votre plateforme
```

Différence avec les notebooks 04-05 : chaque participant a **son propre flux** → pas de mosaïque, pas de
suivi, pas de consolidation (le problème « 17 identifiants pour 7 personnes » n'existe plus).

## 1. Fichiers à récupérer depuis Google Drive

Depuis `Drive/Facial_Expression/models/` (clic droit → Télécharger) :

| Fichier | Rôle |
|---|---|
| `best_model.pt` | le modèle final (poids + prétraitement + seuil), ~16 Mo |
| `model_info.json` | métriques du modèle (cité dans le rapport) |

Les placer dans `models/` à côté de ce fichier. Le dossier `src/` fourni ici contient déjà les modules du projet.

```
livekit_emotion/
├── emotion_agent.py     ← l'agent
├── make_token.py        ← jetons LiveKit avec les attributs de consentement / rôle
├── test_session.py      ← simulation d'une séance (tests)
├── requirements.txt
├── models/
│   ├── best_model.pt    ← depuis Drive
│   └── model_info.json  ← depuis Drive
└── src/                 ← data, models, inference, tracking, report
```

## 2. Installation (serveur d'analyse)

```bash
python -m venv venv && source venv/bin/activate      # Windows : venv\Scripts\activate
pip install -r requirements.txt
```
- **GPU NVIDIA** : installer PyTorch avec CUDA (commande sur pytorch.org) avant `requirements.txt`.
- **Sans GPU** : fonctionne pour quelques participants (≈ 2 analyses/s par participant suffisent pour un
  rapport). Estimation à vérifier sur votre machine : de l'ordre de 5 à 10 participants par cœur CPU.

## 3. Test rapide (sans vraie séance)

```bash
# serveur LiveKit de développement : https://docs.livekit.io/home/self-hosting/local/
livekit-server --dev
export LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret      # Windows : set ...
python emotion_agent.py --room test --detector none --live-interval-s 5     # terminal 1
python test_session.py --room test --seconds 30                              # terminal 2
```
Attendu : l'enseignant reçoit des statistiques toutes les 5 s pour **2** participants (le 3e n'a pas
donné son accord), puis `report_ready` ; le rapport est dans `reports/test_<date>/`.
`--detector none` sert uniquement au test (les images de test ne sont pas des visages). Pour tester avec
de vraies photos : `python test_session.py --images dossier_photos` et l'agent **sans** `--detector none`.

## 4. Lancer l'agent sur une vraie séance

```bash
export LIVEKIT_URL=wss://votre-serveur.livekit      # ou LiveKit Cloud
export LIVEKIT_API_KEY=...  LIVEKIT_API_SECRET=...
export REPORT_WEBHOOK_URL=https://votre-plateforme/api/emotion-reports   # facultatif
python emotion_agent.py --room cours-123 --auto-end
```
Options utiles : `--fps 2` (analyses/s par participant), `--threshold 0.5`, `--tta` (plus précis, plus lent),
`--grouping 4_groupes`, `--max-minutes 120`. L'agent s'arrête sur : demande de l'enseignant, départ de tous
les participants (`--auto-end`), `Ctrl+C`, ou `--max-minutes`.

**Qui lance l'agent ?** Le backend de votre plateforme, quand l'enseignant clique « Activer l'analyse »
(par exemple un `subprocess` ou une tâche de file d'attente qui exécute la commande ci-dessus avec le nom de
la salle). Une instance d'agent par séance.

## 5. Modifications dans votre plateforme

### a) Jetons LiveKit : ajouter deux attributs
Là où votre backend crée les jetons des participants, ajouter (voir `make_token.py`) :
```python
.with_attributes({"emotion_consent": "false", "role": "teacher" | "student"})
```
et autoriser la mise à jour des attributs (`can_update_own_metadata=True`).

### b) Écran de consentement (côté étudiant)
Avant ou pendant la séance, afficher le message d'information ; si l'étudiant accepte :
```javascript
await room.localParticipant.setAttributes({ emotion_consent: "true" });
```
Il peut **retirer** son accord à tout moment (`"false"`) : l'agent vérifie le consentement à chaque analyse
et arrête immédiatement de l'analyser. Refuser n'empêche pas de participer à la séance.

### c) Tableau de bord en direct (côté enseignant)
```javascript
import { RoomEvent } from "livekit-client";
room.on(RoomEvent.DataReceived, (payload, participant, kind, topic) => {
  if (topic !== "emotion-stats") return;
  const msg = JSON.parse(new TextDecoder().decode(payload));
  if (msg.type === "emotion_stats") {
    // msg.group = {positivite, tension} ; msg.participants = [{participant, emotion, confiance, positivite, tension}]
    afficherTableauDeBord(msg);
  } else if (msg.type === "report_ready") {
    afficherLienRapport(msg.file);           // le fichier arrive sur votre backend via le webhook
  }
});
// Bouton « Terminer l'analyse »
await room.localParticipant.publishData(
  new TextEncoder().encode(JSON.stringify({ action: "end" })),
  { reliable: true, topic: "emotion-control" });
```
Seuls les participants `role=teacher` reçoivent les statistiques et peuvent terminer l'analyse.

### d) Réception du rapport (backend)
Avec `REPORT_WEBHOOK_URL`, l'agent envoie un `POST multipart/form-data` : champ `room`, fichiers `pdf`
(rapport) et `json` (indicateurs). Votre backend les enregistre dans l'historique de la séance.

## 6. Confidentialité et cadre légal

- Aucune image n'est enregistrée ; les participants sont **pseudonymisés** (« Participant 1, 2… ») dans les
  statistiques et le rapport ; la correspondance avec les identités LiveKit reste en mémoire de l'agent.
- Seuls les participants ayant **explicitement accepté** sont analysés.
- L'agent ne publie ni audio ni vidéo et n'est pas visible dans la liste des participants (`hidden`).
- ⚠️ Dans l'Union européenne, l'AI Act (art. 5(1)(f)) interdit depuis le 2 février 2025 l'inférence des
  émotions dans les établissements d'enseignement (hors raisons médicales ou de sécurité). À faire valider
  juridiquement avant tout usage réel ; pour un projet académique, tester avec des volontaires consentants.
