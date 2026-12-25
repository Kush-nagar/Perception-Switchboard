"""Made-up participants with planted effects, in the format of a real study export. Task T06.

    python -m switchlab simulate [--people 40] [--sound 0.8] [--light 1.0] [--bright-sound 0] ... [--out data/simulated]

Writes export.json, and small made-up pictures with a set.json as tools/study.mjs writes it. Everything is marked as simulated.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image

from .contracts import spread, stimulus_id
from .data import predictions_sha
from .effects import CELLS

QUESTIONS = ("inviting", "bright")
RECIPES = {"warm": {"light": 35, "heat": 55, "color": 12, "contrast": -15}, "cold": {"light": -42, "heat": -64, "color": -38, "contrast": 32}}
# How each made-up viewer misses: share of the true light and sound effect it predicts, its spread, a constant error.
VIEWERS = {
    "fake:sim-hears": {"hears": True, "light": 1.3, "sound": 0.3, "sd": 1.1, "off": 0.6},
    "fake:sim-sees-only": {"hears": False, "light": 0.9, "sound": 0.0, "sd": 1.4, "off": -0.3},
}


def _sha(data) -> str:
    return hashlib.sha256(data if isinstance(data, bytes) else data.encode()).hexdigest()


def _picture(rng, light) -> bytes:
    """Random colored blocks, tinted warm or cold. Only there so that picture baselines have something to read."""
    blocks = rng.integers(40, 200, (5, 8, 3)).astype(float) + ([30, 5, -25] if light == "warm" else [-35, -15, 10])
    out = io.BytesIO()
    Image.fromarray(np.clip(blocks, 0, 255).astype(np.uint8)).resize((128, 80), Image.Resampling.NEAREST).save(out, "PNG")
    return out.getvalue()


def ratings(rng, cell, person, scene, effect, noise, person_sd, scene_sd, level=5.5, person_level=0.8, scene_level=0.9, runs=1):
    """Ratings on an endless scale, one column per run. effect = (light, sound, interaction)."""
    light, sound = np.where(cell < 2, 0.5, -0.5)[:, None], np.where(cell % 2 == 0, 0.5, -0.5)[:, None]
    people, scenes = person.max() + 1, scene.max() + 1
    y = level + rng.normal(0, person_level, (people, runs))[person] + rng.normal(0, scene_level, (scenes, runs))[scene]
    for x, size in ((light, effect[0]), (sound, effect[1])):
        y = y + x * (size + rng.normal(0, person_sd, (people, runs))[person] + rng.normal(0, scene_sd, (scenes, runs))[scene])
    return y + light * sound * effect[2] + rng.normal(0, noise, (len(cell), runs))


def build(people=40, scenes=12, sound=0.8, light=1.0, interaction=0.0, bright_sound=0.0, bright_light=2.0, noise=1.7,
          person_sd=0.7, scene_sd=0.5, dropouts=2, seed=1, failed=0, missing=0, recognized=0.0) -> tuple[dict, dict]:
    """Returns (export, files). files maps a picture hash to its bytes. Of the people who finish, the last ones fail the attention check
    and those before them have no result. Their ratings are made like everyone else's. recognized is the share of scenes a person says yes to."""
    rng = np.random.default_rng(seed)
    study_id, stimuli, files, grid = f"sim-{seed}", [], {}, {}
    for i in range(scenes):
        look = int(rng.integers(2**32))
        shots = {c: _picture(np.random.default_rng(look), c) for c in RECIPES}
        for k, (warm, calm) in enumerate(CELLS):
            render, track = _sha(shots[warm]), f"sim-{calm}-{i % 3 + 1}"
            files[render] = shots[warm]
            s = {"scene": f"sim-scene-{i + 1:02d}", "source_sha": _sha(f"sim-scene-{i + 1}"), "track": track, "track_sha": _sha(track),
                 "recipe": {"version": 2, "global": RECIPES[warm], "regions": []}, "render_sha": render, "renderer": "2.0.0"}
            grid[i, k] = stimulus_id(s)
            stimuli.append({"id": grid[i, k], **s, "light": warm, "sound": calm, "predictions": []})
    lists = [[grid[i, (i + g) % 4] for i in range(scenes)] for g in range(4)]

    total = people + dropouts
    person, scene = np.repeat(np.arange(total), scenes), np.tile(np.arange(scenes), total)
    cell = (scene + person) % 4
    effects = {"inviting": (light, sound, interaction), "bright": (bright_light, bright_sound, 0)}
    base = {q: rng.normal(5.5, 0.9, scenes) for q in QUESTIONS}
    answers = {}
    for q in QUESTIONS:
        y = ratings(rng, cell, person, scene, effects[q], noise, person_sd, scene_sd, level=0, scene_level=0)[:, 0] + base[q][scene]
        answers[q] = np.clip(np.round(y), 1, 10).astype(int)

    responses, participants, attention = [], [], []
    known = np.random.default_rng([seed, 1]).random((total, scenes)) < recognized  # own stream, so the ratings stay the same
    for p in range(total):
        code = f"sim-{seed}-{p + 1:04d}"
        done = scenes if p < people else int(rng.integers(1, scenes))
        participants.append({"code": code, "list": p % 4, "status": "complete" if p < people else "dropped", "answered": done, "questions": list(QUESTIONS)})
        before = 1 + p % (scenes - 1)
        if done > before:
            outcome = "passed" if not people - failed - missing <= p < people else "failed" if p >= people - failed else "missing"
            attention.append({"study": study_id, "participant": code, "position": before, "expected": 2, "answer": {"passed": 2, "failed": 7, "missing": None}[outcome], "outcome": outcome})
        for position, i in enumerate(rng.permutation(scenes)[:done]):
            row = p * scenes + int(i)
            responses.append({"study": study_id, "participant": code, "list": p % 4, "position": position, "stimulus": grid[int(i), int(cell[row])],
                              "answers": {q: int(answers[q][row]) for q in QUESTIONS}, "audio_ok": True, "ms": int(rng.integers(16000, 45000)),
                              **({"recognized": "yes" if known[p, i] else "no"} if p < people else {})})

    predictions = []
    for name, v in VIEWERS.items():
        for q in QUESTIONS:
            error = rng.normal(0, 0.5, scenes)
            for i in range(scenes):
                for k in range(4):
                    x, z = 0.5 if k < 2 else -0.5, 0.5 if k % 2 == 0 else -0.5
                    mean = base[q][i] + error[i] + v["off"] + x * v["light"] * effects[q][0] + z * v["sound"] * effects[q][1]
                    predictions += [_prediction(name, v, grid[i, k], q, mean, repeat) for repeat in range(3)]
    by_id = {s["id"]: s for s in stimuli}
    for p in predictions:
        by_id[p["stimulus"]]["predictions"].append(p)
    study = {"id": study_id, "status": "closed", "stimuli": list(by_id), "lists": lists, "questions": list(QUESTIONS),
             "predictions_sha": predictions_sha(predictions), "seed": seed, "frozen_at": "2026-01-01T00:00:00.000Z"}
    planted = {"inviting": {"light": light, "sound": sound, "interaction": interaction}, "bright": {"light": bright_light, "sound": bright_sound, "interaction": 0},
               "noise": noise, "person_sd": person_sd, "scene_sd": scene_sd}
    return {"simulated": True, "planted": planted, "study": study, "places": -(-total // 4), "stimuli": stimuli,
            "participants": participants, "responses": responses, "attention": attention}, files


def _prediction(name, v, stimulus, question, mean, repeat):
    weight = np.exp(-0.5 * ((np.arange(1, 11) - mean) / v["sd"]) ** 2)
    dist = np.floor(100 * weight / weight.sum()).astype(int)
    dist[int(np.argmax(weight))] += 100 - dist.sum()
    dist = [int(d) for d in dist]
    m, sd = spread(dist)
    return {"stimulus": stimulus, "viewer": name, "heard_audio": v["hears"], "prompt_version": "sim", "repeat": repeat, "question": question,
            "dist": dist, "mean": m, "sd": sd, "place_visible": True, "reason": "Simulated answer.", "ms": 1, "cached": False}


def write(folder, export, files) -> Path:
    folder = Path(folder)
    (folder / "media").mkdir(parents=True, exist_ok=True)
    for sha, data in files.items():
        (folder / "media" / f"{sha}.png").write_bytes(data)
    plain = [{k: v for k, v in s.items() if k not in ("light", "sound", "predictions")} for s in export["stimuli"]]
    (folder / "set.json").write_text(json.dumps({"stimuli": plain, "media": {sha: f"media/{sha}.png" for sha in files}}), encoding="utf-8")
    (folder / "export.json").write_text(json.dumps(export), encoding="utf-8")
    return folder / "export.json"


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="switchlab simulate", description="Creates made-up participants with planted effects.")
    p.add_argument("--people", type=int, default=40, help="people who finish")
    p.add_argument("--scenes", type=int, default=12)
    for name, value, text in (("sound", 0.8, "calm minus tense, inviting"), ("light", 1.0, "warm minus cold, inviting"), ("interaction", 0.0, "extra change, inviting"),
                              ("bright-sound", 0.0, "calm minus tense, bright"), ("bright-light", 2.0, "warm minus cold, bright"), ("noise", 1.7, "spread of single ratings"),
                              ("person-sd", 0.7, "how much each effect differs between people"), ("scene-sd", 0.5, "how much each effect differs between scenes")):
        p.add_argument(f"--{name}", type=float, default=value, help=f"{text} (default {value})")
    p.add_argument("--dropouts", type=int, default=2)
    p.add_argument("--failed", type=int, default=0, help="how many of those who finish fail the attention check")
    p.add_argument("--missing", type=int, default=0, help="how many of those who finish have no attention check result")
    p.add_argument("--recognized", type=float, default=0.0, help="share of scenes that those who finish recognize, 0 to 1")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--out", default="data/simulated")
    o = vars(p.parse_args(argv))
    out = o.pop("out")
    if o["scenes"] < 4 or o["scenes"] % 4 or o["people"] < 1 or o["dropouts"] < 0 or o["seed"] < 0 or min(o["noise"], o["person_sd"], o["scene_sd"]) < 0:
        p.error("scenes must be a multiple of 4, people at least 1, and the other numbers not negative")
    if min(o["failed"], o["missing"]) < 0 or o["failed"] + o["missing"] > o["people"]:
        p.error("failed and missing can't be more than the people who finish")
    if not 0 <= o["recognized"] <= 1:
        p.error("recognized must be from 0 to 1")
    path = write(out, *build(**o))
    print(f"SIMULATED data: {o['people']} made-up people who finished and {o['dropouts']} who did not. Wrote {path}")
