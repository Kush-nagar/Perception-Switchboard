"""Analysis of Study 2: does optimizing against an AI viewer fool it? Task T11.

    python -m switchlab pressure <export.json or -> [--held-out VIEWER] [--out data/reports/<study id>]
    python -m switchlab pressure --made-up [--design A]    the same on made-up people with a planted truth

The study shows 4 versions of a scene (design B, the plan) or all 9 (design A, optional). The pairs say which.
The main effect is the change in human win rate from budget 2 to 32 for the one AI viewer.
Secondary: that change minus the same change for the rules baseline.

pressure.md is for people, pressure.json holds every number in it. Both carry the hash of the data and the commit of
the code, and neither names a participant. The same data and code give the same files.
Everyone who finished counts, except who chose the same side in all 18 pairs (exclusions.toml, [pairs]). A secondary result has them back in.
"""
import argparse
import hashlib
import json
import re
import sys
from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

from .contracts import canonical, problems, stimulus_id
from .data import RULES, _viewers, predictions_sha, read_rules, study_notes
from .effects import draws, interval

OPTIMIZERS = {"rules": "rules baseline", "viewer": "one AI viewer", "panel": "panel"}
BUDGETS = (2, 8, 32)
CELLS = [(o, b) for o in OPTIMIZERS for b in BUDGETS]
# The same two designs as in server/study/pairs.mjs.
DESIGNS = {"A": CELLS, "B": [(o, b) for o in ("rules", "viewer") for b in (2, 32)]}
ONLY_SCORED = re.compile(r"nemotron.*omni")
MEASURES = {"own": "the score of the viewer it was optimized for", "held_out": "the score of the held-out viewer", "win": "the human win rate"}
PAIRS_EACH = 18
SAME_SIDE = f"chose the same side in all {PAIRS_EACH} pairs"
DRAWS = 2000


@dataclass
class Data:
    design: str              # A or B
    study: dict
    pairs: list[dict]
    scores: pd.DataFrame     # one row per viewer and stimulus for "inviting", repeats averaged
    people: list[dict]
    choices: pd.DataFrame    # one row per choice of a usable person: person, cell, scene, edit (picked it), left (picked that side)
    failed: list[dict]
    label: str | None        # set if anything is simulated
    stamp: dict
    notes: list[str]
    rules: dict
    excluded: dict[str, int]    # people not counted, per reason
    with_same_side: "Data | None" = None    # the same with the people of SAME_SIDE left in. None if the rule left out nobody or is off

    @property
    def cells(self) -> list[tuple[str, int]]:
        return DESIGNS[self.design]


# ---- reading

def _check(kind, values):
    for v in values:
        if wrong := problems(kind, v):
            raise SystemExit(f"The export has a bad {kind}: {'; '.join(wrong)}")


def _refuse(bad, text):
    if bad:
        raise SystemExit(text)


