# -*- coding: utf-8 -*-
"""
test_session.py — Simule une séance LiveKit pour tester l'agent sans vrais participants.

- 3 « étudiants » publient une vidéo de caméra (images de test), dont 1 SANS consentement ;
- 1 « enseignant » (sans vidéo) reçoit les statistiques en direct puis demande la fin de l'analyse.

Usage (serveur LiveKit de développement : `livekit-server --dev`) :
    export LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret
    python emotion_agent.py --room test --detector none      # terminal 1
    python test_session.py --room test --seconds 40          # terminal 2
Avec --images DOSSIER, les étudiants diffusent de vraies photos de visages (JPG/PNG) au lieu d'images
synthétiques : utiliser alors l'agent avec le détecteur normal (sans --detector none).
"""
import argparse
import asyncio
import json
import os
from pathlib import Path

import numpy as np
from livekit import rtc
from PIL import Image

from make_token import participant_token

W, H = 640, 360


def frames_for(k: int, images):
    """Générateur d'images RGBA pour l'étudiant k."""
    rng = np.random.default_rng(k)
    if images:
        pics = [np.array(Image.open(p).convert("RGB").resize((W, H))) for p in images[k::3] or images]
    base = rng.integers(40, 200, 3)
    t = 0
    while True:
        if images:
            rgb = pics[(t // 30) % len(pics)]
        else:
            g = np.linspace(0, 1, W)[None, :, None]
            rgb = (base * (1 - g) + (255 - base) * g + 30 * np.sin(t / 15 + k)).clip(0, 255)
            rgb = np.broadcast_to(rgb, (H, W, 3)).astype(np.uint8)
        rgba = np.dstack([rgb, np.full((H, W), 255, np.uint8)])
        yield rtc.VideoFrame(W, H, rtc.VideoBufferType.RGBA, rgba.tobytes())
        t += 1


async def student(url, room_name, k, consent, seconds, images):
    room = rtc.Room()
    await room.connect(url, participant_token(room_name, f"etudiant-{k}", f"Étudiant {k}", consent=consent))
    source = rtc.VideoSource(W, H)
    track = rtc.LocalVideoTrack.create_video_track("camera", source)
    opts = rtc.TrackPublishOptions()
    opts.source = rtc.TrackSource.SOURCE_CAMERA
    await room.local_participant.publish_track(track, opts)
    gen = frames_for(k, images)
    for _ in range(int(seconds * 15)):
        source.capture_frame(next(gen))
        await asyncio.sleep(1 / 15)
    await room.disconnect()


async def teacher(url, room_name, seconds):
    room = rtc.Room()
    received = []

    @room.on("data_received")
    def _on(packet: rtc.DataPacket):
        if packet.topic == "emotion-stats":
            msg = json.loads(bytes(packet.data).decode("utf-8"))
            received.append(msg)
            if msg["type"] == "emotion_stats":
                print(f"[enseignant] t={msg['time_s']}s groupe={msg['group']} "
                      f"participants={[p['participant'] for p in msg['participants']]}")
            else:
                print(f"[enseignant] {msg}")

    await room.connect(url, participant_token(room_name, "prof", "Enseignant", role="teacher"))
    await asyncio.sleep(seconds - 3)
    print("[enseignant] demande la fin de l'analyse")
    await room.local_participant.publish_data(json.dumps({"action": "end"}), topic="emotion-control")
    for _ in range(60):                       # attend l'annonce du rapport
        if any(m.get("type") == "report_ready" for m in received):
            break
        await asyncio.sleep(1)
    await room.disconnect()
    return received


async def main(a):
    images = sorted(p for p in Path(a.images).glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png")) \
        if a.images else None
    tasks = [student(a.url, a.room, k, consent=(k != 3), seconds=a.seconds, images=images) for k in (1, 2, 3)]
    res = await asyncio.gather(teacher(a.url, a.room, a.seconds), *tasks)
    msgs = res[0]
    print(f"\n{sum(m['type'] == 'emotion_stats' for m in msgs)} message(s) de statistiques reçus ; "
          f"rapport annoncé : {any(m['type'] == 'report_ready' for m in msgs)}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=os.environ.get("LIVEKIT_URL", "ws://localhost:7880"))
    ap.add_argument("--room", default="test")
    ap.add_argument("--seconds", type=float, default=40)
    ap.add_argument("--images", default=None, help="dossier de photos de visages (facultatif)")
    asyncio.run(main(ap.parse_args()))
