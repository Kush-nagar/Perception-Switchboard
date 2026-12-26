"""How wrong the viewers are on the picks of tools/scout.mjs. Task T12.

    python -m switchlab scout <picks.json> <export.json>     error estimates of a study that showed the picks
    python -m switchlab scout --simulate [--runs 20]         does picking by agreement find a mistake that all viewers share?

Two thirds of the picks were chosen because of what the viewers said, so the errors there say nothing about how good a viewer is
in general. Only the random third does. This module draws that third again from the seed and refuses picks whose labels don't match.
"""
import argparse
import hashlib
import json
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from .analyze import DRAWS, span
from .contracts import stimulus_id
from .data import ROOT, RULES, Data, _check, _checks, _exclude, _viewers, predictions_sha, read_rules
from .effects import draws, interval
from .models import _average
from .simulate import _prediction, _sha

TARGETED = ("agreement", "disagreement")


# ---- the picks

def shuffle(items, seed, salt) -> list:
    """The same draw as shuffle in server/study/design.mjs."""
    out = list(items)
    for i in range(len(out) - 1, 0, -1):
        j = int(hashlib.sha256(f"{seed}:{salt}:{i}".encode()).hexdigest()[:12], 16) % (i + 1)
        out[i], out[j] = out[j], out[i]
    return out


def groups(picks) -> dict[str, list[str]]:
    """Stimulus ids by reason. Refuses a file in which the random third is not the one that the seed draws."""
    try:
        pool, chosen = [c["stimulus"] for c in picks["pool"]], [p["stimulus"] for p in picks["picks"]]
        out = {r: [p["stimulus"] for p in picks["picks"] if p["reason"] == r] for r in ("random", *TARGETED)}
        seed, scenes = picks["seed"], {p["scene"] for p in picks["picks"]} == set(picks["sources"])
    except (KeyError, TypeError) as e:
        raise SystemExit(f"This is not a picks file of tools/scout.mjs ({type(e).__name__}: {e})") from None
    third = len(chosen) // 3
    if (not third or not scenes or len(set(pool)) < len(pool) or len(set(chosen)) < len(chosen) or not set(chosen) <= set(pool)
            or [len(out[r]) for r in out] != [len(chosen) - 2 * third, third, third]):
        raise SystemExit("The picks file is damaged: the picks are not three thirds of its pool")
    if set(out["random"]) != set(shuffle(sorted(pool), seed, "scout-random")[:len(out["random"])]):
        raise SystemExit("The picks marked as random are not the ones that the seed draws, so they can't stand for viewers in general")
    return out


def load(export, picks, rules_path=RULES) -> Data:
    """A study of picks. data.read wants the four versions of the light and sound study, so this is its short form for any edits."""
    try:
        study, people, responses, attention = (export[k] for k in ("study", "participants", "responses", "attention"))
        extra = ("light", "sound", "reason", "predictions")
        stimuli = [{k: v for k, v in s.items() if k not in extra} for s in export["stimuli"]]
        predictions = [p for s in export["stimuli"] for p in s["predictions"]]
    except (KeyError, TypeError) as e:
        raise SystemExit(f"This is not a study export ({type(e).__name__}: {e})") from None
    _check("study", [study]), _check("stimulus", stimuli), _check("response", responses), _check("attention", attention), _check("viewer-result", predictions)
    shown = {p["stimulus"] for p in picks["picks"]} | set(picks["sources"].values())
    if set(study["stimuli"]) != shown or {s["id"] for s in stimuli} != shown or len(stimuli) != len(shown):
        raise SystemExit("This study did not show exactly these picks and their unedited pictures")
    if study["status"] == "draft" or study["predictions_sha"] != predictions_sha(predictions):
        raise SystemExit("The predictions were not frozen with the study")
    rules = read_rules(rules_path)
    table = pd.DataFrame(stimuli).set_index("id").assign(light=None, sound=None)
    trials, sample = _exclude(study, people, responses, _checks(study, people, attention), table, rules)
    if trials.empty:
        raise SystemExit("No ratings are left after the exclusion rules")
    simulated = bool(export.get("simulated") or picks.get("simulated")) or any(p["code"].startswith("sim-") for p in people)
    return Data(study, simulated, table, trials, _viewers(predictions), predictions, sample, rules, {})


