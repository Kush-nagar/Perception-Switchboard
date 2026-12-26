"""Scores each viewer on shift, level and spread, next to three baselines and the human ceiling. Task T06.

    python -m switchlab models <export.json> [--media set.json]

The picture baselines need the pictures: --media names the set.json that tools/study.mjs wrote. Without it, the file beside
the export or data/studies/<study id>/set.json is used if it is there.
"""
import base64
import hashlib
import io
import json
import subprocess
from importlib.util import find_spec
from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image

from .analyze import DRAWS, open_export, options, size, span
from .data import ROOT, Data
from .effects import CELLS, EFFECTS, Design, cell_of, draws, interval

CLIP = "openai/clip-vit-base-patch32"
SPLITS = 500
ALPHAS = np.logspace(-2, 4, 13)


# ---- pictures and baselines

def find_media(data: Data, export, given=None) -> Path | None:
    if given:
        return Path(given)
    places = (Path(export).parent / "set.json", ROOT / "data" / "studies" / data.study["id"] / "set.json")
    return next((p for p in places if p.is_file()), None)


def pictures(data: Data, set_file: Path | None) -> tuple[dict[str, Image.Image] | None, str | None]:
    """The rendered pictures by hash, or None and the reason."""
    if set_file is None:
        return None, "skipped: the pictures were not found, name their set.json with --media"
    try:
        media = json.loads(set_file.read_text(encoding="utf-8"))["media"]
        out = {}
        for sha in data.stimuli.render_sha.unique():
            raw = (set_file.parent / media[sha]).read_bytes()
            if hashlib.sha256(raw).hexdigest() != sha:
                raise SystemExit(f"{media[sha]} is not the picture that was shown in the study")
            out[sha] = Image.open(io.BytesIO(raw)).convert("RGB")
        return out, None
    except (OSError, ValueError, KeyError, TypeError) as e:
        return None, f"skipped: {set_file} does not give all pictures ({type(e).__name__}: {e})"


def rules_scores(data: Data, images) -> pd.Series:
    """The hand-written critics of build 0.1. They get the mood label of the track, which no viewer gets."""
    jobs = []
    for s in data.stimuli.itertuples():
        rgba = images[s.render_sha].convert("RGBA").resize((256, 144), Image.Resampling.BOX).tobytes()
        jobs.append(json.dumps({"rgba": base64.b64encode(rgba).decode(), "sound": 1 if s.sound == "calm" else -1}))
    run = subprocess.run(["node", str(Path(__file__).with_name("rules.mjs"))], input="\n".join(jobs), capture_output=True, text=True, encoding="utf-8")
    if run.returncode:
        raise RuntimeError(run.stderr.strip()[-300:])
    return pd.Series(json.loads(run.stdout), index=data.stimuli.index, dtype=float)


def embed(images) -> pd.DataFrame:
    """One CLIP embedding per picture. Free and local, but the first run downloads the model."""
    import torch
    from transformers import CLIPModel, CLIPProcessor

    model, prepare = CLIPModel.from_pretrained(CLIP).eval(), CLIPProcessor.from_pretrained(CLIP)
    rows = {}
    with torch.no_grad():
        for sha, image in images.items():
            seen = model.vision_model(**prepare(images=image, return_tensors="pt"))
            v = model.visual_projection(seen.pooler_output)[0].numpy()
            rows[sha] = v / np.linalg.norm(v)
    return pd.DataFrame(rows).T


def _ridge(x, y, new, alpha):
    center, level = x.mean(axis=0), y.mean()
    k = (x - center) @ (x - center).T
    return level + (new - center) @ (x - center).T @ np.linalg.solve(k + alpha * np.eye(len(y)), y - level)


def ridge_unseen(x, y, scene) -> np.ndarray:
    """Predicts each scene from the others only. The penalty is chosen inside the others, also scene by scene."""
    x, y, scene, out = np.asarray(x, float), np.asarray(y, float), np.asarray(scene), np.full(len(y), np.nan)
    # Embeddings of unit length differ little, so scale them to make the penalties mean something.
    x = x / max(x.std(), 1e-12) / np.sqrt(x.shape[1])
    for s in np.unique(scene):
        test, rest = scene == s, scene != s
        def miss(alpha):
            return sum(np.sum((_ridge(x[rest & (scene != t)], y[rest & (scene != t)], x[rest & (scene == t)], alpha) - y[rest & (scene == t)]) ** 2)
                       for t in np.unique(scene[rest]))
        out[test] = _ridge(x[rest], y[rest], x[test], min(ALPHAS, key=miss))
    return out


