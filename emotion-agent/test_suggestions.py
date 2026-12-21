# -*- coding: utf-8 -*-
"""Test hors ligne du moteur de suggestions (profil solo, 1 étudiant) : python test_suggestions.py"""
from src.suggestions import SuggestionEngine, load_config

CLASSES = ["surprise", "peur", "dégoût", "joie", "tristesse", "colère", "neutre"]
STEP = 3


def summary(t, pos, ten, emotions):
    return {"type": "emotion_stats", "time_s": t, "group": {"positivite": pos, "tension": ten},
            "participants": [{"participant": f"Participant {i + 1}", "emotion": e, "confiance": 0.8,
                              "positivite": pos, "tension": ten} for i, e in enumerate(emotions)]}


def run(profile, fn, end=75, decide=lambda s: "accepted", n=1):
    """fn(t) -> (positivité, tension, émotion). Retourne (moteur, [(t, suggestion), ...])."""
    eng = SuggestionEngine(load_config(profile), STEP, CLASSES)
    out, t = [], 0
    while t < end:
        t += STEP
        pos, ten, emo = fn(t)
        sug = eng.add_point(t, summary(t, pos, ten, [emo] * n))
        if sug:
            out.append((t, sug))
            eng.on_decision(sug["id"], decide(sug), t)
    return eng, out


def check(name, out, signal, expected_t):
    assert out, f"{name} : aucune suggestion"
    t, sug = out[0]
    assert sug["signal"] == signal, f"{name} : signal {sug['signal']} au lieu de {signal}"
    assert abs(t - expected_t) <= 3, f"{name} : suggestion à {t} s au lieu de ~{expected_t} s"
    print(f"OK  {name:<20} t={t:>3}s  {sug['title']} : {sug['explanation']}")


tension = lambda t: (60, 5 if t <= 30 else 50, "joie")

# 1. Les 4 signaux, avec un seul étudiant
check("tension élevée", run("solo", tension)[1], "tension_high", 45)
check("baisse de positivité", run("solo", lambda t: (85 if t <= 33 else 50, 5, "joie"))[1], "positivity_drop", 54)
check("décrochage", run("solo", lambda t: (50, 5, "neutre"))[1], "disengagement", 21)
check("surprise répétée",
      run("solo", lambda t: (60, 5, "surprise" if t in (24, 30, 36) else "joie"))[1], "repeated_surprise", 36)

# 2. « Plus tard » : la même suggestion revient après later_s, avec le tag rappel
_, out = run("solo", tension, decide=lambda s: "accepted" if s["reminder"] else "later")
assert len(out) >= 2 and out[1][1]["reminder"] and out[1][1]["id"] == out[0][1]["id"], "relance « plus tard » absente"
print(f"OK  relance plus tard     t={out[1][0]}s (même identifiant, rappel)")

# 3. Sans réponse du formateur : la suggestion expire, puis une nouvelle peut arriver
eng, out = run("solo", tension, decide=lambda s: None)
assert [t for t, _ in out] == [45, 66], f"expiration : suggestions à {[t for t, _ in out]}"
assert eng.history[0]["decision"] == "expired" and out[0][1]["id"] != out[1][1]["id"]
print("OK  expiration            t=45s puis t=66s")

# 4. Le profil normal reste bloqué avec un seul étudiant
_, out = run("normal", lambda t: (50, 80, "neutre"), end=900)
assert not out, "le profil normal ne doit rien proposer avec 1 étudiant"
print("OK  profil normal : aucune suggestion avec 1 étudiant")

print("\nTous les tests passent.")