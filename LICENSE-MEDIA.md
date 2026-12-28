# Pictures and sounds are not covered by the MIT license

The [MIT license](LICENSE) covers the code. It does not cover photos, music or game screenshots, or any other picture or sound in this repository, including ones added later. Each keeps its own license, written down in its license entry. If an entry gives no permission to reuse a file, this repository gives none either.

| Media in the repository now | Where it comes from | Entry |
|---|---|---|
| The two demo scenes, "After hours" (`store`) and "Last light" (`coast`): `library/scenes/`, `public/media/`, `public/study/practice.webp` | AI-generated for this project, tool not recorded | [scenes](library/scenes/manifest.json), [study page](public/study/LICENSES.md) |
| Nine photos of real places: the other files in `library/scenes/` | Wikimedia Commons, cropped. CC BY-SA, CC BY, CC0 or public domain, one by one | [credits](library/CREDITS.md), [scenes](library/scenes/manifest.json) |
| Region masks: `library/masks/` | Made by code from the two demo scenes, with the depth model Depth Anything V2 Small | [masks](library/masks/README.md) |
| Six tracks: `library/tracks/` | Music by Kevin MacLeod from Wikimedia Commons, cut to 15 seconds. CC BY | [credits](library/CREDITS.md), [tracks](library/tracks/manifest.json) |
| Screenshots of this app: `docs/images/` | Made by code (`node e2e/screenshots.mjs`). `studio.jpg` shows small versions of the nine photos. `split.webp` shows the Glenfinnan photo by S. Perquin with changed light, CC BY-SA 4.0. `participant.jpg` shows the Dark Hedges photo by Colin Park with changed light, CC BY-SA 2.0. The others show the two demo scenes | this file |
| The demo video: `docs/demo.mp4` | Made from the app. Music: "Snowdrop" by Kevin MacLeod, shortened. It shows the nine photos listed below, cropped and with changed light. The voice is AI-generated (Kokoro, Apache 2.0). The video is shared under CC BY-SA 4.0 | this file |
| Pictures inside `public/results/sample.mjs` | Made by code: the blank rectangle and simulated pictures | this file |

**Edited CC BY-SA photos stay CC BY-SA.** That includes the crops here and every warm, cold or otherwise edited version that the app or the study makes of them: whoever shares one has to credit the author, say that it was changed, and use the same license.

Every scene and track added to `library/` needs a source and a license in its manifest. `node tools/library.mjs check` fails without them. The last page of a study shows them as credits, so an approved item must have its title, author and links in the form that the tool describes.

## Photos and music, file by file

The photos were cropped to 1280 x 720. The tracks were cut to 15 seconds, set to the same loudness and faded at both ends. More details: [library/CREDITS.md](library/CREDITS.md).

| File | Original | Author | License |
|---|---|---|---|
| `library/scenes/gloucester.png` | [Gloucester cathedral cloister 02.jpg](https://commons.wikimedia.org/wiki/File:Gloucester_cathedral_cloister_02.jpg) | David James (Double0sable) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `library/scenes/glenfinnan.png` | [Jacobite Steam Train passing Glenfinnan Viaduct (2025) (1).jpg](https://commons.wikimedia.org/wiki/File:Jacobite_Steam_Train_passing_Glenfinnan_Viaduct_%282025%29_%281%29.jpg) | S. Perquin | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `library/scenes/goathland.png` | [Goathland Railway Station.jpg](https://commons.wikimedia.org/wiki/File:Goathland_Railway_Station.jpg) | Misterweiss | Public domain |
| `library/scenes/leadenhall.png` | [Leadenhall Market In London - Feb 2006 rotated.jpg](https://commons.wikimedia.org/wiki/File:Leadenhall_Market_In_London_-_Feb_2006_rotated.jpg) | Diliff | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5) |
| `library/scenes/liege.png` | [Liège - Gare des Guillemins (49356710456).jpg](https://commons.wikimedia.org/wiki/File:Li%C3%A8ge_-_Gare_des_Guillemins_%2849356710456%29.jpg) | Fred Romero from Paris, France | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) |
| `library/scenes/bradbury.png` | [Bradbury Atrium.jpg](https://commons.wikimedia.org/wiki/File:Bradbury_Atrium.jpg) | Stephen Weissberger | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `library/scenes/dark-hedges.png` | [Dark Hedges near Armoy, Co Antrim.jpg](https://commons.wikimedia.org/wiki/File:Dark_Hedges_near_Armoy%2C_Co_Antrim.jpg) | Colin Park | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) |
| `library/scenes/hobbiton.png` | [Hobbiton Movie Set, Matamata.jpg](https://commons.wikimedia.org/wiki/File:Hobbiton_Movie_Set%2C_Matamata.jpg) | Andres Iga | [CC0](http://creativecommons.org/publicdomain/zero/1.0/deed.en) |
| `library/scenes/fort-bard.png` | [Fort Bard, AO, Italy.jpg](https://commons.wikimedia.org/wiki/File:Fort_Bard%2C_AO%2C_Italy.jpg) | Ypetrachenko | [CC BY-SA 3.0](http://creativecommons.org/licenses/by-sa/3.0/) |
| `library/tracks/calm-1.mp3` | [MacLeod, Kevin - Snowdrop.ogg](https://commons.wikimedia.org/wiki/File:MacLeod%2C_Kevin_-_Snowdrop.ogg) | Kevin MacLeod | [CC BY 3.0 us](https://creativecommons.org/licenses/by/3.0/us/deed.en) |
| `library/tracks/calm-2.mp3` | [Kevin MacLeod - 01 - Meditation Impromptu 01.ogg](https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_-_01_-_Meditation_Impromptu_01.ogg) | Kevin MacLeod | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) |
| `library/tracks/calm-3.mp3` | [Kevin MacLeod - 02 - Meditation Impromptu 02.ogg](https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_-_02_-_Meditation_Impromptu_02.ogg) | Kevin MacLeod | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) |
| `library/tracks/tense-1.mp3` | [The Voices (MacLeod, Kevin) (ISRC USUAN1100046).oga](https://commons.wikimedia.org/wiki/File:The_Voices_%28MacLeod%2C_Kevin%29_%28ISRC_USUAN1100046%29.oga) | Kevin MacLeod | [CC BY 3.0 us](https://creativecommons.org/licenses/by/3.0/us/deed.en) |
| `library/tracks/tense-2.mp3` | [Scp x1x (Gateway to Hell) by Kevin MacLeod.ogg](https://commons.wikimedia.org/wiki/File:Scp_x1x_%28Gateway_to_Hell%29_by_Kevin_MacLeod.ogg) | Kevin MacLeod | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
| `library/tracks/tense-3.mp3` | [SCP-x7x (6th Floor) by Kevin MacLeod.ogg](https://commons.wikimedia.org/wiki/File:SCP-x7x_%286th_Floor%29_by_Kevin_MacLeod.ogg) | Kevin MacLeod | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) |