# ---- people

class Human:
    """What people said about one question, in numpy form, with weights so that people and scenes can be resampled."""

    def __init__(self, data: Data, question):
        t = data.rated(question)
        self.stimuli = data.stimuli[data.stimuli.scene.isin(t.scene)]
        self.scenes, self.stim_scene = np.unique(self.stimuli.scene, return_inverse=True)
        self.stim_cell = cell_of(self.stimuli.light, self.stimuli.sound)
        self.people, self.person = np.unique(t.person, return_inverse=True)
        self.list = t.groupby("person").list.first().to_numpy()
        self.y = t[question].to_numpy(float)
        stim = pd.Series(range(len(self.stimuli)), index=self.stimuli.index)[t.stimulus].to_numpy()
        self.at = np.zeros((len(self.stimuli), len(t)))
        self.at[stim, np.arange(len(t))] = 1
        self.design = Design(t.person, t.scene, cell_of(t.light, t.sound))
        self.n_per_stimulus = self.at.sum(axis=1)
        self._drawn: tuple = (None, [])
        self.size = {"n_people": len(self.people), "n_scenes": len(self.scenes), "n_ratings": len(t)}

    def _weight(self, people, scenes=None) -> np.ndarray:
        weight = np.ones(len(self.y)) if people is None else np.asarray(people, float)[self.person]
        return weight if scenes is None else weight * scenes[self.design.scene]

    def _mean(self, values, weight) -> np.ndarray:
        with np.errstate(invalid="ignore", divide="ignore"):
            return (self.at @ (values * weight)) / (self.at @ weight)

    def means(self, people=None) -> np.ndarray:
        """Mean rating of each stimulus. people = how often each person counts."""
        return self._mean(self.y, self._weight(people))

    def fair(self, people=None, scenes=None) -> np.ndarray:
        """Mean of each stimulus without the habits of each person, so that who is in which list does not look like a
        shift. The habits are fitted again for the people that count, so nobody else has a say in the result."""
        weight = self._weight(people, scenes)
        return self._mean(self.y - self.design.x[:, :-3] @ self.design.fit(self.y, weight)[:-3], weight)

    def shifts(self, effect, people=None) -> np.ndarray:
        """The effect inside each scene."""
        return self.shift_of(self.fair(people), effect)

    def redraws(self, n, seed) -> list[tuple]:
        """People and scenes drawn again. All viewers are scored on the same draws, so they are made once."""
        if self._drawn[0] != (n, seed):
            made = []
            for people, scenes in zip(*draws(len(self.people), len(self.scenes), n, seed)):
                fair = self.fair(people, scenes)
                made.append((scenes, self.means(people), self.variances(people), {e: self.shift_of(fair, e) for e in ("light", "sound")}))
            self._drawn = ((n, seed), made)
        return self._drawn[1]

    def shift_of(self, per_stimulus, effect) -> np.ndarray:
        weights = np.array(EFFECTS[effect])
        grid = np.full((len(self.scenes), 4), np.nan)
        grid[self.stim_scene, self.stim_cell] = per_stimulus
        used = weights != 0
        return grid[:, used] @ weights[used]

    def variances(self, people=None) -> np.ndarray:
        """Variance between people at each stimulus, not known where fewer than 2 rated."""
        w = self._weight(people)
        n = self.at @ w
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.where(n > 1, (self._mean(self.y**2, w) - self._mean(self.y, w) ** 2) * n / (n - 1), np.nan)

    def halves(self, n, seed):
        """Random halves of the people, split inside each list so that both halves rate every stimulus."""
        rng = np.random.default_rng(seed)
        for _ in range(n):
            first = np.zeros(len(self.people))
            for group in np.unique(self.list):
                who = rng.permutation(np.flatnonzero(self.list == group))
                half = len(who) // 2 + (rng.integers(2) if len(who) % 2 else 0)
                first[who[:half]] = 1
            yield first, 1 - first


