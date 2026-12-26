"""python -m switchlab masks [SCENE ...]: makes the region masks of library scenes. Needed once per scene, never by the app.

Two soft masks come from depth: `far`, and `near`, which is exactly the rest. `lights` comes from the picture, with depth to tell sky from lamps.
Only Depth Anything V2 Small is used, on the CPU. Its weights are Apache-2.0. The larger ones forbid commercial use.
Needs: uv sync --extra models. The first run downloads about 100 MB from Hugging Face."""
import argparse
import hashlib
import json
from collections.abc import Callable
from functools import cache
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, maximum_filter, minimum_filter, uniform_filter, zoom

LIBRARY = Path(__file__).resolve().parents[2] / "library"
MODEL = "depth-anything/Depth-Anything-V2-Small-hf"
REVISION = "5426e4f0f36572d16453bbda7a8389317b1bef99"  # pinned, so the same scene gives the same masks


def smoothstep(x: np.ndarray, low: float, high: float) -> np.ndarray:
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def luminance(rgb: np.ndarray) -> np.ndarray:
    return rgb.astype(float) @ [.2126, .7152, .0722] / 255


@cache
def load_model():
    from transformers import AutoImageProcessor, AutoModelForDepthEstimation
    return (AutoImageProcessor.from_pretrained(MODEL, revision=REVISION),
            AutoModelForDepthEstimation.from_pretrained(MODEL, revision=REVISION).eval())


def estimate_depth(picture: Image.Image) -> np.ndarray:
    """Relative inverse depth: large is close, 0 is the farthest."""
    import torch
    processor, model = load_model()
    with torch.no_grad():
        return model(**processor(images=picture, return_tensors="pt")).predicted_depth[0].numpy()


def follow_edges(mask: np.ndarray, guide: np.ndarray, radius: int = 12, eps: float = 4e-4) -> np.ndarray:
    """Guided filter (He, Sun, Tang 2010): softens the mask, but lets it change where the picture has an edge.
    A plain blur would light a rim around every object in front, which is a halo."""
    def mean(x): return uniform_filter(x, 2 * radius + 1, mode="nearest")
    m_guide, m_mask = mean(guide), mean(mask)
    a = (mean(guide * mask) - m_guide * m_mask) / (mean(guide * guide) - m_guide ** 2 + eps)
    return np.clip(mean(a) * guide + mean(m_mask - a * m_guide), 0, 1)


def far_mask(depth: np.ndarray, rgb: np.ndarray, low: float = .05, high: float = .16) -> np.ndarray:
    """1 where the inverse depth is under `low` of its range, 0 above `high`."""
    h, w = rgb.shape[:2]
    span = np.ptp(depth)
    if not span > 0:
        raise ValueError("The depth model sees no depth in this picture")
    # Decide first, enlarge second: enlarging the depth would put a rim of in-between depth on the far side of every edge.
    far = 1 - smoothstep((depth - depth.min()) / span, low, high)
    far = zoom(far, (h / depth.shape[0], w / depth.shape[1]), order=1, grid_mode=True, mode="nearest")
    return fill_gaps(follow_edges(far, luminance(rgb)), rgb)


def fill_gaps(far: np.ndarray, rgb: np.ndarray) -> np.ndarray:
    """The depth model sees a tree as one solid shape. Sky between its branches is far too: it has the color of the
    distance next to it, and that distance is clearly brighter than what stands in front."""
    color = rgb / 255
    sigma = rgb.shape[1] / 24

    def around(weight):
        total = gaussian_filter(weight, sigma, mode="nearest")
        mean = np.dstack([gaussian_filter(weight * color[..., k], sigma, mode="nearest") for k in range(3)])
        return mean / (total[..., None] + 1e-6), total
    distant, amount = around((far > .9).astype(float))
    front, in_front = around((far < .1).astype(float))
    alike = 1 - smoothstep(np.linalg.norm(color - distant, axis=2), .08, .25)
    brighter = smoothstep((distant - front) @ [.2126, .7152, .0722], .15, .3) * smoothstep(np.minimum(amount, in_front), .005, .03)
    return np.maximum(far, alike * brighter)


