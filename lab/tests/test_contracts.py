import json

import pytest

from switchlab.contracts import FOLDER, NAMES, problems, spread, stimulus_id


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


def test_what_holds_for_a_pair_of_pictures_and_its_view():
    p, v, y = (read(FOLDER / "fixtures" / f"{n}.valid.json") for n in ("pair", "pair-view", "pair-study"))

    def seal(x):
        return {**x, "id": stimulus_id(x)}

    def pair(**change):
        return problems("pair", seal({**p, **change}))

    assert problems("pair", {**p, "budget": 2}) == ["id does not match the fields"]
    assert pair(edit={**p["edit"], "scene": "coast"}) == ["id does not match the fields"]
    assert pair(edit=seal({**p["edit"], "scene": "coast"})) == ["source and edit are not the same scene"]
    assert pair(edit=seal({**p["edit"], "render_sha": p["source"]["render_sha"]})) == ["source and edit are the same picture"]
    assert len(pair(source=p["edit"], edit=p["source"])) == 1, "the source must be untouched"
    two, one = p["viewers"], p["viewers"][:1]
    for optimizer, viewers, wrong in (("panel", two, 0), ("panel", one, 1), ("viewer", one, 0), ("viewer", two, 1), ("rules", ["rules:baseline"], 0), ("rules", [], 1), ("rules", one, 1), ("viewer", ["rules:baseline"], 1), ("panel", [*one, "rules:baseline"], 1)):
        assert len(pair(optimizer=optimizer, viewers=viewers)) == wrong, (optimizer, viewers)
    assert problems("pair-view", {**v, "left": v["right"], "right": v["left"]}) == ["an address does not match its trial and side"]
    assert problems("pair-study", {**y, "pairs": y["pairs"][1:]}) == ["lists name an unknown pair"]
