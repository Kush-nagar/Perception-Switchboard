import json

import pytest

from switchlab.contracts import FOLDER, NAMES, problems, spread


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.mark.parametrize("name", NAMES)
def test_one_valid_and_two_invalid_fixtures(name):
    own = list((FOLDER / "fixtures").glob(f"{name}.*.json"))
    bad = [f for f in own if f.name.startswith(f"{name}.invalid-")]
    assert (len(own), len(bad)) == (3, 2)
    assert problems(name, read(FOLDER / "fixtures" / f"{name}.valid.json")) == []
    for f in bad:
        assert len(problems(name, read(f))) == 1, f.name


def test_rules_that_a_schema_cannot_express():
    v, s, y = (read(FOLDER / "fixtures" / f"{n}.valid.json") for n in ("viewer-result", "stimulus", "study"))
    assert spread(v["dist"]) == (v["mean"], v["sd"])
    assert "sum to 100" in problems("viewer-result", {**v, "dist": [0, 0, 5, 10, 20, 30, 20, 10, 4, 0]})[0]
    assert "does not follow" in problems("viewer-result", {**v, "mean": 7})[0]
    assert "id does not match" in problems("stimulus", {**s, "scene": "coast"})[0]
    level = {k: float(x) for k, x in s["recipe"]["global"].items()}
    assert problems("stimulus", {**s, "recipe": {**s["recipe"], "global": level}}) == [], "0.0 and 0 are one number"
    assert "unknown stimulus" in problems("study", {**y, "lists": [["0" * 64]]})[0]
    r = read(FOLDER / "fixtures" / "response.valid.json")
    assert problems("response", {k: x for k, x in r.items() if k != "recognized"}) == []
    assert [len(problems("response", {**r, "recognized": x})) for x in ("yes", "no", "not_sure", "maybe", True, None)] == [0, 0, 0, 1, 1, 1]
    check = read(FOLDER / "fixtures" / "attention.valid.json")
    for answer, right in ((2, "passed"), (7, "failed"), (None, "missing")):
        for outcome in ("passed", "failed", "missing"):
            found = problems("attention", {**check, "answer": answer, "outcome": outcome})
            assert found == ([] if outcome == right else ["outcome does not follow from answer"])