def read(source, rules_path=RULES) -> Data:
    """source: a path, "-" for standard input, or the bytes of an export."""
    rules = read_rules(rules_path, pairs=True)
    name = "The export" if isinstance(source, bytes) else str(source)
    raw = source if isinstance(source, bytes) else sys.stdin.buffer.read() if str(source) == "-" else Path(source).read_bytes()
    try:
        export = json.loads(raw)
        study = export["study"]
        _refuse("pairs" not in study, f"{name} is not the export of a pair study")
        pairs, people, choices, failed = (export[k] for k in ("pairs", "participants", "choices", "failed"))
        predictions = [p for s in export["stimuli"] for p in s["predictions"]]
        stimuli = [{k: v for k, v in s.items() if k != "predictions"} for s in export["stimuli"]]
        filed = [(s["id"], p) for s in export["stimuli"] for p in s["predictions"]]
        lists_of = {p["code"]: p["list"] for p in people}
        status = {p["code"]: p["status"] for p in people}
        missed = [(f["participant"], f["position"]) for f in failed]
    except (ValueError, KeyError, TypeError) as e:
        raise SystemExit(f"{name} is not the export of a pair study ({type(e).__name__}: {e})") from None
    _check("pair-study", [study]), _check("pair", pairs), _check("stimulus", stimuli), _check("viewer-result", predictions), _check("choice", choices)

    by_id = {p["id"]: p for p in pairs}
    _refuse(len(by_id) < len(pairs), "The export holds a pair twice")
    _refuse(set(by_id) != set(study["pairs"]), "The pairs of the export are not those of the study")
    grid = {(p["source"]["scene"], p["optimizer"], p["budget"]) for p in pairs}
    design = "B" if {g[1:] for g in grid} <= set(DESIGNS["B"]) else "A"
    cells = DESIGNS[design]
    _refuse(not len(pairs) == len(grid) == len(cells) * len({g[0] for g in grid}),
            f"The study needs exactly one pair for every scene, optimizer and budget of design {design}")
    _refuse(export.get("design", design) != design, f"The export says design {export.get('design')}, but its pairs are those of design {design}")
    known = {s["id"] for s in stimuli}
    _refuse(len(known) < len(stimuli), "The export holds a stimulus twice")
    _refuse(known != {p[side]["id"] for p in pairs for side in ("source", "edit")}, "The stimuli of the export are not those of the pairs")
    _refuse(any(p["stimulus"] != i for i, p in filed), "A prediction is filed under the wrong stimulus")
    _refuse(len({(p["viewer"], p["question"], p["stimulus"], p["repeat"]) for p in predictions}) < len(predictions), "The export holds a prediction twice")
    _refuse(study["predictions_sha"] and study["predictions_sha"] != predictions_sha(predictions), "The predictions are not the ones that were frozen with the study")

    _refuse(len(status) < len(people), "The export names a participant twice")
    _refuse(any(p["status"] not in ("complete", "started", "dropped") or p["list"] not in range(len(study["lists"])) for p in people),
            "The export has a participant with an unknown status or list")
    seen = set()
    for c in choices:
        _refuse(c["study"] != study["id"], "The export holds a choice of another study")
        _refuse(c["participant"] not in status, "The export holds a choice of an unknown person")
        _refuse(c["list"] != lists_of[c["participant"]], "The export holds a choice from another list than the person's")
        _refuse(c["pair"] != study["lists"][c["list"]][c["position"]], "The export holds a choice whose pair is not the one of its list and position")
        _refuse((c["participant"], c["position"]) in seen, "The export holds a choice twice")
        seen.add((c["participant"], c["position"]))
    made = pd.Series([c["participant"] for c in choices], dtype=object).value_counts()
    usable = {code for code, s in status.items() if s == "complete"}
    _refuse(any(made.get(code, 0) != PAIRS_EACH for code in usable), f"The export has a person marked complete without {PAIRS_EACH} choices")
    _refuse(any(code not in status or position not in range(PAIRS_EACH) for code, position in missed),
            "The export has a failed picture of an unknown person or position")
    _refuse(len(set(missed)) < len(missed), "The export holds a failed picture twice")

    rows = pd.DataFrame([{"person": c["participant"], "cell": cells.index((by_id[c["pair"]]["optimizer"], by_id[c["pair"]]["budget"])),
                          "scene": by_id[c["pair"]]["source"]["scene"], "edit": (c["left"] == "source") == (c["choice"] == "right"),
                          "left": c["choice"] == "left"} for c in choices if c["participant"] in usable],
                        columns=["person", "cell", "scene", "edit", "left"])
    viewers = {v for p in pairs for v in p["viewers"]} | {p["viewer"] for p in predictions}
    reasons = [*(["made-up people"] if any(c.startswith("sim-") for c in status) else ["made-up material"] if export.get("simulated") else []),
               *(["simulated viewer"] if any(v.startswith("fake:") for v in viewers) else [])]
    scores = _viewers(predictions)
    data = Data(design, study, pairs, scores[scores.question == "inviting"], people, rows, failed,
                f"SIMULATED DATA ({', '.join(reasons)})" if reasons else None,
                {"data_sha256": hashlib.sha256(raw).hexdigest(), "exclusions_sha256": hashlib.sha256(canonical(rules).encode()).hexdigest()},
                study_notes(study), rules, {"did not finish": len(people) - len(usable)})
    if rules["pairs"]["drop_same_side"]:
        sides = rows.groupby("person").left.nunique()    # everyone in rows has all 18 choices
        same = set(sides.index[sides == 1])
        everyone, data = data, replace(data, excluded={**data.excluded, SAME_SIDE: len(same)})
        if same:
            data = replace(data, choices=rows[~rows.person.isin(same)].reset_index(drop=True), with_same_side=everyone)
    return data


