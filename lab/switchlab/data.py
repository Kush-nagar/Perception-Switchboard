"""Reads a study export (server/study, `node tools/study.mjs export ID`) and applies the exclusion rules."""
import hashlib
import json
import tomllib
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from .contracts import canonical, problems

RULES = Path(__file__).with_name("exclusions.toml")
ROOT = Path(__file__).resolve().parents[2]
KEYS = {"people": {"status", "min_trials", "drop_constant"}, "trials": {"need_audio_ok", "min_ms", "max_ms"},
        "claims": {"min_ratings_per_picture"}}


@dataclass
class Data:
    study: dict
    simulated: bool
    stimuli: pd.DataFrame       # index id: scene, light, sound, render_sha, track, track_sha, recipe
    trials: pd.DataFrame        # one row per kept trial: person, list, stimulus, scene, light, sound, one column per question
    viewers: pd.DataFrame       # one row per viewer, question and stimulus: mean, sd, hears, repeats, place_visible
    predictions: list[dict]     # every single ViewerResult, for traces
    sample: dict
    rules: dict
    stamp: dict
    notes: list[str] = field(default_factory=list)

    @property
    def questions(self) -> list[str]:
        return self.study["questions"]

    def rated(self, question) -> pd.DataFrame:
        return self.trials.dropna(subset=[question]).reset_index(drop=True)


def predictions_sha(predictions) -> str:
    """The hash the study engine stores when it freezes."""
    order = sorted(predictions, key=lambda p: (p["viewer"], p["question"], p["stimulus"], p["repeat"]))
    return hashlib.sha256(canonical(order).encode()).hexdigest()


def read_rules(path=RULES) -> dict:
    rules = tomllib.loads(Path(path).read_text(encoding="utf-8"))
    if {k: set(v) for k, v in rules.items()} != KEYS:
        raise SystemExit(f"{path}: the exclusion rules must be exactly {KEYS}")
    if rules["claims"]["min_ratings_per_picture"] < 20:
        raise SystemExit(f"{path}: min_ratings_per_picture can't go below 20")
    return rules


def _check(kind, values):
    for v in values:
        if wrong := problems(kind, v):
            raise SystemExit(f"The export has a bad {kind}: {'; '.join(wrong)}")


def load(path, rules_path=RULES) -> Data:
    raw, rules = Path(path).read_bytes(), read_rules(rules_path)
    try:
        export = json.loads(raw)
        study, people, responses = export["study"], export["participants"], export["responses"]
        extra = ("light", "sound", "predictions")
        conditions = [{k: s[k] for k in extra} for s in export["stimuli"]]
        stimuli = [{k: v for k, v in s.items() if k not in extra} for s in export["stimuli"]]
    except (ValueError, KeyError, TypeError) as e:
        raise SystemExit(f"{path} is not a study export ({type(e).__name__}: {e})") from None
    predictions = [p for c in conditions for p in c["predictions"]]
    _check("study", [study]), _check("stimulus", stimuli), _check("response", responses), _check("viewer-result", predictions)
    if any(c["light"] not in ("warm", "cold") or c["sound"] not in ("calm", "tense") for c in conditions):
        raise SystemExit("This analysis needs a light and sound study: every stimulus warm or cold, and calm or tense")
    known = {s["id"] for s in stimuli}
    if known != set(study["stimuli"]) or len(known) != len(stimuli):
        raise SystemExit("The stimuli of the export are not those of the study")
    if any(p["stimulus"] != s["id"] for s, c in zip(stimuli, conditions) for p in c["predictions"]):
        raise SystemExit("A prediction is filed under the wrong stimulus")
    if len({(p["viewer"], p["question"], p["stimulus"], p["repeat"]) for p in predictions}) < len(predictions):
        raise SystemExit("The export holds a prediction twice")
    if study["predictions_sha"] and study["predictions_sha"] != predictions_sha(predictions):
        raise SystemExit("The predictions are not the ones that were frozen with the study")

    simulated = bool(export.get("simulated")) or any(p["code"].startswith("sim-") for p in people)
    table = pd.DataFrame([{**s, **c} for s, c in zip(stimuli, conditions)]).set_index("id")
    trials, sample = _exclude(study, people, responses, table, rules)
    notes = []
    if study["status"] == "draft":
        notes.append("This study was never frozen, so its predictions could have been changed after seeing ratings.")
    if study["status"] == "frozen":
        notes.append("The study is still open. More answers may arrive.")
    return Data(study, simulated, table[["scene", "light", "sound", "render_sha", "track", "track_sha", "recipe"]], trials,
                _viewers(predictions), predictions, sample, rules,
                {"data_sha256": hashlib.sha256(raw).hexdigest(),
                 "exclusions_sha256": hashlib.sha256(canonical(rules).encode()).hexdigest()}, notes)


