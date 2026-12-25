# Scene library

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: A checked library of scenes and soundtracks that studies can rely on.

Done means:
- `library/scenes/manifest.json` and `library/tracks/manifest.json` list each item with id, file, SHA-256, source, license and who approved it. Tracks also have a cue (`calm` or `tense`), length and loudness.
- `node tools/library.mjs add <file>` crops a scene to 1280 x 720, or trims a track to 15 seconds with short fades and matches loudness to one shared target through ffmpeg. `node tools/library.mjs check` fails on a changed file, a missing license or a loudness difference above 1 LU.
- The two bundled scenes are in the manifest. Six generated placeholder tones, marked `placeholder`, let other tasks work before real tracks arrive.
- A study cannot be frozen while it uses a placeholder: complete the `isStudyReady(item)` stub from T02, which T05 calls.

Limits: Never download or add third-party media. Kushagra picks the real 12 scenes and 6 tracks. A clear message when ffmpeg is missing.
Owns: `library/**`, `tools/library.mjs`, its tests.
Route type: feature. Depends on: T02.
