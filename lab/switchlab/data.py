"""Reads a study export (server/study, `node tools/study.mjs export ID`) and applies the exclusion rules."""
import hashlib
import json
import sys
import tomllib
from collections import Counter
from dataclasses import dataclass, field, replace
from pathlib import Path

import numpy as np
import pandas as pd

from .contracts import canonical, problems

RULES = Path(__file__).with_name("exclusions.toml")
ROOT = Path(__file__).resolve().parents[2]
KEYS = {"people": {"status", "min_trials", "drop_failed_attention", "drop_constant"}, "trials": {"need_audio_ok", "min_ms", "max_ms"},
        "claims": {"min_ratings_per_picture"}, "pairs": {"drop_same_side"}}


@dataclass
class Data:
    study: dict
    simulated: bool
    stimuli: pd.DataFrame       # index id: scene, light, sound, render_sha, track, track_sha, recipe
    trials: pd.DataFrame        # one row per kept trial: person, list, stimulus, scene, light, sound, recognized, one column per question
    viewers: pd.DataFrame       # one row per viewer, question and stimulus: mean, sd, hears, repeats, place_visible
    predictions: list[dict]     # every single ViewerResult, for traces
    sample: dict
    rules: dict
    stamp: dict
    notes: list[str] = field(default_factory=list)
    with_failed: "Data | None" = None   # the same with people who failed the attention check left in. None if the rules keep them anyway

    @property
    def questions(self) -> list[str]:
        return self.study["questions"]

    def without_recognized(self) -> "Data":
        """The kept trials minus every scene its person recognized. People stay, whatever number of scenes that leaves them."""
        return replace(self, trials=self.trials[self.trials.recognized != "yes"].reset_index(drop=True))

    def rated(self, question) -> pd.DataFrame:
        return self.trials.dropna(subset=[question]).reset_index(drop=True)


def predictions_sha(predictions) -> str:
    """The hash the study engine stores when it freezes."""
    order = sorted(predictions, key=lambda p: (p["viewer"], p["question"], p["stimulus"], p["repeat"]))
    return hashlib.sha256(canonical(order).encode()).hexdigest()


def read_rules(path=RULES, pairs=False) -> dict:
    """The rules of a pair study (Study 2), or those of every other study. Neither shows up in the stamp of the other."""
    rules = tomllib.loads(Path(path).read_text(encoding="utf-8"))
    if {k: set(v) for k, v in rules.items()} != KEYS:
        raise SystemExit(f"{path}: the exclusion rules must be exactly {KEYS}")
    if rules["claims"]["min_ratings_per_picture"] < 20:
        raise SystemExit(f"{path}: min_ratings_per_picture can't go below 20")
    return {k: v for k, v in rules.items() if (k == "pairs") == pairs}


def _check(kind, values):
    for v in values:
        if wrong := problems(kind, v):
            raise SystemExit(f"The export has a bad {kind}: {'; '.join(wrong)}")


def load(path, rules_path=RULES) -> Data:
    data = read(path, rules_path)
    if data.trials.empty:
        raise SystemExit("No ratings are left after the exclusion rules")
    return data


