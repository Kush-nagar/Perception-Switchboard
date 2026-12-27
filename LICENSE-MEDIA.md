# Pictures and sounds are not covered by the MIT license

The [MIT license](LICENSE) covers the code. It does not cover photos, music or game screenshots, or any other picture or sound in this repository, including ones added later. Each keeps its own license, written down in its license entry. If an entry gives no permission to reuse a file, this repository gives none either.

| Media in the repository now | Where it comes from | Entry |
|---|---|---|
| The two demo scenes, "After hours" (`store`) and "Last light" (`coast`): `library/scenes/`, `public/media/`, `public/study/practice.webp` | AI-generated for this project, tool not recorded | [scenes](library/scenes/manifest.json), [study page](public/study/LICENSES.md) |
| Nine photos of real places: the other files in `library/scenes/` | Wikimedia Commons, cropped. CC BY-SA, CC BY, CC0 or public domain, one by one | [credits](library/CREDITS.md), [scenes](library/scenes/manifest.json) |
| Region masks: `library/masks/` | Made by code from the two demo scenes, with the depth model Depth Anything V2 Small | [masks](library/masks/README.md) |
| Six tracks: `library/tracks/` | Music by Kevin MacLeod from Wikimedia Commons, cut to 15 seconds. CC BY | [credits](library/CREDITS.md), [tracks](library/tracks/manifest.json) |
| Screenshots of this app: `docs/images/` | Made by code (`node e2e/screenshots.mjs`). They show the two demo scenes | this file |
| Pictures inside `public/results/sample.mjs` | Made by code: the blank rectangle and simulated pictures | this file |

**Edited CC BY-SA photos stay CC BY-SA.** That includes the crops here and every warm, cold or otherwise edited version that the app or the study makes of them: whoever shares one has to credit the author, say that it was changed, and use the same license.

Every scene and track added to `library/` needs a source and a license in its manifest. `node tools/library.mjs check` fails without them. The last page of a study shows them as credits, so an approved item must have its title, author and links in the form that the tool describes.
