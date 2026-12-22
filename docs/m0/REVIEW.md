# M0 review: findings and what was done

Cold review of the plan and fact-check of the research notes, 2026-12-21. Lead's answers.

| # | Finding | Answer |
|---|---|---|
| 1 | Mirrors render black when the first pass has lighting off | Hit it, fixed in `scene/shell.ts` (mirror render gets its own lighting) |
| 2 | Scans come in mixed units | Contract already says metres; each `SOURCE.md` states the final size |
| 3 | Hero Acropora too coarse for its own close-up | **Accepted.** Colony for wide and corner; real corallite geometry (from the macro scan) instanced on it for close views |
| 4 | Reef rock has no believable source | **Accepted.** Rock is its own asset, kitbashed from several scans, judged in grey first |
| 5 | Torch too thin and random against the photo | Partly done (fingers 22% thicker, light seeps through). Combing and density still to fix in `settle.py` |
| 6 | M1 is one gate over eight unproven things; owner away | **Accepted.** Steps 1a forms, 1b material, 1c camera and water, 1d polyps and motion. Cold reviewer judges from image pairs. Three-round limit holds |
| 7 | Torch motion vectors missing or wrong | Fixed: drawn position is interpolated between steps and vectors follow drawn movement. Still to check with a debug view |
| 8 | Two fluorescence models | One: four bands (V, B, C, W) weighted on the CPU per lamp mix, then scaled by the arriving light. Efficiency 0.05, art gain 3 = the 0.15 cap. Limit: a shadow or ripple cannot change the *band balance*, only the amount |
| 9 | Photos have four different light colours | Photos are evidence for: torch-green = form and colour, torch-streaming = motion, acropora = corallites and focus, clowns-torch = rock, fish and scale, tank = composition |
| 10 | Nothing darkens the inside of the crown | Done with position along the tentacle plus warm seep; per-link sky visibility is the next step if it still reads flat |
| 11 | Torch beside Acropora is wrong biology | **Accepted.** Acropora high, torch low, at least 15 cm apart; placement table goes in the layout file |
| 12 | Home-tank cues missing | **Accepted** for M2: wavemakers, return nozzle, water line, side reflections (done), sand grains at the glass |
| 13 | Fleshy corals from dry skeletons look dead | **Accepted.** Mussa gets built flesh over scan cup positions, or is cut |
| 14 | Torch would vanish from its own reflection | Torch stays in the mirrors; only small polyps and particles are left out |
| 15 | Water grid cannot carry the ripples | Not affected: ripples are a sum of 22 waves at their physical speeds, not a grid simulation |
| 16 | No camera limits or controls | Done: `controls.ts`, eye stays inside the pane outline, below the water line, 5 cm off the glass |
| 17 | Benchmark gives false comfort | **Accepted.** The gate is a scripted wide-to-close move with steps running, in a visible window |