def _exclude(study, people, responses, table, rules):
    status = {p["code"]: p["status"] for p in people}
    if len(status) < len(people):
        raise SystemExit("The export names a participant twice")
    seen = set()
    for r in responses:
        key = (r["participant"], r["stimulus"])
        # Lists are what keeps every person at one version per scene, so an answer outside the list is an error, not data.
        place = study["lists"][r["list"]] if r["list"] < len(study["lists"]) else []
        if r["study"] != study["id"] or r["participant"] not in status or r["stimulus"] not in place or key in seen:
            raise SystemExit("The export holds an answer that is repeated or does not belong to this study")
        seen.add(key)
    rows = pd.DataFrame([{"person": r["participant"], "list": r["list"], "stimulus": r["stimulus"], "audio_ok": r["audio_ok"],
                          "ms": r["ms"], **{q: r["answers"].get(q, np.nan) for q in study["questions"]}} for r in responses],
                        columns=["person", "list", "stimulus", "audio_ok", "ms", *study["questions"]])
    rows = rows.join(table[["scene", "light", "sound"]], on="stimulus")
    who, what, questions = rules["people"], rules["trials"], study["questions"]
    out_people, out_trials = Counter(), Counter()

    unfinished = {c for c, s in status.items() if s not in who["status"]}
    out_people["did not finish"] = len(unfinished)
    rows = rows[~rows.person.isin(unfinished)]
    if who["drop_constant"]:
        flat = [p for p, g in rows.groupby("person") if len(g) > 1 and np.unique(g[questions].to_numpy(float)).size == 1]
        out_people["gave one number to everything"] = len(flat)
        rows = rows[~rows.person.isin(flat)]
    checks = [("too fast", rows.ms < what["min_ms"]), ("too slow", rows.ms > what["max_ms"])]
    if what["need_audio_ok"]:
        checks.insert(0, ("sound did not play", ~rows.audio_ok.astype(bool)))
    drop = pd.Series(False, index=rows.index)
    for reason, bad in checks:
        out_trials[reason] = int((bad & ~drop).sum())
        drop |= bad
    rows = rows[~drop]
    left = rows.groupby("person").size()
    asked = set(status) - unfinished - set(flat if who["drop_constant"] else [])
    few = {p for p in asked if left.get(p, 0) < who["min_trials"]}
    out_people["too few usable trials"] = len(few)
    rows = rows[~rows.person.isin(few)].drop(columns=["audio_ok"]).sort_values(["person", "stimulus"]).reset_index(drop=True)
    if rows.empty:
        raise SystemExit("No ratings are left after the exclusion rules")
    return rows, {"people_joined": len(status), "people": int(rows.person.nunique()), "scenes": int(rows.scene.nunique()),
                  "trials": len(rows), "people_excluded": dict(out_people), "trials_excluded": dict(out_trials)}


def _viewers(predictions) -> pd.DataFrame:
    """Repeats are averaged as distributions, then summarized, so a wobbling viewer counts as a wide one."""
    columns = ["viewer", "question", "stimulus", "mean", "sd", "hears", "repeats", "place_visible"]
    groups: dict[tuple, list] = {}
    for p in predictions:
        groups.setdefault((p["viewer"], p["question"], p["stimulus"]), []).append(p)
    rows, rating = [], np.arange(1, 11)
    for key, ps in sorted(groups.items()):
        dist = np.mean([p["dist"] for p in ps], axis=0) / 100
        mean = float(dist @ rating)
        rows.append((*key, mean, float(np.sqrt(dist @ (rating - mean) ** 2)), any(p["heard_audio"] for p in ps), len(ps),
                     float(np.mean([p["place_visible"] for p in ps]))))
    return pd.DataFrame(rows, columns=columns)
