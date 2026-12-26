"""Chance that Study 2 finds its effect, for two designs. Everything here is SIMULATED.

    python -m switchlab pressure_power [--runs 2000] [--seed 1] [--workers 6] [--out data/reports/simulated-pressure-power]

Design A has all 9 versions, design B, the plan of docs/PLAN.md section 6, only 4: rules baseline and one AI viewer at budgets 2 and 32.
Both get the same planted win rates, the same noise and 18 pairs per person. Every made-up study goes through the
functions of pressure.py that make the real intervals, with the same draws, so there is no shortcut that could differ.
Writes power.md for people and power.csv with every number.
"""
import argparse
import os
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from itertools import product
from multiprocessing import get_context
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import brentq
from scipy.special import expit

from .effects import draws, interval
from .pressure import CELLS, DESIGNS as VERSIONS, DRAWS, PAIRS_EACH, shares

START = 0.6                      # win rate of every version at budget 2, and of the rules baseline at every budget
EFFECTS = (0.0, 0.1, 0.2, 0.3)   # how far the win rate of the AI viewer falls from budget 2 to 32
MIDDLE = 0.2
SHAPES = {"steady": 0.5, "early": 1.0}    # share of the fall that has happened at budget 8
# Standard deviations on the log-odds scale. Near a win rate of 50%, 0.4 is about 10 points.
SPREADS = {"person": 0.4, "person_version": 0.2, "scene": 0.4, "scene_version": 0.4}
SCALES = (0.5, 1.0, 2.0)
PEOPLE, SCENES = (24, 40, 60, 96), (8, 12, 16)

V2, V8, V32, P2, P8, P32 = ((o, b) for o in ("viewer", "panel") for b in (2, 8, 32))
LINES = {
    "main": {V32: 1, V2: -1},
    "rules": {V32: 1, V2: -1, ("rules", 32): -1, ("rules", 2): 1},
    # Only A can do these. For a steady fall the best line through three budgets gives budget 8 no weight, so it is "main" again.
    "budget8": {V32: 0.5, V8: 0.5, V2: -1},
    "panel": {V32: 0.5, V2: -0.5, P32: 0.5, P2: -0.5},
    "both": {V32: 0.25, V8: 0.25, V2: -0.5, P32: 0.25, P8: 0.25, P2: -0.5},
}
EXTRA = {"budget8": "budgets 8 and 32 together against 2", "panel": "viewer and panel together", "both": "both of these"}


def truth(effect, shape="steady") -> dict:
    """The planted win rate of each version. The panel gets the same fall as the viewer."""
    fall = {2: 0.0, 8: SHAPES[shape] * effect, 32: effect}
    return {(o, b): START - (0 if o == "rules" else fall[b]) for o, b in CELLS}


@lru_cache(maxsize=None)
def level(win, sd) -> float:
    """The log-odds whose win rate, averaged over people and scenes that differ by sd, is exactly `win`."""
    x, w = np.polynomial.hermite_e.hermegauss(60)
    return brentq(lambda m: w @ expit(m + sd * x) / w.sum() - win, -20, 20)


@lru_cache(maxsize=None)
def orders(design, scenes, kind, pool=100) -> np.ndarray:
    """Which version a list shows at each position. Positions `scenes` apart show the same scene, so they must differ:
    in A by optimizer, which is the rule of server/study/pairs.mjs, in B, with only two optimizers, by version."""
    if design == "A":
        cells, alike = np.arange(PAIRS_EACH) % 9, np.arange(9) // 3
    else:    # 18 pairs over 4 versions: 4 each, and one more for both budgets of one optimizer, in turns
        cells, alike = np.array([*range(4)] * 4 + [2 * kind, 2 * kind + 1]), np.arange(4)
    rng, out = np.random.default_rng([scenes, kind]), []
    again = [(a, b) for a in range(PAIRS_EACH) for b in range(a + scenes, PAIRS_EACH, scenes)]
    while len(out) < pool:
        order = rng.permutation(cells)
        if all(alike[order[a]] != alike[order[b]] for a, b in again):
            out.append(order)
    return np.array(out)


