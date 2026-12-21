# -*- coding: utf-8 -*-
"""
src/report.py — Analyse comportementale d'une réunion et génération du rapport.

Entrée : reports/meetings/<vidéo>/detections.csv + pipeline_meta.json (notebook 04).
Étapes :
  1. consolidation des participants (photos fixes, morceaux de suivi, fusions, présences trop courtes)
  2. agrégation par fenêtres de temps (5 à 10 s)
  3. indicateurs : émotion dominante, engagement, positivité, tension, moments clés
  4. graphiques, résumé en français, export PDF (ReportLab) / CSV / JSON

Aucune image n'est utilisée : uniquement les statistiques produites par le pipeline vidéo.
"""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np
import pandas as pd

CLASSES = ["Surprise", "Fear", "Disgust", "Happiness", "Sadness", "Anger", "Neutral"]
CLASSES_FR = ["Surprise", "Peur", "Dégoût", "Joie", "Tristesse", "Colère", "Neutre"]
FR = dict(zip(CLASSES, CLASSES_FR))
NEGATIVE = ["Sadness", "Anger", "Fear", "Disgust"]
TENSION = ["Anger", "Fear", "Disgust"]
COLORS = {"Joie": "#2ecc71", "Neutre": "#bdc3c7", "Surprise": "#f1c40f", "Tristesse": "#3498db",
          "Colère": "#e74c3c", "Peur": "#9b59b6", "Dégoût": "#e67e22",
          "Positif": "#2ecc71", "Négatif": "#e74c3c"}
GROUPINGS = {
    None: {c: c for c in CLASSES_FR},
    "4_groupes": {"Joie": "Positif", "Neutre": "Neutre", "Surprise": "Surprise",
                  "Peur": "Négatif", "Dégoût": "Négatif", "Tristesse": "Négatif", "Colère": "Négatif"},
}

DEFINITIONS = {
    "positivite": "50 x (1 + P(joie) - P(tristesse, colère, peur, dégoût)) : 0 = très négatif, 50 = neutre, 100 = très positif.",
    "tension": "100 x P(colère + peur + dégoût) : part des expressions associées à une tension.",
    "expressivite": "1 - P(neutre) : part des expressions non neutres.",
    "engagement": "100 x (0,6 x présence + 0,4 x expressivité). Indicateur INDIRECT : il mesure la présence "
                  "à l'image et l'expressivité, pas l'attention réelle.",
}


def mmss(t: float) -> str:
    t = int(round(t))
    return f"{t // 60:02d}:{t % 60:02d}"


def duration_text(t: float) -> str:
    t = int(round(t))
    return f"{t // 60} min {t % 60:02d} s" if t >= 60 else f"{t} s"


# ---------------------------------------------------------------------------
# Chargement
# ---------------------------------------------------------------------------
def load_run(run_dir):
    run_dir = Path(run_dir)
    det, meta_p = run_dir / "detections.csv", run_dir / "pipeline_meta.json"
    if not det.exists() or not meta_p.exists():
        raise FileNotFoundError(f"{run_dir} doit contenir detections.csv et pipeline_meta.json (notebook 04).")
    df = pd.read_csv(det)
    meta = json.load(open(meta_p, encoding="utf-8"))
    if df.empty:
        raise ValueError("detections.csv est vide : aucun visage n'a été analysé dans cette vidéo.")
    return df, meta


def _frame_dt(meta) -> float:
    """Durée représentée par une image analysée (s)."""
    return meta["config"]["frame_step"] / meta["video_fps"]


# ---------------------------------------------------------------------------
# 1. Consolidation des participants
# ---------------------------------------------------------------------------
def participant_segments(df: pd.DataFrame, meta: dict) -> pd.DataFrame:
    """Une ligne par identifiant : intervalle de présence, position de début/fin, image fixe ou non."""
    dt = _frame_dt(meta)
    df = df.drop(columns=["participant_nb4"], errors="ignore").assign(cx=(df["x1"] + df["x2"]) / 2, cy=(df["y1"] + df["y2"]) / 2)
    rows = []
    for pid, g in df.sort_values("time_s").groupby("participant"):
        head, tail = g.head(5), g.tail(5)
        raw_cols = [c for c in g.columns if c.startswith("p_")]
        rows.append({
            "participant": pid, "start_s": g["time_s"].min(), "end_s": g["time_s"].max(),
            "n": len(g), "presence_s": len(g) * dt,
            "cx_start": head["cx"].median(), "cy_start": head["cy"].median(),
            "cx_end": tail["cx"].median(), "cy_end": tail["cy"].median(),
            "size": g["face_px"].median(),
            "prob_std": float(g[raw_cols].std().mean()) if len(g) > 2 else np.nan,
            "move_std": float(np.hypot(g["cx"].std(), g["cy"].std())) if len(g) > 2 else np.nan,
        })
    seg = pd.DataFrame(rows)
    # Taille relative aux autres visages visibles en même temps (un objet du décor est souvent plus petit)
    fsize = df.groupby("frame_idx")["face_px"].median()
    rel = []
    for pid in seg["participant"]:
        g = df[df["participant"] == pid]
        rel.append(float((g["face_px"].values / fsize.reindex(g["frame_idx"]).values).mean()))
    seg["rel_size"] = rel
    seg["det_score"] = df.groupby("participant")["det_score"].mean().reindex(seg["participant"]).values
    # Image fixe (photo de profil) : probabilités et position quasi constantes
    seg["static"] = (seg["n"] >= 20) & (seg["prob_std"] < 0.01) & (seg["move_std"] < 1.5)
    # Faux visage (objet du décor) : position figée ET (petit par rapport aux voisins OU score faible)
    seg["suspect"] = (~seg["static"]) & (seg["n"] >= 20) & (seg["move_std"] < 1.5) & (
        (seg["rel_size"] < 0.6) | (seg["det_score"] < 0.75))
    return seg


