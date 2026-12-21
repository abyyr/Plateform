# -*- coding: utf-8 -*-
"""
suggestions.py — Suggestions en direct pour l'enseignant (règles transparentes, sans LLM).

Chaque point reçu = un résumé de statistiques en direct (celui envoyé à l'enseignant).
Un signal déclenche une suggestion seulement s'il dure assez longtemps, si le délai depuis la
dernière suggestion est écoulé, et si aucune suggestion n'attend la réponse de l'enseignant.
Toutes les suggestions sont gardées dans `history` (pour le rapport).

Signaux (par priorité décroissante) :
    tension_high       tension du groupe élevée
    positivity_drop    positivité en baisse par rapport au début de séance
    sadness            part d'étudiants exprimant de la tristesse
    low_positivity     positivité basse en valeur absolue
    disengagement      beaucoup d'expressions neutres
    repeated_surprise  pics de surprise répétés
    good_momentum      climat positif et calme (suggestion positive)
Un signal absent du profil (suggestion_config.json) est simplement désactivé.
"""
from __future__ import annotations

import json
import logging
import uuid
from collections import deque
from pathlib import Path

log = logging.getLogger("emotion-agent")

CONFIG_PATH = Path(__file__).resolve().parent.parent / "suggestion_config.json"
SIGNALS = ("tension_high", "positivity_drop", "sadness", "low_positivity",
           "disengagement", "repeated_surprise", "good_momentum")      # priorité décroissante
DECISIONS = {"accepted", "later", "ignored"}

# Plusieurs idées par signal : la n-ième suggestion du même signal propose l'idée suivante.
# (texte de l'idée, propose un quiz ?)
ACTIONS = {
    "tension_high": [
        ("Reformuler le point en cours ou poser une question de vérification.", False),
        ("Ralentir le rythme et illustrer avec un exemple concret.", False),
        ("Proposer une courte pause, puis reprendre calmement.", False),
    ],
    "positivity_drop": [
        ("Proposer un quiz court ou une pause.", True),
        ("Changer de format : exemple, démonstration ou mini-activité.", False),
        ("Demander aux étudiants ce qui leur pose problème.", False),
    ],
    "sadness": [
        ("Prendre un temps pour demander comment ça se passe et encourager les questions.", False),
        ("Revenir sur le point précédent avec un exemple plus simple.", False),
        ("Proposer un quiz court, sans note, pour rassurer sur ce qui est acquis.", True),
    ],
    "low_positivity": [
        ("Relancer avec une question ouverte ou un sondage rapide.", False),
        ("Proposer un quiz court pour redonner du rythme.", True),
        ("Faire une pause de quelques minutes.", False),
    ],
    "disengagement": [
        ("Poser une question ouverte pour relancer la participation.", False),
        ("Proposer un quiz court.", True),
        ("Changer de format : mini-activité, cas pratique ou vote en direct.", False),
        ("Faire une pause de quelques minutes.", False),
    ],
    "repeated_surprise": [
        ("Demander « Est-ce clair ? » et reformuler si besoin.", False),
        ("Revenir sur la notion qui vient d'être introduite avec un exemple.", False),
    ],
    "good_momentum": [
        ("Moment propice pour une question plus difficile ou un exercice pratique.", True),
        ("Profiter de ce rythme pour avancer sur un point exigeant.", False),
    ],
}


def load_config(profile: str) -> dict:
    with open(CONFIG_PATH, encoding="utf-8") as f:
        profiles = json.load(f)
    if profile not in profiles:
        raise SystemExit(f"Profil de suggestions inconnu : {profile} (disponibles : {', '.join(profiles)})")
    return profiles[profile]


def fmt_duration(seconds: float) -> str:
    s = int(round(seconds))
    return f"{s} s" if s < 120 else f"{round(s / 60)} min"


