"""The analysis on made-up people: it must find what was planted and stay quiet when nothing was."""
import copy
import json
import subprocess
import sys

import numpy as np
import pandas as pd
import pytest

from switchlab import analyze, count, data, effects, models, power, report, simulate
from switchlab.contracts import problems


@pytest.fixture(scope="module")
def made():
    return simulate.build(people=40, sound=1.5, light=2, bright_light=2, person_sd=0.5, scene_sd=0.3, seed=3)


@pytest.fixture(scope="module")
def export_file(made, tmp_path_factory):
    return simulate.write(tmp_path_factory.mktemp("sim"), *made)


@pytest.fixture(scope="module")
def loaded(export_file):
    return data.load(export_file)


def save(tmp_path, export):
    path = tmp_path / "export.json"
    path.write_text(json.dumps(export), encoding="utf-8")
    return path


def test_made_up_studies_keep_the_contract_and_the_balance(made, loaded):
    export = made[0]
    assert problems("study", export["study"]) == []
    t = loaded.trials
    assert loaded.simulated and len(t) == 480 and t.groupby("person").scene.nunique().eq(12).all()
    assert t.groupby(["person", "light", "sound"]).size().eq(3).all()
    assert t.groupby("stimulus").size().eq(10).all()
    assert loaded.sample["people_excluded"]["did not finish"] == 2


def test_planted_effects_are_recovered(loaded):
    rows = {(r["question"], r["effect"]): r for r in analyze.analyze(loaded, n=300)}
    for key, planted in {("inviting", "light"): 2, ("inviting", "sound"): 1.5, ("bright", "light"): 2}.items():
        r = rows[key]
        assert r["found"] and r["interval"][0] < planted < r["interval"][1] and abs(r["estimate"] - planted) < 0.6, key
        assert (r["n_people"], r["n_scenes"], r["n_ratings"]) == (40, 12, 480)
    assert not rows["bright", "sound"]["found"]
    assert [k for k, r in rows.items() if r["primary"]] == [("inviting", "sound")]


@pytest.mark.parametrize("people, person_sd, scene_sd", [(40, 0, 0), (40, 0.7, 0.5), (12, 0.7, 0.5), (24, 1.5, 1), (40, 3, 2)])
def test_without_an_effect_false_alarms_stay_near_five_percent(people, person_sd, scene_sd):
    r = power.chance(people, 12, 0, 1.7, person_sd, scene_sd, runs=3000)
    # 5% plus three standard errors of 3000 runs, plus half a point because the third test is an approximation.
    assert r["found"] < 0.05 + 3 * (0.05 * 0.95 / 3000) ** 0.5 + 0.005


def test_an_effect_of_one_scene_or_one_person_is_not_found():
    person, scene = np.repeat(np.arange(40), 12), np.tile(np.arange(12), 40)
    cell, rng = (scene + person) % 4, np.random.default_rng(1)
    calm = np.where(cell % 2 == 0, 0.5, -0.5)
    noise = rng.normal(0, 0.5, 480)
    d = effects.Design(person, scene, cell)
    one_scene = d.test(noise + calm * 12 * (scene == 0), "sound")
    assert one_scene["p_people"] < 0.05 < one_scene["p_scenes"] and not one_scene["found"]
    one_person = d.test(noise + calm * 40 * (person == 0), "sound")
    assert one_person["p_scenes"] < 0.05 < one_person["p_people"] and not one_person["found"]


def test_who_is_in_which_list_does_not_look_like_an_effect():
    # List 0 has twice the people and rates everything 3 points higher; one scene is much liked.
    lists = np.array([0] * 20 + [1] * 10 + [2] * 10 + [3] * 10)
    person, scene = np.repeat(np.arange(50), 12), np.tile(np.arange(12), 50)
    cell = (scene + lists[person]) % 4
    y = 3.0 * (lists[person] == 0) + 4.0 * (scene == 1) + np.where(cell < 2, 0.5, -0.5)
    d = effects.Design(person, scene, cell)
    for effect, planted in {"light": 1, "sound": 0, "both": 1, "interaction": 0}.items():
        assert d.test(y, effect)["estimate"] == pytest.approx(planted, abs=1e-9)
        for rows in (d.by_person, d.by_scene):
            assert np.allclose(rows[effect] @ y, planted)


