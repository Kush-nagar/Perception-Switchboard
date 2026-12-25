"""Effects of light and sound, tested across people and across scenes. Task T06.

    python -m switchlab analyze <export.json> [--exclusions FILE] [--draws 2000]
"""
import argparse

import numpy as np

from .data import RULES, Data, load
from .effects import EFFECTS, MEANING, Design, cell_of, interval, resample

PRIMARY = ("inviting", "sound")
DRAWS = 2000


def verdict(row) -> str:
    if row["found"]:
        return "found"
    if row["both_hold"]:
        return "not found: holds in each test alone, not when differences between people and scenes are added up"
    held = [side for side in ("people", "scenes") if row[f"p_{side}"] < 0.05]
    return f"not found: holds only across {held[0]}" if held else "not found"


def analyze(data: Data, n=DRAWS, seed=0) -> list[dict]:
    rows = []
    for question in data.questions:
        t = data.rated(question)
        if t.empty:
            continue
        design = Design(t.person, t.scene, cell_of(t.light, t.sound))
        y = t[question].to_numpy(float)
        again = resample(design, y, n, seed)
        for effect in EFFECTS:
            r = {k: v.item() if isinstance(v, (np.ndarray, np.generic)) else v for k, v in design.test(y, effect).items()}
            row = {"question": question, "effect": effect, "meaning": MEANING[effect], "primary": (question, effect) == PRIMARY,
                   **r, "interval": interval(again[effect]), "n_ratings": len(t)}
            rows.append({**row, "verdict": verdict(row)})
    return rows


def size(row) -> str:
    return f"{row['n_people']} people, {row['n_scenes']} scenes, {row['n_ratings']} ratings"


def span(pair, sign="+") -> str:
    return "too few draws" if pair is None else f"{pair[0]:{sign}.2f} to {pair[1]:{sign}.2f}"


def p_text(p) -> str:
    return "<0.001" if p < 0.001 else f"{p:.3f}"


def options(prog, text) -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog=f"switchlab {prog}", description=text)
    p.add_argument("export", help="JSON file written by node tools/study.mjs export, or by switchlab simulate")
    p.add_argument("--exclusions", default=RULES, help="other exclusion rules (default: the frozen file)")
    p.add_argument("--draws", type=int, default=DRAWS, help="resamples of people and scenes")
    p.add_argument("--seed", type=int, default=0)
    return p


def open_export(o) -> Data:
    if o.draws < 100:
        raise SystemExit("--draws must be at least 100")
    try:
        data = load(o.export, o.exclusions)
    except OSError as e:
        raise SystemExit(f"Can't read {e.filename}: {e.strerror}") from None
    if data.simulated:
        print("SIMULATED DATA. These are not real people.")
    s = data.sample
    print(f"{s['people']} people kept of {s['people_joined']} who joined, {s['scenes']} scenes, {s['trials']} trials.")
    for note in data.notes:
        print("Note: " + note)
    return data


def main(argv: list[str]) -> None:
    o = options("analyze", "Effects of light and sound on each question.").parse_args(argv)
    for r in analyze(open_export(o), o.draws, o.seed):
        print(f"{r['question']:9}{r['effect']:12}{r['estimate']:+.2f} points (95% {span(r['interval'])}), "
              f"p people {p_text(r['p_people'])}, scenes {p_text(r['p_scenes'])}, together {p_text(r['p_together'])}. "
              f"{'PRIMARY. ' if r['primary'] else ''}{r['verdict']} ({size(r)})")
