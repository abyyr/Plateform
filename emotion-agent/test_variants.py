# -*- coding: utf-8 -*-
"""Compare des variantes de prétraitement sur une photo : python test_variants.py photo.jpg"""
import sys
from pathlib import Path

import cv2

from src.inference import EmotionPredictor, crop_face
from src.tracking import FaceDetector

ROOT = Path(__file__).resolve().parent
pred = EmotionPredictor(ROOT / "models" / "best_model.pt", use_tta=False, threshold=0.5)
det = FaceDetector("yunet", models_dir=ROOT / "models" / "face_detector", min_face=40, max_side=640)

bgr = cv2.imread(sys.argv[1])
if bgr is None:
    raise SystemExit(f"Impossible de lire l'image : {sys.argv[1]}")
rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
dets = det.detect(bgr)
if len(dets) == 0:
    raise SystemExit("Aucun visage détecté sur cette photo.")
box = dets[int(((dets[:, 2] - dets[:, 0]) * (dets[:, 3] - dets[:, 1])).argmax())]
h, w = rgb.shape[:2]
print(f"visage détecté : {int(box[2] - box[0])} x {int(box[3] - box[1])} px\n")

variants = {
    "RGB, marge 0.2 (comme l'agent)": lambda: crop_face(rgb, box[:4], 0.2),
    "RGB, marge 0": lambda: crop_face(rgb, box[:4], 0.0),
    "BGR (couleurs inversées)": lambda: crop_face(bgr, box[:4], 0.2),
    "RGB, image miroir": lambda: crop_face(cv2.flip(rgb, 1), box[:4], 0.2),
    "image entière": lambda: crop_face(rgb, [0, 0, w, h], 0.0),
}
for name, make in variants.items():
    p = pred.predict([make()])[0]
    k = int(p.argmax())
    print(f"{name:<34} {pred.classes_fr[k]:<10} {float(p[k]):.0%}")