# ---- errors

def errors(data: Data, picks, n=DRAWS, seed=0) -> dict:
    """Per viewer: `general` from the random third alone, `targeted` for the other two. There is no number over all picks on purpose."""
    question, by_reason = picks["question"], groups(picks)
    t = data.rated(question)
    if t.empty:
        raise SystemExit(f"Nobody answered {question}")
    ids = list(data.stimuli.index)
    row = pd.Series(range(len(ids)), index=ids)
    scenes, scene = np.unique(data.stimuli.scene, return_inverse=True)
    people, person = np.unique(t.person, return_inverse=True)
    stim, y = row[t.stimulus].to_numpy(), t[question].to_numpy(float)
    source = row[[picks["sources"][s] for s in data.stimuli.scene]].to_numpy()

    def human(weight):
        count = np.bincount(stim, weight, len(ids))
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.bincount(stim, weight * y, len(ids)) / count

    actual = human(np.ones(len(y)))
    redraws = [(human(p[person].astype(float)), s[scene]) for p, s in zip(*draws(len(people), len(scenes), n, seed))]

    def measure(predicted, chosen):
        at = row[chosen].to_numpy()
        def miss(means, kind):
            d = predicted - means
            return (d if kind == "level" else d - d[source])[at]
        # How far the mean of so few ratings lies from the truth by chance, from these pictures and their unedited ones alone:
        # the error that even a perfect viewer shows.
        mine = np.isin(stim, [*at, *source[at]])
        count = np.bincount(stim[mine], minlength=len(ids))
        wobble = np.sum((y - actual[stim])[mine] ** 2) / max(mine.sum() - np.sum(count > 0), 1) / np.where(count > 0, count, np.nan)
        out = {}
        for kind in ("level", "shift"):
            now = miss(actual, kind)
            again = [(miss(means, kind), weight[at]) for means, weight in redraws]
            error = _average(np.abs(now))
            chance = np.sqrt(wobble if kind == "level" else wobble + wobble[source])[at] * np.sqrt(2 / np.pi)
            out[kind] = {"error": error, "error_of_a_perfect_viewer": _average(chance), "error_interval": interval([_average(np.abs(m), w) for m, w in again], error),
                         "bias": _average(now), "bias_interval": interval([_average(m, w) for m, w in again]), "n_picks": int(np.isfinite(now).sum())}
        used = np.isin(stim, at)
        return {**out, "n_scenes": len(np.unique(scene[at])), "n_ratings": int(used.sum()), "n_people": len(np.unique(person[used])),
                "without_ratings": int(np.isnan(actual[at]).sum())}

    out = {}
    for name, v in data.viewers[data.viewers.question == question].groupby("viewer"):
        predicted = v.set_index("stimulus")["mean"].reindex(ids).to_numpy(float)
        if np.isnan(predicted).any():
            out[str(name)] = {"skipped": f"no prediction for {int(np.isnan(predicted).sum())} of {len(ids)} stimuli"}
            continue
        out[str(name)] = {"general": measure(predicted, by_reason["random"]), "targeted": {r: measure(predicted, by_reason[r]) for r in TARGETED}}
    return out


def lines(result) -> list[str]:
    def text(m):
        parts = [f"{k} off by {m[k]['error']:.2f} (95% {span(m[k]['error_interval'], '')}; a perfect viewer about {m[k]['error_of_a_perfect_viewer']:.2f}, because so few people rate each picture), on average {m[k]['bias']:+.2f} (95% {span(m[k]['bias_interval'])})"
                 for k in ("level", "shift")]
        bare = f", {m['without_ratings']} more picks have no ratings" if m["without_ratings"] else ""
        return "; ".join(parts) + f" [{m['level']['n_picks']} picks, {m['n_scenes']} scenes, {m['n_people']} people, {m['n_ratings']} ratings{bare}]"
    out = []
    for name, r in result.items():
        out.append(name + (f": skipped, {r['skipped']}" if "skipped" in r else ""))
        if "skipped" not in r:
            out.append("  IN GENERAL, from the random picks only: " + text(r["general"]))
            out += [f"  TARGETED ({reason}), not an estimate for the viewer in general: " + text(m) for reason, m in r["targeted"].items()]
    return out