def _average(values, weight=None) -> float:
    values = np.asarray(values, float)
    ok = np.isfinite(values)
    weight = np.ones(len(values)) if weight is None else np.asarray(weight, float)
    total = weight[ok].sum()
    return float(values[ok] @ weight[ok] / total) if total else float("nan")


def _r(a, b) -> float | None:
    ok = np.isfinite(a) & np.isfinite(b)
    if ok.sum() < 3 or np.std(a[ok]) < 1e-9 or np.std(b[ok]) < 1e-9:
        return None
    return float(np.corrcoef(a[ok], b[ok])[0, 1])


def _number(x):
    return None if x is None or not np.isfinite(x) else float(x)


def ceiling(human: Human, predictors: dict[str, np.ndarray], seed=0, splits=SPLITS) -> dict:
    """How well one half of the people predicts the other half, and how well each predictor does on that same half."""
    kinds = ("level", "light", "sound")
    errors = {name: {k: [] for k in kinds} for name in ("half of the people", *predictors)}
    r = {k: [] for k in kinds}
    fixed = {name: {k: p if k == "level" else human.shift_of(p, k) for k in kinds} for name, p in predictors.items()}
    sizes: dict[str, list] = {k: [] for k in ("people", "ratings", "stimuli", "scenes")}
    for a, b in human.halves(splits, seed):
        level, fair = [human.means(h) for h in (a, b)], [human.fair(h) for h in (a, b)]
        for h, half in zip((a, b), level):
            sizes["people"].append(int(h.sum()))
            sizes["ratings"].append(int(h[human.person].sum()))
        sizes["stimuli"].append(int(np.isfinite(level[0] - level[1]).sum()))
        sizes["scenes"] += [int(np.isfinite(human.shift_of(fair[0] - fair[1], k)).sum()) for k in ("light", "sound")]
        for k in kinds:
            one, other = level if k == "level" else (human.shift_of(f, k) for f in fair)
            other = np.where(np.isfinite(one), other, np.nan)  # everyone is compared on what both halves rated
            errors["half of the people"][k].append(_average(np.abs(one - other)))
            r[k].append(_r(one, other))
            for name in predictors:
                errors[name][k].append(_average(np.abs(fixed[name][k] - other)))
    def mean(values):
        values = [v for v in values if v is not None and np.isfinite(v)]
        return float(np.mean(values)) if values else None
    return {"error_on_half": {name: {k: mean(v) for k, v in e.items()} for name, e in errors.items()},
            "r_between_halves": {k: mean(v) for k, v in r.items()}, "splits": splits,
            # Smallest and largest over the splits: people and ratings in one half, stimuli and scenes that both halves rated.
            "half_size": {k: [min(v), max(v)] for k, v in sizes.items()}, **human.size}


def score(human: Human, predicted, sd=None, n=DRAWS, seed=0) -> dict:
    """Shift, level and spread of one viewer or baseline. predicted and sd follow human.stimuli."""
    actual, variance = human.means(), human.variances()
    level_error = predicted - actual
    effects = {e: (human.shift_of(predicted, e), human.shifts(e)) for e in ("light", "sound")}
    keep = np.isfinite(variance)
    point = {"level": _average(np.abs(level_error)), "bias": _average(level_error)}
    ratio = np.sqrt(np.mean(np.square(sd)[keep]) / np.mean(variance[keep])) if sd is not None and keep.any() and np.mean(variance[keep]) > 0 else None
    boot: dict[str, list] = {k: [] for k in ("level", "bias", "ratio", *(f"{e}_{k}" for e in effects for k in ("error", "bias", "predicted")))}
    for scenes, means, v, shifts in human.redraws(n, seed):
        weight = scenes[human.stim_scene]
        miss = predicted - means
        boot["level"].append(_average(np.abs(miss), weight))
        boot["bias"].append(_average(miss, weight))
        if ratio is not None:
            known = np.isfinite(v)
            human_variance = _average(v, weight)
            boot["ratio"].append(np.sqrt(_average(np.where(known, np.square(sd), np.nan), weight) / human_variance) if human_variance > 0 else np.nan)
        for e, (guess, _) in effects.items():
            real = shifts[e]
            both = np.where(np.isfinite(real), guess, np.nan)
            for k, v in (("error", np.abs(guess - real)), ("bias", guess - real), ("predicted", both)):
                boot[f"{e}_{k}"].append(_average(v, scenes))
    out = {"level": {"error": point["level"], "error_interval": interval(boot["level"], point["level"]), "bias": point["bias"],
                     "bias_interval": interval(boot["bias"]), "r": _r(predicted, actual), "n_stimuli": int(np.isfinite(level_error).sum()), **human.size},
           "spread": None if ratio is None else {"ratio": _number(ratio), "interval": interval(boot["ratio"], ratio), "n_stimuli": int(keep.sum()), **human.size},
           "shift": {}}
    for e, (guess, real) in effects.items():
        ok = np.isfinite(real)
        error = _average(np.abs(guess - real))
        out["shift"][e] = {
            "predicted": _average(guess[ok]), "predicted_interval": interval(boot[f"{e}_predicted"]),
            "actual": _average(real),
            "bias": _average(guess - real), "bias_interval": interval(boot[f"{e}_bias"]),
            "error": error, "error_interval": interval(boot[f"{e}_error"], error), "r": _r(guess, real),
            "by_scene": [{"scene": str(s), "predicted": float(g), "actual": float(a), "difference": float(g - a), "n_ratings": int(m)}
                         for s, g, a, m in zip(human.scenes, guess, real, np.bincount(human.stim_scene, human.n_per_stimulus)) if np.isfinite(a)],
            **human.size}
    return out