def appearance_descriptors(video_path, df: pd.DataFrame, max_samples: int = 30) -> Dict[int, np.ndarray]:
    """Signature d'apparence de chaque identifiant (numéros du notebook 04), calculée EN MÉMOIRE puis jetée.

    Pour chaque visage, on prend la vignette autour de lui (fond, cheveux, vêtements : ~3 x la largeur du
    visage), réduite à 8x8, et on calcule un histogramme de couleurs (HSV) + la disposition des couleurs.
    Le flux d'une caméra est le même en vue mosaïque et en vue partage d'écran (seulement redimensionné) :
    les signatures restent proches. Ce n'est PAS de la reconnaissance faciale (pas de donnée biométrique) ;
    aucune image ni signature n'est enregistrée.
    """
    import cv2
    need: Dict[int, list] = {}
    for pid, g in df.groupby("participant"):
        idx = np.linspace(0, len(g) - 1, min(max_samples, len(g))).astype(int)
        for _, r in g.iloc[idx].iterrows():
            need.setdefault(int(r["frame_idx"]), []).append((pid, (r["x1"], r["y1"], r["x2"], r["y2"])))
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise FileNotFoundError(f"Vidéo illisible : {video_path}")
    acc: Dict[int, list] = {}
    frame_idx, last = 0, max(need) if need else -1
    while frame_idx <= last:
        if frame_idx in need:
            ok, frame = cap.read()
            if not ok:
                break
            H, W = frame.shape[:2]
            for pid, (x1, y1, x2, y2) in need[frame_idx]:
                w, h = x2 - x1, y2 - y1
                cx = (x1 + x2) / 2
                X1, X2 = int(max(0, cx - 1.5 * w)), int(min(W, cx + 1.5 * w))
                Y1, Y2 = int(max(0, y1 - 0.6 * h)), int(min(H, y2 + 1.4 * h))
                roi = frame[Y1:Y2, X1:X2]
                if roi.size == 0:
                    continue
                small = cv2.resize(roi, (32, 32), interpolation=cv2.INTER_AREA)
                hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
                hist = cv2.calcHist([hsv], [0, 1], None, [12, 4], [0, 180, 0, 256]).flatten()
                vh = cv2.calcHist([hsv], [2], None, [6], [0, 256]).flatten()
                hist = np.concatenate([hist / max(hist.sum(), 1), vh / max(vh.sum(), 1)])
                lab = cv2.cvtColor(cv2.resize(small, (8, 8), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2LAB)
                acc.setdefault(pid, []).append(np.concatenate([hist, lab.astype(np.float32).flatten() / 255.0]))
        else:
            if not cap.grab():
                break
        frame_idx += 1
    cap.release()
    return {pid: np.mean(v, axis=0) for pid, v in acc.items()}


N_HIST = 12 * 4 + 6


def descriptor_distance(a: np.ndarray, b: np.ndarray) -> float:
    """0 = identique, ~1 = très différent (moyenne : Bhattacharyya des couleurs + écart de disposition)."""
    ha, hb = a[:N_HIST], b[:N_HIST]
    bc = (np.sqrt(ha[:48] * hb[:48]).sum() + np.sqrt(ha[48:] * hb[48:]).sum()) / 2
    d_hist = float(np.sqrt(max(0.0, 1 - bc)))
    d_lay = float(np.clip(np.abs(a[N_HIST:] - b[N_HIST:]).mean() / 0.25, 0, 1))
    return 0.5 * d_hist + 0.5 * d_lay


def _overlap(df, a, b) -> bool:
    fa = set(df.loc[df["participant"] == a, "frame_idx"])
    return bool(fa & set(df.loc[df["participant"] == b, "frame_idx"]))


def consolidate_participants(df: pd.DataFrame, meta: dict, min_presence_s: float = 5.0,
                             exclude_static: bool = True, merge_layout: bool = True,
                             spatial_merge: bool = True, max_gap_s: float = 120.0,
                             max_dist: float = 1.0, layout_window_s: float = 2.0,
                             manual_merge: Optional[Dict[int, int]] = None,
                             exclude_suspect: bool = True, descriptors: Optional[Dict[int, np.ndarray]] = None,
                             appearance_max_dist: float = 0.30, expected: Optional[int] = None):
    """Regroupe les morceaux de suivi d'une même personne et retire les faux participants.

    Renvoie (df consolidé avec 'participant' renuméroté 1..K et 'participant_label', journal des actions).
    Règles, dans l'ordre :
      a. images fixes (photo de profil...) retirées si exclude_static ;
      a2. fusions manuelles {identifiant: identifiant cible} (numéros du notebook 04), prioritaires ;
      b. réorganisation de mosaïque : quand plusieurs visages disparaissent et autant apparaissent au même
         instant, ils sont associés dans l'ordre de lecture (haut->bas, gauche->droite) ;
      c. fusion spatiale : un identifiant qui commence peu après la fin d'un autre, au même endroit ;
      c2. fusion par apparence (si `descriptors`) : identifiants jamais visibles ensemble dont les vignettes
          se ressemblent (changement de vue mosaïque <-> partage d'écran) ;
      c3. si `expected` est donné et qu'il reste trop de participants : fusion des paires les plus
          ressemblantes jamais visibles ensemble, jusqu'au nombre attendu (signalé "fusion forcée") ;
      e. identifiants présents moins de min_presence_s retirés.
    Deux identifiants visibles en même temps ne sont jamais fusionnés.
    """
    df = df.copy()
    df["participant_nb4"] = df["participant"]          # numéro d'origine (notebook 04), pour traçabilité
    log = []
    seg = participant_segments(df, meta).set_index("participant")
    parent = {p: p for p in seg.index}

    def find(p):
        while parent[p] != p:
            p = parent[p]
        return p

    def co_present(a, b):
        ga = [p for p in parent if find(p) == find(a)]
        gb = [p for p in parent if find(p) == find(b)]
        fa = set(df.loc[df["participant"].isin(ga), "frame_idx"])
        return bool(fa & set(df.loc[df["participant"].isin(gb), "frame_idx"]))

    def union(a, b, reason):
        ra, rb = find(a), find(b)
        if ra == rb or co_present(a, b):
            return False
        first, second = sorted([ra, rb], key=lambda p: seg.loc[p, "start_s"])
        parent[second] = first
        log.append({"action": "fusion", "de": f"#{second}", "vers": f"#{first}", "raison": reason})
        return True

    # a. images fixes
    removed = set()
    if exclude_static:
        for p in seg.index[seg["static"]]:
            removed.add(p)
            log.append({"action": "retrait", "de": f"#{p}", "vers": "", "raison": "image fixe (photo de profil ?)"})
    if exclude_suspect:
        for p in seg.index[seg["suspect"]]:
            if p not in removed:
                removed.add(p)
                log.append({"action": "retrait", "de": f"#{p}", "vers": "",
                            "raison": f"objet fixe détecté comme visage (taille relative {seg.loc[p, 'rel_size']:.2f}, "
                                      f"score {seg.loc[p, 'det_score']:.2f})"})
    active = [p for p in seg.index if p not in removed]

    # b0. fusions manuelles (prioritaires : appliquées avant les règles automatiques)
    for src, dst in (manual_merge or {}).items():
        if src in parent and dst in parent:
            if not union(src, dst, "fusion manuelle"):
                log.append({"action": "refus", "de": f"#{src}", "vers": f"#{dst}",
                            "raison": "visibles en même temps : ce sont deux personnes"})

    # b. réorganisation de mosaïque
    if merge_layout:
        ends = seg.loc[active].sort_values("end_s")
        events = sorted(set(np.round(ends["end_s"] / layout_window_s) * layout_window_s))
        for t in events:
            ended = seg.loc[active][(seg.loc[active, "end_s"] - t).abs() <= layout_window_s]
            started = seg.loc[active][((seg.loc[active, "start_s"] - t) >= -0.1)
                                      & ((seg.loc[active, "start_s"] - t) <= layout_window_s * 1.5)]
            started = started[~started.index.isin(ended.index)]
            if len(ended) >= 3 and len(ended) == len(started):
                row_h = max(float(seg["size"].median()), 1.0)
                key = lambda s, c, r: list(s.assign(_r=(s[r] / row_h).round()).sort_values(["_r", c]).index)
                for a, b in zip(key(ended, "cx_end", "cy_end"), key(started, "cx_start", "cy_start")):
                    union(a, b, f"réorganisation de la mosaïque vers {mmss(t)}")

    # c. fusion spatiale
    if spatial_merge:
        order = seg.loc[active].sort_values("start_s").index.tolist()
        for b in order:
            cands = []
            for a in order:
                if a == b or find(a) == find(b):
                    continue
                gap = seg.loc[b, "start_s"] - seg.loc[a, "end_s"]
                if 0 <= gap <= max_gap_s:
                    size = max((seg.loc[a, "size"] + seg.loc[b, "size"]) / 2, 1)
                    d = np.hypot(seg.loc[a, "cx_end"] - seg.loc[b, "cx_start"],
                                 seg.loc[a, "cy_end"] - seg.loc[b, "cy_start"]) / size
                    ratio = seg.loc[a, "size"] / max(seg.loc[b, "size"], 1)
                    if d <= max_dist and 0.6 <= ratio <= 1.67:
                        cands.append((d, gap, a))
            for d, gap, a in sorted(cands):
                if union(a, b, f"même position après {gap:.0f} s d'absence"):
                    break

    # c2 / c3. fusion par apparence (signatures de vignettes), puis nombre attendu
    dt = _frame_dt(meta)
    long_enough = {p for p in active if seg.loc[p, "presence_s"] >= min_presence_s}

    def groups():
        gs: Dict[int, list] = {}
        for p in active:
            gs.setdefault(find(p), []).append(p)
        return gs

    def group_desc(members):
        ms = [m for m in members if descriptors is not None and m in descriptors]
        if not ms:
            return None
        w = np.array([seg.loc[m, "n"] for m in ms], dtype=float)
        return np.average(np.stack([descriptors[m] for m in ms]), axis=0, weights=w)

    def best_pair(max_d):
        gs = {r: m for r, m in groups().items() if any(x in long_enough for x in m)}
        roots = list(gs)
        desc = {r: group_desc(gs[r]) for r in roots}
        best = None
        for i in range(len(roots)):
            for j in range(i + 1, len(roots)):
                a, b = roots[i], roots[j]
                if desc[a] is None or desc[b] is None:
                    continue
                d = descriptor_distance(desc[a], desc[b])
                if d <= max_d and (best is None or d < best[0]) and not co_present(a, b):
                    best = (d, a, b)
        return best, len(roots)

    if descriptors:
        while True:
            bp, _ = best_pair(appearance_max_dist)
            if bp is None:
                break
            union(bp[1], bp[2], f"même apparence de vignette (distance {bp[0]:.2f})")
        if expected:
            while True:
                bp, n = best_pair(np.inf)
                if n <= expected or bp is None:
                    break
                union(bp[1], bp[2], f"fusion forcée pour atteindre {expected} participants (distance {bp[0]:.2f})")

    df = df[~df["participant"].isin(removed)].copy()
    df["participant"] = df["participant"].map(find)

    # e. présence trop courte
    pres = df.groupby("participant").size() * dt
    for p, s in pres[pres < min_presence_s].items():
        log.append({"action": "retrait", "de": f"#{p}", "vers": "", "raison": f"présence trop courte ({s:.1f} s)"})
    df = df[df["participant"].isin(pres[pres >= min_presence_s].index)].copy()

    # Renumérotation par ordre d'apparition
    first = df.groupby("participant")["time_s"].min().sort_values()
    new_id = {p: i + 1 for i, p in enumerate(first.index)}
    df["participant"] = df["participant"].map(new_id)
    df["participant_label"] = "Participant " + df["participant"].astype(str)
    return df.reset_index(drop=True), pd.DataFrame(log, columns=["action", "de", "vers", "raison"])


# ---------------------------------------------------------------------------
# 2. Seuil et fenêtres de temps
# ---------------------------------------------------------------------------
def apply_threshold(df: pd.DataFrame, threshold: float) -> pd.DataFrame:
    df = df.copy()
    df["accepted"] = df["confidence"] >= threshold
    return df


def _soft(g: pd.DataFrame) -> pd.Series:
    """Probabilités lissées moyennes sur TOUTES les prédictions (l'incertitude est déjà dans les probabilités).
    Utilisées pour les scores continus ; les répartitions/émotions dominantes ne comptent que les
    prédictions au-dessus du seuil."""
    cols = [f"s_{c}" for c in CLASSES]
    if g.empty:
        return pd.Series(np.nan, index=CLASSES)
    v = g[cols].mean().values
    return pd.Series(v / v.sum(), index=CLASSES)


def scores_from_probs(p: pd.Series) -> dict:
    if p.isna().all():
        return {"positivite": np.nan, "tension": np.nan, "expressivite": np.nan}
    valence = p["Happiness"] - p[NEGATIVE].sum()
    return {"positivite": 50 * (1 + valence), "tension": 100 * p[TENSION].sum(),
            "expressivite": 1 - p["Neutral"]}


def window_tables(df: pd.DataFrame, window_s: float = 10.0, grouping=None):
    """Renvoie (par participant x fenêtre, par fenêtre pour le groupe)."""
    df = df.assign(window=(df["time_s"] // window_s).astype(int))
    gmap = GROUPINGS[grouping]
    rows = []
    for (p, w), g in df.groupby(["participant_label", "window"]):
        probs = _soft(g)
        acc = g[g["accepted"]]
        dom = acc["label_fr"].map(gmap).value_counts().idxmax() if not acc.empty else None
        rows.append({"participant_label": p, "participant": g["participant"].iloc[0], "window": w,
                     "start_s": w * window_s, "n": len(g), "accepted_share": g["accepted"].mean(),
                     "confidence": g["confidence"].mean(), "dominant": dom,
                     **{f"P_{c}": probs[c] for c in CLASSES}, **scores_from_probs(probs)})
    pw = pd.DataFrame(rows)
    pcols = [f"P_{c}" for c in CLASSES]
    gw = pw.groupby("window").agg(start_s=("start_s", "first"), participants=("participant", "nunique"),
                                  confidence=("confidence", "mean"),
                                  **{c: (c, "mean") for c in pcols + ["positivite", "tension", "expressivite"]})
    all_w = pd.RangeIndex(0, int(df["window"].max()) + 1, name="window")
    gw = gw.reindex(all_w)
    gw["start_s"] = gw.index * window_s
    gw["participants"] = gw["participants"].fillna(0).astype(int)
    return pw, gw.reset_index()


# ---------------------------------------------------------------------------
# 3. Indicateurs
# ---------------------------------------------------------------------------
def participant_summary(df: pd.DataFrame, meta: dict, grouping=None) -> pd.DataFrame:
    dt = _frame_dt(meta)
    duration = meta["duration_s"]
    gmap = GROUPINGS[grouping]
    rows = []
    for p, g in df.groupby("participant_label"):
        acc = g[g["accepted"]]
        probs = _soft(g)
        sc = scores_from_probs(probs)
        presence_ratio = min(1.0, len(g) * dt / duration) if duration else np.nan
        dist = acc["label_fr"].map(gmap).value_counts(normalize=True)
        rows.append({
            "participant": int(g["participant"].iloc[0]), "participant_label": p,
            "presence_s": round(len(g) * dt, 1), "presence_ratio": presence_ratio,
            "dominant": dist.idxmax() if not dist.empty else "(incertain)",
            "dominant_share": float(dist.max()) if not dist.empty else np.nan,
            "confidence_mean": g["confidence"].mean(), "accepted_share": g["accepted"].mean(),
            "positivite": sc["positivite"], "tension": sc["tension"], "expressivite": sc["expressivite"],
            "engagement": 100 * (0.6 * presence_ratio + 0.4 * sc["expressivite"])
            if not np.isnan(sc["expressivite"]) else 60 * presence_ratio,
            **{f"part_{k}": float(v) for k, v in dist.items()},
        })
    return pd.DataFrame(rows).sort_values("participant").reset_index(drop=True)


def key_moments(gw: pd.DataFrame, pw: pd.DataFrame, top: int = 2, min_sep: int = 2,
                top_individual: int = 2) -> pd.DataFrame:
    """Pics de joie, de surprise et de tension.
    - niveau "groupe" : fenêtres où la moyenne du groupe dépasse nettement son niveau habituel ;
    - niveau "individuel" : épisodes marqués d'un participant (sinon dilués dans la moyenne du groupe)."""
    specs = [("Pic de joie", "P_Happiness", 0.20, 0.60), ("Pic de surprise", "P_Surprise", 0.12, 0.45),
             ("Pic de tension", "tension", 12.0, 35.0)]
    out = []
    for name, col, abs_min, ind_min in specs:
        s = gw[col]
        group_windows = []
        if s.notna().sum() >= 3:
            thr = max(s.mean() + 1.0 * s.std(), abs_min)
            for _, r in gw[s >= thr].sort_values(col, ascending=False).iterrows():
                if all(abs(r["window"] - c) >= min_sep for c in group_windows):
                    group_windows.append(r["window"])
                    sub = pw[pw["window"] == r["window"]].sort_values(col, ascending=False)
                    top_v = sub[col].iloc[0] if not sub.empty else 0
                    who = sub[(sub[col] > 0) & (sub[col] >= 0.5 * top_v)][:3]["participant_label"].tolist()
                    out.append({"moment": name, "niveau": "groupe", "time_s": float(r["start_s"]),
                                "valeur": float(r[col]), "participants": ", ".join(who)})
                if len(group_windows) >= top:
                    break
        # Épisodes individuels (fenêtres consécutives fusionnées), hors moments déjà vus au niveau du groupe
        ind = []
        for p, g in pw[pw[col] >= ind_min].sort_values("window").groupby("participant_label"):
            run = []
            for _, r in g.iterrows():
                if run and r["window"] - run[-1]["window"] > 1:
                    ind.append(max(run, key=lambda x: x[col])); run = []
                run.append(r)
            if run:
                ind.append(max(run, key=lambda x: x[col]))
        ind = [r for r in ind if all(abs(r["window"] - w) >= min_sep for w in group_windows)]
        for r in sorted(ind, key=lambda x: -x[col])[:top_individual]:
            out.append({"moment": name, "niveau": "individuel", "time_s": float(r["start_s"]),
                        "valeur": float(r[col]), "participants": r["participant_label"]})
    km = pd.DataFrame(out, columns=["moment", "niveau", "time_s", "valeur", "participants"])
    km.insert(3, "temps", km["time_s"].map(mmss))
    return km.sort_values("time_s").reset_index(drop=True)


# ---------------------------------------------------------------------------
# 4. Résumé en français
# ---------------------------------------------------------------------------
ADJ = {"Neutre": "neutre", "Joie": "joyeuse", "Surprise": "marquée par la surprise",
       "Tristesse": "marquée par la tristesse", "Colère": "tendue (colère)", "Peur": "marquée par l'inquiétude",
       "Dégoût": "marquée par le rejet (dégoût)", "Positif": "positive", "Négatif": "négative"}


def _level(v, low, high, words=("faible", "modérée", "élevée")):
    return words[0] if v < low else words[1] if v < high else words[2]


def summary_text(df, meta, ps, gw, km, threshold, grouping=None, model_info=None) -> List[str]:
    gmap = GROUPINGS[grouping]
    acc = df[df["accepted"]]
    dist = acc["label_fr"].map(gmap).value_counts(normalize=True)
    paras = []
    paras.append(f"Réunion « {meta['source']} » : {duration_text(meta['duration_s'])} de vidéo analysée, "
                 f"{len(ps)} participant(s) identifié(s) de façon anonyme.")
    if dist.empty:
        paras.append("Aucune expression n'a atteint le seuil de confiance : le climat émotionnel ne peut pas être "
                     "décrit de façon fiable pour cette vidéo.")
        return paras
    first, second = dist.index[0], (dist.index[1] if len(dist) > 1 else None)
    s = f"La réunion a été majoritairement {ADJ.get(first, first.lower())} ({dist.iloc[0]:.0%} des expressions analysées)"
    s += f", suivie de {second.lower()} ({dist.iloc[1]:.0%})." if second else "."
    paras.append(s)
    pos, ten = np.nanmean(gw["positivite"]), np.nanmean(gw["tension"])
    climate = "plutôt positif" if pos >= 55 else "plutôt négatif" if pos < 45 else "globalement neutre"
    paras.append(f"Le climat général est {climate} (positivité moyenne {pos:.0f}/100) et la tension est "
                 f"{_level(ten, 8, 20)} ({ten:.0f}/100).")
    if km.empty:
        paras.append("Aucun pic émotionnel marqué n'a été détecté : l'ambiance est restée stable.")
    else:
        g, i = km[km["niveau"] == "groupe"], km[km["niveau"] == "individuel"]
        if not g.empty:
            parts = [f"{r['moment'].lower()} à {r['temps']}" + (f" (surtout {r['participants']})" if r["participants"] else "")
                     for _, r in g.iterrows()]
            paras.append("Moments clés du groupe : " + " ; ".join(parts) + ".")
        if not i.empty:
            parts = [f"{r['moment'].lower().replace('pic de ', '')} de {r['participants']} à {r['temps']}"
                     for _, r in i.iterrows()]
            paras.append("Épisodes individuels marqués : " + " ; ".join(parts) + ".")
    if len(ps) >= 2:
        e = ps.sort_values("expressivite", ascending=False).iloc[0]
        p = ps.sort_values("positivite", ascending=False).iloc[0]
        t = ps.sort_values("tension", ascending=False).iloc[0]
        if e["participant_label"] == p["participant_label"]:
            txt = (f"{e['participant_label']} a été le plus expressif ({e['expressivite']:.0%} d'expressions non neutres) "
                   f"et le plus positif ({p['positivite']:.0f}/100).")
        else:
            txt = (f"{e['participant_label']} a été le plus expressif ({e['expressivite']:.0%} d'expressions non neutres) ; "
                   f"{p['participant_label']} affiche la positivité la plus élevée ({p['positivite']:.0f}/100).")
        if t["tension"] >= 15:
            txt += f" {t['participant_label']} présente la tension la plus marquée ({t['tension']:.0f}/100)."
        low = ps[ps["presence_ratio"] < 0.5]["participant_label"].tolist()
        if low:
            txt += f" Présence à l'image inférieure à 50 % : {', '.join(low)}."
        paras.append(txt)
    rel = f"Fiabilité : {df['accepted'].mean():.0%} des visages analysés dépassent le seuil de confiance ({threshold})."
    if model_info and model_info.get("f1_per_class_test"):
        weak = [k for k, v in model_info["f1_per_class_test"].items() if v < 0.65]
        if weak:
            w = [x.lower() for x in weak]
            names = w[0] if len(w) == 1 else ", ".join(w[:-1]) + " et " + w[-1]
            rel += (f" L'émotion {names} est reconnue" if len(w) == 1 else f" Les émotions {names} sont reconnues") \
                + " avec moins de fiabilité par le modèle."
    paras.append(rel)
    paras.append("Rappel : les expressions faciales ne reflètent pas toujours l'état émotionnel réel des personnes. "
                 "Ces résultats sont des indicateurs agrégés, à interpréter avec prudence et jamais pour évaluer un individu.")
    return paras


# ---------------------------------------------------------------------------
# 5. Graphiques
# ---------------------------------------------------------------------------
def make_figures(df, ps, pw, gw, km, out_dir, window_s, grouping=None) -> Dict[str, Path]:
    import matplotlib
    import matplotlib.pyplot as plt
    from matplotlib.colors import ListedColormap
    from matplotlib.patches import Patch

    out_dir = Path(out_dir); out_dir.mkdir(parents=True, exist_ok=True)
    gmap = GROUPINGS[grouping]
    labels = list(dict.fromkeys(gmap[c] for c in CLASSES_FR))
    figs = {}

    # Courbe temporelle : répartition des émotions + positivité / tension + moments clés
    fig, axes = plt.subplots(2, 1, figsize=(12, 7), sharex=True, gridspec_kw={"height_ratios": [3, 2]})
    t = gw["start_s"] / 60
    stack = pd.DataFrame({lab: 0.0 for lab in labels}, index=gw.index)
    for c, fr in zip(CLASSES, CLASSES_FR):
        stack[gmap[fr]] += gw[f"P_{c}"].fillna(0)
    axes[0].stackplot(t, *[stack[l] for l in labels], labels=labels, colors=[COLORS[l] for l in labels], alpha=0.9)
    axes[0].set_ylim(0, 1); axes[0].set_ylabel("part (groupe)")
    axes[0].legend(loc="upper left", bbox_to_anchor=(1.01, 1)); axes[0].set_title("Évolution des émotions du groupe")
    axes[1].plot(t, gw["positivite"], "-o", ms=3, color="#2ecc71", label="positivité")
    axes[1].plot(t, gw["tension"], "-o", ms=3, color="#e74c3c", label="tension")
    axes[1].axhline(50, color="grey", lw=0.8, ls=":")
    for _, r in km[km["niveau"] == "groupe"].iterrows():
        axes[1].axvline(r["time_s"] / 60, color="#555", ls="--", lw=0.8)
        axes[1].text(r["time_s"] / 60, 97, r["moment"].replace("Pic de ", ""), rotation=90, va="top", fontsize=8)
    axes[1].set_ylim(0, 100); axes[1].set_ylabel("score /100"); axes[1].set_xlabel("temps (min)")
    axes[1].legend(loc="upper left", bbox_to_anchor=(1.01, 1))
    plt.tight_layout(); figs["courbe_temporelle"] = out_dir / "courbe_temporelle.png"
    fig.savefig(figs["courbe_temporelle"], dpi=130, bbox_inches="tight"); plt.close(fig)

    # Camembert
    acc = df[df["accepted"]]
    dist = acc["label_fr"].map(gmap).value_counts()
    fig, ax = plt.subplots(figsize=(7.5, 5))
    if not dist.empty:
        wedges, _, autotexts = ax.pie(dist.values, colors=[COLORS[l] for l in dist.index], startangle=90,
                                      counterclock=False, autopct=lambda p: f"{p:.0f}%" if p >= 4 else "",
                                      pctdistance=0.78, wedgeprops=dict(width=0.45, edgecolor="white"))
        ax.legend(wedges, [f"{l} ({v / dist.sum():.0%})" for l, v in dist.items()], loc="center left",
                  bbox_to_anchor=(1, 0.5))
    ax.set_title("Répartition des expressions (prédictions fiables)")
    figs["camembert"] = out_dir / "camembert.png"
    fig.savefig(figs["camembert"], dpi=130, bbox_inches="tight"); plt.close(fig)

    # Carte de chaleur participants x temps (émotion dominante par fenêtre)
    order = ps["participant_label"].tolist()
    n_w = int(gw["window"].max()) + 1
    cats = labels + ["incertain"]
    mat = np.full((len(order), n_w), np.nan)
    for _, r in pw.iterrows():
        if r["participant_label"] in order:
            lab = gmap.get(r["dominant"], r["dominant"]) if r["dominant"] else "incertain"
            mat[order.index(r["participant_label"]), int(r["window"])] = cats.index(lab if lab in cats else "incertain")
    cmap = ListedColormap([COLORS[l] for l in labels] + ["#f2f2f2"]); cmap.set_bad("white")
    fig, ax = plt.subplots(figsize=(12, 0.45 * len(order) + 1.8))
    ax.imshow(np.ma.masked_invalid(mat), aspect="auto", cmap=cmap, vmin=-0.5, vmax=len(cats) - 0.5,
              interpolation="nearest", extent=[0, n_w * window_s / 60, len(order), 0])
    ax.set_yticks(np.arange(len(order)) + 0.5, order); ax.grid(False)
    ax.set_xlabel("temps (min)"); ax.set_title(f"Émotion dominante par participant (fenêtres de {window_s:.0f} s ; blanc = absent)")
    ax.legend(handles=[Patch(color=COLORS[l], label=l) for l in labels] + [Patch(color="#f2f2f2", label="incertain")],
              loc="upper left", bbox_to_anchor=(1.01, 1))
    figs["carte_chaleur"] = out_dir / "carte_chaleur.png"
    fig.savefig(figs["carte_chaleur"], dpi=130, bbox_inches="tight"); plt.close(fig)

    # Scores par participant
    fig, ax = plt.subplots(figsize=(11, 0.5 * len(ps) + 2))
    y = np.arange(len(ps)); h = 0.27
    ax.barh(y - h, ps["engagement"], h, label="engagement", color="#3b6ea8")
    ax.barh(y, ps["positivite"], h, label="positivité", color="#2ecc71")
    ax.barh(y + h, ps["tension"], h, label="tension", color="#e74c3c")
    ax.set_yticks(y, ps["participant_label"]); ax.invert_yaxis(); ax.set_xlim(0, 100)
    ax.set_xlabel("score /100"); ax.legend(loc="upper left", bbox_to_anchor=(1.01, 1))
    ax.set_title("Indicateurs par participant")
    figs["scores_participants"] = out_dir / "scores_participants.png"
    fig.savefig(figs["scores_participants"], dpi=130, bbox_inches="tight"); plt.close(fig)
    return figs


# ---------------------------------------------------------------------------
# 6. Exports
# ---------------------------------------------------------------------------
def _register_font():
    """Police TrueType avec accents et symboles (DejaVu, fournie avec matplotlib)."""
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    try:
        import matplotlib.font_manager as fm
        regular = fm.findfont("DejaVu Sans")
        bold = fm.findfont(fm.FontProperties(family="DejaVu Sans", weight="bold"))
        pdfmetrics.registerFont(TTFont("DejaVu", regular))
        pdfmetrics.registerFont(TTFont("DejaVu-Bold", bold))
        return "DejaVu", "DejaVu-Bold"
    except Exception:  # noqa: BLE001
        return "Helvetica", "Helvetica-Bold"


def build_pdf(path, title, meta, paras, ps, km, figs, consolidation_log, threshold, window_s,
              grouping=None, model_info=None):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import cm
    from reportlab.platypus import (Image as RLImage, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table,
                                    TableStyle)

    font, bold = _register_font()
    ss = getSampleStyleSheet()
    st = {k: ParagraphStyle(k, parent=ss[p], fontName=f, **kw) for k, p, f, kw in [
        ("title", "Title", bold, {"fontSize": 18, "spaceAfter": 6}),
        ("h2", "Heading2", bold, {"fontSize": 13, "spaceBefore": 10, "spaceAfter": 4}),
        ("body", "BodyText", font, {"fontSize": 10, "leading": 14, "spaceAfter": 5}),
        ("small", "BodyText", font, {"fontSize": 8, "leading": 10, "textColor": colors.HexColor("#555555")}),
        ("cell", "BodyText", font, {"fontSize": 8, "leading": 10}),
    ]}
    W = A4[0] - 3.6 * cm

    def table(data, widths=None):
        data = [[Paragraph(str(c), st["cell"]) for c in row] for row in data]
        t = Table(data, colWidths=widths, repeatRows=1)
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e8eef6")),
                               ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#bbbbbb")),
                               ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
        return t

    def img(p, width=W):
        from PIL import Image as PILImage
        w, h = PILImage.open(p).size
        return RLImage(str(p), width=width, height=width * h / w)

    story = [Paragraph(title, st["title"]),
             Paragraph(f"Généré le {datetime.now().strftime('%d/%m/%Y à %H:%M')} — vidéo « {meta['source']} » "
                       f"({duration_text(meta['duration_s'])}) — {len(ps)} participant(s) anonymisé(s)", st["small"]),
             Spacer(1, 8), Paragraph("Résumé", st["h2"])]
    story += [Paragraph(p, st["body"]) for p in paras]
    story += [Paragraph("Évolution au cours de la réunion", st["h2"]), img(figs["courbe_temporelle"])]
    if not km.empty:
        story += [Spacer(1, 6), Paragraph("Moments clés", st["h2"]),
                  table([["Temps", "Moment", "Niveau", "Intensité", "Participants concernés"]] +
                        [[r["temps"], r["moment"], r["niveau"],
                          f"{r['valeur']:.0%}" if r["moment"] != "Pic de tension" else f"{r['valeur']:.0f}/100",
                          r["participants"] or "—"] for _, r in km.iterrows()],
                        [1.8 * cm, 3.4 * cm, 2.2 * cm, 2.2 * cm, W - 9.6 * cm])]
    story += [PageBreak(), Paragraph("Participants", st["h2"]), img(figs["carte_chaleur"]),
              Spacer(1, 6),
              table([["Participant", "Présence", "Émotion dominante", "Confiance moy.", "Engagement", "Positivité", "Tension"]] +
                    [[r["participant_label"], f"{r['presence_s']:.0f} s ({r['presence_ratio']:.0%})",
                      f"{r['dominant']}" + (f" ({r['dominant_share']:.0%})" if not np.isnan(r["dominant_share"]) else ""),
                      f"{r['confidence_mean']:.0%}", f"{r['engagement']:.0f}",
                      "—" if np.isnan(r["positivite"]) else f"{r['positivite']:.0f}",
                      "—" if np.isnan(r["tension"]) else f"{r['tension']:.0f}"] for _, r in ps.iterrows()]),
              Spacer(1, 6), img(figs["scores_participants"], W * 0.85),
              PageBreak(), Paragraph("Répartition globale", st["h2"]), img(figs["camembert"], W * 0.7),
              Paragraph("Méthode et définitions", st["h2"]),
              Paragraph(f"Détection des visages ({meta.get('detector', '?')}), suivi anonyme, reconnaissance de 7 "
                        f"expressions ({meta.get('model', '?')}, entraîné sur RAF-DB"
                        + (f", accuracy test {model_info['metrics_test']['acc']:.1%}" if model_info and model_info.get('metrics_test') else "")
                        + f"), lissage temporel, puis agrégation par fenêtres de {window_s:.0f} s. Seules les prédictions "
                        f"dont la confiance atteint {threshold} sont comptées dans les répartitions et les émotions dominantes ; "
                        "les scores continus (positivité, tension, courbes) utilisent les probabilités de toutes les "
                        "prédictions, qui expriment déjà leur incertitude.", st["body"])]
    story += [Paragraph(f"<b>{k.capitalize()}</b> : {v}", st["body"]) for k, v in DEFINITIONS.items()]
    if grouping:
        story.append(Paragraph("Les émotions négatives (peur, dégoût, tristesse, colère) sont regroupées en « Négatif » "
                               "car leur reconnaissance individuelle est moins fiable.", st["body"]))
    if consolidation_log is not None and not consolidation_log.empty:
        n_f = (consolidation_log["action"] == "fusion").sum(); n_r = (consolidation_log["action"] == "retrait").sum()
        story.append(Paragraph(f"Consolidation du suivi : {n_f} fusion(s) de morceaux de suivi et {n_r} retrait(s) "
                               "(images fixes ou présences trop courtes).", st["body"]))
    story += [Paragraph("Éthique et confidentialité", st["h2"]),
              Paragraph("Les expressions faciales ne reflètent pas toujours l'état émotionnel réel : une personne peut "
                        "sourire par politesse ou rester neutre en étant très impliquée. Les scores sont des indicateurs "
                        "statistiques, accompagnés de leur niveau de confiance, et ne doivent pas servir à juger ou évaluer "
                        "un individu.", st["body"]),
              Paragraph("Confidentialité (RGPD) : aucune image de visage n'est stockée dans ce rapport ni dans les fichiers "
                        "associés ; les participants sont identifiés par un numéro anonyme. L'analyse suppose le "
                        "consentement préalable des personnes filmées.", st["body"])]

    def footer(canvas, doc):
        canvas.saveState(); canvas.setFont(font, 7); canvas.setFillColor(colors.grey)
        canvas.drawString(1.8 * cm, 1.0 * cm, "Analyse des expressions faciales — indicateurs agrégés, anonymisés")
        canvas.drawRightString(A4[0] - 1.8 * cm, 1.0 * cm, f"page {doc.page}")
        canvas.restoreState()

    SimpleDocTemplate(str(path), pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.6 * cm,
                      bottomMargin=1.6 * cm, title=title).build(story, onFirstPage=footer, onLaterPages=footer)
    return Path(path)


def export_all(out_dir, meta, ps, pw, gw, km, paras, consolidation_log, params, model_info=None,
               recommendations=None) -> Dict[str, Path]:
    out_dir = Path(out_dir); out_dir.mkdir(parents=True, exist_ok=True)
    files = {"participants_csv": out_dir / "resume_participants.csv",
             "fenetres_groupe_csv": out_dir / "fenetres_groupe.csv",
             "fenetres_participants_csv": out_dir / "fenetres_participants.csv",
             "moments_cles_csv": out_dir / "moments_cles.csv",
             "json": out_dir / "rapport.json"}
    ps.round(4).to_csv(files["participants_csv"], index=False)
    gw.round(4).to_csv(files["fenetres_groupe_csv"], index=False)
    pw.round(4).to_csv(files["fenetres_participants_csv"], index=False)
    km.round(4).to_csv(files["moments_cles_csv"], index=False)
    report = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "video": meta["source"], "duration_s": meta["duration_s"], "n_participants": int(len(ps)),
        "summary": paras, "parameters": params,
        "recommendations": recommendations or [],
        "group": {"positivite_moy": float(np.nanmean(gw["positivite"])), "tension_moy": float(np.nanmean(gw["tension"])),
                  "expressivite_moy": float(np.nanmean(gw["expressivite"]))},
        "participants": json.loads(ps.round(4).to_json(orient="records", force_ascii=False)),
        "key_moments": json.loads(km.round(4).to_json(orient="records", force_ascii=False)),
        "consolidation": json.loads(consolidation_log.to_json(orient="records", force_ascii=False))
        if consolidation_log is not None else [],
        "definitions": DEFINITIONS, "model": (model_info or {}).get("run_name"),
        "ethics": "Les expressions faciales ne reflètent pas toujours l'état émotionnel réel.",
        "privacy": "Aucune image : statistiques anonymisées uniquement.",
    }
    with open(files["json"], "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False, default=str)
    return files


def mapping_table(df_consolidated: pd.DataFrame) -> pd.DataFrame:
    """Correspondance numéros du notebook 04 -> participants du rapport."""
    m = df_consolidated.groupby("participant_label").agg(
        participant=("participant", "first"),
        numeros_notebook_04=("participant_nb4", lambda s: ", ".join(f"#{int(x)}" for x in sorted(set(s)))),
        debut=("time_s", "min"), fin=("time_s", "max"))
    m["debut"] = m["debut"].map(mmss); m["fin"] = m["fin"].map(mmss)
    return m.sort_values("participant").drop(columns="participant")