def test_the_power_table_of_the_plan_comes_back():
    plan = [24, 50, 84, 41, 80, 97, 57, 93, 100]
    ours = [100 * r["both_hold"] for r in power.table(runs=1500)]
    assert np.abs(np.subtract(ours, plan)).max() < 7
    assert abs(100 * power.chance(40, 4, 0.8, **power.ASSUMED, runs=1500)["both_hold"] - 43) < 7


def test_noise_values_come_from_a_pilot(tmp_path, capsys):
    path = simulate.write(tmp_path, *simulate.build(people=60, noise=1.0, person_sd=1.5, scene_sd=0, dropouts=0, seed=5))
    found = power.noise_from(data.load(path))
    assert found["noise"] == pytest.approx(1.0, abs=0.15) and found["person_sd"] == pytest.approx(1.5, abs=0.4)
    small = simulate.write(tmp_path / "small", *simulate.build(people=5, seed=5))
    power.main(["--people", "12", "--effects", "0.8", "--runs", "20", "--pilot", str(small)])
    said = capsys.readouterr().out
    assert "SIMULATED pilot, 5 people" in said and "so few people" in said


def test_exclusions_are_counted_and_come_from_the_file(made, tmp_path):
    export = copy.deepcopy(made[0])
    codes = [p["code"] for p in export["participants"][:4]]
    for r in export["responses"]:
        if r["participant"] == codes[0]:
            r["answers"] = {"inviting": 5, "bright": 5}
        if r["participant"] == codes[1] and r["position"] < 3:
            r["audio_ok"] = False
        if r["participant"] == codes[2] and r["position"] == 0:
            r["ms"] = 200
    path = save(tmp_path, export)
    d = data.load(path)
    assert d.sample["people_excluded"] == {"did not finish": 2, "failed the attention check": 0, "gave one number to everything": 1, "too few usable trials": 1}
    assert d.sample["trials_excluded"] == {"sound did not play": 3, "too fast": 1, "too slow": 0}
    assert d.sample["people"] == 38 and len(d.trials) == 38 * 12 - 1
    assert all(np.isfinite(r["estimate"]) for r in analyze.analyze(d, n=100))
    rules = tmp_path / "rules.toml"
    rules.write_text(data.RULES.read_text(encoding="utf-8").replace("need_audio_ok = true", "need_audio_ok = false"), encoding="utf-8")
    other = data.load(path, rules)
    assert other.sample["people"] == 39 and other.stamp["exclusions_sha256"] != d.stamp["exclusions_sha256"]
    rules.write_text(data.RULES.read_text(encoding="utf-8").replace("min_ratings_per_picture = 20 ", "min_ratings_per_picture = 5 "), encoding="utf-8")
    with pytest.raises(SystemExit, match="can't go below 20"):
        data.load(path, rules)


