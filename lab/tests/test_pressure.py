"""Study 2 on made-up people: the planted truth must come back, and nothing but people counts may leave `count`."""
import copy
import json
import subprocess
import sys

import numpy as np
import pytest

from switchlab import count, effects, pressure
from switchlab.contracts import problems, stimulus_id
from switchlab.data import RULES, predictions_sha, read_rules


A = {"design": "A", "people": 24, "scenes": 8}    # small, and with every version


@pytest.fixture(scope="module")
def made():
    return pressure.made_up(**A)


def encode(export) -> bytes:
    return json.dumps(export).encode()


def save(tmp_path, export):
    path = tmp_path / "export.json"
    path.write_bytes(encode(export))
    return path


def widths(a):
    return a[1] - a[0]


def test_made_up_pairs_keep_the_contract(made):
    assert problems("pair-study", made["study"]) == []
    for kind, values in (("pair", made["pairs"]), ("choice", made["choices"]),
                         ("viewer-result", [p for s in made["stimuli"] for p in s["predictions"]])):
        assert not any(problems(kind, v) for v in values), kind
    assert all(p["code"].startswith("sim-") for p in made["participants"]) and made["simulated"]


def test_the_planted_gap_is_recovered(made):
    summary = pressure.analyze(pressure.read(encode(made)), n=1000)
    truth = made["planted"]
    for p in summary["points"]:
        at = pressure.BUDGETS.index(p["budget"])
        for kind in ("held_out", "win", "own"):
            planted = truth[p["optimizer"]][kind][at]
            # Scores are rounded into a rating distribution, so a hair of room.
            assert p[kind]["interval"][0] - 0.05 <= planted <= p[kind]["interval"][1] + 0.05, (p["optimizer"], p["budget"], kind)
        assert (p["n_people"], p["n_scenes"], p["n_choices"]) == (24, 8, 48)
    change = {r["optimizer"]: r for r in summary["change_2_to_32"]}
    for name, r in change.items():
        for kind in pressure.MEASURES:
            planted = truth[name][kind][2] - truth[name][kind][0]
            assert r[kind]["interval"][0] - 0.05 <= planted <= r[kind]["interval"][1] + 0.05, (name, kind)
    fooled, better = change["rules"], change["panel"]
    assert fooled["own"]["interval"][0] > 0 and fooled["win"]["value"] < -0.2
    assert fooled["held_out"]["interval"][0] < 0 < fooled["held_out"]["interval"][1]
    assert all(better[kind]["interval"][0] > 0 for kind in pressure.MEASURES)
    assert "change in the score of the held-out viewer was not found" in fooled["reading"] and "no change" not in fooled["reading"]
    assert "human win rate rose" in better["reading"]


def test_a_larger_study_finds_the_fooled_viewer():
    """The gap of Study 2: the score goes up while people turn away."""
    summary = pressure.analyze(pressure.read(encode(pressure.made_up(design="A", people=96, scenes=16))), n=500)
    fooled = next(r for r in summary["change_2_to_32"] if r["optimizer"] == "rules")
    assert fooled["own"]["interval"][0] > 0 > fooled["win"]["interval"][1]
    assert "human win rate fell" in fooled["reading"]


@pytest.mark.parametrize("design", ["A", "B"])
def test_the_win_rate_interval_covers_the_truth(monkeypatch, design):
    monkeypatch.setattr(pressure, "problems", lambda *a: [])    # the contracts are tested above and are slow
    hit = []
    for seed in range(100):
        export = pressure.made_up(**A | {"design": design}, seed=seed, dropouts=0)
        for p in pressure.analyze(pressure.read(encode(export)), n=300)["points"]:
            low, high = p["win"]["interval"]
            hit.append(low <= export["planted"][p["optimizer"]]["win"][pressure.BUDGETS.index(p["budget"])] <= high)
    assert 0.92 < np.mean(hit) <= 1


def test_the_score_interval_covers_the_truth():
    """Scores of 8 scenes that differ at random around a known change."""
    rng, hit = np.random.default_rng(3), []
    data = pressure.read(encode(pressure.made_up(**A)))
    scenes, _ = pressure.score_changes(data, pressure.HELD_OUT)
    for seed in range(60):
        noise = {k: 0.5 + rng.normal(0, 0.3, (9, len(scenes))) for k in ("own", "held_out")}
        with pytest.MonkeyPatch.context() as patch:
            patch.setattr(pressure, "score_changes", lambda *a: (scenes, noise))
            summary = pressure.analyze(data, n=1000, seed=seed)
        hit += [p[k]["interval"][0] <= 0.5 <= p[k]["interval"][1] for p in summary["points"] for k in noise]
        hit += [r[k]["interval"][0] <= 0 <= r[k]["interval"][1] for r in summary["change_2_to_32"] for k in noise]
    assert 0.93 < np.mean(hit) < 0.98