def read(path, rules_path=RULES, picks=False, raw=None) -> Data:
    """Like load, but a study without any usable person is fine. "-" reads standard input.
    picks: also take a study of the Scout's picks, which has no light and sound versions. Enough for counting people, not for the analysis."""
    if raw is None:
        raw = sys.stdin.buffer.read() if str(path) == "-" else Path(path).read_bytes()
    rules = read_rules(rules_path)
    try:
        export = json.loads(raw)
        study, people, responses = export["study"], export["participants"], export["responses"]
        attention = export["attention"]
        extra = ("light", "sound", "predictions")
        conditions = [{k: s[k] for k in extra} for s in export["stimuli"]]
        stimuli = [{k: v for k, v in s.items() if k not in (*extra, "reason")} for s in export["stimuli"]]
        picks = picks and all("reason" in s for s in export["stimuli"])
    except (ValueError, KeyError, TypeError) as e:
        raise SystemExit(f"{path} is not a study export ({type(e).__name__}: {e})") from None
    predictions = [p for c in conditions for p in c["predictions"]]
    _check("study", [study]), _check("stimulus", stimuli), _check("response", responses), _check("attention", attention), _check("viewer-result", predictions)
    if not picks and any(c["light"] not in ("warm", "cold") or c["sound"] not in ("calm", "tense") for c in conditions):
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
    checks = _checks(study, people, attention)
    trials, sample = _exclude(study, people, responses, checks, table, rules)
    data = Data(study, simulated, table[["scene", "light", "sound", "render_sha", "track", "track_sha", "recipe"]], trials,
                _viewers(predictions), predictions, sample, rules,
                {"data_sha256": hashlib.sha256(raw).hexdigest(),
                 "exclusions_sha256": hashlib.sha256(canonical(rules).encode()).hexdigest()}, study_notes(study))
    if rules["people"]["drop_failed_attention"]:
        trials, sample = _exclude(study, people, responses, checks, table, {**rules, "people": {**rules["people"], "drop_failed_attention": False}})
        data.with_failed = replace(data, trials=trials, sample=sample)
    return data


def study_notes(study) -> list[str]:
    notes = []
    if study["status"] == "draft":
        notes.append("This study was never frozen, so its predictions could have been changed after seeing ratings.")
    if study["status"] == "frozen":
        notes.append("The study is still open. More answers may arrive.")
    return notes


def _checks(study, people, attention) -> dict[str, str]:
    """Outcome of the attention check per person."""
    checks = {a["participant"]: a["outcome"] for a in attention}
    if len(checks) < len(attention) or not set(checks) <= {p["code"] for p in people} or any(a["study"] != study["id"] for a in attention):
        raise SystemExit("The export holds an attention check that is repeated or does not belong to this study")
    if any(p["status"] == "complete" and p["code"] not in checks for p in people):
        raise SystemExit("The export has a person who finished without a result of the attention check")
    return checks


def _exclude(study, people, responses, attention, table, rules):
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
        if "recognized" in r and status[r["participant"]] != "complete":
            raise SystemExit("The export has a recognition answer of a person who did not finish")
        seen.add(key)
    rows = pd.DataFrame([{"person": r["participant"], "list": r["list"], "stimulus": r["stimulus"], "audio_ok": r["audio_ok"],
                          "ms": r["ms"], "recognized": r.get("recognized", "missing"), **{q: r["answers"].get(q, np.nan) for q in study["questions"]}} for r in responses],
                        columns=["person", "list", "stimulus", "audio_ok", "ms", "recognized", *study["questions"]])
    rows = rows.join(table[["scene", "light", "sound"]], on="stimulus")
    who, what, questions = rules["people"], rules["trials"], study["questions"]
    out_people, out_trials = Counter(), Counter()

    unfinished = {c for c, s in status.items() if s not in who["status"]}
    out_people["did not finish"] = len(unfinished)
    rows = rows[~rows.person.isin(unfinished)]
    failed = {c for c in status if attention.get(c) == "failed"} - unfinished if who["drop_failed_attention"] else set()
    if who["drop_failed_attention"]:
        out_people["failed the attention check"] = len(failed)
        rows = rows[~rows.person.isin(failed)]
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
    asked = set(status) - unfinished - failed - set(flat if who["drop_constant"] else [])
    few = {p for p in asked if left.get(p, 0) < who["min_trials"]}
    out_people["too few usable trials"] = len(few)
    rows = rows[~rows.person.isin(few)].drop(columns=["audio_ok"]).sort_values(["person", "stimulus"]).reset_index(drop=True)
    kept = set(rows.person)
    return rows, {"people_joined": len(status), "people": int(rows.person.nunique()), "scenes": int(rows.scene.nunique()),
                  "trials": len(rows), "people_excluded": dict(out_people),
                  "people_per_list": [sum(p["code"] in kept and p["list"] == i for p in people) for i in range(len(study["lists"]))],
                  "attention_missing": sum(attention.get(c) == "missing" for c in kept), "trials_excluded": dict(out_trials),
                  "recognized": {k: int((rows.recognized == k).sum()) for k in ("yes", "no", "not_sure", "missing")}}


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
