# -*- coding: utf-8 -*-
"""
src/inference.py — Chargement du modèle final et prédiction d'émotions sur des visages.

Utilisé par les notebooks 03 (images réelles), 04 (pipeline vidéo) et 06 (application).
Le prétraitement est EXACTEMENT celui de l'évaluation (src.data.get_eval_transforms).

Exemple :
    from src.inference import EmotionPredictor, crop_face
    predictor = EmotionPredictor(MODELS_DIR / "best_model.pt")
    face = crop_face(frame_rgb, (x1, y1, x2, y2), margin=0.2)   # image RGB (pas BGR !)
    result = predictor.predict_labels([face])[0]
    # {'label': 'Happiness', 'label_fr': 'Joie', 'confidence': 0.93, 'accepted': True, 'probs': [...]}
"""
from __future__ import annotations

from pathlib import Path
from typing import List, Optional, Sequence, Union

import numpy as np
import torch
from PIL import Image

from .data import IMAGENET_MEAN, IMAGENET_STD, get_eval_transforms
from .models import build_model

ImageLike = Union[Image.Image, np.ndarray]


# ---------------------------------------------------------------------------
# Calibration (température + biais par classe)
# ---------------------------------------------------------------------------
def calibrate_probs(probs: np.ndarray, temperature: float = 1.0,
                    class_bias: Optional[Sequence[float]] = None) -> np.ndarray:
    """Applique la mise à l'échelle par température puis un biais additif par classe
    (en log-probabilité). temperature=1 et biais nuls -> probabilités inchangées."""
    logp = np.log(np.clip(probs, 1e-8, 1.0)) / float(temperature)
    if class_bias is not None:
        logp = logp + np.asarray(class_bias, dtype=np.float64)
    logp = logp - logp.max(axis=1, keepdims=True)
    e = np.exp(logp)
    return e / e.sum(axis=1, keepdims=True)


# ---------------------------------------------------------------------------
# Recadrage d'un visage
# ---------------------------------------------------------------------------
def crop_face(image_rgb: np.ndarray, box, margin: float = 0.2, square: bool = True,
              scale: Optional[float] = None, shift: float = 0.0) -> Image.Image:
    """Découpe un visage dans une image RGB (H, W, 3) à partir d'une boîte (x1, y1, x2, y2).

    Mode classique (scale=None) : marge relative autour de la boîte, recadrage carré si square=True.
    Mode réglé (scale donné) : carré de côté max(largeur, hauteur) * scale, centré sur le visage,
    décalé verticalement de shift * hauteur de la boîte (shift > 0 = vers le bas, ce qui coupe le front).
    """
    h, w = image_rgb.shape[:2]
    x1, y1, x2, y2 = [float(v) for v in box]
    bw, bh = x2 - x1, y2 - y1
    cx, cy = x1 + bw / 2, y1 + bh / 2
    if scale is not None:
        cy += shift * bh
        bw = bh = max(bw, bh) * scale
    elif square:
        side = max(bw, bh) * (1 + 2 * margin)
        bw = bh = side
    else:
        bw, bh = bw * (1 + 2 * margin), bh * (1 + 2 * margin)
    nx1, ny1 = int(max(0, round(cx - bw / 2))), int(max(0, round(cy - bh / 2)))
    nx2, ny2 = int(min(w, round(cx + bw / 2))), int(min(h, round(cy + bh / 2)))
    if nx2 <= nx1 or ny2 <= ny1:
        raise ValueError(f"Boîte de visage invalide : {box}")
    return Image.fromarray(np.ascontiguousarray(image_rgb[ny1:ny2, nx1:nx2]))

# ---------------------------------------------------------------------------
# Prédicteur
# ---------------------------------------------------------------------------
class EmotionPredictor:
    """Charge best_model.pt (exporté par le notebook 03) et prédit l'émotion de visages."""

    def __init__(self, model_path, device: Optional[str] = None, use_tta: Optional[bool] = None,
                 apply_calibration: bool = True, threshold: Optional[float] = None):
        model_path = Path(model_path)
        if not model_path.exists():
            raise FileNotFoundError(f"{model_path} introuvable : exécuter le notebook 03.")
        self.device = torch.device(device or ("cuda" if torch.cuda.is_available() else "cpu"))
        ckpt = torch.load(model_path, map_location="cpu", weights_only=False)
        self.meta = ckpt["meta"]
        self.model_name = self.meta.get("arch", ckpt["model_name"])   # architecture de base
        n = self.meta["num_classes"]
        self.model = build_model(self.model_name, n, pretrained=False, dropout=self.meta.get("dropout", 0.3))
        self.model.load_state_dict(ckpt["state_dict"])
        self.model.to(self.device).eval()

        inf = ckpt.get("inference", {})
        self.use_tta = inf.get("use_tta", False) if use_tta is None else use_tta
        self.temperature = inf.get("temperature", 1.0) if apply_calibration else 1.0
        self.class_bias = np.asarray(inf.get("class_bias", [0.0] * n)) if apply_calibration else np.zeros(n)
        self.threshold = inf.get("threshold", 0.0) if threshold is None else threshold
        self.classes = self.meta["classes"]
        self.classes_fr = self.meta.get("classes_fr", self.classes)
        self.img_size = self.meta["img_size"]
        self.transform = get_eval_transforms(self.img_size, self.meta.get("mean", IMAGENET_MEAN),
                                             self.meta.get("std", IMAGENET_STD))

    def _to_tensor(self, faces: Sequence[ImageLike]) -> torch.Tensor:
        batch = []
        for f in faces:
            if isinstance(f, np.ndarray):
                f = Image.fromarray(f)
            batch.append(self.transform(f.convert("RGB")))
        return torch.stack(batch).to(self.device)

    @torch.no_grad()
    def predict_raw(self, faces: Sequence[ImageLike]) -> np.ndarray:
        """Probabilités brutes du modèle (avec TTA si activée), sans calibration."""
        if len(faces) == 0:
            return np.zeros((0, len(self.classes)), dtype=np.float32)
        x = self._to_tensor(faces)
        with torch.autocast(self.device.type, dtype=torch.float16, enabled=self.device.type == "cuda"):
            p = torch.softmax(self.model(x).float(), 1)
            if self.use_tta:
                p = (p + torch.softmax(self.model(torch.flip(x, dims=[3])).float(), 1)) / 2
        return p.cpu().numpy()

    def predict(self, faces: Sequence[ImageLike]) -> np.ndarray:
        """Probabilités calibrées (n_visages, n_classes)."""
        return calibrate_probs(self.predict_raw(faces), self.temperature, self.class_bias)

    def predict_labels(self, faces: Sequence[ImageLike]) -> List[dict]:
        """Une prédiction par visage. `accepted=False` si la confiance < seuil."""
        probs = self.predict(faces)
        out = []
        for p in probs:
            k = int(p.argmax())
            conf = float(p[k])
            out.append({"label": self.classes[k], "label_fr": self.classes_fr[k], "class_id": k,
                        "confidence": conf, "accepted": conf >= self.threshold,
                        "probs": p.astype(float).tolist()})
        return out