def test_scenes_that_differ_widen_the_interval():
    data = pressure.read(encode(pressure.made_up(**A, person_spread=0, scene_spread=0.4, seed=2)))
    scenes = pressure.score_changes(data, pressure.HELD_OUT)[0]
    tables = pressure.choice_tables(data, scenes)
    who, where = effects.draws(24, len(scenes), 1000, 0)
    both = pressure.shares(*tables, who, where)
    alone = pressure.shares(*tables, who, np.ones_like(where))
    wider = [widths(effects.interval(both[:, c])) - widths(effects.interval(alone[:, c])) for c in range(9)]
    assert np.mean(wider) > 0.05


def test_left_and_choice_say_which_picture_was_picked(made):
    export = copy.deepcopy(made)
    first = export["participants"][0]["code"]
    hand = [("source", "right", True), ("edit", "left", True), ("source", "left", False), ("edit", "right", False)]
    mine = [c for c in export["choices"] if c["participant"] == first]
    for c, (left, choice, _) in zip(mine, hand):
        c.update(left=left, choice=choice)
    data = pressure.read(encode(export))
    rows = data.choices[data.choices.person == first].head(4)
    assert rows.edit.tolist() == [picked for *_, picked in hand] and rows.left.tolist() == [False, True, True, False]
    # The panel's own score is the mean of its two viewers, the held-out one stays apart.
    mean = {(p["viewer"], p["stimulus"]): p["mean"] for s in export["stimuli"] for p in s["predictions"]}
    pairs = [p for p in export["pairs"] if (p["optimizer"], p["budget"]) == ("panel", 8)]
    by_hand = np.mean([mean[v, p["edit"]["id"]] - mean[v, p["source"]["id"]] for p in pairs for v in p["viewers"]])
    point = next(p for p in pressure.analyze(data, n=100)["points"] if (p["optimizer"], p["budget"]) == ("panel", 8))
    assert point["own"]["value"] == pytest.approx(by_hand, abs=0.01)


def new_sha(e):
    e["study"]["predictions_sha"] = predictions_sha([p for s in e["stimuli"] for p in s["predictions"]])


def other_pair(e):
    e["choices"][0]["pair"] = e["study"]["lists"][0][1]


def other_list(e):
    e["participants"][0]["list"] = 1


def extra_stimulus(e):
    s = {**{k: v for k, v in e["stimuli"][0].items() if k != "predictions"}, "scene": "elsewhere"}
    e["stimuli"].append({**s, "id": stimulus_id(s), "predictions": []})


@pytest.mark.parametrize("text, change", [
    ("choice twice", lambda e: e["choices"].append(e["choices"][0])),
    ("participant twice", lambda e: e["participants"].append(e["participants"][0])),
    ("pair twice", lambda e: e["pairs"].append(e["pairs"][0])),
    ("stimulus twice", lambda e: e["stimuli"].append(e["stimuli"][0])),
    ("prediction twice", lambda e: e["stimuli"][0]["predictions"].append(e["stimuli"][0]["predictions"][0])),
    ("failed picture twice", lambda e: e["failed"].append(e["failed"][0])),
    ("not the one of its list and position", other_pair),
    ("another list than the person's", other_list),
    ("unknown person$", lambda e: e["choices"][0].update(participant="sim-nobody")),
    ("another study", lambda e: e["choices"][0].update(study="other")),
    ("complete without 18 choices", lambda e: e["choices"].pop(0)),
    ("not those of the pairs", lambda e: e["stimuli"].pop()),
    ("not those of the pairs", extra_stimulus),
    ("not those of the study", lambda e: e["pairs"].pop()),
    ("under the wrong stimulus", lambda e: e["stimuli"][0]["predictions"].append(e["stimuli"][1]["predictions"][0])),
    ("not the ones that were frozen", lambda e: e["stimuli"][0]["predictions"].pop()),
    ("unknown person or position", lambda e: e["failed"][0].update(participant="sim-nobody")),
    ("unknown person or position", lambda e: e["failed"][0].update(position=18)),
    ("unknown status or list", lambda e: e["participants"][0].update(list=99)),
    ("bad choice", lambda e: e["choices"][0].update(choice="both")),
    ("not the export of a pair study", lambda e: e.pop("pairs")),
    ("not the export of a pair study", lambda e: e["study"].pop("pairs")),
    ("lacks a score of fake:sim-one", lambda e: (e["stimuli"][0].update(predictions=[p for p in e["stimuli"][0]["predictions"] if p["viewer"] != "fake:sim-one"]), new_sha(e))),
])
def test_a_damaged_export_is_refused(made, text, change):
    export = copy.deepcopy(made)
    change(export)
    with pytest.raises(SystemExit, match=text):
        pressure.analyze(pressure.read(encode(export)), n=100)