def test_failed_checks_leave_the_main_result_and_missing_ones_stay(tmp_path, capsys, monkeypatch):
    export, files = simulate.build(people=40, dropouts=2, failed=5, missing=3, seed=4)
    outcome = {a["participant"]: a["outcome"] for a in export["attention"]}
    # Those who failed rate upside down, so leaving them in must change the result.
    for r in export["responses"]:
        assert r["ms"] >= 15000
        if outcome.get(r["participant"]) == "failed":
            r["answers"] = {q: 11 - v for q, v in r["answers"].items()}
    path = simulate.write(tmp_path / "sim", export, files)
    d = data.load(path)
    s = d.sample
    assert s["people"] == 35 and s["attention_missing"] == 3 and sum(s["people_per_list"]) == 35
    assert s["people_excluded"] == {"did not finish": 2, "failed the attention check": 5, "gave one number to everything": 0, "too few usable trials": 0}
    kept = {outcome[p] for p in d.trials.person}
    assert kept == {"passed", "missing"} and "failed" in {outcome[p] for p in d.with_failed.trials.person}
    main = next(r for r in analyze.analyze(d, n=100) if r["primary"])
    again = analyze.secondary(d, n=100)
    assert (main["n_people"], again["n_people"]) == (35, 40) and main["estimate"] != again["estimate"]
    monkeypatch.setattr(models, "find_spec", lambda name: None)
    report.main([str(path), "--draws", "100", "--out", str(tmp_path / "out")])
    text = (tmp_path / "out" / "report.md").read_text(encoding="utf-8")
    summary = json.loads((tmp_path / "out" / "summary.json").read_text(encoding="utf-8"))
    assert "People: failed the attention check | 5" in text and "3 of the 35 people have no result" in text
    assert text.index("PRIMARY".lower()) < text.index("### Secondary: the primary test with failed attention checks included")
    assert summary["secondary_with_failed_attention"]["n_people"] == 40
    capsys.readouterr()
    analyze.main([str(path), "--draws", "100"])
    said = capsys.readouterr().out
    assert said.count("PRIMARY. ") == 1 and said.index("PRIMARY. ") < said.index("SECONDARY, not the main result: the same with 5 people")
    rules = tmp_path / "rules.toml"
    rules.write_text(data.RULES.read_text(encoding="utf-8").replace("drop_failed_attention = true", "drop_failed_attention = false"), encoding="utf-8")
    kept = data.load(path, rules)
    assert kept.sample["people"] == 40 and analyze.secondary(kept) is None


def test_results_come_with_and_without_recognized_scenes(tmp_path, capsys, monkeypatch):
    export, files = simulate.build(people=40, dropouts=2, recognized=0.2, seed=7)
    before = simulate.build(people=40, dropouts=2, seed=7)[0]["responses"]
    assert [r["answers"] for r in before] == [r["answers"] for r in export["responses"]]
    sound = {s["id"]: s["sound"] for s in export["stimuli"]}
    done = [r for r in export["responses"] if "recognized" in r]
    # Recognized calm scenes get a 10, so leaving them out must lower the sound effect. Some others are not sure or did not answer.
    for r in done:
        if r["recognized"] == "yes" and sound[r["stimulus"]] == "calm":
            r["answers"]["inviting"] = 10
    others = [r for r in done if r["recognized"] == "no"]
    for r in others[:7]:
        r["recognized"] = "not_sure"
    for r in others[7:12]:
        del r["recognized"]
    yes = len(done) - len(others)
    path = simulate.write(tmp_path / "sim", export, files)
    d = data.load(path)
    assert d.sample["recognized"] == {"yes": yes, "no": len(others) - 12, "not_sure": 7, "missing": 5} and yes > 50
    main, less = analyze.analyze(d, n=100), analyze.without_recognized(d, n=100)
    assert [(r["question"], r["effect"]) for r in main] == [(r["question"], r["effect"]) for r in less]
    assert {r["n_ratings"] for r in main} == {480} and {r["n_ratings"] for r in less} == {480 - yes}
    assert next(r for r in main if r["primary"])["estimate"] > next(r for r in less if r["primary"])["estimate"] + 0.2
    monkeypatch.setattr(models, "find_spec", lambda name: None)
    report.main([str(path), "--draws", "100", "--out", str(tmp_path / "out")])
    text = (tmp_path / "out" / "report.md").read_text(encoding="utf-8")
    summary = json.loads((tmp_path / "out" / "summary.json").read_text(encoding="utf-8"))
    assert summary["sample"]["recognized"]["yes"] == yes and len(summary["secondary_without_recognized"]) == len(summary["effects"]) == 8
    assert text.index("(primary)") < text.index("### Secondary: the same effects without recognized scenes")
    assert f"{yes} of 480 trials" in text and "Not sure: 7. No answer: 5." in text
    capsys.readouterr()
    analyze.main([str(path), "--draws", "100"])
    said = capsys.readouterr().out
    assert said.count("PRIMARY. ") == 1 and said.index("PRIMARY. ") < said.index("SECONDARY, not the main result: the same without recognized scenes")


