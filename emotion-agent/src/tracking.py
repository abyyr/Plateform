# -*- coding: utf-8 -*-
"""
src/tracking.py — Détection de visages, suivi anonyme et lissage temporel.

- FaceDetector     : YuNet (OpenCV, par défaut) ou Haar (secours, sans téléchargement)
- IoUTracker       : suivi par recouvrement (IoU) + distance des centres, appariement hongrois ;
                     identifiants anonymes "Participant 1, 2, ..." attribués à la confirmation
- TemporalSmoother : lissage des probabilités par participant (moyenne glissante ou vote majoritaire)

Les images sont en BGR (convention OpenCV) en entrée de FaceDetector.
"""
from __future__ import annotations

import urllib.request
from collections import deque
from pathlib import Path
from typing import Dict, List, Optional

import cv2
import numpy as np

try:
    from scipy.optimize import linear_sum_assignment
except ImportError:  # pragma: no cover
    linear_sum_assignment = None

YUNET_FILE = "face_detection_yunet_2023mar.onnx"
YUNET_URLS = [
    "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/" + YUNET_FILE,
    "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/" + YUNET_FILE,
]
HAAR_FILE = "haarcascade_frontalface_default.xml"
HAAR_URL = "https://raw.githubusercontent.com/opencv/opencv/4.x/data/haarcascades/" + HAAR_FILE


