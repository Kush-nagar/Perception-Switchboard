"""Picks of tools/scout.mjs on made-up edits, viewers and people."""
import copy
import json
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest

from switchlab import count, data, scout


@pytest.fixture(scope="module")
def world():
    return scout.candidates(seed=1)


@pytest.fixture(scope="module")
def picks(world):
    return scout.run_scout(world[0], world[1], 36, 1)


@pytest.fixture(scope="module")
def export(world, picks):
    return scout.study(*world, picks)


@pytest.fixture(scope="module")
def result(picks, export):
    return scout.errors(scout.load(export, picks), picks, n=300)


def test_agreement_finds_the_shared_mistake_and_disagreement_alone_misses_it():
    with ThreadPoolExecutor(4) as pool:
        runs = list(pool.map(scout.compare, range(101, 111)))
    share = {k: sum(r[k]["planted"] for r in runs) / sum(r[k]["picks"] for r in runs) for k in runs[0]}
    # In every single run, although disagreement alone shows three times as many edits.
    assert all(r["agreement"]["planted"] >= 6 and r["agreement"]["planted"] > r["disagreement alone"]["planted"] for r in runs)
    assert share["agreement"] > 0.75 and 0.03 < share["whole pool"] < 0.12
    # No better than closing one's eyes: 360 picks around the share of the pool, plus three standard errors.
    assert share["disagreement alone"] < share["whole pool"] + 3 * (share["whole pool"] / 360) ** 0.5
    assert abs(np.mean([r["disagreement alone"]["bias"] for r in runs])) < 0.5 < 2 < np.mean([r["agreement"]["bias"] for r in runs])


def test_made_up_people_show_the_mistake_in_the_agreement_third(result):
    for r in result.values():
        found = r["targeted"]["agreement"]["shift"]
        assert found["bias"] > 2 and found["bias_interval"][0] > 1


def test_general_errors_come_from_the_random_third_alone(world, picks, export, result):
    truth, pool = world[2], [c["stimulus"] for c in picks["pool"]]
    real = float((truth.viewers - truth.people)[pool].mean())
    for r in result.values():
        assert set(r) == {"general", "targeted"} and set(r["targeted"]) == {"agreement", "disagreement"}
        assert r["general"]["level"]["n_picks"] == 12
        low, high = r["general"]["level"]["bias_interval"]
        assert low < real < high
    # Whatever people say about the targeted picks, the general estimate does not move.
    changed, targeted = copy.deepcopy(export), {p["stimulus"] for p in picks["picks"] if p["reason"] != "random"}
    for a in changed["responses"]:
        if a["stimulus"] in targeted:
            a["answers"]["inviting"] = 1 + a["position"] % 2
    again = scout.errors(scout.load(changed, picks), picks, n=300)
    for name in result:
        for kind in ("level", "shift"):
            for number in ("error", "error_of_a_perfect_viewer", "bias"):
                assert again[name]["general"][kind][number] == result[name]["general"][kind][number]
        assert again[name]["targeted"] != result[name]["targeted"]


def test_a_perfect_viewer_shows_the_error_that_is_named_as_chance(world, picks, export):
    perfect = copy.deepcopy(world[0]), [scout._prediction("fake:perfect", {"hears": False, "sd": 0.8}, i, "inviting", m, 0) for i, m in world[2].people.items()]
    seen, named = [], []
    for seed in range(8):
        data = scout.load(scout.study(*perfect, world[2], picks, seed=seed), picks)
        r = scout.errors(data, picks, n=100)["fake:perfect"]["general"]
        seen.append([r[k]["error"] for k in ("level", "shift")])
        named.append([r[k]["error_of_a_perfect_viewer"] for k in ("level", "shift")])
    assert np.allclose(np.mean(seen, axis=0), np.mean(named, axis=0), rtol=0.25)


def relabel(picks, a, b):
    out = copy.deepcopy(picks)
    one, two = (next(p for p in out["picks"] if p["reason"] == r) for r in (a, b))
    one["reason"], two["reason"] = b, a
    return out


def test_wrong_labels_are_refused(picks):
    with pytest.raises(SystemExit, match="not the ones that the seed draws"):
        scout.groups(relabel(picks, "random", "agreement"))
    for change in (lambda p: p["picks"].pop(), lambda p: p["picks"][0].update(stimulus="0" * 64),
                   lambda p: next(x for x in p["picks"] if x["reason"] == "random").update(reason="agreement")):
        broken = copy.deepcopy(picks)
        change(broken)
        with pytest.raises(SystemExit, match="damaged"):
            scout.groups(broken)
    with pytest.raises(SystemExit, match="not a picks file"):
        scout.groups({})


def test_only_the_study_of_these_picks_counts(picks, export):
    fewer = copy.deepcopy(export)
    gone = fewer["study"]["stimuli"].pop()
    fewer["study"]["lists"] = [[i for i in own if i != gone] for own in fewer["study"]["lists"]]
    with pytest.raises(SystemExit, match="exactly these picks"):
        scout.load(fewer, picks)
    late = copy.deepcopy(export)
    late["stimuli"][0]["predictions"][0]["reason"] = "Changed later."
    with pytest.raises(SystemExit, match="not frozen"):
        scout.load(late, picks)


def test_the_command_labels_every_part(picks, export, tmp_path, capsys):
    files = tmp_path / "picks.json", tmp_path / "export.json"
    for f, value in zip(files, (picks, export)):
        f.write_text(json.dumps(value), encoding="utf-8")
    scout.main([*map(str, files), "--draws", "100"])
    out = capsys.readouterr().out
    assert out.startswith("SIMULATED DATA")
    assert out.count("IN GENERAL, from the random picks only") == 2 and out.count("not an estimate for the viewer in general") == 4
    with pytest.raises(SystemExit):
        scout.main([str(files[0])])


def test_a_study_of_picks_can_be_counted_but_not_analyzed(export, tmp_path, capsys):
    made = copy.deepcopy(export)
    for s in made["stimuli"]:
        s |= {"light": None, "sound": None, "reason": "random"}
    file = tmp_path / "picks-study.json"
    file.write_text(json.dumps(made), encoding="utf-8")
    count.main([str(file)])
    assert "Usable people: 96 of 40\n" in capsys.readouterr().out
    with pytest.raises(SystemExit, match="needs a light and sound study"):
        data.load(file)