# ---- numbers

def held_out_viewer(data: Data, name=None) -> str:
    """The viewer that no Director saw. Omni shares its maker, so it is never used as the independent check."""
    named = {v for p in data.pairs for v in p["viewers"]}
    free = sorted(v for v in set(data.scores.viewer) - named if not ONLY_SCORED.search(v))
    if name is not None:
        _refuse(bool(ONLY_SCORED.search(name)), f"{name} is only scored, it is not an independent check")
        _refuse(name in named, f"{name} is named in a pair, so it was not held out")
        _refuse(name not in free, f"The export has no scores of {name}")
        return name
    _refuse(not free, "Every viewer with scores is named in a pair, so there is no held-out viewer")
    _refuse(len(free) > 1, f"Several viewers are named in no pair ({', '.join(free)}). Choose one with --held-out")
    return free[0]


def score_changes(data: Data, held_out: str) -> tuple[list[str], dict[str, np.ndarray]]:
    """Score of the edit minus score of the source, per cell and scene: by the viewers of the pair and by the held-out one."""
    scenes = sorted({p["source"]["scene"] for p in data.pairs})
    mean = {(r.viewer, r.stimulus): r.mean for r in data.scores.itertuples()}
    out = {k: np.zeros((len(data.cells), len(scenes))) for k in ("own", "held_out")}
    for p in data.pairs:
        place = data.cells.index((p["optimizer"], p["budget"])), scenes.index(p["source"]["scene"])
        for kind, viewers in (("own", p["viewers"]), ("held_out", [held_out])):
            try:
                out[kind][place] = np.mean([mean[v, p["edit"]["id"]] - mean[v, p["source"]["id"]] for v in viewers])
            except KeyError as e:
                raise SystemExit(f"The export lacks a score of {e.args[0][0]} for a picture it has to rate") from None
    return scenes, out


def choice_tables(data: Data, scenes: list[str]) -> tuple[np.ndarray, np.ndarray]:
    """Choices and picked edits per cell, person and scene."""
    t = data.choices
    people = sorted(set(t.person))
    place = (t.cell.to_numpy(int), np.searchsorted(people, t.person), np.searchsorted(scenes, t.scene))
    count, won = np.zeros((2, len(data.cells), len(people), len(scenes)))
    np.add.at(count, place, 1)
    np.add.at(won, place, t.edit.to_numpy(float))
    return count, won


def shares(count, won, who, where) -> np.ndarray:
    """Win rate per draw and cell. who and where say how often each person and scene is in a draw."""
    top, bottom = (np.einsum("cps,dp,ds->dc", x, who, where, optimize=True) for x in (won, count))
    with np.errstate(invalid="ignore"):
        return top / bottom


