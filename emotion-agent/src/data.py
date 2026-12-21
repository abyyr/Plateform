# -*- coding: utf-8 -*-
"""
src/data.py — Données RAF-DB : index des images, transformations, Dataset, DataLoaders.

Module partagé par tous les notebooks (01 à 06) pour garantir que le prétraitement
utilisé à l'entraînement, à l'évaluation et en inférence vidéo est STRICTEMENT identique.

Conventions :
- Les CSV de split contiennent le NOM de fichier (colonne "image"), jamais un chemin
  absolu : le cache kagglehub change à chaque session Colab. Les chemins sont
  reconstruits avec build_image_index() (rglob).
- La colonne "label" est un entier 0..6 (= label RAF-DB d'origine - 1).
"""
from __future__ import annotations

import io
import json
import random
from pathlib import Path
from typing import Dict, Iterable, Optional

import numpy as np
import pandas as pd
import torch
from PIL import Image
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms as T

# ---------------------------------------------------------------------------
# Constantes
# ---------------------------------------------------------------------------
# Ordre des classes = label RAF-DB (1..7) - 1
CLASSES = ["Surprise", "Fear", "Disgust", "Happiness", "Sadness", "Anger", "Neutral"]
CLASSES_FR = ["Surprise", "Peur", "Dégoût", "Joie", "Tristesse", "Colère", "Neutre"]
RAW_LABEL_TO_NAME = {i + 1: name for i, name in enumerate(CLASSES)}

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]

IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".bmp")


# ---------------------------------------------------------------------------
# Reproductibilité
# ---------------------------------------------------------------------------
def set_seed(seed: int = 42, deterministic: bool = False) -> None:
    """Fixe toutes les graines (Python, NumPy, PyTorch CPU/GPU)."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    if deterministic:
        torch.backends.cudnn.deterministic = True
        torch.backends.cudnn.benchmark = False


def seed_worker(worker_id: int) -> None:
    """Graine distincte et reproductible pour chaque worker du DataLoader."""
    worker_seed = torch.initial_seed() % 2**32
    np.random.seed(worker_seed)
    random.seed(worker_seed)


# ---------------------------------------------------------------------------
# Index des images {nom de fichier: chemin}
# ---------------------------------------------------------------------------
def build_image_index(root, extensions: Iterable[str] = IMAGE_EXTENSIONS) -> Dict[str, Path]:
    """Parcourt récursivement `root` et renvoie {nom_fichier: chemin}.

    Ajoute aussi des clés de secours (nom sans le suffixe "_aligned" et sans
    extension) pour tolérer de légères différences entre CSV et disque.
    """
    root = Path(root)
    if not root.exists():
        raise FileNotFoundError(f"Dossier introuvable : {root}")
    extensions = tuple(e.lower() for e in extensions)
    index: Dict[str, Path] = {}
    aliases: Dict[str, Path] = {}
    for p in root.rglob("*"):
        if p.is_file() and p.suffix.lower() in extensions:
            index.setdefault(p.name, p)
            stem = p.stem
            aliases.setdefault(stem, p)
            aliases.setdefault(stem.replace("_aligned", ""), p)
    # Les noms exacts sont prioritaires sur les alias
    for k, v in aliases.items():
        index.setdefault(k, v)
    if not index:
        raise FileNotFoundError(f"Aucune image trouvée sous {root}")
    return index


def resolve_image_path(name: str, index: Dict[str, Path]) -> Optional[Path]:
    """Retrouve le chemin d'une image à partir de son nom (avec tolérance)."""
    name = str(name).strip()
    base = Path(name).name
    stem = Path(base).stem
    for key in (base, stem, stem.replace("_aligned", ""), f"{stem}_aligned.jpg"):
        if key in index:
            return index[key]
    return None


def add_paths(df: pd.DataFrame, index: Dict[str, Path], image_col: str = "image",
              drop_missing: bool = True) -> pd.DataFrame:
    """Ajoute une colonne "path" (reconstruite) à un DataFrame de split."""
    df = df.copy()
    df["path"] = df[image_col].map(lambda n: resolve_image_path(n, index))
    n_missing = int(df["path"].isna().sum())
    if n_missing:
        msg = f"{n_missing} image(s) introuvable(s) sur le disque"
        if drop_missing:
            print(f"[AVERTISSEMENT] {msg} -> lignes supprimées")
            df = df.dropna(subset=["path"]).reset_index(drop=True)
        else:
            raise FileNotFoundError(msg)
    df["path"] = df["path"].astype(str)
    return df