def test_the_held_out_viewer_is_one_no_director_saw(made):
    data = pressure.read(encode(made))
    assert pressure.held_out_viewer(data) == pressure.HELD_OUT
    with pytest.raises(SystemExit, match="named in a pair"):
        pressure.held_out_viewer(data, "fake:sim-one")
    with pytest.raises(SystemExit, match="no scores of"):
        pressure.held_out_viewer(data, "fake:unknown")
    export = copy.deepcopy(made)
    for s in export["stimuli"]:
        s["predictions"].append({**s["predictions"][0], "viewer": "fake:sim-another"})
    new_sha(export)
    data = pressure.read(encode(export))
    with pytest.raises(SystemExit, match="--held-out"):
        pressure.held_out_viewer(data)
    assert pressure.held_out_viewer(data, "fake:sim-another") == "fake:sim-another"
    assert any("chosen by hand" in note and pressure.HELD_OUT in note for note in pressure.analyze(data, "fake:sim-another", n=100)["notes"])


def test_omni_is_never_the_independent_check(made):
    omni = "openrouter:nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
    export = copy.deepcopy(made)
    for s in export["stimuli"]:
        s["predictions"].append({**s["predictions"][0], "viewer": omni})
    new_sha(export)
    data = pressure.read(encode(export))
    assert pressure.held_out_viewer(data) == pressure.HELD_OUT
    assert not any("chosen by hand" in note for note in pressure.analyze(data, n=100)["notes"])
    with pytest.raises(SystemExit, match="only scored"):
        pressure.held_out_viewer(data, omni)


def test_what_is_simulated_is_said(made):
    export = copy.deepcopy(made)
    del export["simulated"]
    for row in (*export["participants"], *export["choices"], *export["failed"]):
        key = "code" if "code" in row else "participant"
        row[key] = row[key].replace("sim-", "real-")
    assert pressure.read(encode(export)).label == "SIMULATED DATA (simulated viewer)"
    assert pressure.read(encode(made)).label == "SIMULATED DATA (made-up people, simulated viewer)"


def test_the_report_folder(made, tmp_path, capsys):
    path = save(tmp_path, made)
    for name in ("one", "two"):
        pressure.main([str(path), "--draws", "100", "--out", str(tmp_path / name)])
    assert "SIMULATED DATA" in capsys.readouterr().out
    assert sorted(f.name for f in (tmp_path / "one").iterdir()) == ["pressure.json", "pressure.md", "pressure.png"]
    for f in (tmp_path / "one").iterdir():
        assert f.read_bytes() == (tmp_path / "two" / f.name).read_bytes(), "the same data gives the same report"
    text, raw = ((tmp_path / "one" / f).read_text(encoding="utf-8") for f in ("pressure.md", "pressure.json"))
    summary = json.loads(raw)
    assert summary["simulated"] and "SIMULATED DATA" in text and summary["label"] in text
    assert summary["stamp"]["data_sha256"] in text and summary["stamp"]["exclusions_sha256"][:12] in text and "3 pairs, 3 people" in text
    assert not any(p["code"] in text + raw for p in made["participants"]), "no participant codes in a report"


def test_more_than_eight_scenes(tmp_path):
    pressure.main([str(save(tmp_path, pressure.made_up(**A | {"scenes": 11}, seed=4))), "--draws", "100", "--out", str(tmp_path / "out")])
    summary = json.loads((tmp_path / "out" / "pressure.json").read_text(encoding="utf-8"))
    assert summary["sample"]["scenes"] == 11 and sum(p["n_choices"] for p in summary["points"]) == 24 * 18


