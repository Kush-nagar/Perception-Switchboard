"""Writes the report folder with charts and a machine-readable summary. Task T06.

    python -m switchlab report <export.json> [--out data/reports/<study id>] [--media set.json]

report.md is for people, summary.json holds every number in it. Both carry the hash of the data and the commit of the code,
and neither names a participant. The same data and code give the same files.
"""
import json
import subprocess
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from .analyze import analyze, open_export, options, p_text, recognized_text, secondary, size, span, without_recognized  # noqa: E402
from .data import ROOT  # noqa: E402
from .models import find_media, half_size, models  # noqa: E402
from .power import noise_from  # noqa: E402

INK, SOFT, GRID, BLUE = "#191919", "#666666", "#e4e4e4", "#257de0"
STYLE = {"font.size": 10, "text.color": INK, "axes.labelcolor": SOFT, "xtick.color": SOFT, "ytick.color": INK, "axes.edgecolor": GRID,
         "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False, "axes.axisbelow": True, "savefig.dpi": 150}


def code_stamp() -> dict:
    def git(*args):
        run = subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True)
        return run.stdout.strip() if run.returncode == 0 else None
    try:
        commit = git("rev-parse", "HEAD")
        changed = git("status", "--porcelain", "--", "lab", "contracts", "public/core", "pyproject.toml", "uv.lock")
    except OSError:
        commit = changed = None
    return {"commit": commit, "uncommitted_changes": None if commit is None else bool(changed)}