def test_no_recognized_scene_or_nothing_but_recognized_scenes(tmp_path, capsys):
    export = simulate.build(people=12, seed=8)[0]
    path = save(tmp_path, export)
    d = data.load(path)
    assert analyze.without_recognized(d, n=100) == analyze.analyze(d, n=100)
    analyze.main([str(path), "--draws", "100"])
    assert capsys.readouterr().out.count("PRIMARY. ") == 1
    for r in export["responses"]:
        if "recognized" in r:
            r["recognized"] = "yes"
    d = data.load(save(tmp_path, export))
    assert len(analyze.analyze(d, n=100)) == 8 and analyze.without_recognized(d, n=100) == []
    text = report.markdown(report.summarize(d, None, 100, 0), [])
    assert "Nothing is left to test" in text and "144 of 144 trials" in text


def test_the_count_shows_people_and_nothing_about_ratings(tmp_path):
    export, files = simulate.build(people=30, dropouts=3, failed=4, missing=2, seed=6)
    path = simulate.write(tmp_path / "one", export, files)
    # A fresh Python, so that this file's own imports don't hide what the command loads.
    script = ("import sys; from switchlab.__main__ import main; main(['count', sys.argv[1]]); "
              "assert not {'switchlab.' + m for m in ('analyze', 'models', 'report')} & set(sys.modules)")

    def run(file, text=None):
        done = subprocess.run([sys.executable, "-c", script, str(file)], input=text, capture_output=True, text=True, encoding="utf-8")
        assert done.returncode == 0, done.stderr
        return done.stdout

    said = run(path)
    assert said.splitlines() == [
        "SIMULATED DATA. These are not real people.", "Usable people: 26 of 40", "  list 0: 7 of about 10", "  list 1: 7 of about 10",
        "  list 2: 6 of about 10", "  list 3: 6 of about 10", "Joined: 33. Not counted:", "  did not finish (or still taking part): 3",
        "  failed the attention check: 4", "  gave one number to everything: 0", "  too few usable trials: 0",
        "Counted, although a technical error left them without an attention check: 2"]
    # Turn every rating and every prediction upside down: all effects change, not one character of the count does.
    for r in export["responses"]:
        r["answers"] = {q: 11 - v for q, v in r["answers"].items()}
    assert analyze.analyze(data.load(save(tmp_path, export)), n=100)[1]["estimate"] != analyze.analyze(data.load(path), n=100)[1]["estimate"]
    assert run(tmp_path / "export.json") == said
    assert run("-", json.dumps(export)) == said
    # Before anyone has finished it says 0 instead of failing.
    empty = {**export, "participants": [], "responses": [], "attention": []}
    assert "Usable people: 0 of 40" in run("-", json.dumps(empty))


def test_a_damaged_export_is_refused(made, tmp_path):
    def refuse(text, change):
        export = copy.deepcopy(made[0])
        change(export)
        with pytest.raises(SystemExit, match=text):
            data.load(save(tmp_path, export))
    refuse("bad response", lambda e: e["responses"][0]["answers"].update(inviting=11))
    refuse("repeated or does not belong", lambda e: e["responses"].append(e["responses"][0]))
    refuse("repeated or does not belong", lambda e: e["responses"][0].update(list=(e["responses"][0]["list"] + 1) % 4))
    refuse("not the ones that were frozen", lambda e: e["stimuli"][0]["predictions"].pop())
    refuse("bad attention", lambda e: e["attention"][0].update(answer=7))
    refuse("attention check that is repeated", lambda e: e["attention"].append(e["attention"][0]))
    refuse("without a result of the attention check", lambda e: e["attention"].pop(0))
    refuse("did not finish", lambda e: e["responses"][-1].update(recognized="no"))
    refuse("not a study export", lambda e: e.pop("participants"))