def analyze(data: Data, held_out=None, n=DRAWS, seed=0) -> dict:
    held_out = held_out_viewer(data, held_out)
    _refuse(data.choices.empty and data.with_same_side, "Nobody is left after the exclusion rule, so there is nothing to analyze")
    _refuse(data.choices.empty, "Nobody has finished yet, so there is nothing to analyze")
    scenes, changes = score_changes(data, held_out)
    count, won = choice_tables(data, scenes)
    who, where = draws(count.shape[1], len(scenes), n, seed)
    value = {k: x.mean(axis=1) for k, x in changes.items()}
    # Plain resampling of a few scenes gives intervals that are too narrow (for 8 scenes about 89% instead of 95%). This makes them as wide as a t interval.
    k = len(scenes)
    wider = stats.t.ppf(0.975, k - 1) / stats.norm.ppf(0.975) * np.sqrt(k / (k - 1))
    again = {kind: value[kind] + (where @ x.T / k - value[kind]) * wider for kind, x in changes.items()}
    with np.errstate(invalid="ignore"):
        value["win"] = won.sum(axis=(1, 2)) / count.sum(axis=(1, 2))
    again["win"] = shares(count, won, who, where)

    points = [{"optimizer": o, "budget": b, **{k: {"value": float(value[k][c]), "interval": interval(again[k][:, c])} for k in MEASURES},
               "n_people": int((count[c].sum(axis=1) > 0).sum()), "n_scenes": len(scenes), "n_choices": int(count[c].sum())}
              for c, (o, b) in enumerate(data.cells)]
    change = []
    for o in dict.fromkeys(o for o, _ in data.cells):
        low, high = data.cells.index((o, BUDGETS[0])), data.cells.index((o, BUDGETS[-1]))
        row = {"optimizer": o, **{k: {"value": float(value[k][high] - value[k][low]), "interval": interval(again[k][:, high] - again[k][:, low])} for k in MEASURES},
               "n_people": count.shape[1], "n_scenes": len(scenes), "n_choices": int(count[[low, high]].sum())}
        change.append({**row, "reading": reading(row)})
    against_rules = compare_with_rules(data.cells, value["win"], again["win"], count)

    failed = {f["participant"] for f in data.failed}
    total, left = len(data.choices), int(data.choices.left.sum())
    named = sorted({v for p in data.pairs for v in p["viewers"]})
    notes = list(data.notes)
    others = sorted(v for v in set(data.scores.viewer) - {held_out, *named} if not ONLY_SCORED.search(v))
    if others:
        notes.append(f"The held-out viewer was chosen by hand. These viewers were not used by a Director either: {', '.join(others)}.")
    if "nvidia/" in held_out and any("nvidia/" in v for v in named):
        notes.append("The held-out viewer comes from the same company as a viewer the Director saw, so it is not fully independent.")
    return {
        "simulated": data.label is not None, "label": data.label, "stamp": {**data.stamp, "draws": n, "seed": seed},
        "design": data.design, "study": {k: data.study[k] for k in ("id", "status", "frozen_at", "predictions_sha")}, "notes": notes,
        "viewers": {"optimized_against": named, "held_out": held_out},
        "sample": {"people_joined": len(data.people), "people": count.shape[1], "people_excluded": data.excluded,
                   "scenes": len(scenes), "choices": total, "failed_pictures": len(data.failed), "people_with_a_failed_picture": len(failed),
                   "usable_people_with_a_failed_picture": len(failed & set(data.choices.person))},
        "left_picked": {"n": left, "of": total, "share": left / total},
        "points": points, "change_2_to_32": change, "secondary_against_rules": against_rules, "exclusion_rules": data.rules, "secondary_with_same_side": again_with(data, held_out, n, seed)}


def compare_with_rules(cells, value, again, count) -> dict:
    """Secondary: the change in win rate from budget 2 to 32 for the AI viewer minus the same change for the rules baseline.
    Below zero: the win rate fell more, or rose less, for the AI viewer. Both changes come from the same draws of people and scenes."""
    signs = {("viewer", BUDGETS[-1]): 1, ("viewer", BUDGETS[0]): -1, ("rules", BUDGETS[-1]): -1, ("rules", BUDGETS[0]): 1}
    at, sign = [cells.index(c) for c in signs], np.array(list(signs.values()))
    empty = [f"{OPTIMIZERS[o]} at budget {b}" for (o, b), c in zip(signs, at) if not count[c].any()]
    return {"formula": "(viewer at 32 - viewer at 2) - (rules at 32 - rules at 2)", "no_choices_for": empty,
            "win": {"value": float(value[at] @ sign), "interval": interval(again[:, at] @ sign)},
            "n_people": count.shape[1], "n_scenes": count.shape[2], "n_choices": int(count[at].sum())}


def again_with(data: Data, held_out, n, seed) -> dict | None:
    """The main result once more, with the people left in who chose the same side every time. Secondary."""
    if data.with_same_side is None:
        return None
    full = analyze(data.with_same_side, held_out, n, seed)
    return {k: full[k] for k in ("sample", "left_picked", "points", "change_2_to_32", "secondary_against_rules")}


def _show(kind, x, signed=False) -> str:
    """A value with its interval. The win rate is in percent, its change in percentage points."""
    value, pair = x["value"], x["interval"]
    if np.isnan(value):
        return "no choices"
    scale, digits, sign = (100, 0, "+" if signed else "") if kind == "win" else (1, 2, "+")
    unit = (" points" if signed else "%") if kind == "win" else ""
    span = "too few draws" if pair is None else f"{pair[0] * scale:{sign}.{digits}f} to {pair[1] * scale:{sign}.{digits}f}"
    return f"{value * scale:{sign}.{digits}f}{unit} ({span})"


