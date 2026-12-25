"""Chance of finding an effect for a given number of people. Task T06.

    python -m switchlab power [--people 12 24 40] [--effects 0.5 0.8 1.2] [--scenes 12] [--pilot export.json]

Rebuilds the table in docs/PLAN.md section 6. That table names a rating noise of 1.7 but not how much the effect differs
between people and scenes. 0.7 and 0.5 are values that give the table back; the pilot replaces all three.
"""
import argparse

import numpy as np

from .data import RULES, load
from .effects import Design, cell_of

ASSUMED = {"noise": 1.7, "person_sd": 0.7, "scene_sd": 0.5}
RUNS = 600


def chance(people, scenes, effect, noise, person_sd, scene_sd, runs=RUNS, seed=1) -> dict:
    """Share of made-up studies where the sound effect holds across people and scenes, and where it counts as found."""
    from .simulate import ratings
    person, scene = np.repeat(np.arange(people), scenes), np.tile(np.arange(scenes), people)
    cell = (scene + person) % 4
    y = ratings(np.random.default_rng(seed), cell, person, scene, (0, effect, 0), noise, person_sd, scene_sd, runs=runs)
    t = Design(person, scene, cell).test(y, "sound")
    return {"people": people, "scenes": scenes, "effect": effect, "both_hold": float(t["both_hold"].mean()), "found": float(t["found"].mean()), "runs": runs}


def table(people=(12, 24, 40), effects=(0.5, 0.8, 1.2), scenes=12, runs=RUNS, seed=1, **noise) -> list[dict]:
    return [chance(p, scenes, e, **{**ASSUMED, **noise}, runs=runs, seed=seed) for p in people for e in effects]


def noise_from(data, question="inviting", effect="sound") -> dict:
    """The three noise values in a pilot. A value is missing when the pilot is too small to tell."""
    t = data.rated(question)
    if t.empty:
        return {}
    design, y = Design(t.person, t.scene, cell_of(t.light, t.sound)), t[question].to_numpy(float)
    if design.noise_df < 5:
        return {}
    noise = float(design.noise(y))
    out = {"noise": noise**0.5}
    for name, rows in (("person_sd", design.by_person[effect]), ("scene_sd", design.by_scene[effect])):
        if len(rows) >= 3:
            # Spread of the measured effects, minus the part that rating noise alone would give.
            out[name] = float(max(0.0, np.var(rows @ y, ddof=1) - noise * np.mean(np.sum(rows**2, axis=1))) ** 0.5)
    return out


def markdown(rows) -> list[str]:
    effects = list(dict.fromkeys(r["effect"] for r in rows))
    lines = ["| People | " + " | ".join(f"{e:g} points" for e in effects) + " |", "|---:|" + "---:|" * len(effects)]
    for p in dict.fromkeys(r["people"] for r in rows):
        cells = [next(r for r in rows if (r["people"], r["effect"]) == (p, e)) for e in effects]
        lines.append(f"| {p} | " + " | ".join(f"{r['both_hold']:.0%} ({r['found']:.0%})" for r in cells) + " |")
    return lines


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="switchlab power", description="Chance of detecting a true sound effect.")
    p.add_argument("--people", type=int, nargs="+", default=[12, 24, 40])
    p.add_argument("--effects", type=float, nargs="+", default=[0.5, 0.8, 1.2])
    p.add_argument("--scenes", type=int, default=12)
    p.add_argument("--runs", type=int, default=RUNS)
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--pilot", help="study export to take the noise values from")
    p.add_argument("--exclusions", default=RULES)
    for name, value in ASSUMED.items():
        p.add_argument("--" + name.replace("_", "-"), type=float, help=f"default {value}, or from the pilot")
    o = p.parse_args(argv)
    values = dict(ASSUMED)
    given = {k: getattr(o, k) for k in ASSUMED if getattr(o, k) is not None}
    if min(o.people) < 4 or o.scenes < 4 or o.scenes % 4 or o.runs < 1 or any(v < 0 for v in given.values()):
        p.error("needs at least 4 people, a multiple of 4 scenes, at least 1 run and no negative noise")
    if o.pilot:
        try:
            data = load(o.pilot, o.exclusions)
        except OSError as e:
            raise SystemExit(f"Can't read {e.filename}: {e.strerror}") from None
        found = noise_from(data)
        values.update(found)
        s = data.sample
        print(f"{'SIMULATED ' if data.simulated else ''}pilot, {s['people']} people, {s['trials']} trials: "
              + ", ".join(f"{k} {found[k]:.2f}" if k in found else f"{k} can't be told, {v} assumed" for k, v in ASSUMED.items()))
        if s["people"] < 12:
            print("Note: with so few people the two spreads of the effect are rough. Try a range of values too.")
    values.update(given)
    print("Simulated chance that a true sound effect holds across people and across scenes.")
    print("In brackets: that the report says found, which also needs the test that adds up both.")
    print(f"{o.scenes} scenes, {o.runs} runs per cell, " + ", ".join(f"{k} {v:.2f}" for k, v in values.items()) + "\n")
    print("\n".join(markdown(table(o.people, o.effects, o.scenes, o.runs, o.seed, **values))))