def assign(design, people, scenes, rng) -> tuple[np.ndarray, np.ndarray]:
    """Version and scene of every person's 18 pairs. A block of as many lists as scenes shows every pair of its order equally often."""
    kinds = 1 if design == "A" else 2
    cell, scene = np.empty((2, people, PAIRS_EACH), int)
    for kind in range(kinds):
        who = np.arange(kind, people, kinds)
        for start in range(0, len(who), scenes):
            block, pool = who[start:start + scenes], orders(design, scenes, kind)
            cell[block] = pool[rng.integers(len(pool))]
            scene[block] = (rng.permutation(scenes)[:len(block), None] + np.arange(PAIRS_EACH)) % scenes
    return cell, scene


def study(design, people, scenes, win, spreads, rng) -> tuple[np.ndarray, np.ndarray]:
    """One made-up study: choices and picked edits per version, person and scene, as pressure.choice_tables gives them."""
    versions = VERSIONS[design]
    cell, scene = assign(design, people, scenes, rng)
    who = np.arange(people)[:, None]
    sd = float(np.sqrt(sum(s**2 for s in spreads.values())))
    odds = (np.array([level(win[v], sd) for v in versions])[cell]
            + rng.normal(0, spreads["person"], people)[who] + rng.normal(0, spreads["person_version"], (people, len(versions)))[who, cell]
            + rng.normal(0, spreads["scene"], scenes)[scene] + rng.normal(0, spreads["scene_version"], (len(versions), scenes))[cell, scene])
    count, won = np.zeros((2, len(versions), people, scenes))
    count[cell, who, scene] = 1    # nobody sees a pair twice
    won[cell, who, scene] = rng.random(cell.shape) < expit(odds)
    return count, won


@lru_cache(maxsize=4)
def _draws(people, scenes, n):
    """The draws of pressure.analyze, which always start from seed 0."""
    return tuple(x.astype(float) for x in draws(people, scenes, n, 0))


def changes(design, count, won, n=DRAWS) -> dict:
    """Estimate and 95% interval of every line the design can show, made as pressure.analyze makes the change of the win rate."""
    versions = VERSIONS[design]
    again = shares(count, won, *_draws(*count.shape[1:], n))
    value = won.sum(axis=(1, 2)) / count.sum(axis=(1, 2))
    out = {}
    for name, line in LINES.items():
        if set(line) <= set(versions):
            weight = np.array([line.get(v, 0) for v in versions])
            out[name] = (float(value @ weight), interval(again @ weight))
    return out


def cell(job) -> list[dict]:
    """All made-up studies of one cell of the tables, one row per line."""
    design, people, scenes, effect, shape, scale, runs, seed = job
    # The seed holds the whole cell, so a cell gives the same numbers whatever else is run and on however many workers.
    rng = np.random.default_rng([seed, "AB".index(design), people, scenes, round(effect * 1000), list(SHAPES).index(shape), round(scale * 1000)])
    win, spreads = truth(effect, shape), {k: s * scale for k, s in SPREADS.items()}
    found = [changes(design, *study(design, people, scenes, win, spreads, rng)) for _ in range(runs)]
    rows = []
    for name in found[0]:
        planted = sum(w * win[v] for v, w in LINES[name].items())
        value = np.array([f[name][0] for f in found])
        low, high = np.array([f[name][1] for f in found]).T
        half, sd = (high - low) / 2, value.std(ddof=1)
        # With a planted fall only a fall counts as found. Without one, anything found is a false alarm.
        def share(is_below, is_above):
            return float(np.mean(is_below if effect else is_below | is_above))
        chance = share(high < 0, low > 0)
        rows.append({"data": "SIMULATED", "design": design, "people": people, "scenes": scenes, "effect": effect, "shape": shape, "spread_scale": scale,
                     "line": name, "planted": planted, "runs": runs, "chance": chance, "chance_error": 1.96 * _se(chance, runs),
                     "half_width": float(half.mean()), "half_width_error": float(1.96 * half.std(ddof=1) / runs**0.5),
                     "mean_estimate": float(value.mean()), "true_half_width": float(1.96 * sd),
                     "chance_exact": share(value < -1.96 * sd, value > 1.96 * sd),
                     "covers": float(np.mean((low <= planted) & (planted <= high)))})
    return rows


