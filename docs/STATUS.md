# Status, 2026-12-21

Run it: `npm run dev`, then open http://localhost:5340 in desktop Chrome (WebGPU).

| Milestone | State |
|---|---|
| M0 research, plan review | Done: `docs/m0/`, 17 review findings answered |
| M1 one corner beside photos | Torch, table Acropora and zoanthids render well. Real rock and the cold review are outstanding, so no go/no-go yet |
| M2 whole tank | Layout, controls, water, lamp and hardware work. 1 of 5 rocks in; sand outstanding |
| M3 fish | Clownfish pair, yellow tang and 7 chromis swim in the tank; feeding and night wired. Clownfish head still in repair; motion not yet watched live |
| M4 reef and light | All 8 corals placed. Day, evening blue and moonlight work |
| M5 review and stability | Not started |

## Checks

- `npx vitest run`: 28 pass
- `node tools/controls.mjs`: real mouse, wheel and keys; all pass
- `node tools/soak.mjs --minutes 20`: long run for leaks, errors and lost fish. Only tried for 1.5 minutes so far
- `node tools/gate.mjs`: performance over a scripted move. No valid figure yet: the Mac has been busy with Blender during every run

## For the owner

Nothing needs your yes so far.
