"""The power simulation of Study 2 must use the lab's real intervals, and treat its two designs alike."""
import json

import numpy as np
import pytest
from scipy.special import expit

from switchlab import pressure, pressure_power as power

NONE = dict.fromkeys(power.SPREADS, 0.0)


@pytest.mark.parametrize("people, scenes", [(24, 8), (40, 12)])
def test_the_intervals_are_those_of_the_lab(people, scenes):
    """The same choices through `switchlab pressure` and through the simulation give the same numbers."""
    data = pressure.read(json.dumps(pressure.made_up(design="A", people=people, scenes=scenes, seed=4)).encode())
    row = next(r for r in pressure.analyze(data)["change_2_to_32"] if r["optimizer"] == "viewer")
    names = sorted({p["source"]["scene"] for p in data.pairs})
    value, pair = power.changes("A", *pressure.choice_tables(data, names))["main"]
    assert value == pytest.approx(row["win"]["value"], abs=1e-12)
    assert pair == pytest.approx(row["win"]["interval"], abs=1e-12)


@pytest.mark.parametrize("scenes", power.SCENES)
@pytest.mark.parametrize("design", "AB")
def test_pairs_are_balanced(design, scenes):
    versions = len(power.VERSIONS[design])
    cell, scene = power.assign(design, 2 * scenes, scenes, np.random.default_rng(1))
    count = np.zeros((versions, 2 * scenes, scenes))
    np.add.at(count, (cell, np.arange(2 * scenes)[:, None], scene), 1)
    assert count.max() == 1, "nobody sees a pair twice"
    assert (count.sum(axis=(0, 2)) == 18).all()
    if design == "A":
        assert count.reshape(3, 3, 2 * scenes, scenes).sum(axis=1).max() == 1, "a scene never returns with the same optimizer"
    each = count.sum(axis=2)
    assert set(each.flat) == ({2} if design == "A" else {4, 5})
    if design == "B":
        assert (each[0] == each[1]).all() and (each[2] == each[3]).all(), "as many pairs at budget 2 as at 32"
    whole = count.sum(axis=1)
    assert (whole == 36 / versions).all(), "every pair equally often"


def test_the_planted_win_rates_come_out_the_same_in_both_designs():
    win = power.truth(0.2)
    assert win["viewer", 32] == pytest.approx(0.4) and win["viewer", 8] == pytest.approx(0.5) and win["rules", 32] == power.START
    assert power.truth(0.2, "early")["viewer", 8] == pytest.approx(0.4)
    x = np.random.default_rng(0).normal(0, 1.2, 400_000)
    assert expit(power.level(0.4, 1.2) + x).mean() == pytest.approx(0.4, abs=0.002)
    rng = np.random.default_rng(2)
    for design, versions in power.VERSIONS.items():
        count, won = np.sum([power.study(design, 96, 16, win, power.SPREADS, rng) for _ in range(150)], axis=0)
        assert won.sum(axis=(1, 2)) / count.sum(axis=(1, 2)) == pytest.approx([win[v] for v in versions], abs=0.03)


def test_a_huge_effect_is_found_and_none_is_not(monkeypatch):
    monkeypatch.setattr(power, "SPREADS", NONE)
    for design in "AB":
        for effect, least, most in ((0.5, 0.95, 1), (0.0, 0, 0.1)):
            row = power.cell((design, 60, 12, effect, "steady", 1.0, 60, 1))[0]
            assert row["line"] == "main" and least <= row["chance"] <= most
            assert row["mean_estimate"] == pytest.approx(-effect, abs=0.03) and row["planted"] == pytest.approx(-effect)


def test_the_files_are_repeatable_and_say_simulated(tmp_path, capsys):
    args = ["--people", "24", "--scenes", "8", "--runs", "3"]
    power.main([*args, "--workers", "2", "--out", str(tmp_path / "a")])
    power.main([*args, "--workers", "1", "--out", str(tmp_path / "b")])
    assert "SIMULATED" in capsys.readouterr().out
    for name in ("power.md", "power.csv"):
        text = (tmp_path / "a" / name).read_text(encoding="utf-8")
        assert text == (tmp_path / "b" / name).read_text(encoding="utf-8") and "SIMULATED" in text and "nan" not in text
    assert all(line.startswith("SIMULATED,") for line in (tmp_path / "a" / "power.csv").read_text().splitlines()[1:])


def test_the_default_run_has_all_cells():
    todo = power.jobs()
    assert len({j[:3] for j in todo if j[3:6] == (power.MIDDLE, "steady", 1.0)}) == 24
    assert len(set(todo)) == len(todo) and len({j[3] for j in todo} - {0.0}) == 3


def test_bad_numbers_are_refused():
    for bad in (["--runs", "1"], ["--scenes", "4"], ["--workers", "0"]):
        with pytest.raises(SystemExit):
            power.main(bad)