# ---------------------------------------------------------------------------
# Augmentations spécifiques "visioconférence"
# ---------------------------------------------------------------------------
class RandomJPEGCompression:
    """Recompresse l'image en JPEG avec une qualité aléatoire (artefacts de
    compression typiques des flux Zoom / Teams / Meet)."""

    def __init__(self, p: float = 0.3, quality_range=(30, 90)):
        self.p = p
        self.quality_range = quality_range

    def __call__(self, img: Image.Image) -> Image.Image:
        if torch.rand(1).item() >= self.p:
            return img
        q = int(torch.randint(self.quality_range[0], self.quality_range[1] + 1, (1,)).item())
        buffer = io.BytesIO()
        img.convert("RGB").save(buffer, format="JPEG", quality=q)
        buffer.seek(0)
        out = Image.open(buffer)
        out.load()
        return out.convert("RGB")

    def __repr__(self):
        return f"{self.__class__.__name__}(p={self.p}, quality_range={self.quality_range})"


class RandomLowResolution:
    """Simule une webcam basse résolution / un visage lointain : réduction de
    l'image d'un facteur aléatoire puis ré-agrandissement à la taille d'origine."""

    _INTERPOLATIONS = (Image.NEAREST, Image.BILINEAR, Image.BICUBIC)

    def __init__(self, p: float = 0.25, scale_range=(0.25, 0.6)):
        self.p = p
        self.scale_range = scale_range

    def __call__(self, img: Image.Image) -> Image.Image:
        if torch.rand(1).item() >= self.p:
            return img
        w, h = img.size
        lo, hi = self.scale_range
        s = lo + (hi - lo) * torch.rand(1).item()
        small = (max(8, int(w * s)), max(8, int(h * s)))
        i_down = int(torch.randint(0, len(self._INTERPOLATIONS), (1,)).item())
        i_up = int(torch.randint(0, len(self._INTERPOLATIONS), (1,)).item())
        img = img.resize(small, self._INTERPOLATIONS[i_down])
        return img.resize((w, h), self._INTERPOLATIONS[i_up])

    def __repr__(self):
        return f"{self.__class__.__name__}(p={self.p}, scale_range={self.scale_range})"


# ---------------------------------------------------------------------------
# Transformations
# ---------------------------------------------------------------------------
DEFAULT_AUG = {
    "crop_scale": (0.80, 1.0),
    "crop_ratio": (0.90, 1.10),
    "hflip_p": 0.5,
    "rotation_deg": 15,
    "color_jitter": {"brightness": 0.3, "contrast": 0.3, "saturation": 0.2, "hue": 0.02},
    "color_jitter_p": 0.8,
    "blur_p": 0.2,
    "blur_sigma": (0.1, 1.5),
    "lowres_p": 0.25,
    "lowres_scale": (0.25, 0.6),
    "jpeg_p": 0.3,
    "jpeg_quality": (30, 90),
    "erasing_p": 0.25,
    "erasing_scale": (0.02, 0.15),
}


def get_train_transforms(img_size: int = 224, mean=IMAGENET_MEAN, std=IMAGENET_STD,
                         aug: Optional[dict] = None) -> T.Compose:
    """Transformations d'ENTRAÎNEMENT (augmentation + dégradations visioconférence)."""
    a = {**DEFAULT_AUG, **(aug or {})}
    blur_kernel = 3 if img_size < 160 else 5  # noyau impair adapté à la taille
    return T.Compose([
        # Recadrage + redimensionnement à img_size (inclut le resize 100 -> 224)
        T.RandomResizedCrop(img_size, scale=tuple(a["crop_scale"]),
                            ratio=tuple(a["crop_ratio"]), antialias=True),
        T.RandomHorizontalFlip(p=a["hflip_p"]),
        T.RandomRotation(a["rotation_deg"]),
        T.RandomApply([T.ColorJitter(**a["color_jitter"])], p=a["color_jitter_p"]),
        T.RandomApply([T.GaussianBlur(blur_kernel, sigma=tuple(a["blur_sigma"]))], p=a["blur_p"]),
        RandomLowResolution(p=a["lowres_p"], scale_range=tuple(a["lowres_scale"])),
        RandomJPEGCompression(p=a["jpeg_p"], quality_range=tuple(a["jpeg_quality"])),
        T.ToTensor(),
        T.Normalize(mean, std),
        # Masquage aléatoire (simule occlusions : main, micro, lunettes...)
        T.RandomErasing(p=a["erasing_p"], scale=tuple(a["erasing_scale"]), value="random"),
    ])


def get_eval_transforms(img_size: int = 224, mean=IMAGENET_MEAN, std=IMAGENET_STD) -> T.Compose:
    """Transformations de VALIDATION / TEST / INFÉRENCE : resize + normalisation uniquement.
    Le resize est carré (img_size x img_size) : les recadrages de visages issus de la
    vidéo doivent passer par exactement cette fonction."""
    return T.Compose([
        T.Resize((img_size, img_size), antialias=True),
        T.ToTensor(),
        T.Normalize(mean, std),
    ])