def models(data: Data, set_file=None, n=DRAWS, seed=0, embedder=None) -> dict:
    """All viewers and baselines per question. `embedder` replaces CLIP in tests."""
    images, why = pictures(data, set_file)
    embedded, embed_note = None, why
    if images is not None:
        if embedder is None and not (find_spec("torch") and find_spec("transformers")):
            embed_note = "skipped: the models extra is not installed (uv sync --extra models)"
        else:
            try:
                embedded = (embedder or embed)(images)
            except (OSError, RuntimeError, ImportError) as e:
                embed_note = f"skipped: {CLIP} could not run ({type(e).__name__}: {str(e)[:200]})"
    out = {}
    for question in data.questions:
        if data.rated(question).empty:
            continue
        human, entries, skipped = Human(data, question), {}, {}
        ids, scene = human.stimuli.index, human.stimuli.scene.to_numpy()
        for name, v in data.viewers[data.viewers.question == question].groupby("viewer"):
            v = v.set_index("stimulus").reindex(ids)
            if v["mean"].isna().any():
                skipped[str(name)] = f"skipped: no prediction for {int(v['mean'].isna().sum())} of {len(ids)} stimuli"
                continue
            entries[str(name)] = {"kind": "viewer", "hears": bool(v.hears.any()), "repeats": int(v.repeats.min()), "place_visible": float(v.place_visible.mean()),
                                  "mean": v["mean"].to_numpy(float), "sd": v["sd"].to_numpy(float)}
        actual = human.means()
        rated = np.isfinite(actual)
        entries["overall mean"] = {"kind": "baseline", "note": "always the mean of all stimuli, which it takes from these same ratings",
                                   "mean": np.full(len(ids), _average(actual)), "sd": None}
        if question != "inviting":
            skipped["rules baseline"] = "skipped: the rules only score inviting"
        elif images is None:
            skipped["rules baseline"] = why
        else:
            try:
                entries["rules baseline"] = {"kind": "baseline", "note": "is told the mood of the track", "mean": rules_scores(data, images)[ids].to_numpy(), "sd": None}
            except (OSError, RuntimeError) as e:
                skipped["rules baseline"] = f"skipped: node could not score the pictures ({e})"
        if embedded is None:
            skipped["image embedding"] = embed_note
        elif len(human.scenes) < 4 or not rated.all():
            skipped["image embedding"] = "skipped: needs at least 4 scenes and a rating for every stimulus"
        else:
            guess = ridge_unseen(embedded.loc[human.stimuli.render_sha].to_numpy(), actual, scene)
            entries["image embedding"] = {"kind": "baseline", "note": "ridge on CLIP embeddings, tested on scenes it never saw, hears nothing", "mean": guess, "sd": None}
        scored = {name: {k: v for k, v in e.items() if k not in ("mean", "sd")} | score(human, e["mean"], e["sd"], n, seed) for name, e in entries.items()}
        out[question] = {"scores": scored, "skipped": skipped, "ceiling": ceiling(human, {k: e["mean"] for k, e in entries.items()}, seed),
                         "failures": failures(data, question, scored), "pictures": _single(data, human, entries, n, seed)}
    return out


