# Participant pages

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: A calm, clear page where a stranger can finish the study on their own in about six minutes.

Done means:
- Flow: what this is and consent, confirm 18 or older, headphone and volume check, one practice scene, 12 scenes with one attention check, the recognition question for each of the 12 scenes, thank you with the withdrawal code.
- Each scene shows the image, plays its sound once, then opens "How inviting does this place feel?" and "How bright does this place look?", 1 to 10. The order of the two questions stays the same within a person and is varied between people.
- The next image and sound are loaded before the scene starts, so there is no delay or flash. Refreshing continues at the right place. If playback fails, it says so and records it.
- `ms` starts when the scene and its sound start, not when the rating buttons unlock. A browser test proves it: `ms` is at least the length of the sound.
- When `next` returns `attention`, the page shows its instruction as written, with the numbers 1 to 10, before the next scene, and posts `{code, choice}` to `/api/study/attention`. If a technical error prevents an answer, it posts `{code, technical_error: true}` and the study goes on. A browser test covers both.
- After the last rating, `next` returns `trial: null` and `recognition: {id, image, question, done}`. The page shows that image without sound, the question as written and the answers Yes, No and Not sure, then posts `{code, id, recognized}` with `yes`, `no` or `not_sure` to `/api/study/recognize`, and asks `next` again. `done` of `total` scenes are answered. Before all ratings are saved, `recognition` is null and the server refuses these answers. They can't be changed later and never change a rating.
- When `recognition` is null as well, the thank-you page follows. The person has finished once the ratings are saved: the withdrawal code is already visible during these questions, and if an image can't be shown or the study closes meanwhile, the page goes on to the thank-you page. A browser test covers the questions, a refresh halfway through them and that no sound plays.
- Nothing on the page, in the page source or in network requests reveals the condition or that some images only differ in sound.
- Works by keyboard and at 390 px, with contrast of 4.5 or better and respect for reduced motion.
- `npm run e2e` includes a complete run and a refresh in the middle. It fails if the rating buttons unlock before the sound finishes.

Limits: Dark, quiet look in line with the Studio. No countdowns, no scores, no hints about what a good answer is. The consent text is a draft for Kushagra to approve.
Owns: `public/study/**`, its e2e tests.
Route type: ui. Depends on: T05.