def _download(urls, dest: Path, min_bytes: int = 10_000) -> Path:
    """Télécharge le premier lien valide (un pointeur Git LFS de quelques octets est rejeté)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size >= min_bytes:
        return dest
    errors = []
    for url in urls:
        try:
            urllib.request.urlretrieve(url, dest)
            if dest.stat().st_size >= min_bytes:
                return dest
            errors.append(f"{url}: fichier trop petit")
        except Exception as e:  # noqa: BLE001
            errors.append(f"{url}: {e}")
    dest.unlink(missing_ok=True)
    raise RuntimeError("Téléchargement impossible :\n" + "\n".join(errors))


# ---------------------------------------------------------------------------
# Détection
# ---------------------------------------------------------------------------
class FaceDetector:
    """Détecteur de visages. detect(frame_bgr) -> np.ndarray (n, 5) : x1, y1, x2, y2, score."""

    def __init__(self, backend: str = "yunet", models_dir="models/face_detector",
                 score_threshold: float = 0.6, min_face: int = 24, max_side: int = 1280):
        self.backend = backend
        self.score_threshold = score_threshold
        self.min_face = min_face
        self.max_side = max_side          # l'image est réduite si plus grande (vitesse)
        models_dir = Path(models_dir)
        if backend == "yunet":
            if not hasattr(cv2, "FaceDetectorYN"):
                raise RuntimeError("OpenCV >= 4.5.4 requis pour YuNet (backend='haar' sinon).")
            path = _download(YUNET_URLS, models_dir / YUNET_FILE)
            self._net = cv2.FaceDetectorYN.create(str(path), "", (320, 320), score_threshold, 0.3, 5000)
            self._size = None
        elif backend == "haar":
            path = None
            if hasattr(cv2, "data"):
                p = Path(cv2.data.haarcascades) / HAAR_FILE
                path = p if p.exists() else None
            if path is None:
                path = _download([HAAR_URL], models_dir / HAAR_FILE)
            self._net = cv2.CascadeClassifier(str(path))
            if self._net.empty():
                raise RuntimeError("Impossible de charger le détecteur Haar.")
        else:
            raise ValueError("backend doit être 'yunet' ou 'haar'")

    def detect(self, frame_bgr: np.ndarray) -> np.ndarray:
        h, w = frame_bgr.shape[:2]
        scale = min(1.0, self.max_side / max(h, w))
        img = cv2.resize(frame_bgr, (int(w * scale), int(h * scale))) if scale < 1 else frame_bgr
        ih, iw = img.shape[:2]
        if self.backend == "yunet":
            if self._size != (iw, ih):
                self._net.setInputSize((iw, ih))
                self._size = (iw, ih)
            _, faces = self._net.detect(img)
            if faces is None or len(faces) == 0:
                return np.zeros((0, 5), dtype=np.float32)
            boxes = np.stack([faces[:, 0], faces[:, 1], faces[:, 0] + faces[:, 2],
                              faces[:, 1] + faces[:, 3], faces[:, -1]], axis=1)
        else:
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            ms = max(self.min_face, 20)
            r = self._net.detectMultiScale(gray, 1.1, 5, minSize=(int(ms * scale) or 1, int(ms * scale) or 1))
            if len(r) == 0:
                return np.zeros((0, 5), dtype=np.float32)
            r = np.asarray(r, dtype=np.float32)
            boxes = np.stack([r[:, 0], r[:, 1], r[:, 0] + r[:, 2], r[:, 1] + r[:, 3],
                              np.ones(len(r), dtype=np.float32)], axis=1)
        boxes[:, :4] /= scale
        boxes[:, [0, 2]] = boxes[:, [0, 2]].clip(0, w)
        boxes[:, [1, 3]] = boxes[:, [1, 3]].clip(0, h)
        side = np.minimum(boxes[:, 2] - boxes[:, 0], boxes[:, 3] - boxes[:, 1])
        keep = (side >= self.min_face) & (boxes[:, 4] >= self.score_threshold)
        return boxes[keep].astype(np.float32)


# ---------------------------------------------------------------------------
# Suivi
# ---------------------------------------------------------------------------
def iou_matrix(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    if len(a) == 0 or len(b) == 0:
        return np.zeros((len(a), len(b)))
    x1 = np.maximum(a[:, None, 0], b[None, :, 0]); y1 = np.maximum(a[:, None, 1], b[None, :, 1])
    x2 = np.minimum(a[:, None, 2], b[None, :, 2]); y2 = np.minimum(a[:, None, 3], b[None, :, 3])
    inter = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    area_a = (a[:, 2] - a[:, 0]) * (a[:, 3] - a[:, 1])
    area_b = (b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1])
    return inter / np.maximum(area_a[:, None] + area_b[None, :] - inter, 1e-9)


class Track:
    def __init__(self, track_id: int, box: np.ndarray, frame_idx: int):
        self.track_id = track_id
        self.box = box[:4].astype(np.float32)
        self.score = float(box[4]) if len(box) > 4 else 1.0
        self.hits, self.misses = 1, 0
        self.first_frame = self.last_frame = frame_idx
        self.participant: Optional[int] = None    # numéro anonyme attribué à la confirmation

    @property
    def label(self) -> str:
        return f"Participant {self.participant}" if self.participant else f"(piste {self.track_id})"


class IoUTracker:
    """Suivi multi-visages sans apparence : adapté aux vignettes de visioconférence (visages peu mobiles).

    - similarité = max(IoU, 0.5 x proximité des centres) -> tolère les petits déplacements ;
    - une piste est "confirmée" après `min_hits` détections et reçoit alors un numéro de participant ;
    - une piste non revue pendant `max_missed` images analysées est supprimée ;
    - ré-identification : un visage qui réapparaît au même endroit (vignette de visioconférence) moins de
      `reid_max_gap` images après sa disparition reprend son ancien numéro.
    """

    def __init__(self, min_similarity: float = 0.25, max_missed: int = 15, min_hits: int = 2,
                 reid_max_gap: int = 0):
        self.min_similarity, self.max_missed, self.min_hits = min_similarity, max_missed, min_hits
        self.reid_max_gap = reid_max_gap   # ré-identification par position (0 = désactivée)
        self.tracks: List[Track] = []
        self.lost: List[tuple] = []         # (numéro participant, dernière boîte, dernière image vue)
        self._next_track, self._next_participant = 1, 1

    def _similarity(self, tboxes, dboxes):
        iou = iou_matrix(tboxes, dboxes)
        if len(tboxes) == 0 or len(dboxes) == 0:
            return iou
        tc = (tboxes[:, :2] + tboxes[:, 2:4]) / 2; dc = (dboxes[:, :2] + dboxes[:, 2:4]) / 2
        tsize = np.sqrt((tboxes[:, 2] - tboxes[:, 0]) * (tboxes[:, 3] - tboxes[:, 1]))
        dist = np.linalg.norm(tc[:, None] - dc[None], axis=2) / np.maximum(tsize[:, None], 1)
        return np.maximum(iou, 0.5 * np.clip(1 - dist, 0, 1))

    def update(self, detections: np.ndarray, frame_idx: int):
        """Renvoie la liste (piste, indice de détection) des pistes CONFIRMÉES vues sur cette image."""
        dets = np.asarray(detections, dtype=np.float32).reshape(-1, 5)
        tboxes = np.array([t.box for t in self.tracks], dtype=np.float32).reshape(-1, 4)
        sim = self._similarity(tboxes, dets[:, :4])
        matches, used_t, used_d = [], set(), set()
        if sim.size:
            if linear_sum_assignment is not None:
                rows, cols = linear_sum_assignment(-sim)
            else:  # appariement glouton
                order = np.dstack(np.unravel_index(np.argsort(-sim, axis=None), sim.shape))[0]
                rows, cols, seen_r, seen_c = [], [], set(), set()
                for r, c in order:
                    if r not in seen_r and c not in seen_c:
                        rows.append(r); cols.append(c); seen_r.add(r); seen_c.add(c)
            for r, c in zip(rows, cols):
                if sim[r, c] >= self.min_similarity:
                    matches.append((r, c)); used_t.add(r); used_d.add(c)
        for r, c in matches:
            t = self.tracks[r]
            t.box = 0.3 * t.box + 0.7 * dets[c, :4]       # léger lissage de la boîte
            t.score = float(dets[c, 4]); t.hits += 1; t.misses = 0; t.last_frame = frame_idx
        for i, t in enumerate(self.tracks):
            if i not in used_t:
                t.misses += 1
        for j in range(len(dets)):
            if j not in used_d:
                self.tracks.append(Track(self._next_track, dets[j], frame_idx))
                self._next_track += 1
                matches.append((len(self.tracks) - 1, j))
        # Confirmation et numérotation anonyme
        out = []
        for r, c in matches:
            t = self.tracks[r]
            if t.participant is None and t.hits >= self.min_hits:
                t.participant = self._reidentify(t, frame_idx)
                if t.participant is None:
                    t.participant = self._next_participant
                    self._next_participant += 1
            if t.participant is not None:
                out.append((t, c))
        for t in self.tracks:
            if t.misses > self.max_missed and t.participant is not None and self.reid_max_gap > 0:
                self.lost.append((t.participant, t.box.copy(), t.last_frame))
        self.tracks = [t for t in self.tracks if t.misses <= self.max_missed]
        return out

    def _reidentify(self, track: Track, frame_idx: int) -> Optional[int]:
        """Numéro d'un participant perdu récemment au même endroit, sinon None."""
        active = {t.participant for t in self.tracks if t.participant is not None}
        self.lost = [l for l in self.lost
                     if frame_idx - l[2] <= self.reid_max_gap and l[0] not in active]
        if not self.lost:
            return None
        sims = self._similarity(np.array([l[1] for l in self.lost]), track.box[None])[:, 0]
        i = int(sims.argmax())
        if sims[i] >= self.min_similarity:
            return self.lost.pop(i)[0]
        return None

    @property
    def n_participants(self) -> int:
        return self._next_participant - 1


# ---------------------------------------------------------------------------
# Lissage temporel
# ---------------------------------------------------------------------------
class TemporalSmoother:
    """Lissage par participant sur les `window` dernières prédictions.
    mode="moyenne" : moyenne des probabilités ; mode="vote" : fréquence de chaque classe prédite."""

    def __init__(self, num_classes: int, window: int = 5, mode: str = "moyenne"):
        if mode not in ("moyenne", "vote"):
            raise ValueError("mode doit être 'moyenne' ou 'vote'")
        self.num_classes, self.window, self.mode = num_classes, window, mode
        self.history: Dict[int, deque] = {}

    def update(self, key: int, probs: np.ndarray) -> np.ndarray:
        h = self.history.setdefault(key, deque(maxlen=self.window))
        h.append(np.asarray(probs, dtype=np.float64))
        arr = np.stack(h)
        if self.mode == "moyenne":
            return arr.mean(0)
        votes = np.bincount(arr.argmax(1), minlength=self.num_classes).astype(np.float64)
        # départage par la probabilité moyenne, pour une "confiance" interprétable
        return 0.5 * votes / votes.sum() + 0.5 * arr.mean(0)
