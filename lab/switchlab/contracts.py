"""Checks data against the JSON Schemas in contracts/. contracts/index.mjs does the same in JavaScript."""
import hashlib
import json
import math
from pathlib import Path

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

FOLDER = Path(__file__).resolve().parents[2] / "contracts"
NAMES = ("recipe", "stimulus", "viewer-result", "study", "response", "attention", "pair", "pair-view", "choice", "pair-study")
SCHEMAS = {n: json.loads((FOLDER / f"{n}.schema.json").read_text(encoding="utf-8")) for n in NAMES}
_registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in SCHEMAS.values())
_validators = {n: Draft202012Validator(s, registry=_registry) for n, s in SCHEMAS.items()}


def _plain(value):
    """JavaScript has one number type and writes 0.0 as 0, so whole floats become integers here."""
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_plain(v) for v in value]
    return int(value) if isinstance(value, float) and value.is_integer() else value


def canonical(value) -> str:
    """JSON with sorted keys and no spaces: the text that ids and hashes are made of."""
    return json.dumps(_plain(value), sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def stimulus_id(stimulus: dict) -> str:
    """The id of a Stimulus, and of a Pair: the hash of all its other fields."""
    fields = {k: v for k, v in stimulus.items() if k != "id"}
    return hashlib.sha256(canonical(fields).encode()).hexdigest()


def spread(dist) -> tuple[float, float]:
    """Mean and population standard deviation of a rating distribution, rounded to 2 decimals."""
    n = sum(dist)
    mean = sum(x * i for i, x in enumerate(dist, 1)) / n
    sd = math.sqrt(sum(x * (i - mean) ** 2 for i, x in enumerate(dist, 1)) / n)
    return round(mean, 2), round(sd, 2)


def _extra(name, v):
    """What JSON Schema cannot say."""
    if name == "stimulus" and v["id"] != stimulus_id(v):
        return ["id does not match the fields"]
    if name == "viewer-result":
        if abs(sum(v["dist"]) - 100) > 1e-6:
            return ["dist does not sum to 100"]
        mean, sd = spread(v["dist"])
        # Half-cent rounding may differ between languages.
        if abs(mean - v["mean"]) > 0.0101 or abs(sd - v["sd"]) > 0.0101:
            return ["mean or sd does not follow from dist"]
    if name == "study" and not {i for ids in v["lists"] for i in ids} <= set(v["stimuli"]):
        return ["lists name an unknown stimulus"]
    if name == "attention" and v["outcome"] != ("missing" if v["answer"] is None else "passed" if v["answer"] == v["expected"] else "failed"):
        return ["outcome does not follow from answer"]
    if name == "pair":
        source, edit = v["source"], v["edit"]
        if any(x["id"] != stimulus_id(x) for x in (source, edit, v)):
            return ["id does not match the fields"]
        if any(source[k] != edit[k] for k in ("scene", "source_sha", "renderer")):
            return ["source and edit are not the same scene"]
        if any((x == "rules:baseline") != (v["optimizer"] == "rules") for x in v["viewers"]):
            return ["viewers do not match the optimizer"]
        if source["render_sha"] == edit["render_sha"]:
            return ["source and edit are the same picture"]
    if name == "pair-view" and any(v[side] != f"/api/study/media/{v['id']}/{side}" for side in ("left", "right")):
        return ["an address does not match its trial and side"]
    if name == "pair-study" and not {i for ids in v["lists"] for i in ids} <= set(v["pairs"]):
        return ["lists name an unknown pair"]
    return []


def problems(name: str, value) -> list[str]:
    """Every problem in words. An empty list means the value keeps the contract."""
    found = [f"{e.json_path}: {e.message}" for e in _validators[name].iter_errors(value)]
    return found or _extra(name, value)