def lights_mask(rgb: np.ndarray, far: np.ndarray) -> np.ndarray:
    """Bright in itself and clearly brighter than its wide surroundings, so most white walls stay out.
    ponytail: brightness cannot tell a sunlit white wall from a lamp. New scenes are checked by eye, see library/masks/README.md.
    The distance has to be brighter still, and brighter than any large area beside it, which is sky. Lamp light is orange, which
    has a low luminance, so a warm color nearby counts by its strongest channel. That is what finds lit rooms.
    The slope of 1 / .6 is a limit: if the mask rose faster with brightness, dimming the region would turn the brightest
    spots darker than their own edge, and the mask would show as rings."""
    y, color = luminance(rgb), rgb / 255
    warm = smoothstep(color[..., 1] - color[..., 2], .05, .2) * (1 - far)
    y = y + (color.max(axis=2) - y) * warm
    around = gaussian_filter(y, rgb.shape[1] / 16, mode="nearest")
    start = np.maximum(.4 - .1 * warm + .25 * far, around + .2 - .08 * warm)
    size = rgb.shape[1] // 64
    sky = gaussian_filter(maximum_filter(minimum_filter(y, size, mode="nearest"), 4 * size, mode="nearest"), size, mode="nearest")
    start = np.maximum(start, far * (sky + .1))
    return gaussian_filter(np.clip((y - start) / .6, 0, 1), 1.5, mode="nearest")


def make(scene: str, library: Path = LIBRARY, depth: Callable[[Image.Image], np.ndarray] = estimate_depth) -> list[dict]:
    """Writes the masks of one scene and lists them in its manifest entry."""
    manifest = library / "scenes" / "manifest.json"
    entries = json.loads(manifest.read_text("utf-8"))
    item = next((x for x in entries["items"] if x["id"] == scene), None)
    if item is None:
        raise SystemExit(f"{scene} is not in the library")
    source = library / "scenes" / item["file"]
    if hashlib.sha256(source.read_bytes()).hexdigest() != item["sha256"]:
        raise SystemExit(f"{scene}: the picture has changed since it was added")
    picture = Image.open(source).convert("RGB")
    rgb = np.asarray(picture)
    distance = far_mask(depth(picture), rgb)
    far = np.rint(distance * 255).astype(np.uint8)
    lights = np.rint(lights_mask(rgb, distance) * 255).astype(np.uint8)
    (library / "masks").mkdir(exist_ok=True)
    item["masks"] = []
    for name, mask in {"near": 255 - far, "far": far, "lights": lights}.items():
        path = library / "masks" / f"{scene}-{name}.png"
        if name == "lights" and mask.max() < 100:  # a daylight scene has no light sources to offer
            path.unlink(missing_ok=True)
            continue
        # Three equal channels: the PNG reader of the server knows only RGB.
        Image.fromarray(mask).convert("RGB").save(path, optimize=True)
        item["masks"].append({"name": name, "file": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    manifest.write_text(json.dumps(entries, indent=2, ensure_ascii=False) + "\n", "utf-8", newline="\n")
    return item["masks"]


def main(argv: list[str]) -> None:
    parser = argparse.ArgumentParser(prog="switchlab masks", description="Makes the region masks of library scenes.")
    parser.add_argument("scene", nargs="*", help="scene ids to make or remake; none: every scene without masks")
    chosen = parser.parse_args(argv).scene
    items = json.loads((LIBRARY / "scenes" / "manifest.json").read_text("utf-8"))["items"]
    for scene in chosen or [x["id"] for x in items if "masks" not in x]:
        print(scene + ": " + ", ".join(m["name"] for m in make(scene)))