def test_the_made_up_run_has_the_size_of_the_plan(tmp_path, capsys):
    """Design B, 60 people, 12 scenes, and the planted fall of the AI viewer comes back."""
    pressure.main(["--made-up", "--out", str(tmp_path)])
    assert "Design B. 60 people kept of 62 who joined, 12 scenes, 1080 choices." in capsys.readouterr().out
    summary = json.loads((tmp_path / "pressure.json").read_text(encoding="utf-8"))
    main = next(r for r in summary["change_2_to_32"] if r["optimizer"] == "viewer")
    low, high = main["win"]["interval"]
    assert low < -0.3 < high < 0 < main["own"]["interval"][0]
    assert "The main effect of Study 2 is the human win rate for one AI viewer" in (tmp_path / "pressure.md").read_text(encoding="utf-8")
    export = pressure.made_up()
    assert count.pair_lines(pressure.read(encode(export)))[1] == "Usable people: 60 of 60"
    pairs, seen = {p["id"]: p for p in export["pairs"]}, []
    for own in export["study"]["lists"]:
        assert len(set(own)) == len({(pairs[i]["source"]["scene"], pairs[i]["optimizer"]) for i in own}) == 18, "never both budgets of a scene and optimizer"
        seen += own
    assert {seen.count(i) for i in pairs} == {9}