# ---- simulation

VIEWERS = {"fake:sim-a": 0.8, "fake:sim-b": -0.8}   # what each makes of contrast. People don't care about it, so this is honest disagreement.
AXES = ("light", "heat", "color", "contrast")


def candidates(seed=1, scenes=12, edits=30, viewer_noise=0.3) -> tuple[list[dict], list[dict], pd.DataFrame]:
    """Made-up edits, made-up predictions and the truth behind them. The planted mistake: edits that are both warm and colorful look
    inviting to every viewer and repel people. The viewers get the same noise everywhere, and
    the levels stay clear of 1 and 10, where a cut-off scale would hide disagreement."""
    rng, stimuli, predictions, truth = np.random.default_rng(seed), [], [], []
    for i in range(scenes):
        name, base = f"sim-scene-{i + 1:02d}", rng.normal(4.5, 0.4)
        for k in range(edits + 1):
            g = dict(zip(AXES, map(int, rng.integers(-80, 81, 4)))) if k else dict.fromkeys(AXES, 0)
            s = {"scene": name, "source_sha": _sha(name), "track": None, "track_sha": None, "recipe": {"version": 2, "global": g, "regions": []},
                 "render_sha": _sha(f"{name} {g}"), "renderer": "2.0.0"}
            s = {"id": stimulus_id(s), **s}
            stimuli.append(s)
            known, planted = (g["light"] + 1.2 * g["heat"] + 0.3 * g["color"]) / 100, g["heat"] >= 40 and g["color"] >= 40
            guesses = [base + known + 2 * planted + taste * g["contrast"] / 100 + rng.normal(0, viewer_noise) for taste in VIEWERS.values()]
            made = [_prediction(v, {"hears": False, "sd": 0.8}, s["id"], "inviting", m, 0) for v, m in zip(VIEWERS, guesses)]
            predictions += made
            truth.append({"stimulus": s["id"], "scene": name, "planted": planted, "people": base + known - 1.5 * planted, "viewers": np.mean([p["mean"] for p in made])})
    return stimuli, predictions, pd.DataFrame(truth).set_index("stimulus")


def run_scout(stimuli, predictions, n, seed) -> dict:
    """The real tool, on files."""
    with tempfile.TemporaryDirectory() as folder:
        (Path(folder) / "set.json").write_text(json.dumps({"stimuli": stimuli}), encoding="utf-8")
        (Path(folder) / "set.predictions.json").write_text(json.dumps(predictions), encoding="utf-8")
        run = subprocess.run(["node", str(ROOT / "tools" / "scout.mjs"), "--pick", str(n), "--seed", str(seed), "--set", str(Path(folder) / "set.json"),
                              "--out", str(Path(folder) / "picks.json")], capture_output=True, text=True, encoding="utf-8")
        if run.returncode:
            raise SystemExit(run.stderr.strip()[-500:])
        return json.loads((Path(folder) / "picks.json").read_text(encoding="utf-8"))