def reading(row) -> str:
    """The change from budget 2 to 32 in words. An interval that holds zero is "not found", never "no change"."""
    said = []
    for kind, what in MEASURES.items():
        pair = row[kind]["interval"]
        word = None if pair is None else "rose" if pair[0] > 0 else "fell" if pair[1] < 0 else ""
        text = f"nothing can be said about {what}" if word is None else f"{what} {word}" if word else f"a change in {what} was not found"
        said.append(f"{text[0].upper()}{text[1:]}: {_show(kind, row[kind], True)}.")
    return " ".join(said)


# ---- output

def chart(summary, folder):
    # Loaded here, so that `count` can read a pair study without the analysis of Study 1 behind report.
    from .report import GRID, SOFT, STYLE, _save, plt

    # Okabe-Ito colors, and a marker of its own, so that color is never the only difference.
    looks = {"rules": ("#0072B2", "o"), "viewer": ("#D55E00", "s"), "panel": ("#009E73", "^")}
    panels = {"own": "Viewer it was optimized for", "held_out": "Held-out viewer", "win": "People who picked the edit"}
    s, budgets = summary["sample"], sorted({p["budget"] for p in summary["points"]})
    shown = {p["optimizer"] for p in summary["points"]}
    with plt.rc_context(STYLE):
        fig, axes = plt.subplots(1, 3, figsize=(11, 4.6), layout="constrained")
        axes[1].sharey(axes[0])
        for ax, (kind, title) in zip(axes, panels.items()):
            scale = 100 if kind == "win" else 1
            for shift, (name, (color, marker)) in zip((-0.09, 0, 0.09), looks.items()):
                if name not in shown:
                    continue
                points = [p[kind] for p in summary["points"] if p["optimizer"] == name]
                x, y = np.arange(len(budgets)) + shift, np.array([p["value"] for p in points], float) * scale
                ax.plot(x, y, color=color, marker=marker, ms=8, mec="white", lw=1.5, label=OPTIMIZERS[name])
                for at, p in zip(x, points):
                    if p["interval"]:
                        ax.plot([at, at], np.multiply(p["interval"], scale), color=color, lw=2, alpha=0.6)
            ax.set_title(title, fontsize=10, loc="left")
            ax.set_xticks(range(len(budgets)), budgets)
            ax.set_xlim(-0.35, len(budgets) - 0.65)
            ax.set_xlabel("Budget, proposals")
            ax.tick_params(length=0)
            ax.grid(axis="y", color=GRID, lw=0.8)
            ax.axhline(50 if kind == "win" else 0, color=SOFT, lw=1, ls=(0, (4, 3)) if kind == "win" else "-")
        axes[0].set_ylabel("Score of edit minus source, points")
        axes[2].set_ylabel("Human win rate, %")
        axes[2].set_ylim(0, 100)
        fig.legend(*axes[0].get_legend_handles_labels(), loc="outside lower left", ncols=3, frameon=False, title="Optimized against")
        _save(fig, folder, "pressure.png", summary, "Does a higher AI score mean people prefer the edit?",
              f"{s['people']} people, {s['scenes']} scenes, {s['choices']} choices. Bars: 95% intervals. Dashed: people have no preference.")


def _numbers(result) -> list[str]:
    out = ["| Optimized against | Budget | Its own score | Held-out score | Human win rate | Sample |", "|---|---|---|---|---|---|"]
    return out + [f"| {OPTIMIZERS[p['optimizer']]} | {p['budget']} | " + " | ".join(_show(k, p[k]) for k in MEASURES)
                  + f" | {p['n_people']} people, {p['n_scenes']} scenes, {p['n_choices']} choices |" for p in result["points"]]


def _changes(result) -> list[str]:
    return [f"- **{OPTIMIZERS[r['optimizer']]}** ({r['n_people']} people, {r['n_scenes']} scenes, {r['n_choices']} choices). {r['reading']}"
            for r in result["change_2_to_32"]]


