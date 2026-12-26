# Region masks

One PNG per mask, the size of its scene, three equal channels. 0 leaves a pixel alone, 255 gives it the full region light. The app only reads these files: Python is needed once, when a scene is added.

| Name | Covers |
|---|---|
| `far` | The distance: far street, sky, sea |
| `near` | Exactly the rest: `near` + `far` = 255 at every pixel |
| `lights` | Lamps, bright or warmly lit windows and strong reflections, from the picture's own brightness and color; depth keeps the sky out. Of windows far away only the brightest count: relight those with `far`. In a window it follows the light: curtains and lamps strongly, dark furniture and walls hardly. It can also touch bright cream or white surfaces, see below. Usually below 255, so that dimming never turns a lamp darker than its rim. A dark scene without light sources has no `lights` |

A scene lists its masks in `scenes/manifest.json`. A scene without `masks` has global controls only.

```json
"masks": [{"name": "far", "file": "store-far.png", "sha256": "..."}]
```

Make them, then check them by eye:

```sh
uv sync --extra models
uv run python -m switchlab masks          # every scene without masks; name a scene to remake it
node library/masks/check.mjs              # writes data/region-light/index.html
```

Look at every new scene, above all daylight photos: a sunlit white wall, or sky deep inside a tree, can be as bright as a lamp and end up in `lights`. If that happens, delete the `lights` entry from the scene's `masks` and its PNG. The scene then offers `near` and `far` only, until you remake its masks by name.

`near` and `far` come from [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf) (Apache-2.0), run on the CPU. Never swap in a larger version: those are licensed for non-commercial use only. The weights are downloaded once by the command above and are not part of this repository. The masks carry the license of their scene.
