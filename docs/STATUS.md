# Status, 2026-12-22 (night)

Run it: `npm run dev`, then open http://localhost:5340 in desktop Chrome (WebGPU).

| Milestone | State |
|---|---|
| M0 research, plan review | Done: `docs/m0/`, 17 review findings answered |
| M1 one corner beside photos | Three cold review rounds, all **no-go** beside real photos (last: coral 4.5-7, tank 5-6.5, fish 4-6.5 out of 10), each round clearly better than the one before. Look tuning has stopped; **your verdict decides** |
| M2 whole tank | Built: all rock, sand, glass, water, equipment. Frame-rate target **not confirmed**, see below |
| M3 fish | Clownfish pair, yellow tang, 7 chromis. Watched live: feeding and follow-a-fish both work. The tang is the weakest: flat, one yellow |
| M4 reef and light | All 8 corals placed. Day, evening blue and moonlight work; polyps fold at night |
| M5 review and stability | Final review done (same as M1 round 3), controls pass, production build works. Still open: speed, 20-minute run, load time |

## Checks

- `npx vitest run`: 40 pass
- `node tools/controls.mjs`: real mouse, wheel and keys; all pass
- `node tools/follow.mjs`, `node tools/film.mjs --view wide --feed 2`: live follow and feeding
- `node tools/gate.mjs`: speed over a scripted move at 2560x1440. Last fair reading, 12-21 23:52: p50 14.0, p95 15.0, p99 16.1 ms (target: 95% under 20). The scene has grown since, so **repeat it**. Other work holds the GPU until about 09:00 on 12-22
- `node tools/soak.mjs --minutes 20`: only tried for 1.5 minutes

## For the owner

**Learn the project:** (a private page) (private to you). Source in `docs/explainer`; after changing code it quotes, run `node docs/explainer/build.mjs`.

**Known bug, not fixed:** the drifting specks never appear, which is part of why the water looks empty. The two-line fix is the last exercise on that page (decision 41).

Nothing needs your yes. Pictures: `artifacts/final` (current), `artifacts/m1-review3` (what the last reviewers saw, plus `evening` and `moon`).

Biggest remaining gaps to a photo, from the last review: fish skin and fins look like plastic, above all the tang; torch tentacles let too little light through; the water is empty and its surface dull; light is too even; corals are cut off at the sand in a clean line.
