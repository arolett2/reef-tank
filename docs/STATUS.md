# Status, 2026-12-22 (night)

Run it: `npm run dev`, then open http://localhost:5340 in desktop Chrome (WebGPU).

| Milestone | State |
|---|---|
| M0 research, plan review | Done: `docs/m0/`, 17 review findings answered |
| M1 one corner beside photos | Cold review rounds 1 and 2 said **no-go** (round 2: coral 3.5-6.5, tank 5-6.5, fish 3.5-6.5 out of 10). Last repairs under way; round 3 is the final one, then the owner looks |
| M2 whole tank | Built: all rock, sand, glass, water, equipment. Frame-rate target **not confirmed**, see below |
| M3 fish | Clownfish pair, yellow tang, 7 chromis. Watched live: feeding and follow-a-fish both work. Tang and chromis rebuilt; skin, eyes and fin edges in a last repair round |
| M4 reef and light | All 8 corals placed. Day, evening blue and moonlight work; polyps fold at night |
| M5 review and stability | Controls pass. Still open: final review, 20-minute run, load time, speed |

## Checks

- `npx vitest run`: 40 pass
- `node tools/controls.mjs`: real mouse, wheel and keys; all pass
- `node tools/follow.mjs`, `node tools/film.mjs --view wide --feed 2`: live follow and feeding
- `node tools/gate.mjs`: speed over a scripted move at 2560x1440. Last fair reading, 12-21 23:52: p50 14.0, p95 15.0, p99 16.1 ms (target: 95% under 20). The scene has grown since, so **repeat it**. Other work holds the GPU until about 09:00 on 12-22
- `node tools/soak.mjs --minutes 20`: only tried for 1.5 minutes

## For the owner

Nothing needs your yes so far.
