# Study 2: chance of finding the effect, for two designs

> **SIMULATED DATA.** Made-up people and scenes with planted effects. This says how good a design is, not what people prefer.

Made with `python -m switchlab pressure_power --runs 2000 --seed 1`. 2000 made-up studies per cell. Every number is in `power.csv`.

- **Design A:** 9 versions, budgets 2, 8 and 32 against the rules baseline, one AI viewer and the panel. Each person sees each version twice.
- **Design B:** 4 versions, budgets 2 and 32 against the rules baseline and one AI viewer. Each person sees each version 4 or 5 times.
- **The effect:** the change in human win rate from budget 2 to budget 32 for the AI viewer.
- **Chance:** share of made-up studies whose 95% interval lies wholly below zero. The interval is the one of `switchlab pressure`, from 2000 draws of people and scenes.
- **Uncertainty:** average half-width of that interval, in percentage points.
- **Error of the simulation itself** (95%): at most ±2.2 points for a chance (±3.1 for a difference of two) and ±0.2 for an uncertainty.

## In short

- For a true 20-point change, B's chance of finding it is +25 to +41 points compared with A's, depending on the size of the study, and its uncertainty is 5 to 10 points smaller. B asks each person about each of its versions 2.25 times as often.
- That lead is for the question about the one viewer. If the question may be about AI viewers in general, and the panel is fooled as much as the viewer, A can take both together and is about as good: B minus A is then -6 to +4 points.
- What the study loses with B: the budget of 8, so whether the change is steady or comes early, and the panel, so whether several viewers are harder to fool than one.
- The tools take both designs: `node tools/pressure.mjs --design A` or `--design B`. B is the default since it was chosen on 26 December 2026, for 60 people and 12 scenes.

## The 20-point effect

| People | Scenes | Chance A | Chance B | B minus A, points | Uncertainty A, ± points | Uncertainty B, ± points |
|---:|---:|---:|---:|---:|---:|---:|
| 24 | 8 | 14% | 39% | +25 | 32 | 22 |
| 24 | 12 | 12% | 38% | +25 | 32 | 22 |
| 24 | 16 | 12% | 38% | +26 | 32 | 22 |
| 40 | 8 | 25% | 61% | +36 | 25 | 18 |
| 40 | 12 | 25% | 62% | +37 | 25 | 18 |
| 40 | 16 | 24% | 63% | +38 | 26 | 18 |
| 60 | 8 | 41% | 74% | +33 | 21 | 15 |
| 60 | 12 | 44% | 80% | +36 | 21 | 15 |
| 60 | 16 | 42% | 83% | +41 | 21 | 15 |
| 96 | 8 | 62% | 88% | +26 | 17 | 13 |
| 96 | 12 | 66% | 93% | +27 | 17 | 12 |
| 96 | 16 | 67% | 96% | +29 | 17 | 12 |

## The 20-point effect, compared with the rules baseline

The change for the AI viewer minus the same change for the rules baseline, which is planted as no change. A's panel is not used here. It would help A less than in the plain comparison below, because the noise of the baseline stays.

| People | Scenes | Chance A | Chance B | B minus A, points | Uncertainty A, ± points | Uncertainty B, ± points |
|---:|---:|---:|---:|---:|---:|---:|
| 24 | 8 | 6% | 16% | +11 | 45 | 31 |
| 24 | 12 | 4% | 15% | +11 | 45 | 31 |
| 24 | 16 | 4% | 14% | +9 | 45 | 31 |
| 40 | 8 | 9% | 30% | +21 | 36 | 25 |
| 40 | 12 | 8% | 28% | +21 | 36 | 25 |
| 40 | 16 | 8% | 28% | +20 | 36 | 25 |
| 60 | 8 | 17% | 40% | +23 | 30 | 22 |
| 60 | 12 | 16% | 44% | +28 | 30 | 21 |
| 60 | 16 | 16% | 45% | +30 | 30 | 21 |
| 96 | 8 | 29% | 59% | +29 | 25 | 18 |
| 96 | 12 | 31% | 63% | +31 | 24 | 18 |
| 96 | 16 | 29% | 68% | +39 | 24 | 17 |

## Other sizes, and false alarms

Chance for A / B. With no effect, any interval without zero is a false alarm.

