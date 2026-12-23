# Status, 2026-12-23

| Milestone | State |
|---|---|
| M0 research and plan review | Done: [`docs/m0`](m0), 17 review findings answered |
| M1 one corner beside photos | Three review rounds by fresh reviewers. Each was clearly better than the last, but all ended in **not yet** beside real photos. Last scores out of 10: coral 4.5 to 7, tank 5 to 6.5, fish 4 to 6.5 |
| M2 whole tank | Built: rock, sand, glass, water, equipment. Frame-rate target met, see below |
| M3 fish | Clownfish pair, yellow tang, 7 chromis; feeding and following a fish both work. The tang is the weakest: flat, one yellow |
| M4 reef and light | Eight corals and the torch coral placed. Day, evening blue and moonlight work; polyps fold at night |
| M5 review and stability | Controls, tests and the finished build pass. **Still open: the 20-minute run** |
| Extras | [Explainer](explainer), and the behind-the-scenes tour (`src/backstage`) |

## What was tested

All on one computer: an Apple M5 Pro, in Chrome or Playwright's Chromium.

- `npm test`: 40 pass
- `node tools/controls.mjs`: the real mouse, wheel and keys; all pass
- `node tools/gate.mjs`, a scripted camera move at 2560 x 1440 with nothing else using the graphics card, two runs: half the frames under 15.8 ms, 95% under 17.4, 99% under 19.4. The target was 95% under 20. Measured on 12-22; not repeated since
- On a 4K screen close-ups ran at 30 frames a second, so drawing is capped at 1440p worth of pixels (decision 43). After that no frame took over 30 ms
- First visit at 100 Mbit: 8.7 s to the first picture, all detail about 8 s later. Later visits take 3 to 4 s
- `node tools/pack-check.mjs`: the packed models match the originals
- The tour: all nine steps and their controls run without errors at 1440 x 810; opening it, three steps and the layout were checked at 390 x 844

## What was not tested

- `node tools/soak.mjs --minutes 20`: only tried for 1.5 minutes
- A real phone, or any graphics card other than the M5 Pro
- Browsers other than Chrome

## Known faults

- The drifting specks are never drawn, which is part of why the water looks empty. The two-line repair is the last exercise in the explainer (decision 41)
- After leaving the tour, the tank runs about 7% slower until the page is reloaded (decision 49)
- Beside photographs: fish skin and fins look like plastic, above all the tang; the torch tentacles let too little light through; the water surface is dull; the light is too even; corals meet the sand in a clean line