def test_viewers_are_scored_on_shift_level_and_spread(loaded):
    human = models.Human(loaded, "inviting")
    actual, sd = human.means(), np.sqrt(human.variances())
    perfect = models.score(human, actual, sd, n=150)
    assert perfect["level"]["error"] == pytest.approx(0) and perfect["spread"]["ratio"] == pytest.approx(1)
    flat = models.score(human, np.full(48, actual.mean()), sd / 2, n=150)
    assert flat["spread"]["ratio"] == pytest.approx(0.5) and flat["shift"]["sound"]["predicted"] == pytest.approx(0)
    row = next(r for r in analyze.analyze(loaded, n=100) if r["primary"])
    s = flat["shift"]["sound"]
    assert s["actual"] == pytest.approx(row["estimate"]) and s["bias"] == pytest.approx(-row["estimate"])
    assert s["bias_interval"][0] < s["bias"] < s["bias_interval"][1] < 0
    c = models.ceiling(human, {"perfect": actual, "flat": np.full(48, actual.mean())}, splits=40)["error_on_half"]
    assert c["perfect"]["level"] < c["half of the people"]["level"] < c["flat"]["level"]


def test_each_half_is_fitted_without_the_other(loaded):
    # One trial is missing, so habits of people and levels of scenes no longer cancel by design.
    short = copy.copy(loaded)
    short.trials = loaded.trials.drop(index=0).reset_index(drop=True)
    human = models.Human(short, "inviting")
    first, second = next(human.halves(1, 0))
    before, theirs = human.shifts("sound", first), human.shifts("sound", second)
    human.y = human.y + np.random.default_rng(0).normal(0, 3, len(human.y)) * second[human.person]
    assert np.allclose(before, human.shifts("sound", first), atol=1e-6)
    assert not np.allclose(theirs, human.shifts("sound", second), atol=0.1)
    c = models.ceiling(human, {}, splits=20)
    assert c["half_size"]["people"] == [20, 20] and c["half_size"]["ratings"] == [239, 240] and c["half_size"]["stimuli"] == [48, 48]


def test_viewers_and_the_ceiling_are_compared_on_the_same_stimuli(loaded):
    # One stimulus keeps a single rating, so one half never has it. A predictor that is wrong only there must look perfect.
    short, t = copy.copy(loaded), loaded.trials
    lonely = t.stimulus.iloc[0]
    short.trials = t.drop(index=t.index[t.stimulus == lonely][1:]).reset_index(drop=True)
    human = models.Human(short, "inviting")
    human.y = np.full(len(human.y), 5.0)
    wrong = np.where(human.stimuli.index == lonely, 9.0, 5.0)
    c = models.ceiling(human, {"wrong there": wrong}, splits=20)
    assert c["half_size"]["stimuli"] == [47, 47] and c["half_size"]["scenes"] == [11, 11]
    assert all(v == pytest.approx(0, abs=1e-6) for v in c["error_on_half"]["wrong there"].values())


def test_shift_intervals_agree_with_the_effect_table(loaded):
    # Same draws, but one averages scenes and the other is a regression, so they differ a little once cells are uneven.
    row = next(r for r in analyze.analyze(loaded, n=300) if r["primary"])
    s = models.models(loaded, None, n=300)["inviting"]["scores"]["overall mean"]["shift"]["sound"]
    assert np.allclose(sorted(-b for b in s["bias_interval"]), row["interval"], atol=0.1)


def test_the_largest_miss_of_each_viewer_comes_with_its_trace(loaded):
    m = models.models(loaded, None, n=100)["inviting"]
    found = m["failures"]
    assert {f["viewer"] for f in found} == {"fake:sim-hears", "fake:sim-sees-only"}
    assert abs(found[0]["difference"]) >= abs(found[1]["difference"])
    for f in found:
        s = m["scores"][f["viewer"]]
        misses = [abs(p["difference"]) for e, x in s["shift"].items() if e == "light" or s["hears"] for p in x["by_scene"]]
        assert abs(f["difference"]) == max(misses) and f["picked_from"] == len(misses)
        assert f["n_ratings"] == 40 and len(f["stimuli"]) == 4
        frozen = [p for p in loaded.predictions if p["viewer"] == f["viewer"] and p["question"] == "inviting"]
        for shown in f["stimuli"]:
            assert shown["answers"] == [p for p in frozen if p["stimulus"] == shown["stimulus"]] and len(shown["answers"]) == 3
    text = report.markdown(report.summarize(loaded, None, 100, 0), [])
    assert all(text.count(f"### The largest miss of {f['viewer']}:") == 2 for f in found)