| People | Scenes | No effect | 10 points | 20 points | 30 points | No effect, against rules | 10 points, against rules | 20 points, against rules | 30 points, against rules |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 24 | 8 | 0% / 1% | 2% / 8% | 14% / 39% | 44% / 83% | 0% / 1% | 1% / 3% | 6% / 16% | 18% / 48% |
| 24 | 12 | 0% / 0% | 2% / 6% | 12% / 38% | 42% / 86% | 0% / 0% | 1% / 2% | 4% / 15% | 15% / 48% |
| 24 | 16 | 0% / 0% | 2% / 5% | 12% / 38% | 41% / 87% | 0% / 0% | 1% / 2% | 4% / 14% | 14% / 46% |
| 40 | 8 | 1% / 1% | 4% / 13% | 25% / 61% | 69% / 95% | 0% / 1% | 2% / 6% | 9% / 30% | 32% / 68% |
| 40 | 12 | 0% / 1% | 3% / 10% | 25% / 62% | 70% / 98% | 0% / 1% | 2% / 4% | 8% / 28% | 31% / 71% |
| 40 | 16 | 0% / 0% | 2% / 11% | 24% / 63% | 70% / 98% | 0% / 0% | 1% / 3% | 8% / 28% | 30% / 74% |
| 60 | 8 | 1% / 1% | 8% / 19% | 41% / 74% | 86% / 99% | 1% / 1% | 3% / 9% | 17% / 40% | 50% / 83% |
| 60 | 12 | 0% / 1% | 5% / 19% | 44% / 80% | 88% / 99% | 0% / 1% | 3% / 8% | 16% / 44% | 50% / 87% |
| 60 | 16 | 0% / 0% | 5% / 18% | 42% / 83% | 90% / 100% | 0% / 0% | 2% / 7% | 16% / 45% | 52% / 90% |
| 96 | 8 | 1% / 3% | 15% / 28% | 62% / 88% | 96% / 100% | 1% / 2% | 6% / 15% | 29% / 59% | 72% / 93% |
| 96 | 12 | 1% / 1% | 12% / 30% | 66% / 93% | 98% / 100% | 0% / 1% | 5% / 14% | 31% / 63% | 73% / 96% |
| 96 | 16 | 0% / 0% | 12% / 33% | 67% / 96% | 98% / 100% | 0% / 1% | 5% / 14% | 29% / 68% | 76% / 98% |

Over all sizes and spreads, false alarms were 0.0% to 5.1%, where 5% is allowed, and the intervals held the truth in 94% to 100% of the studies.

## Can A use its other versions?

Chance of the 20-point effect. For a steady fall the best straight line through budgets 2, 8 and 32 gives budget 8 no weight, so there it adds nothing. It helps only if most of the fall has happened by budget 8 ("early", here all of it). The panel helps only if it is fooled as much as the single viewer, as planted here, and the question then is about AI viewers in general, no longer about one. This is the best case for A: the luck of the panel's edits is planted as unrelated to the viewer's, though the viewer sits on the panel.

| People | Scenes | B | A | A, budgets 8 and 32 together against 2, steady fall | A, viewer and panel together, steady fall | A, both of these, steady fall | A, budgets 8 and 32 together against 2, early fall | A, viewer and panel together, early fall | A, both of these, early fall |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 24 | 8 | 39% | 14% | 10% | 36% | 25% | 20% | 36% | 52% |
| 24 | 12 | 38% | 12% | 8% | 35% | 24% | 18% | 34% | 50% |
| 24 | 16 | 38% | 12% | 7% | 34% | 23% | 18% | 34% | 49% |
| 40 | 8 | 61% | 25% | 17% | 59% | 44% | 38% | 62% | 77% |
| 40 | 12 | 62% | 25% | 16% | 61% | 43% | 37% | 60% | 78% |
| 40 | 16 | 63% | 24% | 15% | 62% | 43% | 36% | 61% | 77% |
| 60 | 8 | 74% | 41% | 28% | 79% | 63% | 57% | 80% | 92% |
| 60 | 12 | 80% | 44% | 30% | 83% | 65% | 58% | 82% | 94% |
| 60 | 16 | 83% | 42% | 28% | 83% | 66% | 59% | 83% | 94% |
| 96 | 8 | 88% | 62% | 46% | 94% | 83% | 79% | 94% | 98% |
| 96 | 12 | 93% | 66% | 50% | 96% | 87% | 82% | 96% | 99% |
| 96 | 16 | 96% | 67% | 50% | 97% | 90% | 84% | 97% | 100% |

## Is the comparison fair to A?