class SuggestionEngine:
    def __init__(self, cfg: dict, interval_s: float, classes_fr):
        self.cfg, self.interval_s = cfg, interval_s
        if cfg["min_students"] < 2:
            log.warning("Suggestions : min_students=%d, à réserver aux tests (un seul étudiant serait identifiable).",
                        cfg["min_students"])
        self.neutral = {x.lower() for x in cfg["neutral_labels"]}
        self.surprise = {x.lower() for x in cfg["surprise_labels"]}
        self.sad = {x.lower() for x in cfg.get("sad_labels", ["tristesse"])}
        known = {c.lower() for c in classes_fr}
        for name in sorted((self.neutral | self.surprise | self.sad) - known):
            log.warning("Suggestions : l'étiquette « %s » n'existe pas dans le modèle (%s)",
                        name, ", ".join(sorted(known)))
        active = [s for s in SIGNALS if s in cfg]
        log.info("Suggestions : signaux actifs : %s", ", ".join(active))
        longest = max((max(v.get("duration_s", 0), v.get("window_s", 0))
                       for v in cfg.values() if isinstance(v, dict)), default=0)
        self.keep_s = 60 + max(longest, cfg["baseline_s"])
        self.points: deque = deque()
        self.since = {s: None for s in SIGNALS}
        self.baseline_values: list[float] = []
        self.baseline: float | None = None
        self.surprise_events: deque = deque()
        self._surprise_high = False
        self.sent_count = {s: 0 for s in SIGNALS}   # pour varier les idées proposées
        self.last_t: float | None = None
        self.last_sent_t: float | None = None
        self.pending: dict | None = None      # suggestion en attente de la réponse de l'enseignant
        self.snooze: dict | None = None       # suggestion « plus tard »
        self.history: list[dict] = []

    # ------------------------------------------------------------------ entrée principale
    def add_point(self, t: float, summary: dict) -> dict | None:
        """Ajoute un point (t = secondes depuis le début). Retourne le message à envoyer, ou None."""
        self._expire(t)
        if self.last_t is not None and t - self.last_t > 3 * self.interval_s:
            self._reset_signals()             # trou dans les données : on repart de zéro
        self.last_t = t
        pt = self._to_point(t, summary)
        if pt is None:                         # données insuffisantes : aucune suggestion
            self._reset_signals()
            return None
        self.points.append(pt)
        while self.points and t - self.points[0]["t"] > self.keep_s:
            self.points.popleft()
        self._update_baseline(pt)
        active = self._active_signals(pt)

        if t < self.cfg["warmup_s"] or self.pending:
            return None
        if self.snooze and t >= self.snooze["until"]:           # relance d'un « plus tard »
            snooze, self.snooze = self.snooze, None
            if snooze["signal"] in active:
                return self._send(t, snooze["signal"], active[snooze["signal"]], pt, reuse=self._find(snooze["id"]))
        if not active:
            return None
        if self.last_sent_t is not None and t - self.last_sent_t < self.cfg["min_gap_s"]:
            return None
        signal = next(s for s in SIGNALS if s in active)        # le plus prioritaire
        return self._send(t, signal, active[signal], pt)

    def on_decision(self, sug_id: str, decision: str, t: float) -> bool:
        """Réponse de l'enseignant. Retourne False si elle ne correspond à aucune suggestion en attente."""
        if decision not in DECISIONS or not self.pending or self.pending["id"] != sug_id:
            return False
        rec = self._find(sug_id)
        rec["decision"], rec["decided_at_s"] = decision, round(t, 1)
        rec["decisions"].append({"decision": decision, "at_s": round(t, 1)})
        self.pending = None
        if decision == "later":
            self.snooze = {"id": sug_id, "signal": rec["signal"], "until": t + self.cfg["later_s"]}
        return True

    # ------------------------------------------------------------------ calcul des signaux
    def _to_point(self, t, summary):
        parts = summary.get("participants") or []
        if len(parts) < self.cfg["min_students"]:
            return None
        emos = [str(p.get("emotion", "")).lower() for p in parts]
        n, g = len(parts), summary["group"]
        return {"t": t, "n": n, "positivite": float(g["positivite"]), "tension": float(g["tension"]),
                "neutral_share": sum(e in self.neutral for e in emos) / n,
                "surprise_share": sum(e in self.surprise for e in emos) / n,
                "sad_share": sum(e in self.sad for e in emos) / n}

    def _update_baseline(self, pt):
        """Référence de début de séance = moyenne de la positivité pendant `baseline_s` (au moins 3 points)."""
        if self.baseline is not None:
            return
        if pt["t"] <= self.cfg["baseline_s"]:
            self.baseline_values.append(pt["positivite"])
        elif len(self.baseline_values) >= 3:
            self.baseline = sum(self.baseline_values) / len(self.baseline_values)

    def _mean(self, key, window_s, now):
        vals = [p[key] for p in self.points if p["t"] >= now - window_s]
        return sum(vals) / len(vals) if vals else 0.0

    def _track(self, name, cond, t) -> float:
        """Durée (s) depuis laquelle la condition est vraie sans interruption (0 si elle est fausse)."""
        if not cond:
            self.since[name] = None
            return 0.0
        if self.since[name] is None:
            self.since[name] = t
        return t - self.since[name]

    def _reset_signals(self):
        self.since = {s: None for s in SIGNALS}
        self._surprise_high = False

    def _active_signals(self, pt) -> dict:
        t, c, out = pt["t"], self.cfg, {}

        r = c.get("tension_high")
        if r:
            d = self._track("tension_high", pt["tension"] > r["threshold"], t)
            if d >= r["duration_s"]:
                out["tension_high"] = {"since_s": d, "avg": self._mean("tension", d, t), "threshold": r["threshold"]}

        r = c.get("positivity_drop")
        if r:
            recent = [p["positivite"] for p in list(self.points)[-3:]]
            current = sum(recent) / len(recent)
            cond = self.baseline is not None and (self.baseline - current) >= r["drop_points"]
            d = self._track("positivity_drop", cond, t)
            if d >= r["duration_s"]:
                out["positivity_drop"] = {"since_s": d, "baseline": self.baseline, "current": current}

        r = c.get("sadness")
        if r:
            d = self._track("sadness", pt["sad_share"] >= r["share"], t)
            if d >= r["duration_s"]:
                out["sadness"] = {"since_s": d, "share": self._mean("sad_share", d, t)}

        r = c.get("low_positivity")
        if r:
            d = self._track("low_positivity", pt["positivite"] < r["threshold"], t)
            if d >= r["duration_s"]:
                out["low_positivity"] = {"since_s": d, "avg": self._mean("positivite", d, t),
                                         "threshold": r["threshold"]}

        r = c.get("disengagement")
        if r:
            d = self._track("disengagement", pt["neutral_share"] > r["neutral_share"], t)
            if d >= r["duration_s"]:
                out["disengagement"] = {"since_s": d, "share": self._mean("neutral_share", d, t)}

        r = c.get("repeated_surprise")                 # un « pic » = passage au-dessus du seuil
        if r:
            high = pt["surprise_share"] >= r["share"]
            if high and not self._surprise_high:
                self.surprise_events.append(t)
            self._surprise_high = high
            while self.surprise_events and t - self.surprise_events[0] > r["window_s"]:
                self.surprise_events.popleft()
            if len(self.surprise_events) >= r["count"]:
                out["repeated_surprise"] = {"count": len(self.surprise_events), "window_s": r["window_s"]}

        r = c.get("good_momentum")                     # climat positif ET calme, sans autre alerte
        if r:
            cond = pt["positivite"] >= r["positivity"] and pt["tension"] <= r["max_tension"]
            d = self._track("good_momentum", cond, t)
            if d >= r["duration_s"]:
                out["good_momentum"] = {"since_s": d, "avg": self._mean("positivite", d, t)}
        return out

    # ------------------------------------------------------------------ messages
    @staticmethod
    def _explanation(signal: str, d: dict) -> tuple[str, str]:
        """(titre, explication construite avec les chiffres)"""
        if signal == "tension_high":
            return ("Tension élevée",
                    f"La tension du groupe dépasse {d['threshold']:g}/100 depuis {fmt_duration(d['since_s'])} "
                    f"(moyenne : {d['avg']:.0f}/100).")
        if signal == "positivity_drop":
            return ("Baisse de positivité",
                    f"La positivité du groupe baisse depuis {fmt_duration(d['since_s'])}, "
                    f"de {d['baseline']:.0f} à {d['current']:.0f} (sur 100).")
        if signal == "sadness":
            return ("Tristesse possible",
                    f"{d['share'] * 100:.0f} % des étudiants analysés expriment de la tristesse "
                    f"depuis {fmt_duration(d['since_s'])}.")
        if signal == "low_positivity":
            return ("Climat peu positif",
                    f"La positivité du groupe reste basse ({d['avg']:.0f}/100, seuil {d['threshold']:g}) "
                    f"depuis {fmt_duration(d['since_s'])}.")
        if signal == "disengagement":
            return ("Décrochage possible",
                    f"{d['share'] * 100:.0f} % des étudiants analysés ont une expression neutre "
                    f"depuis {fmt_duration(d['since_s'])}.")
        if signal == "good_momentum":
            return ("Bonne dynamique",
                    f"Le climat est positif et calme depuis {fmt_duration(d['since_s'])} "
                    f"(positivité {d['avg']:.0f}/100).")
        return ("Surprise répétée", f"{d['count']} pics de surprise en {fmt_duration(d['window_s'])}.")

    def _send(self, t, signal, detail, pt, reuse: dict | None = None) -> dict:
        title, explanation = self._explanation(signal, detail)
        metrics = {"positivite": round(pt["positivite"], 1), "tension": round(pt["tension"], 1),
                   "participants": pt["n"], "neutral_share": round(pt["neutral_share"], 2),
                   "baseline": None if self.baseline is None else round(self.baseline, 1)}
        if reuse is None:
            ideas = ACTIONS[signal]
            action, quiz = ideas[self.sent_count[signal] % len(ideas)]   # idée suivante à chaque nouvelle suggestion
            self.sent_count[signal] += 1
            rec = {"id": uuid.uuid4().hex[:8], "signal": signal, "title": title, "action": action,
                   "suggests_quiz": quiz, "explanation": explanation, "metrics": metrics,
                   "sent_at_s": round(t, 1), "decision": None, "decided_at_s": None,
                   "decisions": [], "reminders": 0}
            self.history.append(rec)
        else:                                          # relance : même identifiant et même idée, chiffres mis à jour
            rec = reuse
            action, quiz = rec["action"], rec["suggests_quiz"]
            rec.update(explanation=explanation, metrics=metrics, decision=None, decided_at_s=None)
            rec["reminders"] += 1
        self.pending = {"id": rec["id"], "sent_t": t}
        self.last_sent_t = t
        return {"type": "recommendation", "id": rec["id"], "signal": signal, "title": title,
                "explanation": explanation, "action": action, "suggests_quiz": quiz,
                "time_s": round(t, 1), "reminder": reuse is not None, "metrics": metrics}

    def _find(self, sug_id: str) -> dict:
        return next(r for r in self.history if r["id"] == sug_id)

    def _expire(self, t):
        """Sans réponse de l'enseignant après `pending_timeout_s`, la suggestion expire."""
        if self.pending and t - self.pending["sent_t"] > self.cfg["pending_timeout_s"]:
            rec = self._find(self.pending["id"])
            rec["decision"], rec["decided_at_s"] = "expired", round(t, 1)
            rec["decisions"].append({"decision": "expired", "at_s": round(t, 1)})
            self.pending = None