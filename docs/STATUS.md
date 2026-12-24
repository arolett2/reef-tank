# Status, 2026-12-23

The tank works from end to end. Beside photographs of real tanks it does not pass for one: three rounds of review by fresh reviewers all ended in **not yet**. The last scores out of 10 were 4.5 to 7 for coral, 5 to 6.5 for the tank and 4 to 6.5 for the fish. They were given on 12-22; the pictures have changed since and were not scored again.

| Part | State |
|---|---|
| Tanks | Two: the home reef (120 x 50 x 60 cm) and a small one (60 x 45 x 45 cm, `?tank=nano`) |
| Coral | Eight species and the torch coral, whose tentacles make room for fish |
| Fish | Clownfish pair, yellow tang, seven chromis. They feed, flee, sleep, and steer round rock, coral and pumps |
| Light | Day, evening blue, moonlight. At night the soft corals draw in and the stony corals open their polyps |
| Learning | The [explainer](explainer) and the behind-the-scenes tour, nine steps (`src/backstage`) |

## Measured

On 12-23 and 12-24, on one computer, an Apple M5 Pro, in Chromium without a window, with the packed build. Other work was running at the same time, so the times are rougher than they look.

| What | Result |
|---|---|
| Download before the first picture | 9.7 MB (small tank 5.8 MB) |
| Download in all, with close-up detail | 124.3 MB |
| Size of the built site | 128 MB, and 7 MB more for the explainer |
| First visit at 100 Mbit a second | 2.7 s to the first picture, 11.7 s until all detail is there |
| Frame time at 2560 x 1440, one coral close up (`tools/compare-speed.mjs`) | About 18 ms, 1.5% longer than in the version before the code was reorganised. Two runs of that older version differed by 0.6% |
| Scripted camera move at 2560 x 1440, 16 s (`tools/gate.mjs`) | Goal: 95% of the frames within 20 ms. Three runs: 18.0 and 18.6 ms, and 31.9 ms, which misses it. The older version varied more in the same minutes: 19.2 and 91.7 ms |

The camera move should be measured again on a computer that is doing nothing else.

On a 4K screen close-ups ran at 30 frames a second in an early version. Since then no more pixels are drawn than 2560 x 1440 holds, and the browser stretches the rest (decision 43).

## Tested

- `npm test`: 304 tests pass
- `npm run check`: types and formatting
- `node tools/controls.mjs`: mouse, wheel, keys and buttons in a real browser
- `node tools/pack-check.mjs`: the packed models match the originals
- The tour: all nine steps open without errors in both tanks. Its single controls were not all tried on this version
- `node tools/soak.mjs --minutes 6`: every button in every light, no growing memory, 47 to 59 frames a second at 1280 x 720

## Never tested

- A 20-minute run of this version (`node tools/soak.mjs --minutes 20`). Leaks or stalls that take minutes to show would not have been seen
- A real phone or a touch screen
- Windows, or any graphics card other than the M5 Pro's
- Firefox and Safari
- The models of the tang and the chromis against photographs of real ones

## Limits of the picture

Choices, because the cure costs too much or was likely to look worse:

- The water surface is dull when seen from below
- There are no shafts of light in the water
- The front glass is perfectly clean
- The tentacles of the torch coral let too little light through

Shortcomings:

- Fish skin and fins look a little like plastic, above all on the tang, which is flat and of one yellow
- The light is too even
- Mouths and gills move, but only a little

## Other limits

- After you leave the tour the tank runs about 7% slower until the page is loaded again (decision 49)
- The small tank has the words of the home reef in its tour
- Six corals have feet made for the rock they stand on; elsewhere the foot may not fit ([ARCHITECTURE.md](ARCHITECTURE.md#good-to-know))
- Some shaders lean on the insides of three.js 0.187. An update has to go through the list in `src/render/three-private.ts`