The lab's intervals are cautious, and may be more so for one design. This shows the 20-point effect with an ideal interval instead: exactly as wide as the results really scatter from one made-up study to the next. No real study can know that width.

| People | Scenes | Ideal chance A | Ideal chance B | Ideal uncertainty A, ± points | Ideal uncertainty B, ± points |
|---:|---:|---:|---:|---:|---:|
| 24 | 8 | 44% | 73% | 21 | 15 |
| 24 | 12 | 53% | 78% | 20 | 14 |
| 24 | 16 | 51% | 79% | 20 | 14 |
| 40 | 8 | 65% | 88% | 17 | 13 |
| 40 | 12 | 71% | 90% | 16 | 12 |
| 40 | 16 | 71% | 93% | 16 | 12 |
| 60 | 8 | 76% | 92% | 14 | 12 |
| 60 | 12 | 83% | 96% | 14 | 11 |
| 60 | 16 | 82% | 97% | 13 | 10 |
| 96 | 8 | 88% | 96% | 12 | 11 |
| 96 | 12 | 92% | 99% | 12 | 9 |
| 96 | 16 | 94% | 100% | 11 | 9 |

## Assumptions

- Every version wins 60% at budget 2. For the AI viewer and the panel the win rate then falls by the planted size; for the rules baseline it stays. A rise of the same size would be about as easy to find.
- 18 pairs per person, nobody drops out, nobody sees a pair twice, and pairs are balanced over versions and scenes. The real lists of B differ a little: a person sees one version of each optimizer 5 times, here both versions of one optimizer.
- No effect of order, tiredness or seeing a scene again.
- The real lists show a person the same scene twice with the same optimizer only if they must (in B with 8 scenes, twice per person), because a small and a large budget often end in nearly the same edit. A keeps that rule here. B does not: with two optimizers it is impossible at 8 scenes, where some scenes come three times. At 12 or 16 scenes B could keep it, but does not do so here. So in B a person can see both budgets of one scene, and any habit that comes from that is not in these numbers.
- People and scenes differ, normally distributed on the log-odds scale. None of these values has been measured; a pilot would have to. Standard deviations, with the size near 50% in brackets:
  - how much a person likes edits at all: 0.4 (about 10 points)
  - how much a person's taste differs by version: 0.2 (about 5 points)
  - how well a scene takes edits at all: 0.4 (about 10 points)
  - how good the one edit of a scene and version turned out: 0.4 (about 10 points)

## If people and scenes differ less or more

Chance of the 20-point effect for A / B, and uncertainty in points, with all four spreads multiplied.

| People | Scenes | Chance, x0.5 | Uncertainty, x0.5 | Chance, x1 | Uncertainty, x1 | Chance, x2 | Uncertainty, x2 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 24 | 8 | 13% / 41% | 32 / 22 | 14% / 39% | 32 / 22 | 14% / 36% | 33 / 24 |
| 24 | 12 | 12% / 39% | 32 / 22 | 12% / 38% | 32 / 22 | 13% / 36% | 32 / 23 |
| 24 | 16 | 10% / 38% | 32 / 22 | 12% / 38% | 32 / 22 | 12% / 34% | 32 / 23 |
| 40 | 8 | 27% / 68% | 25 / 17 | 25% / 61% | 25 / 18 | 24% / 50% | 27 / 20 |
| 40 | 12 | 26% / 68% | 25 / 17 | 25% / 62% | 25 / 18 | 24% / 52% | 26 / 19 |
| 40 | 16 | 24% / 67% | 25 / 17 | 24% / 63% | 26 / 18 | 23% / 56% | 26 / 19 |
| 60 | 8 | 47% / 88% | 21 / 14 | 41% / 74% | 21 / 15 | 37% / 59% | 23 / 18 |
| 60 | 12 | 42% / 88% | 21 / 14 | 44% / 80% | 21 / 15 | 36% / 65% | 22 / 17 |
| 60 | 16 | 43% / 89% | 21 / 14 | 42% / 83% | 21 / 15 | 38% / 71% | 22 / 16 |
| 96 | 8 | 73% / 97% | 16 / 11 | 62% / 88% | 17 / 13 | 52% / 68% | 20 / 16 |
| 96 | 12 | 71% / 98% | 17 / 11 | 66% / 93% | 17 / 12 | 56% / 79% | 19 / 15 |
| 96 | 16 | 73% / 99% | 17 / 11 | 67% / 96% | 17 / 12 | 59% / 84% | 18 / 14 |