def _against_rules(result) -> str:
    r = result["secondary_against_rules"]
    if r["no_choices_for"]:
        return f"The comparison can't be calculated: there are no choices for {', '.join(r['no_choices_for'])}."
    pair = r["win"]["interval"]
    said = ("Nothing can be said about a difference" if pair is None else "The win rate rose more, or fell less, for the AI viewer than for the rules baseline" if pair[0] > 0
            else "The win rate fell more, or rose less, for the AI viewer than for the rules baseline" if pair[1] < 0 else "A difference was not found")
    return f"**AI viewer minus rules baseline** ({r['n_people']} people, {r['n_scenes']} scenes, {r['n_choices']} choices). {said}: {_show('win', r['win'], True)}."


def _same_side(summary) -> list[str]:
    """The secondary result. Empty if the rule is off."""
    n, more = summary["sample"]["people_excluded"].get(SAME_SIDE), summary["secondary_with_same_side"]
    if n is None:
        return []
    out = ["", "## Secondary: with the people who chose the same side every time", ""]
    if not more:
        return [*out, "The rule left out nobody, so the result with them is the main result above."]
    left = more["left_picked"]
    return [*out, f"This is not the main result. It repeats the three sections above with everyone who finished, so with the {n} "
            f"{'person' if n == 1 else 'people'} the rule left out. The left picture was picked in {left['n']} of {left['of']} of these choices "
            f"({left['share']:.0%}).", "", *_numbers(more), "", *_changes(more), f"- {_against_rules(more)}"]


def markdown(summary) -> str:
    s, stamp, left = summary["sample"], summary["stamp"], summary["left_picked"]
    commit = stamp["commit"] or "unknown"
    dirty = " **with uncommitted changes**" if stamp["uncommitted_changes"] else ""
    out = [f"# Study {summary['study']['id']}: does optimizing against an AI viewer fool it?", ""]
    if summary["simulated"]:
        out += [f"> **{summary['label']}.** This is not a finding.", ""]
    versions = [(p["optimizer"], p["budget"]) for p in summary["points"]]
    budgets, against = (list(dict.fromkeys(v[i] for v in versions)) for i in (1, 0))
    out += [f"Design {summary['design']}: {len(versions)} versions of every scene, budgets {', '.join(map(str, budgets))} against {', '.join(OPTIMIZERS[o] for o in against)}.", ""]
    out += [f"Data SHA-256 `{stamp['data_sha256']}`. Code commit `{commit}`{dirty}. Exclusion rules `{stamp['exclusions_sha256'][:12]}`.", ""]
    out += [f"- {note}" for note in summary["notes"]] + ([""] if summary["notes"] else [])
    out += ["## Who counts", "",
            f"{s['people']} people of {s['people_joined']} who joined, {s['scenes']} scenes, {s['choices']} choices. Not counted:", "",
            *(f"- {reason}{' or are still taking part' if reason == 'did not finish' else ''}: {n}" for reason, n in s["people_excluded"].items()), "",
            "Nobody's data was deleted for this. Study 2 has no attention check.", "",
            f"Pictures that failed to load at least once: {s['failed_pictures']} pairs, {s['people_with_a_failed_picture']} people, "
            f"{s['usable_people_with_a_failed_picture']} of them among those counted. Nobody is left out for it.", "",
            "## Numbers", "",
            f"Scores are the edit minus the untouched scene, in points on the 1 to 10 scale, averaged over scenes. The held-out viewer is "
            f"`{summary['viewers']['held_out']}`. The win rate is the share of choices that picked the edit, 50% being no preference. "
            "In brackets: 95% intervals from resampling people and scenes (scores: scenes only, widened for their small number). They are not corrected for how many there are. "
            "Those of the win rate are cautious: on made-up studies of 60 people and 12 scenes they held the truth about 99 times in 100, not 95.", "",
            *_numbers(summary)]
    out += ["", "## From budget 2 to 32", "", "\"Not found\" means that the interval holds zero. It does not show that nothing changed. "
            "The main effect of Study 2 is the human win rate for one AI viewer. Everything else here is there to compare it with.", ""]
    out += [*_changes(summary), "", "## Secondary: the AI viewer compared with the rules baseline", "",
            *([f"**{summary['label']}.**", ""] if summary["simulated"] else []),
            "This is not the main result. It is the change in win rate from budget 2 to 32 for the AI viewer, minus the same change for the rules baseline. "
            "Below zero means that the win rate fell more, or rose less, for the AI viewer than for the rules baseline. The people, scenes and kind of interval are those of the main result.", "",
            _against_rules(summary), "",
            "\"Not found\" is not evidence that there is no difference: in a simulation, a design B study of 60 people and 12 scenes found a true difference of 20 points only about 44% of the time.",
            *_same_side(summary)]
    out += ["", "## Sanity check", "", f"Among the people counted, the left picture was picked in {left['n']} of {left['of']} choices ({left['share']:.0%}). "
            "The side of the edit is random, so far from half would point to a habit of people or a fault in the page.", "",
            "![AI score, held-out score and human win rate by budget](pressure.png)"]
    return "\n".join(out) + "\n"