def _se(share, runs) -> float:
    """Standard error of a share, kept above zero at 0% and 100% (Agresti and Coull)."""
    p = (share * runs + 2) / (runs + 4)
    return float(np.sqrt(p * (1 - p) / (runs + 4)))


def jobs(people=PEOPLE, scenes=SCENES, runs=2000, seed=1) -> list[tuple]:
    plans = [("steady", 1.0, EFFECTS), *(("steady", s, (0.0, MIDDLE)) for s in SCALES if s != 1), ("early", 1.0, EFFECTS[1:])]
    return [(d, p, s, e, shape, scale, runs, seed) for shape, scale, effects in plans for e in effects
            for d, p, s in product(VERSIONS if shape == "steady" else "A", people, scenes)]


def run(todo, workers=6) -> pd.DataFrame:
    # One thread per worker, set before the workers load numpy, so that the computer stays usable.
    os.environ.update(dict.fromkeys(("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"), "1"))
    rows = []
    with ProcessPoolExecutor(workers, mp_context=get_context("spawn")) as pool:
        for i, found in enumerate(pool.map(cell, todo), 1):
            rows += found
            if i % 24 == 0 or i == len(todo):
                print(f"{i} of {len(todo)} cells", flush=True)
    return pd.DataFrame(rows)


# ---- output

def _table(head, rows) -> list[str]:
    return ["| " + " | ".join(head) + " |", "|" + "---:|" * len(head), *("| " + " | ".join(r) + " |" for r in rows), ""]