def _clean(value):
    """JSON has no NaN. Six decimals are plenty."""
    if isinstance(value, dict):
        return {k: _clean(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_clean(v) for v in value]
    if isinstance(value, float):
        return round(value, 6) if value == value and abs(value) != float("inf") else None
    return value


def summarize(data, set_file, draws, seed, embedder=None) -> dict:
    questions = models(data, set_file, draws, seed, embedder)
    return _clean({
        "simulated": data.simulated, "stamp": {**data.stamp, **code_stamp(), "draws": draws, "seed": seed},
        "study": {k: data.study[k] for k in ("id", "status", "frozen_at", "predictions_sha", "questions")}, "notes": data.notes,
        "sample": data.sample, "exclusion_rules": data.rules, "effects": analyze(data, draws, seed),
        "secondary_with_failed_attention": secondary(data, draws, seed),
        "secondary_without_recognized": without_recognized(data, draws, seed),
        "noise": {q: {"values": noise_from(data, q), "n_people": m["ceiling"]["n_people"], "n_scenes": m["ceiling"]["n_scenes"], "n_ratings": m["ceiling"]["n_ratings"]} for q, m in questions.items()},
        "questions": questions})


# ---- charts

def _save(fig, folder, name, summary, title, note):
    """Title and sample size go into the picture, so they travel with it. So does the word simulated."""
    top, below = fig.get_figheight(), 0.3 if summary["simulated"] else 0
    fig.get_layout_engine().set(rect=(0, below / top, 1, 1 - (0.7 + below) / top))
    fig.text(0.01, 1 - 0.12 / top, title, ha="left", va="top", fontsize=12, fontweight="bold")
    fig.text(0.01, 1 - 0.38 / top, note, ha="left", va="top", color=SOFT)
    if summary["simulated"]:
        fig.text(0.99, 0.08 / top, summary.get("label") or "SIMULATED DATA, not real people", ha="right", va="bottom", fontweight="bold")
    fig.savefig(folder / name, metadata={"Software": None})
    plt.close(fig)


def _dots(ax, rows, zero=0.0):
    """rows: (label, value, interval)."""
    for y, (_, value, pair) in enumerate(rows):
        if pair:
            ax.plot(pair, [y, y], color=BLUE, lw=2, solid_capstyle="round")
        ax.plot(value, y, "o", color=BLUE, ms=8, mec="white", mew=1.5)
        ax.annotate(f"{value:.2f}", (value, y), xytext=(0, 8), textcoords="offset points", ha="center", fontsize=9)
    ax.set_yticks(range(len(rows)), [r[0] for r in rows])
    ax.set_ylim(len(rows) - 0.4, -0.7)
    ax.tick_params(length=0)
    ax.grid(axis="x", color=GRID, lw=0.8)
    if zero is not None:
        ax.axvline(zero, color=SOFT, lw=1)


def charts(summary, folder) -> list[tuple[str, str]]:
    made = []
    with plt.rc_context(STYLE):
        rows = summary["effects"]
        fig, ax = plt.subplots(figsize=(8, 1.8 + 0.45 * len(rows)), layout="constrained")
        _dots(ax, [(f"{r['question']}: {r['effect']}" + (" (primary)" if r["primary"] else ""), r["estimate"], r["interval"]) for r in rows])
        ax.set_xlabel("Change in rating, points on the 1 to 10 scale, with 95% interval")
        _save(fig, folder, "effects.png", summary, "How far light and sound moved the ratings", "; ".join(dict.fromkeys(f"{r['question']}: {size(r)}" for r in rows)))
        made.append(("effects.png", "Effects of light and sound"))
        for question, m in summary["questions"].items():
            n = size(m["ceiling"])
            viewers = {k: v for k, v in m["scores"].items() if v["kind"] == "viewer"}
            if viewers:
                _shift_chart(viewers, summary, folder, question, n)
                made.append((f"shift-{question}.png", f"Predicted against actual change, {question}"))
            half = m["ceiling"]["error_on_half"]
            fig, axes = plt.subplots(1, 3, figsize=(10, 2.0 + 0.42 * len(half)), sharey=True, layout="constrained")
            for ax, (kind, text) in zip(axes, (("level", "Level, per stimulus"), ("light", "Light shift, per scene"), ("sound", "Sound shift, per scene"))):
                _dots(ax, [(name, e[kind], None) for name, e in half.items() if e[kind] is not None], None)
                ax.set_xlim(0, 1.12 * max([e[kind] for e in half.values() if e[kind] is not None], default=1))
                ax.set_title(text, fontsize=10, loc="left")
                if half["half of the people"][kind] is not None:
                    ax.axvline(half["half of the people"][kind], color=SOFT, lw=1, ls=(0, (4, 3)))
            axes[1].set_xlabel("Average error in points against a random half of the people. Dashed: the other half of the people")
            _save(fig, folder, f"error-{question}.png", summary, f"Who predicts the ratings of {question} best", f"Lower is better. {half_size(m['ceiling'])[0].upper()}{half_size(m['ceiling'])[1:]}")
            made.append((f"error-{question}.png", f"Error next to baselines and ceiling, {question}"))
            spread = [(k, v["spread"]["ratio"], v["spread"]["interval"]) for k, v in viewers.items() if v["spread"] and v["spread"]["ratio"] is not None]
            if spread:
                fig, ax = plt.subplots(figsize=(8, 2.0 + 0.45 * len(spread)), layout="constrained")
                _dots(ax, spread, 1)
                ax.set_xlim(0, 1.1 * max(1, *(x for _, value, pair in spread for x in (value, *(pair or ())))))
                ax.set_xlabel("Predicted spread divided by the human one. Below 1: people agree less than the AI thinks")
                _save(fig, folder, f"spread-{question}.png", summary, f"Do viewers know how much people disagree? ({question})", n)
                made.append((f"spread-{question}.png", f"Spread, {question}"))
    return made


def _shift_chart(viewers, summary, folder, question, n):
    fig, axes = plt.subplots(2, len(viewers), figsize=(max(6.5, 3.2 * len(viewers)), 7.4), squeeze=False, sharex=True, sharey=True, layout="constrained")
    points = [p[k] for v in viewers.values() for s in v["shift"].values() for p in s["by_scene"] for k in ("predicted", "actual")]
    low, high = min([*points, 0]) - 0.4, max([*points, 0]) + 0.4
    for column, (name, v) in enumerate(viewers.items()):
        for row, effect in enumerate(("light", "sound")):
            ax, s = axes[row, column], v["shift"][effect]
            ax.plot([low, high], [low, high], color=SOFT, lw=1, ls=(0, (4, 3)))
            ax.axhline(0, color=GRID, lw=1)
            ax.axvline(0, color=GRID, lw=1)
            ax.plot([p["actual"] for p in s["by_scene"]], [p["predicted"] for p in s["by_scene"]], "o", color=BLUE, ms=8, mec="white", mew=1.5, alpha=0.9)
            ax.set(xlim=(low, high), ylim=(low, high), aspect="equal")
            deaf = "\n(gets no sound)" if effect == "sound" and not v["hears"] else ""
            ax.set_title(f"{name}\n{effect}{deaf}", fontsize=9, loc="left")
            ax.tick_params(length=0)
    for ax in axes[1]:
        ax.set_xlabel("Actual change, points")
    for ax in axes[:, 0]:
        ax.set_ylabel("Predicted change, points")
    _save(fig, folder, f"shift-{question}.png", summary, f"Predicted against actual change: {question}", f"One dot per scene, dashed line: exactly right. {n}")


# ---- text

def _table(head, rows) -> list[str]:
    return ["| " + " | ".join(head) + " |", "|" + "---|" * len(head), *("| " + " | ".join(map(str, r)) + " |" for r in rows), ""]


def _f(x, sign="") -> str:
    return "unknown" if x is None else f"{x:{sign}.2f}"


def _effects(rows, label) -> list[str]:
    return _table(["Question", "Effect", "Points", "95% interval", "p people", "p scenes", "p both together", "Result", "Sample"],
                  [[r["question"], f"{r['effect']}{label(r)}: {r['meaning']}", _f(r["estimate"], "+"), span(r["interval"]), p_text(r["p_people"]),
                    p_text(r["p_scenes"]), p_text(r["p_together"]), r["verdict"], size(r)] for r in rows])


def _failure(f, question) -> list[str]:
    def plain(text):
        return " ".join(text.split()).replace("|", "/").replace("<", "(").replace(">", ")").replace("`", "'")
    out = [f"### The largest miss of {f['viewer']}: {f['effect']} in {f['scene']}", "",
           f"It predicted {_f(f['predicted'], '+')}, people moved {_f(f['actual'], '+')} on {question} ({f['n_people']} people, {f['n_ratings']} ratings of this scene). "
           f"This is the worst of its {f['picked_from']} misses, so part of it is chance. All it said about this scene:", ""]
    return out + _table(["Version", "Track", "Repeat", "Predicted mean", "Predicted spread", "Reason", "Human ratings"],
                        [[f"{s['light']}, {s['sound']}", s["track"] or "silent", a["repeat"], _f(a["mean"]), _f(a["sd"]), plain(a["reason"]), s["n_ratings"]]
                         for s in f["stimuli"] for a in s["answers"]])


def markdown(summary, made) -> str:
    s, stamp = summary["sample"], summary["stamp"]
    out = [f"# Study {summary['study']['id']}: light and sound", ""]
    if summary["simulated"]:
        out += ["> **SIMULATED DATA.** The people and the viewers' answers below are made up. This only shows that the analysis works.", ""]
    commit = stamp["commit"] or "unknown"
    dirty = " **with uncommitted changes**" if stamp["uncommitted_changes"] else ""
    out += [f"Data SHA-256 `{stamp['data_sha256']}`. Code commit `{commit}`{dirty}. Exclusion rules `{stamp['exclusions_sha256'][:12]}`.", ""]
    out += [f"- {note}" for note in summary["notes"]] + ([""] if summary["notes"] else [])
    out += ["## Who counts", "", f"{s['people']} people of {s['people_joined']} who joined, {s['scenes']} scenes, {s['trials']} trials.", ""]
    out += _table(["Left out", "Number"], [[f"People: {k}", v] for k, v in s["people_excluded"].items()] + [[f"Trials: {k}", v] for k, v in s["trials_excluded"].items()])
    out += [f"Attention check: {s['attention_missing']} of the {s['people']} people have no result because of a technical error. That is not a fail, so they count.", ""]
    out += ["## Effects of light and sound", "",
            "\"Found\" needs p below 0.05 across people, across scenes, and in the test that adds up both. The primary test is the sound effect on inviting. "
            "The others are not corrected for their number, so read them as hints. Intervals resample people and scenes. They are wider than the tests need, so one can "
            "touch zero although the effect counts as found.", ""]
    out += _effects(summary["effects"], lambda r: " (primary)" if r["primary"] else "")
    if r := summary["secondary_with_failed_attention"]:
        failed = s["people_excluded"]["failed the attention check"]
        out += ["### Secondary: the primary test with failed attention checks included", "",
                "This is not the main result. It repeats the primary test with the people left in who failed the attention check but keep every other rule. "
                + (f"{failed} failed." if failed else "Nobody failed, so it is the same."), ""]
        out += _effects([r], lambda _: " (secondary)")
    known = s["recognized"]
    out += ["### Secondary: the same effects without recognized scenes", "",
            "This is not the main result. After all ratings, people were asked about each scene whether they recognized the place from a film, show or game. "
            "This leaves out the trials they answered with yes. \"Not sure\" and missing answers stay in. "
            "A person or scene that then lacks a version an effect compares is not in the p-value for it, so the sample can shrink a little. "
            "Everything else in this report uses all scenes. "
            + ("Nobody answered the question, so this says nothing about recognition. " if known["missing"] == s["trials"] else "" if known["yes"] else "No scene was recognized, so it is the same. ")
            + ("" if summary["secondary_without_recognized"] else "Nothing is left to test. "), "", recognized_text(s), ""]
    if summary["secondary_without_recognized"]:
        out += _effects(summary["secondary_without_recognized"], lambda _: " (secondary)")
    for question, m in summary["questions"].items():
        c, n = m["ceiling"], size(m["ceiling"])
        out += [f"## AI viewers: {question}", "", "Shift: how far the mean rating moves inside a scene. The error is the average miss per scene.", ""]
        out += _table(["Who", "Change", "Predicted", "People", "Predicted minus people", "Error per scene", "Sample"],
                      [[k, e + (" (gets no sound)" if e == "sound" and not v.get("hears", True) else ""), _f(x["predicted"], "+"), _f(x["actual"], "+"), f"{_f(x['bias'], '+')} ({span(x['bias_interval'])})",
                        f"{_f(x['error'])} ({span(x['error_interval'], '')})", size(x)] for k, v in m["scores"].items() for e, x in v["shift"].items()])
        out += ["Level: average miss per stimulus. Spread: predicted standard deviation divided by the human one, below 1 means the viewer thinks people agree more than they do.", ""]
        out += _table(["Who", "Level error", "Spread", "Place seen", "Sample"],
                      [[k, f"{_f(v['level']['error'])} ({span(v['level']['error_interval'], '')})", f"{_f(v['spread']['ratio'])} ({span(v['spread']['interval'], '')})" if v["spread"] else "not given",
                        f"{v['place_visible']:.0%} of answers" if v["kind"] == "viewer" else "", f"{v['level']['n_stimuli']} stimuli, {n}"] for k, v in m["scores"].items()])
        out += [f"- {k}: {why}" for k, why in m["skipped"].items()] + ([""] if m["skipped"] else [])
        out += [f"Human ceiling: the people are split at random into two halves, {c['splits']} times. Everyone below is compared with the same half. "
                "Half of the people is itself a noisy guess, so a very good viewer could land a little below its error.", ""]
        out += _table(["Error against half of the people", "Level", "Light shift", "Sound shift", "Sample"], [[k, *map(_f, e.values()), half_size(c)] for k, e in c["error_on_half"].items()])
        r = c["r_between_halves"]
        out += [f"Correlation between the halves: level {_f(r['level'])}, light shift {_f(r['light'])}, sound shift {_f(r['sound'])} ({half_size(c)}).", ""]
        out += [line for f in m["failures"] for line in _failure(f, question)]
        rows, low = m["pictures"], summary["exclusion_rules"]["claims"]["min_ratings_per_picture"]
        enough = [p for p in rows if "refused" not in p]
        out += [f"Single pictures: {len(enough)} of {len(rows)} stimuli have the {low} ratings that a statement about one picture needs.",
                *([] if len(enough) == len(rows) else ["Nothing is claimed about the others."]), ""]
        if enough:
            out += _table(["Scene", "Version", "Mean", "95% interval", "Ratings"], [[p["scene"], f"{p['light']}, {p['sound']}", _f(p["mean"]), span(p["interval"], ""), p["n_ratings"]] for p in enough])
    out += ["## Charts", ""] + [line for file, text in made for line in (f"![{text}]({file})", "")]
    return "\n".join(out).rstrip() + "\n"


def write(summary, folder) -> Path:
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    made = charts(summary, folder)
    summary = {**summary, "charts": [{"file": f, "title": t} for f, t in made]}
    (folder / "summary.json").write_text(json.dumps(summary, indent=1, allow_nan=False) + "\n", encoding="utf-8", newline="\n")
    (folder / "report.md").write_text(markdown(summary, made), encoding="utf-8", newline="\n")
    return folder / "report.md"


def main(argv: list[str]) -> None:
    p = options("report", "Writes a report folder: report.md, summary.json and charts.")
    p.add_argument("--media", help="set.json that names the picture files")
    p.add_argument("--out", help="folder to write (default: data/reports/<study id>)")
    o = p.parse_args(argv)
    data = open_export(o)
    print("Wrote " + str(write(summarize(data, find_media(data, o.export, o.media), o.draws, o.seed), o.out or Path("data/reports") / data.study["id"])))