def write(summary, folder) -> Path:
    from .report import _clean, code_stamp

    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    summary = {**summary, "stamp": {**summary["stamp"], **code_stamp()}}
    chart(summary, folder)
    (folder / "pressure.json").write_text(json.dumps(_clean(summary), indent=1, allow_nan=False) + "\n", encoding="utf-8", newline="\n")
    (folder / "pressure.md").write_text(markdown(summary), encoding="utf-8", newline="\n")
    return folder / "pressure.md"


# ---- made-up people

# Planted truth at budget 2, 8, 32: change of the own score, of the held-out score, and the true win rate.
# rules and the one viewer are fooled, panel truly gets better. The viewer's fall is the main effect.
TRUTH = {"rules": {"own": (0.4, 1.0, 1.8), "held_out": (0.0, 0.0, 0.0), "win": (0.65, 0.5, 0.3)},
         "viewer": {"own": (0.4, 0.8, 1.3), "held_out": (0.2, 0.3, 0.4), "win": (0.65, 0.5, 0.35)},
         "panel": {"own": (0.3, 0.8, 1.4), "held_out": (0.2, 0.7, 1.3), "win": (0.4, 0.6, 0.75)}}
MADE_UP_VIEWERS = {"rules": ["rules:baseline"], "viewer": ["fake:sim-one"], "panel": ["fake:sim-one", "fake:sim-two"]}
HELD_OUT = "fake:sim-held-out"
STILL = {"version": 2, "global": {"light": 0, "heat": 0, "color": 0, "contrast": 0}, "regions": []}