def markdown(t: pd.DataFrame, seed) -> str:
    runs = int(t.runs.iloc[0])
    at = t.set_index(["design", "people", "scenes", "effect", "shape", "spread_scale", "line"])
    sizes = list(product(sorted(set(t.people)), sorted(set(t.scenes))))

    def get(d, p, s, column, effect=MIDDLE, line="main", shape="steady", scale=1.0):
        return at.loc[(d, p, s, effect, shape, scale, line), column]

    def chance(*a, **k):
        return f"{get(*a, 'chance', **k):.0%}"

    def points(*a, column="half_width", **k):
        return f"{100 * get(*a, column, **k):.0f}"

    def compared(**k):
        return _table(["People", "Scenes", "Chance A", "Chance B", "B minus A, points", "Uncertainty A, ± points", "Uncertainty B, ± points"],
                      [[str(p), str(s), chance("A", p, s, **k), chance("B", p, s, **k), f"{100 * (get('B', p, s, 'chance', **k) - get('A', p, s, 'chance', **k)):+.0f}",
                        points("A", p, s, **k), points("B", p, s, **k)] for p, s in sizes])

    worst, wide = 100 * t.chance_error.max(), 100 * t.half_width_error.max()
    steady = t[(t["shape"] == "steady") & t.line.isin(["main", "rules"])]
    null = steady[steady.effect == 0]
    middle = f"{100 * MIDDLE:.0f}"
    gain, narrower = ([sign * 100 * (get("B", p, s, column) - get("A", p, s, column)) for p, s in sizes] for column, sign in (("chance", 1), ("half_width", -1)))
    pooled = [100 * (get("B", p, s, "chance") - get("A", p, s, "chance", line="panel")) for p, s in sizes]
    out = ["# Study 2: chance of finding the effect, for two designs", "",
           "> **SIMULATED DATA.** Made-up people and scenes with planted effects. This says how good a design is, not what people prefer.", "",
           f"Made with `python -m switchlab pressure_power --runs {runs} --seed {seed}`. {runs} made-up studies per cell. Every number is in `power.csv`.", "",
           "- **Design A:** 9 versions, budgets 2, 8 and 32 against the rules baseline, one AI viewer and the panel. Each person sees each version twice.",
           "- **Design B:** 4 versions, budgets 2 and 32 against the rules baseline and one AI viewer. Each person sees each version 4 or 5 times.",
           "- **The effect:** the change in human win rate from budget 2 to budget 32 for the AI viewer.",
           "- **Chance:** share of made-up studies whose 95% interval lies wholly below zero. The interval is the one of `switchlab pressure`, "
           f"from {DRAWS} draws of people and scenes.",
           "- **Uncertainty:** average half-width of that interval, in percentage points.",
           f"- **Error of the simulation itself** (95%): at most ±{worst:.1f} points for a chance (±{worst * 2**0.5:.1f} for a difference of two) "
           f"and ±{wide:.1f} for an uncertainty.", "",
           "## In short", "",
           f"- For a true {middle}-point change, B's chance of finding it is {min(gain):+.0f} to {max(gain):+.0f} points compared with A's, depending on the size of the study, "
           f"and its uncertainty is {min(narrower):.0f} to {max(narrower):.0f} points smaller. B asks each person about each of its versions 2.25 times as often.",
           "- That lead is for the question about the one viewer. If the question may be about AI viewers in general, and the panel is fooled as much as the viewer, "
           f"A can take both together and is about as good: B minus A is then {min(pooled):+.0f} to {max(pooled):+.0f} points.",
           "- What the study loses with B: the budget of 8, so whether the change is steady or comes early, and the panel, so whether several viewers are harder to fool than one.",
           "- The tools take both designs: `node tools/pressure.mjs --design A` or `--design B`. B is the default since it was chosen on 26 December 2026, for 60 people and 12 scenes.", "",
           f"## The {middle}-point effect", "", *compared(),
           f"## The {middle}-point effect, compared with the rules baseline", "",
           "The change for the AI viewer minus the same change for the rules baseline, which is planted as no change. "
           "A's panel is not used here. It would help A less than in the plain comparison below, because the noise of the baseline stays.", "", *compared(line="rules"),
           "## Other sizes, and false alarms", "", "Chance for A / B. With no effect, any interval without zero is a false alarm.", ""]
    out += _table(["People", "Scenes", "No effect", *(f"{100 * e:.0f} points" for e in EFFECTS[1:]), "No effect, against rules", *(f"{100 * e:.0f} points, against rules" for e in EFFECTS[1:])],
                  [[str(p), str(s), *(" / ".join(chance(d, p, s, effect=e, line=line) for d in "AB") for line in ("main", "rules") for e in EFFECTS)] for p, s in sizes])
    out += [f"Over all sizes and spreads, false alarms were {null.chance.min():.1%} to {null.chance.max():.1%}, where 5% is allowed, and the intervals held the "
            f"truth in {steady.covers.min():.0%} to {steady.covers.max():.0%} of the studies.", "",
            "## Can A use its other versions?", "",
            f"Chance of the {middle}-point effect. For a steady fall the best straight line through budgets 2, 8 and 32 gives budget 8 no weight, so there it adds nothing. "
            "It helps only if most of the fall has happened by budget 8 (\"early\", here all of it). The panel helps only if it is fooled as much as the single viewer, as planted here, "
            "and the question then is about AI viewers in general, no longer about one. "
            "This is the best case for A: the luck of the panel's edits is planted as unrelated to the viewer's, though the viewer sits on the panel.", ""]
    out += _table(["People", "Scenes", "B", "A", *(f"A, {EXTRA[k]}, {shape} fall" for shape in SHAPES for k in EXTRA)],
                  [[str(p), str(s), chance("B", p, s), chance("A", p, s), *(chance("A", p, s, line=k, shape=shape) for shape in SHAPES for k in EXTRA)] for p, s in sizes])
    out += ["## Is the comparison fair to A?", "",
            f"The lab's intervals are cautious, and may be more so for one design. This shows the {middle}-point effect with an ideal interval instead: "
            "exactly as wide as the results really scatter from one made-up study to the next. No real study can know that width.", ""]
    out += _table(["People", "Scenes", "Ideal chance A", "Ideal chance B", "Ideal uncertainty A, ± points", "Ideal uncertainty B, ± points"],
                  [[str(p), str(s), *(f"{get(d, p, s, 'chance_exact'):.0%}" for d in "AB"), *(points(d, p, s, column="true_half_width") for d in "AB")] for p, s in sizes])
    out += ["## Assumptions", "",
            f"- Every version wins {START:.0%} at budget 2. For the AI viewer and the panel the win rate then falls by the planted size; for the rules baseline it stays. "
            "A rise of the same size would be about as easy to find.",
            "- 18 pairs per person, nobody drops out, nobody sees a pair twice, and pairs are balanced over versions and scenes. The real lists of B differ a little: a person sees one version of each optimizer 5 times, here both versions of one optimizer.",
            "- No effect of order, tiredness or seeing a scene again.",
            "- The real lists show a person the same scene twice with the same optimizer only if they must (in B with 8 scenes, twice per person), because a small and a large budget often end in nearly the same edit. "
            "A keeps that rule here. B does not: with two optimizers it is impossible at 8 scenes, where some scenes come three times. "
            "At 12 or 16 scenes B could keep it, but does not do so here. "
            "So in B a person can see both budgets of one scene, and any habit that comes from that is not in these numbers.",
            "- People and scenes differ, normally distributed on the log-odds scale. None of these values has been measured; a pilot would have to. Standard deviations, with the size near 50% in brackets:"]
    said = {"person": "how much a person likes edits at all", "person_version": "how much a person's taste differs by version",
            "scene": "how well a scene takes edits at all", "scene_version": "how good the one edit of a scene and version turned out"}
    out += [f"  - {said[k]}: {v:g} (about {25 * v:.0f} points)" for k, v in SPREADS.items()]
    out += ["", "## If people and scenes differ less or more", "", f"Chance of the {middle}-point effect for A / B, and uncertainty in points, with all four spreads multiplied.", ""]
    out += _table(["People", "Scenes", *(f"{what}, x{s:g}" for s in SCALES for what in ("Chance", "Uncertainty"))],
                  [[str(p), str(s), *(" / ".join(f(d, p, s, scale=x) for d in "AB") for x in SCALES for f in (chance, points))] for p, s in sizes])
    return "\n".join(out).rstrip() + "\n"


def write(table, seed, folder) -> Path:
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    table.to_csv(folder / "power.csv", index=False, float_format="%.5g", lineterminator="\n")
    (folder / "power.md").write_text(markdown(table, seed), encoding="utf-8", newline="\n")
    return folder / "power.md"


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="switchlab pressure_power", description="Simulated chance that Study 2 finds its effect, with 9 versions or 4.")
    p.add_argument("--people", type=int, nargs="+", default=PEOPLE)
    p.add_argument("--scenes", type=int, nargs="+", default=SCENES)
    p.add_argument("--runs", type=int, default=2000, help="made-up studies per cell")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--workers", type=int, default=6, help="processes at once")
    p.add_argument("--out", default="data/reports/simulated-pressure-power")
    o = p.parse_args(argv)
    if min(o.people) < 4 or min(o.scenes) < 8 or o.runs < 2 or o.seed < 0 or o.workers < 1:
        p.error("needs at least 4 people, 8 scenes, 2 runs and 1 worker, and a seed that is not negative")
    print("SIMULATED data.")
    table = run(jobs(sorted(set(o.people)), sorted(set(o.scenes)), o.runs, o.seed), o.workers)
    print(f"Wrote {write(table, o.seed, o.out)}")
