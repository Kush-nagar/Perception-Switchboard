"""How many usable people there are, for deciding whether to recruit more. Never shows ratings or results.

    node tools/study.mjs count <study id>          (reads the study directly, the usual way)
    python -m switchlab count <export.json or ->

Ratings are read only because the exclusion rules need them (one number for everything). Only counts of people leave this file.
"""
import argparse

from .data import read

TARGET = 40


def lines(data) -> list[str]:
    s = data.sample
    each = TARGET / len(s["people_per_list"])
    return [*(["SIMULATED DATA. These are not real people."] if data.simulated else []),
            f"Usable people: {s['people']} of {TARGET}",
            *(f"  list {i}: {n} of about {each:.3g}" for i, n in enumerate(s["people_per_list"])),
            f"Joined: {s['people_joined']}. Not counted:",
            *(f"  {reason}{' (or still taking part)' if reason == 'did not finish' else ''}: {n}" for reason, n in s["people_excluded"].items()),
            f"Counted, although a technical error left them without an attention check: {s['attention_missing']}"]


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="switchlab count", description="Usable people against the target. No ratings, no results.")
    p.add_argument("export", help="study export, or - for standard input")
    path = p.parse_args(argv).export
    try:
        print("\n".join(lines(read(path, picks=True))))
    except OSError as e:
        raise SystemExit(f"Can't read {e.filename}: {e.strerror}") from None
