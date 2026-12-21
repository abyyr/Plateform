# -*- coding: utf-8 -*-
"""
emotion_agent.py — Agent d'analyse des expressions faciales pour une salle LiveKit.

L'agent rejoint la salle comme participant INVISIBLE (il ne publie ni audio ni vidéo), reçoit le flux
caméra de chaque participant SÉPARÉMENT, applique le modèle (src/inference.py), envoie des statistiques
en direct à l'enseignant (canal de données LiveKit) et génère le rapport (src/report.py) à la fin.

Lancement :
    python emotion_agent.py --url wss://votre-serveur.livekit --room cours-123
    (LIVEKIT_API_KEY et LIVEKIT_API_SECRET dans les variables d'environnement)

Conventions avec la plateforme (attributs LiveKit des participants) :
    emotion_consent = "true"     -> le participant a accepté l'analyse (sinon il n'est PAS analysé)
    role            = "teacher"  -> reçoit les statistiques en direct et peut terminer l'analyse
Messages de données (topic "emotion-control", envoyés par l'enseignant) :
    {"action": "end"}            -> termine l'analyse et génère le rapport

Confidentialité : aucune image n'est enregistrée ; les participants sont pseudonymisés
("Participant 1, 2, ...") ; la correspondance avec les identités LiveKit reste en mémoire.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import signal
import sys
import time
from datetime import datetime
from pathlib import Path

import cv2
import matplotlib
matplotlib.use("Agg")
import numpy as np
import pandas as pd
from livekit import api, rtc

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import src.report as R                                    # noqa: E402
from src.inference import EmotionPredictor, crop_face     # noqa: E402
from src.tracking import FaceDetector, TemporalSmoother   # noqa: E402
from src.suggestions import SuggestionEngine, load_config  # noqa: E402
TEACHER_IDENTITIES = {
    i.strip() for i in os.environ.get("EMOTION_TEACHER_IDENTITIES", "").split(",") if i.strip()
}

log = logging.getLogger("emotion-agent")
AGENT_IDENTITY = "emotion-analyzer"


class EmotionSession:
    """État d'une séance analysée : dernières images reçues, statistiques, rapport."""

    def __init__(self, room: rtc.Room, room_name: str, args, predictor: EmotionPredictor, detector):
        self.room, self.room_name, self.args = room, room_name, args
        self.predictor, self.detector = predictor, detector
        self.classes, self.classes_fr = predictor.classes, predictor.classes_fr
        self.latest: dict[str, tuple] = {}         # identité -> (VideoFrame, horodatage de réception)
        self.pseudo: dict[str, int] = {}           # identité -> numéro anonyme (mémoire uniquement)
        self.rows: list[dict] = []
        self.smoother = TemporalSmoother(len(self.classes), max(1, int(round(args.smoothing_s * args.fps))))
        self.tasks: set[asyncio.Task] = set()
        self.t_start = time.monotonic()
        self.tick = 0
        self.ended = asyncio.Event()
        self.timing = []
        self.suggest = None
        if args.suggestions != "off":
            self.suggest = SuggestionEngine(load_config(args.suggestions), args.live_interval_s, self.classes_fr)
            log.info("Suggestions en direct : profil « %s »", args.suggestions)

    # ----------------------------------------------------------------- participants
    def has_consent(self, identity: str) -> bool:
        if not self.args.require_consent:
            return True
        p = self.room.remote_participants.get(identity)
        return bool(p) and p.attributes.get("emotion_consent", "").lower() in ("true", "1", "oui", "yes")

    def teachers(self) -> list[str]:
        return [p.identity for p in self.room.remote_participants.values()
                if p.identity in TEACHER_IDENTITIES]

    def label(self, identity: str) -> tuple[int, str]:
        if identity not in self.pseudo:
            self.pseudo[identity] = len(self.pseudo) + 1
            log.info("Nouveau participant analysé : Participant %d", self.pseudo[identity])
        k = self.pseudo[identity]
        return k, f"Participant {k}"

    # ----------------------------------------------------------------- réception vidéo
    def on_track(self, track: rtc.Track, publication: rtc.RemoteTrackPublication,
                 participant: rtc.RemoteParticipant):
        if track.kind != rtc.TrackKind.KIND_VIDEO or publication.source == rtc.TrackSource.SOURCE_SCREENSHARE:
            return
        task = asyncio.create_task(self.read_frames(track, participant.identity))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    async def read_frames(self, track: rtc.Track, identity: str):
        stream = rtc.VideoStream(track, format=rtc.VideoBufferType.RGBA)
        try:
            async for event in stream:
                self.latest[identity] = (event.frame, time.monotonic())   # on garde seulement la dernière
        finally:
            await stream.aclose()
            self.latest.pop(identity, None)

    # ----------------------------------------------------------------- analyse
    def process(self, frames: dict[str, "rtc.VideoFrame"], time_s: float, tick: int) -> list[dict]:
        """Calcul (exécuté hors de la boucle asyncio) : 1 visage par flux caméra, prédiction groupée."""
        t0 = time.perf_counter()
        crops, meta = [], []
        for identity, frame in frames.items():
            rgb = np.frombuffer(frame.data, dtype=np.uint8).reshape(frame.height, frame.width, 4)[:, :, :3]
            if self.detector is None:                       # mode test : image entière
                box = np.array([0, 0, frame.width, frame.height, 1.0], dtype=np.float32)
            else:
                dets = self.detector.detect(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
                if len(dets) == 0:
                    continue                                # visage absent (caméra détournée...)
                areas = (dets[:, 2] - dets[:, 0]) * (dets[:, 3] - dets[:, 1])
                box = dets[int(areas.argmax())]             # le plus grand visage = le participant
            try:
                if self.detector is None:                   # mode test : image entière, sans réglage
                    crop = crop_face(rgb, box[:4], 0.0)
                else:
                    crop = crop_face(rgb, box[:4], self.args.margin,
                                     scale=self.args.crop_scale, shift=self.args.crop_shift)
                crops.append(crop)
                meta.append((identity, box))
            except ValueError:
                pass
        probs = self.predictor.predict(crops) if crops else []
        rows = []
        for (identity, box), p in zip(meta, probs):
            k, lab = self.label(identity)
            sp = self.smoother.update(k, p)
            c, rc = int(sp.argmax()), int(p.argmax())
            x1, y1, x2, y2, score = [float(v) for v in box]
            row = {"time_s": round(time_s, 3), "frame_idx": tick, "participant": k, "participant_label": lab,
                   "x1": round(x1), "y1": round(y1), "x2": round(x2), "y2": round(y2),
                   "face_px": round(min(x2 - x1, y2 - y1)), "det_score": round(score, 3),
                   "raw_label": self.classes[rc], "raw_confidence": round(float(p[rc]), 4),
                   "label": self.classes[c], "label_fr": self.classes_fr[c],
                   "confidence": round(float(sp[c]), 4), "accepted": float(sp[c]) >= self.args.threshold}
            row.update({f"p_{n}": round(float(v), 4) for n, v in zip(self.classes, p)})
            row.update({f"s_{n}": round(float(v), 4) for n, v in zip(self.classes, sp)})
            rows.append(row)
        self.timing.append({"tick": tick, "faces": len(crops), "ms": 1000 * (time.perf_counter() - t0)})
        return rows

    async def analysis_loop(self):
        period = 1.0 / self.args.fps
        next_t = time.monotonic()
        while not self.ended.is_set():
            now = time.monotonic()
            frames = {i: f for i, (f, t) in list(self.latest.items())
                      if now - t < 2.0 and self.has_consent(i)}     # flux actif + consentement
            if frames:
                time_s = now - self.t_start
                rows = await asyncio.to_thread(self.process, frames, time_s, self.tick)
                self.rows.extend(rows)
            self.tick += 1
            next_t += period
            await asyncio.sleep(max(0.0, next_t - time.monotonic()))

    # ----------------------------------------------------------------- statistiques en direct
    def live_summary(self) -> dict:
        horizon = (time.monotonic() - self.t_start) - self.args.live_interval_s
        recent = [r for r in self.rows if r["time_s"] >= horizon]
        out = {"type": "emotion_stats", "time_s": round(time.monotonic() - self.t_start, 1),
               "participants": [], "group": {}}
        if not recent:
            return out
        df = pd.DataFrame(recent)
        cols = [f"s_{c}" for c in self.classes]
        for lab, g in df.groupby("participant_label"):
            p = pd.Series(g[cols].mean().values, index=self.classes)
            sc = R.scores_from_probs(p / p.sum())
            acc = g[g["accepted"]]
            out["participants"].append({
                "participant": lab,
                "emotion": acc["label_fr"].mode().iat[0] if not acc.empty else "incertain",
                "confiance": round(float(g["confidence"].mean()), 2),
                "positivite": round(sc["positivite"], 1), "tension": round(sc["tension"], 1)})
        out["group"] = {k: round(float(np.mean([p[k] for p in out["participants"]])), 1)
                        for k in ("positivite", "tension")}
        return out

    async def publish(self, obj: dict, dest: list[str]):
        """Envoie un message JSON aux enseignants uniquement."""
        await self.room.local_participant.publish_data(json.dumps(obj, ensure_ascii=False), reliable=True,
                                                       destination_identities=dest, topic="emotion-stats")

    async def live_loop(self):
        while not self.ended.is_set():
            await asyncio.sleep(self.args.live_interval_s)
            dest = self.teachers()
            if dest and self.rows:
                summary = self.live_summary()
                await self.publish(summary, dest)
                if self.suggest:
                    sug = self.suggest.add_point(summary["time_s"], summary)
                    if sug:
                        log.info("Suggestion %s (%s)%s : %s", sug["id"], sug["signal"],
                                 " [relance]" if sug["reminder"] else "", sug["explanation"])
                        await self.publish(sug, dest)

    def on_data(self, packet: rtc.DataPacket):
        if packet.topic != "emotion-control" or packet.participant is None:
            return
        if packet.participant.identity not in self.teachers():
            log.warning("Commande ignorée : %s n'a pas le rôle enseignant", packet.participant.identity)
            return
        try:
            msg = json.loads(bytes(packet.data).decode("utf-8"))
        except Exception:  # noqa: BLE001
            return
        action = msg.get("action")
        if action == "end":
            log.info("Fin demandée par l'enseignant")
            self.ended.set()
        elif action == "decision" and self.suggest:
            sid, dec = str(msg.get("id", "")), str(msg.get("decision", ""))
            ok = self.suggest.on_decision(sid, dec, time.monotonic() - self.t_start)
            if ok:
                log.info("Décision de l'enseignant sur la suggestion %s : %s", sid, dec)
            else:
                log.warning("Décision ignorée (suggestion %s inconnue, expirée ou décision invalide : %s)", sid, dec)

    # ----------------------------------------------------------------- rapport
    def build_report(self) -> Path | None:
        if not self.rows:
            log.warning("Aucune donnée : pas de rapport (personne n'a donné son accord, ou aucun visage).")
            return None
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        out_dir = Path(self.args.out) / f"{self.room_name}_{stamp}"
        df = pd.DataFrame(self.rows)
        duration = float(df["time_s"].max() - df["time_s"].min()) + 1.0 / self.args.fps
        df["time_s"] = df["time_s"] - df["time_s"].min()
        meta = {"source": f"salle {self.room_name}", "video_fps": self.args.fps, "duration_s": round(duration, 2),
                "width": 0, "height": 0, "detector": "yunet" if self.detector else "aucun (test)",
                "model": self.predictor.model_name, "config": {"frame_step": 1}}
        info_path = ROOT / "models" / "model_info.json"
        model_info = json.load(open(info_path, encoding="utf-8")) if info_path.exists() else {}
        df = R.apply_threshold(df, self.args.threshold)
        pw, gw = R.window_tables(df, self.args.window_s, grouping=self.args.grouping)
        ps = R.participant_summary(df, meta, grouping=self.args.grouping)
        km = R.key_moments(gw, pw)
        paras = R.summary_text(df, meta, ps, gw, km, self.args.threshold, grouping=self.args.grouping,
                               model_info=model_info)
        figs = R.make_figures(df, ps, pw, gw, km, out_dir / "figures", self.args.window_s, grouping=self.args.grouping)
        pdf = R.build_pdf(out_dir / f"rapport_{self.room_name}.pdf",
                          f"Rapport d'analyse émotionnelle — salle {self.room_name}", meta, paras, ps, km, figs,
                          None, self.args.threshold, self.args.window_s, grouping=self.args.grouping,
                          model_info=model_info)
        params = {"fps": self.args.fps, "threshold": self.args.threshold, "window_s": self.args.window_s,
                  "require_consent": self.args.require_consent, "n_participants": int(df["participant"].nunique()),
                  "crop_scale": self.args.crop_scale, "crop_shift": self.args.crop_shift}
        R.export_all(
            out_dir, meta, ps, pw, gw, km, paras, None, params, model_info=model_info,
            recommendations=self.suggest.history if self.suggest else [],
        )
        df.to_csv(out_dir / "detections.csv", index=False)
        perf = pd.DataFrame(self.timing)
        log.info("Rapport : %s (%d participants, %.0f s, calcul moyen %.0f ms par cycle)", pdf,
                 df["participant"].nunique(), duration, perf["ms"].mean() if len(perf) else 0)
        return pdf

    async def notify_report(self, pdf: Path):
        """Prévient l'enseignant et, si configuré, envoie le rapport à la plateforme (webhook)."""
        dest = self.teachers()
        if dest:
            payload = json.dumps({"type": "report_ready", "file": pdf.name}, ensure_ascii=False)
            await self.room.local_participant.publish_data(payload, reliable=True,
                                                           destination_identities=dest, topic="emotion-stats")
        if self.args.webhook:
            import requests
            def post():
                with open(pdf, "rb") as f, open(pdf.parent / "rapport.json", "rb") as j:
                    r = requests.post(self.args.webhook, data={"room": self.room_name},
                                      files={"pdf": (pdf.name, f, "application/pdf"),
                                             "json": ("rapport.json", j, "application/json")}, timeout=60)
                    r.raise_for_status()
            try:
                await asyncio.to_thread(post)
                log.info("Rapport envoyé à la plateforme : %s", self.args.webhook)
            except Exception as e:  # noqa: BLE001
                log.error("Échec de l'envoi du rapport à la plateforme : %s", e)


# ---------------------------------------------------------------------------
def agent_token(args) -> str:
    key, secret = os.environ.get("LIVEKIT_API_KEY"), os.environ.get("LIVEKIT_API_SECRET")
    if not key or not secret:
        raise SystemExit("Définir LIVEKIT_API_KEY et LIVEKIT_API_SECRET (clés du serveur LiveKit).")
    grants = api.VideoGrants(room_join=True, room=args.room, can_subscribe=True, can_publish=False,
                             can_publish_data=True, hidden=True)
    return (api.AccessToken(key, secret).with_identity(AGENT_IDENTITY).with_name("Analyse des émotions")
            .with_grants(grants).to_jwt())


async def run(args):
    predictor = EmotionPredictor(ROOT / "models" / "best_model.pt", use_tta=args.tta, threshold=args.threshold)
    detector = None if args.detector == "none" else FaceDetector(
        args.detector, models_dir=ROOT / "models" / "face_detector", min_face=40, max_side=640)
    log.info("Modèle %s (%dpx) sur %s | détecteur %s | %.1f analyses/s par participant",
             predictor.model_name, predictor.img_size, predictor.device, args.detector, args.fps)
    if args.crop_scale:
        log.info("Recadrage carré : taille ×%.2f, décalage vertical %.2f", args.crop_scale, args.crop_shift)
    else:
        log.info("Recadrage classique : marge %.2f", args.margin)

    room = rtc.Room()
    session = EmotionSession(room, args.room, args, predictor, detector)
    room.on("track_subscribed", session.on_track)
    room.on("data_received", session.on_data)
    room.on("disconnected", lambda *_: session.ended.set())

    @room.on("participant_disconnected")
    def _left(p: rtc.RemoteParticipant):
        humans = [x for x in room.remote_participants.values() if x.identity != AGENT_IDENTITY]
        if not humans and args.auto_end:
            log.info("Tous les participants sont partis : fin de l'analyse dans %d s", args.grace_s)
            async def later():
                await asyncio.sleep(args.grace_s)
                if not [x for x in room.remote_participants.values() if x.identity != AGENT_IDENTITY]:
                    session.ended.set()
            asyncio.create_task(later())

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, session.ended.set)
        except NotImplementedError:      # Windows
            pass

    await room.connect(args.url, agent_token(args))
    log.info("Connecté à la salle « %s » (%d participant(s) présents)", args.room, len(room.remote_participants))
    workers = [asyncio.create_task(session.analysis_loop()), asyncio.create_task(session.live_loop())]
    if args.max_minutes:
        asyncio.create_task(asyncio.sleep(args.max_minutes * 60)).add_done_callback(lambda _: session.ended.set())
    await session.ended.wait()
    for w in workers:
        w.cancel()
    pdf = await asyncio.to_thread(session.build_report)
    if pdf and room.isconnected():
        await session.notify_report(pdf)
    await room.disconnect()

