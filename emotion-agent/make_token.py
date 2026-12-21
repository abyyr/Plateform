# -*- coding: utf-8 -*-
"""
make_token.py — Génère un jeton LiveKit pour un participant, avec les attributs utilisés par l'agent.

Votre plateforme génère déjà des jetons pour ses utilisateurs : il suffit d'y AJOUTER les attributs
`emotion_consent` et `role` (voir la fonction participant_token ci-dessous, à reproduire côté serveur).

Exemples :
    python make_token.py --room cours-123 --identity prof-1 --name "Enseignant" --role teacher
    python make_token.py --room cours-123 --identity etu-42 --name "Étudiant" --consent
"""
import argparse
import os

from livekit import api


def participant_token(room: str, identity: str, name: str, consent: bool = False, role: str = "student",
                      api_key: str = None, api_secret: str = None, ttl_hours: int = 6) -> str:
    from datetime import timedelta
    key = api_key or os.environ["LIVEKIT_API_KEY"]
    secret = api_secret or os.environ["LIVEKIT_API_SECRET"]
    grants = api.VideoGrants(room_join=True, room=room, can_publish=True, can_subscribe=True,
                             can_publish_data=True, can_update_own_metadata=True)
    return (api.AccessToken(key, secret)
            .with_identity(identity).with_name(name).with_grants(grants)
            .with_attributes({"emotion_consent": "true" if consent else "false", "role": role})
            .with_ttl(timedelta(hours=ttl_hours))
            .to_jwt())


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--room", required=True)
    ap.add_argument("--identity", required=True)
    ap.add_argument("--name", default="")
    ap.add_argument("--role", default="student", choices=["student", "teacher"])
    ap.add_argument("--consent", action="store_true", help="le participant accepte l'analyse")
    a = ap.parse_args()
    print(participant_token(a.room, a.identity, a.name or a.identity, a.consent, a.role))