def denormalize(tensor: torch.Tensor, mean=IMAGENET_MEAN, std=IMAGENET_STD) -> torch.Tensor:
    """Annule la normalisation pour l'affichage (renvoie des valeurs dans [0, 1])."""
    m = torch.tensor(mean, device=tensor.device).view(-1, 1, 1)
    s = torch.tensor(std, device=tensor.device).view(-1, 1, 1)
    return (tensor * s + m).clamp(0, 1)


# ---------------------------------------------------------------------------
# Dataset
# ---------------------------------------------------------------------------
class RAFDBDataset(Dataset):
    """Dataset PyTorch à partir d'un DataFrame contenant "path" et "label" (0..6)."""

    def __init__(self, df: pd.DataFrame, transform=None, return_name: bool = False):
        if "path" not in df.columns:
            raise ValueError("Le DataFrame doit contenir une colonne 'path' (voir add_paths).")
        self.paths = df["path"].astype(str).tolist()
        self.labels = df["label"].astype(int).tolist()
        self.names = df["image"].astype(str).tolist() if "image" in df.columns else self.paths
        self.transform = transform
        self.return_name = return_name

    def __len__(self) -> int:
        return len(self.paths)

    def __getitem__(self, idx: int):
        with Image.open(self.paths[idx]) as im:
            img = im.convert("RGB")
        if self.transform is not None:
            img = self.transform(img)
        label = self.labels[idx]
        if self.return_name:
            return img, label, self.names[idx]
        return img, label


def make_loader(dataset: Dataset, batch_size: int = 64, shuffle: bool = False,
                num_workers: int = 2, sampler=None, seed: int = 42,
                drop_last: bool = False) -> DataLoader:
    """DataLoader robuste pour Colab.

    persistent_workers=False : des workers persistants restent bloqués après
    l'interruption d'une cellule et font planter la suivante.
    """
    g = torch.Generator()
    g.manual_seed(seed)
    return DataLoader(
        dataset,
        batch_size=batch_size,
        shuffle=(shuffle and sampler is None),
        sampler=sampler,
        num_workers=num_workers,
        pin_memory=torch.cuda.is_available(),
        persistent_workers=False,
        prefetch_factor=(2 if num_workers > 0 else None),
        worker_init_fn=seed_worker,
        generator=g,
        drop_last=drop_last,
    )


# ---------------------------------------------------------------------------
# Chargement des splits + config
# ---------------------------------------------------------------------------
def load_config(splits_dir) -> dict:
    cfg_path = Path(splits_dir) / "config.json"
    if not cfg_path.exists():
        raise FileNotFoundError(f"{cfg_path} introuvable : exécuter d'abord le notebook 01.")
    with open(cfg_path, encoding="utf-8") as f:
        return json.load(f)


def load_splits(splits_dir, image_index: Dict[str, Path]) -> Dict[str, pd.DataFrame]:
    """Charge train/val/test depuis Drive/splits et reconstruit les chemins."""
    splits_dir = Path(splits_dir)
    out = {}
    for name in ("train", "val", "test"):
        csv = splits_dir / f"{name}_split.csv"
        if not csv.exists():
            raise FileNotFoundError(f"{csv} introuvable : exécuter d'abord le notebook 01.")
        out[name] = add_paths(pd.read_csv(csv), image_index)
    return out


def build_dataloaders(splits: Dict[str, pd.DataFrame], img_size: int = 224,
                      batch_size: int = 64, num_workers: int = 2, seed: int = 42,
                      mean=IMAGENET_MEAN, std=IMAGENET_STD, train_sampler=None,
                      aug: Optional[dict] = None):
    """Renvoie (datasets, loaders) pour train / val / test."""
    tf_train = get_train_transforms(img_size, mean, std, aug)
    tf_eval = get_eval_transforms(img_size, mean, std)
    datasets = {
        "train": RAFDBDataset(splits["train"], tf_train),
        "val": RAFDBDataset(splits["val"], tf_eval),
        "test": RAFDBDataset(splits["test"], tf_eval),
    }
    loaders = {
        "train": make_loader(datasets["train"], batch_size, shuffle=True,
                             num_workers=num_workers, sampler=train_sampler, seed=seed),
        "val": make_loader(datasets["val"], batch_size, num_workers=num_workers, seed=seed),
        "test": make_loader(datasets["test"], batch_size, num_workers=num_workers, seed=seed),
    }
    return datasets, loaders