def test_baselines_and_the_note_about_the_missing_extra(loaded, export_file, monkeypatch):
    found = models.find_media(loaded, export_file)
    monkeypatch.setattr(models, "find_spec", lambda name: None)
    m = models.models(loaded, found, n=100)
    scores = m["inviting"]["scores"]
    assert {"overall mean", "rules baseline", "fake:sim-hears", "fake:sim-sees-only"} == set(scores)
    assert "not installed" in m["inviting"]["skipped"]["image embedding"] and "only score inviting" in m["bright"]["skipped"]["rules baseline"]
    human = models.Human(loaded, "inviting").means()
    assert scores["overall mean"]["level"]["error"] == pytest.approx(np.abs(human - human.mean()).mean())
    assert scores["overall mean"]["shift"]["light"]["predicted"] == pytest.approx(0)
    assert scores["rules baseline"]["shift"]["light"]["predicted"] > 0 and scores["rules baseline"]["shift"]["sound"]["predicted"] > 0
    assert scores["fake:sim-sees-only"]["shift"]["sound"]["predicted"] == pytest.approx(0) and not scores["fake:sim-sees-only"]["hears"]
    assert scores["fake:sim-hears"]["spread"]["ratio"] < 1
    # A stand-in for CLIP: average color. It knows warm from cold, so it must learn the light effect on unseen scenes.
    colors = lambda images: pd.DataFrame({k: np.asarray(i, float).mean(axis=(0, 1)) / 255 for k, i in images.items()}).T  # noqa: E731
    with_images = models.models(loaded, found, n=100, embedder=colors)["bright"]["scores"]["image embedding"]
    assert with_images["shift"]["light"]["predicted"] > 1 and with_images["shift"]["sound"]["predicted"] == pytest.approx(0)
    without = models.models(loaded, None, n=100)["inviting"]["skipped"]
    assert "pictures were not found" in without["rules baseline"] and "pictures were not found" in without["image embedding"]


def test_the_embedding_baseline_never_sees_the_scene_it_predicts():
    rng = np.random.default_rng(0)
    scene, x, y = np.repeat(np.arange(8), 4), rng.normal(size=(32, 5)), rng.normal(size=32)
    before = models.ridge_unseen(x, y, scene)
    y[scene == 3] += 100
    after = models.ridge_unseen(x, y, scene)
    assert np.allclose(before[scene == 3], after[scene == 3]) and not np.allclose(before[scene != 3], after[scene != 3])


def test_the_report_folder(made, export_file, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(models, "find_spec", lambda name: None)
    for name in ("one", "two"):
        report.main([str(export_file), "--draws", "100", "--out", str(tmp_path / name)])
    assert "SIMULATED DATA" in capsys.readouterr().out
    text, raw = ((tmp_path / "one" / f).read_text(encoding="utf-8") for f in ("report.md", "summary.json"))
    summary = json.loads(raw)
    assert summary["simulated"] and "SIMULATED DATA" in text
    assert len(summary["stamp"]["data_sha256"]) == 64 and summary["stamp"]["data_sha256"] in text
    assert summary["stamp"]["commit"] == report.code_stamp()["commit"] and str(summary["stamp"]["commit"] or "unknown") in text
    assert not any(p["code"] in text + raw for p in made[0]["participants"]), "no participant codes in a report"
    for c in summary["charts"]:
        assert c["file"] in text and (tmp_path / "one" / c["file"]).stat().st_size > 5000
    for f in (tmp_path / "one").iterdir():
        assert f.read_bytes() == (tmp_path / "two" / f.name).read_bytes(), "the same data gives the same report"


def test_no_claim_about_a_picture_with_fewer_than_20_ratings(loaded, tmp_path):
    few = models.models(loaded, None, n=100)["inviting"]["pictures"]
    assert len(few) == 48 and all(p["n_ratings"] == 10 and "refused" in p and "mean" not in p for p in few)
    path = simulate.write(tmp_path, *simulate.build(people=80, dropouts=0))
    many = models.models(data.load(path), None, n=100)["inviting"]["pictures"]
    assert all(p["n_ratings"] == 20 and p["interval"][0] <= p["mean"] <= p["interval"][1] for p in many)