def study(stimuli, predictions, truth, picks, people=96, noise=1.7, seed=1) -> dict:
    """Made-up people who rate the picks and the unedited pictures, each scene once, as an export."""
    rng, ids = np.random.default_rng(seed), sorted({p["stimulus"] for p in picks["picks"]} | set(picks["sources"].values()))
    by_scene = [[i for i in ids if truth.scene[i] == s] for s in picks["sources"]]
    lists = [[own[(k + j) % len(own)] for j, own in enumerate(by_scene)] for k in range(24)]
    kept = [p for p in predictions if p["stimulus"] in ids]
    code = [f"sim-{seed}-{p + 1:04d}" for p in range(people)]
    habit, name = rng.normal(0, 0.8, people), f"sim-scout-{seed}"
    responses = [{"study": name, "participant": code[p], "list": p % 24, "position": j, "stimulus": i, "audio_ok": True, "ms": 20000,
                  "answers": {"inviting": int(np.clip(np.round(truth.people[i] + habit[p] + rng.normal(0, noise)), 1, 10))}}
                 for p in range(people) for j, i in enumerate(lists[p % 24])]
    return {"simulated": True, "study": {"id": name, "status": "closed", "stimuli": ids, "lists": lists, "questions": ["inviting"],
                                         "predictions_sha": predictions_sha(kept), "seed": seed, "frozen_at": "2026-01-01T00:00:00.000Z"},
            "stimuli": [{**s, "predictions": [p for p in kept if p["stimulus"] == s["id"]]} for s in stimuli if s["id"] in ids],
            "participants": [{"code": c, "list": p % 24, "status": "complete", "answered": len(by_scene), "questions": ["inviting"]} for p, c in enumerate(code)],
            "responses": responses,
            "attention": [{"study": name, "participant": c, "position": 3, "expected": 2, "answer": 2, "outcome": "passed"} for c in code]}


def compare(seed, n=36) -> dict:
    """How many planted edits each way of picking shows to people. Disagreement alone gets the whole budget, not a third."""
    stimuli, predictions, truth = candidates(seed)
    picks = run_scout(stimuli, predictions, n, seed)
    pool = pd.DataFrame(picks["pool"]).set_index("stimulus")
    alone = pool.sort_values("disagreement", ascending=False).index[:n]
    chosen = {**groups(picks), "disagreement alone": list(alone), "whole pool": list(pool.index)}
    gap = truth.viewers - truth.people
    return {k: {"picks": len(v), "planted": int(truth.planted[v].sum()), "bias": float(gap[v].mean())} for k, v in chosen.items()}


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="switchlab scout", description="Error estimates for the picks of tools/scout.mjs.")
    p.add_argument("picks", nargs="?", help="file written by node tools/scout.mjs")
    p.add_argument("export", nargs="?", help="JSON file written by node tools/study.mjs export")
    p.add_argument("--exclusions", default=RULES)
    p.add_argument("--draws", type=int, default=DRAWS)
    p.add_argument("--simulate", action="store_true", help="plant a mistake that all viewers share and see which way of picking finds it")
    p.add_argument("--runs", type=int, default=20)
    o = p.parse_args(argv)
    if o.simulate == bool(o.picks) or bool(o.picks) != bool(o.export) or o.draws < 100 or o.runs < 1:
        p.error("name a picks file and an export, or --simulate. --draws must be at least 100 and --runs at least 1")
    if o.simulate:
        print(f"SIMULATED edits, viewers and human averages. {o.runs} runs, averages per run:")
        with ThreadPoolExecutor(4) as pool:
            runs = list(pool.map(compare, range(1, o.runs + 1)))
        for k in runs[0]:
            picks, planted, bias = (np.mean([r[k][x] for r in runs]) for x in ("picks", "planted", "bias"))
            print(f"  {k}: {planted:.1f} of {picks:.0f} show the shared mistake ({planted / picks:.0%}), viewers off by {bias:+.2f} points on average")
        return
    try:
        picks, export = (json.loads(Path(f).read_text(encoding="utf-8")) for f in (o.picks, o.export))
    except (OSError, ValueError) as e:
        raise SystemExit(f"Can't read the files: {e}") from None
    groups(picks)
    data = load(export, picks, o.exclusions)
    if data.simulated:
        print("SIMULATED DATA. These are not real people or not real viewers.")
    if data.study["status"] == "frozen":
        print("Note: The study is still open. More answers may arrive.")
    print(f"{data.sample['people']} people kept of {data.sample['people_joined']} who joined. Question: {picks['question']}")
    print("\n".join(lines(errors(data, picks, o.draws))))
