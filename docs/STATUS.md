# Status, 2026-12-23

Run it: `npm run dev`, then open http://localhost:5340 in desktop Chrome (WebGPU).

| Milestone | State |
|---|---|
| M0 research, plan review | Done: `docs/m0/`, 17 review findings answered |
| M1 one corner beside photos | Three cold review rounds, all **no-go** beside real photos (last: coral 4.5-7, tank 5-6.5, fish 4-6.5 out of 10), each round clearly better than the one before. Look tuning has stopped; **your verdict decides** |
| M2 whole tank | Built: all rock, sand, glass, water, equipment. Frame-rate target **met**, see below |
| M3 fish | Clownfish pair, yellow tang, 7 chromis. Watched live: feeding and follow-a-fish both work. The tang is the weakest: flat, one yellow |
| M4 reef and light | All 8 corals placed. Day, evening blue and moonlight work; polyps fold at night |
| M5 review and stability | Final review done (same as M1 round 3), controls pass, production build works. Speed and load time measured 12-22. Still open: 20-minute run |

## Checks

- `npx vitest run`: 40 pass
- `node tools/controls.mjs`: real mouse, wheel and keys; all pass
- `node tools/follow.mjs`, `node tools/film.mjs --view wide --feed 2`: live follow and feeding
- `node tools/gate.mjs`: speed over a scripted move at 2560x1440. 12-22 12:20, GPU otherwise idle, two runs: p50 15.8, p95 17.4, p99 19.4 ms (target: 95% under 20), **pass**, thin margin. `--headed` (opens a window): 958 frames, none over 17.8 ms. The two 0.5-0.8 s spikes in the off-screen mode did not appear in a window or at normal pacing; cause not traced
- 4K full screen: close-ups ran at 30 fps, so drawing is now capped at 1440p worth of pixels (decision 43); after it no frame over 30 ms
- Load: 3.8 s to first picture (three fresh browsers, dev server, files already in the Mac's cache)
- After the cap (decision 43): type check, 4K timing, `vitest` (40 pass) and `npm run build` are good. **Still to repeat, uses the GPU:** `gate`
- `node tools/soak.mjs --minutes 20`: **still to do**, only tried for 1.5 minutes. The owner paused testing on 12-22 because it got in the way: run it hidden, when they say they are away

- Loading, 12-22: 275 MB before the first picture became 41 MB; the other 94 MB (close-up models) follows by itself. First visit from a new browser at 100 Mbit: 8.7 s to the first picture, all detail about 8 s later, slowest frame meanwhile 33 ms. Later visits 3 to 4 s on this Mac
- A browser's first visit also had to build about 170 graphics programs, 20 s one after another whatever the connection. They are now built side by side: 23 s became 5.6 s with instant download
- `node tools/pack-check.mjs` compares the packed shapes with their originals. With this build `controls` and `vitest` pass, and eight fixed views look the same as before. `gate` was not repeated

- Also a private artifact since 12-23: (a private page) . To update it: `npm run build`, then upload `dist/` without `packed.json` in parts under 64 MB, removing the old `assets/index-*.js`. A public link would not work: claude.ai does not give `.glb` and `.bin` files to public visitors

- Behind-the-scenes tour, 12-23: all nine steps and their controls run without errors at 1440x810; opening, three steps and layout checked at 390x844. Three reviewers and three skeptics: 18 findings, all fixed but one (the explainer link in the last step opens only for the owner). `controls` and `vitest` pass. Other test browsers were using the GPU, so `gate` was not repeated; old and new were timed in turns instead (decision 50)

## For the owner

**Behind the scenes:** the button in the tank, or add `#behind-the-scenes` to the address (`#behind-the-scenes-fish` for one step: set, shapes, paint, light, coral, fish, water, darkroom, build).

**Learn the project:** (a private page) (private to you). Source in `docs/explainer`; after changing code it quotes, run `node docs/explainer/build.mjs`.

**Known bug, not fixed:** the drifting specks never appear, which is part of why the water looks empty. The two-line fix is the last exercise on that page (decision 41).

Nothing needs your yes. Pictures: `artifacts/final` (current), `artifacts/m1-review3` (what the last reviewers saw, plus `evening` and `moon`).

Biggest remaining gaps to a photo, from the last review: fish skin and fins look like plastic, above all the tang; torch tentacles let too little light through; the water is empty and its surface dull; light is too even; corals are cut off at the sand in a clean line.
