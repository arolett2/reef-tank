# Status, 2026-12-21

Run it: `npm run dev`, then open http://localhost:5340 in desktop Chrome (WebGPU).

| Milestone | State |
|---|---|
| M0 research, plan review | Done: `docs/m0/`, 17 review findings answered |
| M1 one corner beside photos | Real rock in. Table Acropora is mid-repair, so the cold review and go/no-go wait for it |
| M2 whole tank | Real sand and 4 of 5 rocks in, corals seated on them. Rock 3 (right side) outstanding |
| M3 fish | Clownfish pair, yellow tang and 7 chromis swim in the tank; feeding and night wired. Clownfish head still in repair; motion not yet watched live |
| M4 reef and light | All 8 corals placed. Day, evening blue and moonlight work |
| M5 review and stability | Not started |

## Checks

- `npx vitest run`: 28 pass
- `node tools/controls.mjs`: real mouse, wheel and keys; all pass
- `node tools/soak.mjs --minutes 20`: long run for leaks, errors and lost fish. Only tried for 1.5 minutes so far
- `node tools/gate.mjs`: performance over a scripted move at 2560x1440. Provisional: p50 14.0 ms, p95 15.0 ms (target under 20) with Blender running. Later readings were 3 times slower with more Blender jobs; repeat on a quiet Mac. One 785 ms stall mid-move is unexplained

## For the owner

Nothing needs your yes so far.
