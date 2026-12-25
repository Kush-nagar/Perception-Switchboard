# Region light

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Let a Director relight parts of a scene, such as windows or the far street, while no object can move.

Done means:
- A Python tool makes masks once per scene and saves them as PNG next to the manifest: near and far from a depth model (Depth Anything V2 Small only, because the larger ones are not licensed for commercial use), plus bright light sources from the image itself. Masks are soft-edged and listed in the scene manifest with a hash.
- The renderer applies up to three region adjustments after the global grade. Each output pixel still depends only on the same input pixel and the mask at that position. A test proves it by changing one pixel and finding exactly one changed output pixel.
- Recipes without regions render exactly as before (golden hashes from T02).
- The app never needs Python: masks ship with the library. A scene without masks offers global controls only.
- A page of before and after pictures for both scenes is written for a visual check: no halos, no visible mask edges.

Limits: Runs on CPU. No generated pixels.
Owns: `public/core/render.mjs`, `library/masks/**`, `lab/switchlab/masks.py`, mask fields in the scene manifest, tests.
Route type: feature. Depends on: T03.