def main():
    ap = argparse.ArgumentParser(description="Agent LiveKit d'analyse des expressions faciales")
    ap.add_argument("--url", default=os.environ.get("LIVEKIT_URL", "ws://localhost:7880"))
    ap.add_argument("--room", required=True, help="nom de la salle LiveKit à analyser")
    ap.add_argument("--fps", type=float, default=2.0, help="analyses par seconde et par participant")
    ap.add_argument("--threshold", type=float, default=0.5, help="seuil de confiance")
    ap.add_argument("--smoothing-s", type=float, default=3.0, help="fenêtre de lissage (s)")
    ap.add_argument("--window-s", type=float, default=10.0, help="fenêtres du rapport (s)")
    ap.add_argument("--margin", type=float, default=0.2, help="marge autour du visage")
    ap.add_argument("--crop-scale", type=float, default=0.7,
                    help="taille du carré autour du visage (× le plus grand côté de la boîte) ; 0 = ancienne marge")
    ap.add_argument("--crop-shift", type=float, default=0.10,
                    help="décalage vertical du cadre vers le bas (fraction de la hauteur du visage)")
    ap.add_argument("--detector", default="yunet", choices=["yunet", "haar", "none"],
                    help="'none' = image entière (tests uniquement)")
    ap.add_argument("--tta", action="store_true", help="TTA (plus précis, 2x plus lent)")
    ap.add_argument("--grouping", default=None, choices=[None, "4_groupes"])
    ap.add_argument("--no-consent-required", dest="require_consent", action="store_false",
                    help="analyse tout le monde (tests uniquement : en production, garder le consentement)")
    ap.add_argument("--live-interval-s", type=float, default=10.0, help="période des statistiques en direct")
    ap.add_argument("--auto-end", action="store_true", help="termine quand tous les participants sont partis")
    ap.add_argument("--grace-s", type=int, default=30)
    ap.add_argument("--max-minutes", type=float, default=None, help="durée maximale de l'analyse")
    ap.add_argument("--out", default=str(ROOT / "reports"), help="dossier des rapports")
    ap.add_argument("--webhook", default=os.environ.get("REPORT_WEBHOOK_URL"),
                    help="URL de la plateforme qui reçoit le rapport (POST multipart)")
    ap.add_argument("--suggestions", default=os.environ.get("SUGGESTIONS_PROFILE", "test"),
                    help="profil des suggestions en direct : normal, demo, solo, test ou off")
    args = ap.parse_args()
    if args.grouping == "None":
        args.grouping = None
    if args.crop_scale <= 0:
        args.crop_scale = None
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    asyncio.run(run(args))

if __name__ == "__main__":
    main()