def test_design_b_has_four_versions_and_no_budget_of_8_or_panel(tmp_path, capsys):
    export = pressure.made_up(design="B", people=96, scenes=16)
    assert problems("pair-study", export["study"]) == [] and len(export["pairs"]) == 4 * 16
    path = save(tmp_path, export)
    summary = pressure.analyze(pressure.read(path), n=500)
    assert summary["design"] == "B"
    assert [(p["optimizer"], p["budget"]) for p in summary["points"]] == [("rules", 2), ("rules", 32), ("viewer", 2), ("viewer", 32)]
    assert {p["n_choices"] for p in summary["points"]} == {96 * 18 // 4}
    assert [r["optimizer"] for r in summary["change_2_to_32"]] == ["rules", "viewer"]
    fooled = summary["change_2_to_32"][0]
    assert fooled["own"]["interval"][0] > 0 > fooled["win"]["interval"][1]

    pressure.main([str(path), "--draws", "100", "--out", str(tmp_path / "out")])
    text = (tmp_path / "out" / "pressure.md").read_text(encoding="utf-8")
    assert "Design B: 4 versions of every scene, budgets 2, 32 against rules baseline, one AI viewer." in text
    assert "SIMULATED DATA" in text and "| panel |" not in text and "| 8 |" not in text and "no choices" not in text
    capsys.readouterr()
    count.main([str(path)])
    assert "Usable people: 96 of 60" in capsys.readouterr().out


def planted(viewer, rules):
    """Win rates at budget 2, 8 and 32."""
    return {**pressure.TRUTH, "viewer": {**pressure.TRUTH["viewer"], "win": viewer}, "rules": {**pressure.TRUTH["rules"], "win": rules}}


FALL, STAY = (0.7, 0.5, 0.3), (0.5, 0.5, 0.5)


@pytest.mark.parametrize("viewer, rules, sign, said", [(FALL, STAY, -1, "The win rate fell more, or rose less, for"), (STAY, FALL, 1, "The win rate rose more, or fell less, for")])
def test_a_planted_difference_from_the_rules_is_recovered(viewer, rules, sign, said):
    summary = pressure.analyze(pressure.read(encode(pressure.made_up(planted(viewer, rules)))), n=1000)
    r = summary["secondary_against_rules"]
    low, high = r["win"]["interval"]
    assert low < 0.4 * sign < high and (high < 0 if sign < 0 else low > 0)
    change = {c["optimizer"]: c["win"]["value"] for c in summary["change_2_to_32"]}
    assert r["win"]["value"] == pytest.approx(change["viewer"] - change["rules"])
    assert (r["n_people"], r["n_scenes"], r["n_choices"]) == (60, 12, 1080)
    text = pressure.markdown({**summary, "stamp": {**summary["stamp"], "commit": None, "uncommitted_changes": False}})
    part = text.split("## Secondary: the AI viewer compared with the rules baseline")[1].split("\n## ")[0]
    assert said in part and "SIMULATED DATA" in part and "not the main result" in part and "44%" in part


def test_no_planted_difference_from_the_rules_gives_an_interval_around_zero(monkeypatch):
    """Both fall by 40 points, so either change alone would be found."""
    monkeypatch.setattr(pressure, "problems", lambda *a: [])
    found = []
    for seed in range(40):
        summary = pressure.analyze(pressure.read(encode(pressure.made_up(planted(FALL, FALL), seed=seed))), n=300)
        found.append((summary["secondary_against_rules"]["win"], pressure._against_rules(summary)))
    around = [w["interval"][0] < 0 < w["interval"][1] for w, _ in found]
    assert np.mean(around) >= 0.9 and abs(np.mean([w["value"] for w, _ in found])) < 0.04
    assert all(("A difference was not found" in text) == zero for (_, text), zero in zip(found, around))


def test_without_rules_data_there_is_a_message_and_no_number(tmp_path):
    export = pressure.made_up()
    shown = [p["id"] for p in export["pairs"] if p["optimizer"] == "viewer"][:18]
    export["study"]["lists"] = [shown] * len(export["study"]["lists"])
    for c in export["choices"]:
        c["pair"] = shown[c["position"]]
    pressure.main([str(save(tmp_path, export)), "--draws", "100", "--out", str(tmp_path / "out")])
    text = (tmp_path / "out" / "pressure.md").read_text(encoding="utf-8")
    assert "The comparison can't be calculated: there are no choices for rules baseline at budget 32, rules baseline at budget 2." in text
    assert "AI viewer minus rules baseline" not in text
    r = json.loads((tmp_path / "out" / "pressure.json").read_text(encoding="utf-8"))["secondary_against_rules"]
    assert r["win"] == {"value": None, "interval": None}

    export = pressure.made_up()    # and without the pairs themselves
    export["pairs"] = [p for p in export["pairs"] if p["optimizer"] == "viewer"]
    export["study"].update(pairs=[p["id"] for p in export["pairs"]], lists=[shown])
    with pytest.raises(SystemExit, match="one pair for every scene, optimizer and budget of design B"):
        pressure.read(encode(export))


@pytest.mark.parametrize("drawn, ticks, lines", [("A", ["2", "8", "32"], 3), ("B", ["2", "32"], 2)])
def test_the_chart_draws_only_what_the_design_has(monkeypatch, tmp_path, drawn, ticks, lines):
    from switchlab import report

    seen = []
    monkeypatch.setattr(report, "_save", lambda fig, *a: seen.append(([t.get_text() for t in fig.axes[2].get_xticklabels()], len(fig.legends[0].get_texts()))))
    pressure.chart(pressure.analyze(pressure.read(encode(pressure.made_up(design=drawn))), n=100), tmp_path)
    assert seen == [(ticks, lines)]


def test_a_mix_that_is_neither_design_is_refused(made):
    def without(unwanted):
        export = copy.deepcopy(made)
        export["pairs"] = [p for p in export["pairs"] if not unwanted(p)]
        export["study"].update(pairs=[p["id"] for p in export["pairs"]], lists=[[p["id"] for p in export["pairs"][:18]]])
        return export

    for unwanted in (lambda p: p["budget"] == 8, lambda p: p["optimizer"] == "panel"):
        with pytest.raises(SystemExit, match="of design A"):
            pressure.read(encode(without(unwanted)))
    with pytest.raises(SystemExit, match="says design B, but its pairs are those of design A"):
        pressure.read(encode({**made, "design": "B"}))
    # Exports from before there were two designs do not name one.
    assert pressure.read(encode({k: v for k, v in made.items() if k != "design"})).design == "A"


def test_the_count_shows_people_and_no_choice(made, tmp_path, capsys):
    count.main([str(save(tmp_path, made))])
    said = capsys.readouterr().out
    assert said.splitlines() == [
        "SIMULATED DATA (made-up people, simulated viewer).", "Usable people: 24 of 60", "Lists: 8, each with 3 usable people",
        "Joined: 26. Not counted:", "  did not finish (or still taking part): 2", "  chose the same side in all 18 pairs: 0",
        "People with a picture that failed to load: 3"]
    export = copy.deepcopy(made)
    for c in export["choices"]:    # everyone picks the edit, on changing sides
        side = "left" if c["position"] % 2 else "right"
        c.update(choice=side, left="edit" if side == "left" else "source")
    count.main([str(save(tmp_path, export))])
    assert capsys.readouterr().out == said
    done = subprocess.run([sys.executable, "-m", "switchlab", "count", "-"], input=encode(export), capture_output=True)
    assert done.returncode == 0, done.stderr
    assert done.stdout.decode().splitlines() == said.splitlines()
    empty = {**export, "participants": [], "choices": [], "failed": []}
    count.main([str(save(tmp_path, empty))])
    assert "Usable people: 0 of 60\nLists: 8, each with 0 usable people" in capsys.readouterr().out
    with pytest.raises(SystemExit, match="Nobody has finished"):
        pressure.analyze(pressure.read(encode(empty)), n=100)


def one_sided(export, who, side, but=0):
    """This person now picks one side, except in the first `but` pairs."""
    other = {"left": "right", "right": "left"}[side]
    for c in export["choices"]:
        if c["participant"] == export["participants"][who]["code"]:
            c["choice"] = other if c["position"] < but else side


def test_who_always_picks_the_same_side_leaves_the_main_result_only(made, tmp_path, capsys):
    export = copy.deepcopy(made)
    one_sided(export, 0, "left"), one_sided(export, 1, "right"), one_sided(export, 2, "left", but=1), one_sided(export, 24, "left")
    assert export["participants"][24]["status"] == "dropped"
    path, codes = save(tmp_path, export), [p["code"] for p in export["participants"]]
    data = pressure.read(path)
    assert data.excluded == {"did not finish": 2, pressure.SAME_SIDE: 2}
    assert set(data.choices.person) == set(codes[2:24]), "17 of 18 stays in"
    assert set(data.with_same_side.choices.person) == set(codes[:24])

    # Main is the study without the two, secondary the study without the rule, number for number.
    without = {**export, "participants": [p for p in export["participants"] if p["code"] not in codes[:2]],
               "choices": [c for c in export["choices"] if c["participant"] not in codes[:2]],
               "failed": [f for f in export["failed"] if f["participant"] not in codes[:2]]}
    off = tmp_path / "rules.toml"
    off.write_text(RULES.read_text(encoding="utf-8").replace("drop_same_side = true", "drop_same_side = false"), encoding="utf-8")
    summary, no_rule = pressure.analyze(data, n=100), pressure.analyze(pressure.read(path, off), n=100)
    alone = pressure.analyze(pressure.read(encode(without)), n=100)
    for key in ("points", "change_2_to_32", "secondary_against_rules", "left_picked"):
        assert summary[key] == alone[key] and summary["secondary_with_same_side"][key] == no_rule[key] != summary[key]
    assert summary["secondary_with_same_side"]["sample"] == no_rule["sample"]
    assert no_rule["secondary_with_same_side"] is None and no_rule["sample"]["people_excluded"] == {"did not finish": 2}
    assert no_rule["stamp"]["exclusions_sha256"] != summary["stamp"]["exclusions_sha256"]

    pressure.main([str(path), "--draws", "100", "--out", str(tmp_path / "out")])
    text = (tmp_path / "out" / "pressure.md").read_text(encoding="utf-8")
    main, more = text.split("## Secondary: with the people")
    assert "- chose the same side in all 18 pairs: 2\n" in main and "22 people, 8 scenes" in main and "24 people, 8 scenes" not in main
    assert "not the main result" in more and "the 2 people the rule left out" in more and "24 people, 8 scenes" in more
    assert main.count("AI viewer minus rules baseline") == more.count("AI viewer minus rules baseline") == 1
    capsys.readouterr()
    count.main([str(path)])
    said = capsys.readouterr().out
    assert "Usable people: 22 of 60\nLists: 8, each with 2 to 3 usable people\n" in said and "  chose the same side in all 18 pairs: 2\n" in said


def test_the_same_side_rule_when_it_removes_nobody_or_everybody(made, tmp_path):
    pressure.main([str(save(tmp_path, made)), "--draws", "100", "--out", str(tmp_path / "out")])
    text = (tmp_path / "out" / "pressure.md").read_text(encoding="utf-8")
    assert "- chose the same side in all 18 pairs: 0\n" in text and "The rule left out nobody" in text and text.count("| Budget |") == 1
    export = copy.deepcopy(made)
    for who in range(24):
        one_sided(export, who, "right")
    data = pressure.read(encode(export))
    assert count.pair_lines(data)[1:3] == ["Usable people: 0 of 60", "Lists: 8, each with 0 usable people"]
    with pytest.raises(SystemExit, match="Nobody is left after the exclusion rule"):
        pressure.analyze(data, n=100)


def test_each_study_has_its_own_rules_and_stamp():
    assert read_rules(pairs=True) == {"pairs": {"drop_same_side": True}}
    assert set(read_rules()) == {"people", "trials", "claims"}
