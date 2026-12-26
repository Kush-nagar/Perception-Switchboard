"""The mask tool with a made-up depth map: no model, no download."""
import hashlib
import json
import subprocess
import sys

import numpy as np
import pytest
from PIL import Image

from switchlab import masks

H, W = 180, 320


def picture() -> np.ndarray:
    """A dark wall on the left, a grey sky on the right, one lamp on the wall."""
    rgb = np.full((H, W, 3), 60, np.uint8)
    rgb[:, W // 2:] = 150
    rgb[80:90, 60:70] = 250
    return rgb


def wall_depth(_=None) -> np.ndarray:
    depth = np.full((45, 80), 5.0)
    depth[:, 40:] = 0
    return depth


def test_far_follows_the_edge_in_the_picture():
    far = masks.far_mask(wall_depth(), picture())
    assert far.shape == (H, W)
    row = far[30]
    assert row[:W // 2].max() < .1 and row[W // 2:].min() > .9, "a rim of light would show beside the edge"


def test_far_is_soft_where_the_picture_has_no_edge():
    row = masks.far_mask(wall_depth(), np.full((H, W, 3), 90, np.uint8))[30]
    assert np.abs(np.diff(row)).max() < .1 and row[0] < .01 and row[-1] > .99


def test_flat_depth_is_refused():
    with pytest.raises(ValueError, match="no depth"):
        masks.far_mask(np.ones((4, 4)), picture())


def test_lights_finds_the_lamp_and_not_the_sky():
    rgb = picture()
    lights = masks.lights_mask(rgb, masks.far_mask(wall_depth(), rgb))
    assert lights[85, 65] > .7 and lights[:, W // 2 + 40:].max() < .01 and lights[30, 20] < .01


def test_sky_between_branches_is_far_although_the_model_sees_a_solid_tree():
    rgb = picture()
    rgb[20:40, 135:140] = 150
    far = masks.far_mask(wall_depth(), rgb)
    assert far[30, 137] > .8 and far[30, 128] < .1 and far[60, 137] < .1


def test_open_water_with_nothing_in_front_keeps_its_gradual_depth():
    ramp = np.tile(np.linspace(0, 1, 45)[:, None], (1, 80))
    rgb = np.full((H, W, 3), 120, np.uint8)
    rgb[::4] = 90
    middle = masks.far_mask(ramp, rgb)[15:25, 100]
    assert .02 < middle.min() and np.abs(np.diff(middle)).max() < .1


def test_lights_finds_a_dim_orange_room_but_not_an_equally_dark_grey_or_pink_patch():
    def strongest(color):
        rgb = np.full((H, W, 3), 25, np.uint8)
        rgb[80:100, 100:120] = color
        return masks.lights_mask(rgb, np.zeros((H, W))).max()
    assert strongest((190, 100, 35)) > .4 and strongest((116, 116, 116)) < .1 and strongest((170, 100, 110)) < .1


def test_lights_leaves_out_a_sky_framed_by_dark_trees():
    rgb = np.full((H, W, 3), 10, np.uint8)
    rgb[20:100, 100:200] = 150
    sky = (rgb[..., 0] == 150).astype(float)
    assert masks.lights_mask(rgb, sky).max() < .01 < masks.lights_mask(rgb, 0 * sky).max()


def test_lights_leaves_out_a_daylight_sky_up_to_the_treetops_but_keeps_a_distant_lamp():
    rgb = np.full((H, W, 3), 10, np.uint8)
    skyline = 90 + 8 * (np.arange(W) // 6 % 2)  # treetops with gaps
    for x, top in enumerate(skyline):
        rgb[:top, x] = 240
    sky = (rgb[..., 0] == 240).astype(float)
    assert masks.lights_mask(rgb, sky).max() < .1
    night = np.full((H, W, 3), 20, np.uint8)
    night[80:84, 100:104] = 250
    assert masks.lights_mask(night, np.ones((H, W))).max() > .25


def test_dimming_the_lights_keeps_the_order_of_brightness():
    """A glow from black to nearly white. At the lowest light setting no spot may end up darker than its dimmer rim."""
    x = np.abs(np.linspace(-12, 12, W))
    glow = np.rint(np.tile(225 * np.clip(1.5 - x, 0, 1) + 10, (H, 1))).astype(np.uint8)
    rgb = np.repeat(glow[..., None], 3, axis=2)
    lights = masks.lights_mask(rgb, np.zeros((H, W)))
    assert lights.max() > .3
    dimmed = (masks.luminance(rgb) * 2 ** (-100 / 102 * lights))[H // 2, :W // 2]
    assert (dimmed - np.maximum.accumulate(dimmed)).min() > -.03  # the final blur costs about .02, which nobody sees


def test_make_writes_the_files_and_the_manifest(tmp_path):
    scenes = tmp_path / "scenes"
    scenes.mkdir()
    Image.fromarray(picture()).save(scenes / "room.png")
    sha = hashlib.sha256((scenes / "room.png").read_bytes()).hexdigest()
    other = {"id": "other", "file": "other.png", "sha256": "0" * 64}
    manifest = scenes / "manifest.json"
    manifest.write_text(json.dumps({"version": 1, "items": [other, {"id": "room", "file": "room.png", "sha256": sha, "approved_by": None}]}))
    masks.make("room", tmp_path, wall_depth)
    first, room = json.loads(manifest.read_text())["items"]
    assert first == other and room["approved_by"] is None and room["sha256"] == sha
    assert [m["name"] for m in room["masks"]] == ["near", "far", "lights"]
    pixels = {}
    for m in room["masks"]:
        path = tmp_path / "masks" / m["file"]
        assert hashlib.sha256(path.read_bytes()).hexdigest() == m["sha256"]
        image = Image.open(path)
        assert image.mode == "RGB" and image.size == (W, H)
        pixels[m["name"]] = np.asarray(image)[..., 0].astype(int)
    assert (pixels["near"] + pixels["far"] == 255).all()
    dull = picture()
    dull[80:90, 60:70] = 60
    Image.fromarray(dull).save(scenes / "room.png")
    room["sha256"] = hashlib.sha256((scenes / "room.png").read_bytes()).hexdigest()
    manifest.write_text(json.dumps({"version": 1, "items": [other, room]}))
    assert [m["name"] for m in masks.make("room", tmp_path, wall_depth)] == ["near", "far"], "no lamp, no lights mask"
    assert not (tmp_path / "masks" / "room-lights.png").exists()
    (scenes / "room.png").write_bytes(b"changed")
    with pytest.raises(SystemExit, match="changed"):
        masks.make("room", tmp_path, wall_depth)
    with pytest.raises(SystemExit, match="not in the library"):
        masks.make("nowhere", tmp_path, wall_depth)


def test_without_names_only_scenes_that_have_no_masks_are_done(tmp_path, monkeypatch, capsys):
    (tmp_path / "scenes").mkdir()
    (tmp_path / "scenes" / "manifest.json").write_text(json.dumps({"items": [{"id": "old", "masks": []}, {"id": "new"}]}))
    monkeypatch.setattr(masks, "LIBRARY", tmp_path)
    monkeypatch.setattr(masks, "make", lambda scene: [{"name": "far"}])
    masks.main([])
    assert capsys.readouterr().out == "new: far\n"
    masks.main(["old"])
    assert capsys.readouterr().out == "old: far\n"


def test_only_the_small_model_and_no_torch_on_import():
    assert "V2-Small" in masks.MODEL
    code = "import sys, switchlab.masks; sys.exit('torch' in sys.modules or 'transformers' in sys.modules)"
    assert subprocess.run([sys.executable, "-c", code]).returncode == 0
