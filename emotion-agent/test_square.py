# -*- coding: utf-8 -*-
"""Teste des recadrages carrés sur plusieurs photos.
Usage : python test_square.py photo1.jpeg photo2.jpeg ...
Le nom du fichier indique l'émotion attendue : neutre -> Neutre, sourire -> Joie, surprise -> Surprise.
"""
import sys
from pathlib import Path

import cv2

from src.inference import EmotionPredictor
from src.tracking import FaceDetector

ROOT = Path(__file__).resolve().parent
pred = EmotionPredictor(ROOT / "models" / "best_model.pt", use_tta=False, threshold=0.5)
det = FaceDetector("yunet", models_dir=ROOT / "models" / "face_detector", min_face=40, max_side=640)

SCALES = (0.6, 0.7, 0.8)
SHIFTS = (0.05, 0.08, 0.10, 0.15)  # décalage vertical vers le bas, en fraction de la hauteur du visage

EXPECTED = {"neutre": "neutre", "sourire": "joie", "surprise": "surprise"}


def expected_label(path):
    name = Path(path).stem.lower()
    for key, label in EXPECTED.items():
        if key in name:
            return label
    return None


def square(rgb, box, scale, dy=0.0):
    """Carré centré sur le visage, côté = max(largeur, hauteur) * scale."""
    x1, y1, x2, y2 = box
    H, W = rgb.shape[:2]
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2 + dy * (y2 - y1)
    s = max(x2 - x1, y2 - y1) * scale / 2
    a, b = int(max(cx - s, 0)), int(max(cy - s, 0))
    c, d = int(min(cx + s, W)), int(min(cy + s, H))
    return rgb[b:d, a:c]


def load(path):
    bgr = cv2.imread(path)
    if bgr is None:
        print(f"Impossible de lire l'image : {path}")
        return None
    dets = det.detect(bgr)
    if len(dets) == 0:
        print(f"Aucun visage détecté : {path}")
        return None
    areas = (dets[:, 2] - dets[:, 0]) * (dets[:, 3] - dets[:, 1])
    box = dets[int(areas.argmax())][:4]
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), box


def predict(rgb, box, scale, dy):
    crop = square(rgb, box, scale, dy)
    if crop.size == 0:
        return "vide", 0.0
    p = pred.predict([crop])[0]
    k = int(p.argmax())
    return pred.classes_fr[k], float(p[k])


if len(sys.argv) < 2:
    raise SystemExit("Usage : python test_square.py photo1.jpeg [photo2.jpeg ...]")

photos = []
for arg in sys.argv[1:]:
    data = load(arg)
    if data:
        photos.append((Path(arg).stem, expected_label(arg), data))
if not photos:
    raise SystemExit("Aucune photo utilisable.")

# En-tête
head = f"{'cadrage':<18}" + "".join(f"{name[:16]:<20}" for name, _, _ in photos)
print("\n" + head)
print("-" * len(head))

good = []
for scale in SCALES:
    for dy in SHIFTS:
        cells, ok_all = [], True
        for name, expected, (rgb, box) in photos:
            label, conf = predict(rgb, box, scale, dy)
            cells.append(f"{label} {conf:.0%}")
            if expected and label.lower() != expected:
                ok_all = False
        line = f"x{scale:<4} dy {dy:<8}" + "".join(f"{c:<20}" for c in cells)
        if ok_all:
            line += "<== OK"
            good.append((scale, dy))
        print(line)

print()
if good:
    print("Cadrages où toutes les photos donnent l'émotion attendue :")
    for scale, dy in good:
        print(f"  taille x{scale}  décalage {dy}")
else:
    print("Aucun cadrage ne donne l'émotion attendue sur toutes les photos.")