def failures(data: Data, question, scores) -> list[dict]:
    """For each viewer the scene and change it got most wrong, with everything it said about that scene. The largest miss comes
    first, equal ones by name. Each is the worst of many, so part of it is chance. A viewer that gets no sound is not blamed for sound."""
    out = []
    for viewer, s in sorted(scores.items()):
        misses = [(abs(p["difference"]), effect, p) for effect, x in s["shift"].items() if effect == "light" or s.get("hears") for p in x["by_scene"]]
        if s["kind"] != "viewer" or not misses:
            continue
        _, effect, miss = max(misses, key=lambda m: m[:2])
        seen = data.stimuli[data.stimuli.scene == miss["scene"]]
        t = data.rated(question)
        t = t[t.scene == miss["scene"]]
        said = [p for p in data.predictions if (p["viewer"], p["question"]) == (viewer, question)]
        out.append({"viewer": viewer, "effect": effect, "picked_from": len(misses), **miss, "n_people": int(t.person.nunique()),
                    "stimuli": [{"stimulus": sid, "light": s.light, "sound": s.sound, "track": s.track, "render_sha": s.render_sha, "recipe": s.recipe,
                                 "n_ratings": int((t.stimulus == sid).sum()),
                                 "answers": sorted((p for p in said if p["stimulus"] == sid), key=lambda p: p["repeat"])} for sid, s in seen.iterrows()]})
    return sorted(out, key=lambda f: -abs(f["difference"]))


def _single(data, human, entries, n, seed) -> list[dict]:
    """One row per stimulus. Below the minimum number of ratings the row only says how many there are."""
    low, rows = data.rules["claims"]["min_ratings_per_picture"], []
    actual, boot = human.means(), None
    for i, (sid, s) in enumerate(human.stimuli.iterrows()):
        row = {"stimulus": sid, "scene": s.scene, "light": s.light, "sound": s.sound, "n_ratings": int(human.n_per_stimulus[i])}
        if row["n_ratings"] < low:
            rows.append({**row, "refused": f"fewer than {low} ratings"})
            continue
        if boot is None:
            boot = np.array([human.means(w) for w in draws(len(human.people), 1, n, seed)[0]])
        rows.append({**row, "mean": float(actual[i]), "interval": interval(boot[:, i]), "predicted": {k: float(e["mean"][i]) for k, e in entries.items() if e["kind"] == "viewer"}})
    return rows


def half_size(c) -> str:
    def show(k):
        low, high = c["half_size"][k]
        return f"{low}" if low == high else f"{low} to {high}"
    return f"each half {show('people')} people, {show('ratings')} ratings; {show('stimuli')} stimuli, {show('scenes')} scenes compared"


def main(argv: list[str]) -> None:
    p = options("models", "Scores each viewer against people.")
    p.add_argument("--media", help="set.json that names the picture files")
    o = p.parse_args(argv)
    data = open_export(o)
    for question, m in models(data, find_media(data, o.export, o.media), o.draws, o.seed).items():
        print(f"\n{question} ({size(m['ceiling'])})")
        for name, s in m["scores"].items():
            print(f"  {name}: level error {s['level']['error']:.2f} (95% {span(s['level']['error_interval'], '')})"
                  + (f", spread {s['spread']['ratio']:.2f} of the human one" if s["spread"] and s["spread"]["ratio"] else ""))
            for e, x in s["shift"].items():
                print(f"    {e} shift: predicted {x['predicted']:+.2f}, people {x['actual']:+.2f}, error per scene {x['error']:.2f}")
        for name, why in m["skipped"].items():
            print(f"  {name}: {why}")
        c = m["ceiling"]
        print(f"  Error against a random half of the people ({half_size(c)}), level / light shift / sound shift:")
        for name, e in c["error_on_half"].items():
            print(f"    {name}: " + " / ".join("unknown" if v is None else f"{v:.2f}" for v in e.values()))
