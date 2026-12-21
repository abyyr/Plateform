# -*- coding: utf-8 -*-
"""
src/models.py — Architectures pour la reconnaissance d'expressions faciales.

- baseline_cnn    : CNN simple entraîné de zéro (référence)
- mobilenet_v2    : transfer learning ImageNet (léger, adapté au temps réel)
- efficientnet_b0 : transfer learning ImageNet (bon compromis précision / vitesse)
- resnet50        : transfer learning ImageNet (le plus lourd)

Chaque modèle expose l'attribut `head_name` (nom du module de classification),
utilisé pour séparer backbone / tête (gel en étape 1, learning rates différents
en étape 2).
"""
from __future__ import annotations

from pathlib import Path
from typing import List, Tuple

import torch
import torch.nn as nn
from torchvision import models as tvm

AVAILABLE_MODELS = ["baseline_cnn", "mobilenet_v2", "efficientnet_b0", "resnet50"]


# ---------------------------------------------------------------------------
# CNN de référence
# ---------------------------------------------------------------------------
def _conv_block(c_in: int, c_out: int, dropout: float = 0.0) -> nn.Sequential:
    layers = [
        nn.Conv2d(c_in, c_out, 3, padding=1, bias=False), nn.BatchNorm2d(c_out), nn.ReLU(inplace=True),
        nn.Conv2d(c_out, c_out, 3, padding=1, bias=False), nn.BatchNorm2d(c_out), nn.ReLU(inplace=True),
        nn.MaxPool2d(2),
    ]
    if dropout > 0:
        layers.append(nn.Dropout2d(dropout))
    return nn.Sequential(*layers)


class BaselineCNN(nn.Module):
    """4 blocs convolutifs (32-64-128-256) + pooling global : fonctionne pour
    n'importe quelle taille d'entrée (112, 128, 224...)."""

    head_name = "classifier"

    def __init__(self, num_classes: int = 7, dropout: float = 0.4):
        super().__init__()
        self.features = nn.Sequential(
            _conv_block(3, 32), _conv_block(32, 64, 0.1),
            _conv_block(64, 128, 0.1), _conv_block(128, 256, 0.2),
        )
        self.pool = nn.AdaptiveAvgPool2d(1)
        self.classifier = nn.Sequential(
            nn.Flatten(), nn.Dropout(dropout), nn.Linear(256, 256), nn.ReLU(inplace=True),
            nn.Dropout(dropout), nn.Linear(256, num_classes),
        )

    def forward(self, x):
        return self.classifier(self.pool(self.features(x)))


# ---------------------------------------------------------------------------
# Construction des modèles
# ---------------------------------------------------------------------------
def build_model(name: str, num_classes: int = 7, pretrained: bool = True,
                dropout: float = 0.3) -> nn.Module:
    """Construit un modèle et remplace sa tête de classification."""
    if name == "baseline_cnn":
        model = BaselineCNN(num_classes)
    elif name == "mobilenet_v2":
        w = tvm.MobileNet_V2_Weights.IMAGENET1K_V2 if pretrained else None
        model = tvm.mobilenet_v2(weights=w)
        model.classifier = nn.Sequential(nn.Dropout(dropout),
                                         nn.Linear(model.classifier[1].in_features, num_classes))
        model.head_name = "classifier"
    elif name == "efficientnet_b0":
        w = tvm.EfficientNet_B0_Weights.IMAGENET1K_V1 if pretrained else None
        model = tvm.efficientnet_b0(weights=w)
        model.classifier = nn.Sequential(nn.Dropout(dropout),
                                         nn.Linear(model.classifier[1].in_features, num_classes))
        model.head_name = "classifier"
    elif name == "resnet50":
        w = tvm.ResNet50_Weights.IMAGENET1K_V2 if pretrained else None
        model = tvm.resnet50(weights=w)
        model.fc = nn.Sequential(nn.Dropout(dropout), nn.Linear(model.fc.in_features, num_classes))
        model.head_name = "fc"
    else:
        raise ValueError(f"Modèle inconnu '{name}'. Choix : {AVAILABLE_MODELS}")
    model.arch_name = name
    return model


def _is_head(param_name: str, head_name: str) -> bool:
    return param_name == head_name or param_name.startswith(head_name + ".")


def split_parameters(model: nn.Module) -> Tuple[List[nn.Parameter], List[nn.Parameter]]:
    """Renvoie (paramètres du backbone, paramètres de la tête)."""
    backbone, head = [], []
    for n, p in model.named_parameters():
        (head if _is_head(n, model.head_name) else backbone).append(p)
    return backbone, head


def set_backbone_trainable(model: nn.Module, trainable: bool) -> None:
    """Gèle / dégèle le backbone (la tête reste toujours entraînable)."""
    for n, p in model.named_parameters():
        p.requires_grad = True if _is_head(n, model.head_name) else trainable


def set_backbone_bn_eval(model: nn.Module) -> None:
    """Met les BatchNorm du backbone en mode eval (statistiques ImageNet figées)
    pendant l'étape 1, où seul la tête est entraînée."""
    for n, m in model.named_modules():
        if isinstance(m, nn.modules.batchnorm._BatchNorm) and not _is_head(n, model.head_name):
            m.eval()


def count_parameters(model: nn.Module) -> dict:
    total = sum(p.numel() for p in model.parameters())
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    return {"total": total, "trainable": trainable}


# ---------------------------------------------------------------------------
# Chargement d'un checkpoint (utilisé par les notebooks 03 à 06)
# ---------------------------------------------------------------------------
def load_model_from_checkpoint(path, device="cpu"):
    """Recharge un modèle sauvegardé par src.train.fit(). Renvoie (model, checkpoint)."""
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Checkpoint introuvable : {path}")
    ckpt = torch.load(path, map_location=device, weights_only=False)
    meta = ckpt.get("meta", {})
    model = build_model(ckpt["model_name"], meta.get("num_classes", 7), pretrained=False,
                        dropout=meta.get("dropout", 0.3))
    model.load_state_dict(ckpt["state_dict"])
    model.to(device).eval()
    return model, ckpt