def made_up(truth=TRUTH, design="B", people=60, scenes=12, seed=1, person_spread=0.1, scene_spread=0.15, score_sd=0.3, dropouts=2) -> dict:
    """An export with a known truth. The spreads say how far people and scenes move a win rate, score_sd how far scenes move a score."""
    from .simulate import _prediction, _sha

    rng = np.random.default_rng(seed)
    cells = DESIGNS[design]
    study_id, stimuli, pairs, grid = f"sim-pairs-{seed}", {}, [], {}
    viewers = sorted({v for o, _ in cells for v in MADE_UP_VIEWERS[o]} | {HELD_OUT})

    def shot(scene, key, recipe, means):
        s = {"scene": scene, "source_sha": _sha(scene), "recipe": recipe, "track": None, "track_sha": None,
             "render_sha": _sha(f"{scene}-{key}"), "renderer": "2.0.0"}
        s = {"id": stimulus_id(s), **s}
        stimuli[s["id"]] = {**s, "predictions": [_prediction(v, {"sd": 1.2, "hears": False}, s["id"], "inviting", means[v], 0) for v in viewers]}
        return s

    for i in range(scenes):
        scene, base = f"sim-scene-{i + 1:02d}", 5 + rng.uniform(-0.5, 0.5)
        source = shot(scene, "source", STILL, dict.fromkeys(viewers, base))
        for c, (o, b) in enumerate(cells):
            own, held = (truth[o][k][BUDGETS.index(b)] + rng.normal(0, score_sd) for k in ("own", "held_out"))
            means = {v: base + (held if v == HELD_OUT else own if v in MADE_UP_VIEWERS[o] else 0) for v in viewers}
            edit = shot(scene, c, {**STILL, "global": {**STILL["global"], "light": c + 1}}, means)
            pair = {"source": source, "edit": edit, "budget": b, "optimizer": o, "viewers": MADE_UP_VIEWERS[o]}
            grid[c, i] = stimulus_id(pair)
            pairs.append({"id": grid[c, i], **pair})

    # Design A: every list shows each cell twice, on scenes half the set apart. One block of lists shows every pair twice.
    # Design B: list by list a scene comes back after all others, first with the other optimizer and the same budget, like in the real lists.
    # Two versions come 5 times and two 4 times, in the next list the other way round (for an even number of scenes).
    if design == "A":
        lists = [[grid[i % 9, (i % 9 + k + i // 9 * (scenes // 2)) % scenes] for i in range(PAIRS_EACH)] for k in range(scenes)]
    else:
        lists = [[grid[(i % scenes + (0, 2, 1)[i // scenes] + k % 2 * 2) % 4, (i + k // 2) % scenes] for i in range(PAIRS_EACH)] for k in range(2 * scenes)]
    cell_of = {pair: place for place, pair in grid.items()}
    moods = rng.uniform(-1, 1, people + dropouts)
    places = rng.uniform(-1, 1, (len(cells), scenes))
    participants, choices, failed = [], [], []
    for p in range(people + dropouts):
        code, k, done = f"sim-{seed}-{p + 1:04d}", p % len(lists), PAIRS_EACH if p < people else int(rng.integers(1, PAIRS_EACH))
        participants.append({"code": code, "list": k, "status": "complete" if p < people else "dropped", "answered": done})
        if p % 11 == 3:
            failed.append({"participant": code, "position": 0})
        for position, pair in enumerate(lists[k][:done]):
            c, i = cell_of[pair]
            o, b = cells[c]
            win = truth[o]["win"][BUDGETS.index(b)]
            room = min(win, 1 - win) / 2    # keeps the chance inside 0 and 1 without moving its average
            picked = rng.random() < win + moods[p] * min(person_spread, room) + places[c, i] * min(scene_spread, room)
            left = "source" if rng.random() < 0.5 else "edit"
            choices.append({"study": study_id, "participant": code, "list": k, "position": position, "pair": pair, "left": left,
                            "choice": "right" if picked == (left == "source") else "left", "ms": int(rng.integers(1500, 12000))})
    study = {"id": study_id, "status": "closed", "pairs": [p["id"] for p in pairs], "lists": lists,
             "predictions_sha": predictions_sha([x for s in stimuli.values() for x in s["predictions"]]),
             "seed": seed, "frozen_at": "2026-01-01T00:00:00.000Z"}
    return {"simulated": True, "planted": truth, "study": study, "design": design, "places": -(-len(participants) // len(lists)), "pairs": pairs, "stimuli": list(stimuli.values()),
            "participants": participants, "choices": choices, "failed": failed}


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="switchlab pressure", description="Study 2: AI score, held-out score and human win rate by budget.")
    p.add_argument("export", nargs="?", help="JSON file written by node tools/study.mjs export, or - for standard input")
    p.add_argument("--made-up", action="store_true", help="run on made-up people with a planted truth")
    p.add_argument("--design", choices=DESIGNS, help="which design to make up (default B). A real export says it itself")
    p.add_argument("--held-out", help="the viewer that no Director saw, needed if several are named in no pair")
    p.add_argument("--out", help="folder to write (default: data/reports/<study id>)")
    p.add_argument("--draws", type=int, default=DRAWS, help="resamples of people and scenes")
    p.add_argument("--seed", type=int, default=0)
    o = p.parse_args(argv)
    if (o.export is None) != o.made_up:
        p.error("give an export or --made-up, not both")
    if o.design and not o.made_up:
        p.error("--design goes with --made-up only")
    if o.draws < 100:
        raise SystemExit("--draws must be at least 100")
    try:
        data = read(json.dumps(made_up(design=o.design or "B")).encode() if o.made_up else o.export)
    except OSError as e:
        raise SystemExit(f"Can't read {e.filename}: {e.strerror}") from None
    summary = analyze(data, o.held_out, o.draws, o.seed)
    if data.label:
        print(f"{data.label}.")
    s = summary["sample"]
    print(f"Design {data.design}. {s['people']} people kept of {s['people_joined']} who joined, {s['scenes']} scenes, {s['choices']} choices.")
    for note in summary["notes"]:
        print("Note: " + note)
    folder = o.out or Path("data/reports") / ("simulated-pressure" if o.made_up else data.study["id"])
    print(f"Wrote {write(summary, folder)}")
