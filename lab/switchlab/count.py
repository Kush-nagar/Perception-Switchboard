"""How many usable people there are, for deciding whether to recruit more. Never shows ratings or results.

    node tools/study.mjs count <study id>          (reads the study directly, the usual way)
    python -m switchlab count <export.json or ->

Ratings are read only because the exclusion rules need them (one number for everything). Only counts of people leave this file.
The same goes for the choices of a pair study (Study 2), which are read only to find people who chose the same side every time.
"""
import argparse
import json
import sys
from pathlib import Path

from .data import read

TARGET, PAIR_TARGET = 40, 60    # usable people in Study 1 and Study 2 (docs/PLAN.md section 6)


def lines(data) -> list[str]:
    s = data.sample
    each = TARGET / len(s["people_per_list"])
    return [*(["SIMULATED DATA. These are not real people."] if data.simulated else []),
            f"Usable people: {s['people']} of {TARGET}",
            *(f"  list {i}: {n} of about {each:.3g}" for i, n in enumerate(s["people_per_list"])),
            f"Joined: {s['people_joined']}. Not counted:",
            *(f"  {reason}{' (or still taking part)' if reason == 'did not finish' else ''}: {n}" for reason, n in s["people_excluded"].items()),
            f"Counted, although a technical error left them without an attention check: {s['attention_missing']}"]


def pair_lines(data) -> list[str]:
    kept = set(data.choices.person)
    usable = [p["list"] for p in data.people if p["code"] in kept]
    each = [usable.count(i) for i in range(len(data.study["lists"]))]
    low, high = min(each, default=0), max(each, default=0)
    return [*([f"{data.label}."] if data.label else []),
            f"Usable people: {len(usable)} of {PAIR_TARGET}",
            f"Lists: {len(each)}, each with {low if low == high else f'{low} to {high}'} usable {'person' if high == 1 else 'people'}",
            f"Joined: {len(data.people)}. Not counted:",
            *(f"  {reason}{' (or still taking part)' if reason == 'did not finish' else ''}: {n}" for reason, n in data.excluded.items()),
            f"People with a picture that failed to load: {len({f['participant'] for f in data.failed})}"]


def _is_pairs(raw) -> bool:
    try:
        return "pairs" in json.loads(raw)["study"]
    except (ValueError, KeyError, TypeError):
        return False


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="switchlab count", description="Usable people against the target. No ratings, no results.")
    p.add_argument("export", help="study export, or - for standard input")
    path = p.parse_args(argv).export
    try:
        raw = sys.stdin.buffer.read() if path == "-" else Path(path).read_bytes()
        if _is_pairs(raw):
            from . import pressure
            said = pair_lines(pressure.read(raw))
        else:
            said = lines(read(path, picks=True, raw=raw))
    except OSError as e:
        raise SystemExit(f"Can't read {e.filename}: {e.strerror}") from None
    print("\n".join(said))
