# Decisions

Newest last. "Owner" = chosen by the person who asked for the tank. "Lead" = made by Claude, who had been told "please make your best decisions"; any of these can be overruled. A row that no longer holds says what changed it. Pictures named under `artifacts/` were working files and are not in this repository.

| # | Date | By | Decision | Why |
|---|---|---|---|---|
| 1 | 12-21 | Owner | Watch and lean in; home reef tank; free scans plus Blender; coral close-ups come first | Scope questions |
| 2 | 12-21 | Owner | Download the 17 CC0 files in m0/DOWNLOADS.md; keep 5 private reference photos, never published or used as textures | Approval |
| 3 | 12-21 | Owner | Daytime light is crisp white-blue; main torch coral is pale with green tips | Approval |
| 4 | 12-21 | Lead | Hero stony coral is Acropora hyacinthus USNM 251, not A. valenciennesi | The latter is one broken branch, seen in the Smithsonian viewer |
| 5 | 12-21 | Lead | Pavona cactus replaces plating Montipora; Seriatopora replaces Pocillopora; M. marshallensis becomes reef rock | Shapes checked in Smithsonian previews |
| 6 | 12-21 | Lead | Torch tentacle tips barely wider than the shaft, against the 5-6 mm estimate in CORAL.md | Reference photos |
| 7 | 12-21 | Lead | Tentacles move by a small GPU simulation, not a sine sway | Real lag, constant length, and fish can push them |
| 8 | 12-21 | Lead | Limits while working alone: nothing published, pushed or bought, and no downloads beyond decision 2 | Not covered by "best decisions" |
| 9 | 12-21 | Lead | Reference photos are kept privately, for comparison, and never published | They belong to their photographers |
| 10 | 12-21 | Lead | AgX tone curve | Neutral and ACES pushed the blues to purple; `artifacts/m1-b.png` |
| 11 | 12-21 | Lead | Lamp retuned: less violet and warm, a cyan channel added | First mix had more red than green, so whites went pink; owner asked for crisp white-blue |
| 12 | 12-21 | Lead | M1 split into four judged steps with a cold reviewer | Plan review: one gate over eight unproven things cannot say what failed |
| 13 | 12-21 | Lead | Acropora high, torch low, 15 cm or more apart | Torch corals sting neighbours |
| 14 | 12-21 | Lead | Evening and moonlight include eye adaptation (blue discounted, exposure opened) and a stronger coral glow (3.2x and 2.2x day) | Without it blue light only turns everything blue; `artifacts/modes.png`. The extra glow is artistic, beyond the physical estimate |
| 15 | 12-21 | Lead | Corals are seated by rays cast on the finished rock, not at hand-typed heights | Survives a changed rock; no floating or buried colonies |
| 16 | 12-21 | Lead | Lamp fades follow the clock, not the frame rate | With frames slowed to 1 per second a 6 s fade took a minute |
| 17 | 12-21 | Lead | Fill light raised from 0.30 to 0.52, stronger from below | Shaded rock went black; pale sand bounces light up in a real tank. `artifacts/m2-b` and `m2-c` |
| 18 | 12-21 | Lead | Mushrooms are smooth blue-purple Discosoma, not fingered Rhodactis | The model that was built; no reference photo of either is on disk |
| 19 | 12-22 | Lead | Acropora cups are baked one by one onto the finished colony (64k on the table, 52k on the purple one), with feet bent to the skin | The scan's triangles are wider than a cup; runtime guesses looked like pipes and thorns. `assets/corallite/colony.py`, re-run after any rebuild |
| 20 | 12-22 | Lead | Mussa and Goniastrea get modelled flesh over the scanned skeleton | Museum scans are bare skeleton; a living colony hides it |
| 21 | 12-22 | Lead | COLOR_0.r = 0 means dead rock: crust colour, no cups, no polyps | Colony bases are old skeleton |
| 22 | 12-22 | Lead | Red and green that the screen cannot show inside a blue lamp are still given to skin and flesh (`lost` in reef-light.ts), less in moonlight | Yellow and orange fish turned red under the evening lamp |
| 23 | 12-22 | Lead | Fill light at its physical size: sky 0.6, sand bounce about 1.3 (was 0.32 and 0.47); exposure 1.35 | White sand returns about half the lamp's light. Beside the tank photo ours was half as bright, with black rock. Replaces 17. `artifacts/m2-l` and `m2-m` |
| 24 | 12-22 | Lead | Torch tentacles drawn 20% thinner, flesh darker towards the root | Reference photos show fingers about ten times longer than wide |
| 25 | 12-22 | Lead | Opening view moved closer, so the tank fills 90% of the width | It is what the tank photo does; the dark room was wasted space |
| 26 | 12-22 | Lead | Frame-rate and long-run tests wait while other work has the GPU | It uses 100% of the GPU, so readings would mean nothing |
| 27 | 12-22 | Lead | Ripple light on the upright back pane cut by 88%; shadows there softened. **Changed on 12-23:** cut by 96%, because streaks were still visible | Cold review: long diagonal streaks no tank photo shows |
| 28 | 12-22 | Lead | Every coral cup takes its tip colour and shade from the skin under it (`colony.py -- <name> --tint`) | Green chips on lilac tips |
| 29 | 12-22 | Lead | Own second pass for lens blur (`lens-blur.ts`): average, not brightest sample | The stock one turned blurred rock into round cells |
| 30 | 12-22 | Lead | Blue is taken out of strong yellows after the AgX curve | AgX turned the yellow tang cream |
| 31 | 12-22 | Lead | Fish wedged for 2.5 s back out; the tang gives up on a grazing spot it cannot reach | It hung behind the purple coral for good. Tested on the real reef's shape, `tests/solids/home.json`; refresh with `tools/fish-track.mjs 10 --save` after moving rock |
| 32 | 12-22 | Lead | M1 review round 2: still **no-go** (coral 3.5-6.5, tank 5-6.5, fish 3.5-6.5), but clearly closer. In 6 blind before/after pairs the newer picture won all 6, 5 of them clearly. One last repair round, then a final review; no more tuning after that | Same reviewers' brief and scale as round 1. `artifacts/m1-review` and `artifacts/m1-review2` |
| 33 | 12-22 | Lead | Fish flanks no longer take the shadow map; they fade by angle to the lamp | The map cut the sheen off along a hard line |
| 34 | 12-22 | Lead | The tang tilts less (18 degrees cruising, more only on its way to bed) | Upright on its nose it read as a yellow cut-out |
| 35 | 12-22 | Lead | A fish that cannot reach its bed in 25 s picks another | With one test seed a chromis circled all night |
| 36 | 12-22 | Lead | Sand heaped up to 6 mm against the rocks, with chips and shells around them | Reviewers: rocks stood on the sand along a clean cut line |
| 37 | 12-22 | Lead | Plain blue side panes, seen only by the mirrors | The water surface mirrored the brown room outside the tank |
| 38 | 12-22 | Lead | **M1 review round 3, the last: no-go** next to real photos (coral 4.5-7, tank 5-6.5, fish 4-6.5). In 6 blind pairs against round 2 the newer picture won all 6: 1 by a lot, 4 clearly, 1 slightly. Look tuning stops here; the owner's own verdict is what passes M1 | Rule set in 32. Top remaining faults: plastic-looking fish, above all the tang; torch too opaque; empty water and dull surface; light too even; corals cut off at the sand (better since 61). `artifacts/m1-review3` |
| 39 | 12-22 | Lead | Went on with M2-M5 despite the no-go | The goal is M0 to M5, and the plan calls these reviews advice |
| 40 | 12-22 | Lead | Clownfish and tang fins are solid; chromis fins are see-through only within about 40 cm of the lens and just darker beyond | The dot pattern behind the transparency showed as a jagged patch and a mesh. Found by round 3, fixed after it, so not in its pictures. `artifacts/final` |
| 41 | 12-22 | Lead | **Changed by 59.** The 1,500 drifting specks in `shell.ts` have never been drawn; found while writing the explainer, fix tested in the browser only, **source left as it is** | `InTank` replaces the method that gives a sprite its size. The repair was left as an exercise in the explainer |
| 42 | 12-22 | Lead | Explainer lives in `docs/explainer`; its build stops if a quoted line no longer matches the source | A teaching page must not drift from the code. Checked by four reviewers, 50 findings answered |
| 43 | 12-22 | Lead | Never draw more pixels than 2560 x 1440 holds; the browser stretches the rest (`src/render/density.ts`). `?sharp` and `?t=` stills draw them all | On a 4K screen close-ups fell to 30 fps; with the cap no frame was late. Slightly softer up close |
| 44 | 12-22 | Lead | The build packs its files (`tools/pack.mjs`: meshopt shapes, 8-bit AVIF pictures at full size) and close-up models load after the first picture (`src/util/detail.ts`) | 275 MB was too slow to load, and the owner asked for no visible loss. 10-bit AVIF was dropped: Chrome rounds it down and every colour shifts. `public/` keeps the originals |
| 45 | 12-22 | Lead | Graphics programs are collected in a first tour of all views and built side by side (`src/app/prepare.ts`), using three's private `_pipelines` (`src/render/three-private.ts`) | First visit took 20 s longer than later ones, on any device. Check this spot when three.js is updated |
| 46 | 12-22 | Lead | Roughness and shade pictures of rock and sand are not sent | No shader reads them; found by review |
| 47 | 12-23 | Lead | Files are asked for relative to the page (`assets/…`, vite `--base ./`) | The tank also runs as an artifact, which has no site root of its own |
| 48 | 12-23 | Lead | "Behind the scenes" tour inside the tank (`src/backstage`): nine steps on the live scene, not a separate page of pictures | Owner asked to see how it is built and learn. Switches are uniforms in the real materials (`src/render/stage.ts`), so what is shown is the real thing |
| 49 | 12-23 | Lead | The switches are only built in when the tour opens (`kit.in`, `swap()`), at the cost of about 3 s of waiting, longer the first time | Built in from the start they made every frame about 7% slower. Without them all 266 graphics programs were identical in text to the build before the tour (`tools/compare-programs.mjs`). After leaving, the slower programs stay until the page is reloaded |
| 50 | 12-23 | Lead | Movement is stored in half floats, not bytes (`pipeline.ts`) | Bytes dropped every movement to the left or down and all slow ones, so edge smoothing was told those things stood still. Found by the tour's Movement picture. No measurable cost (`tools/compare-speed.mjs`: within 2% either way) |
| 51 | 12-23 | Owner | Public repository, with the tank playable on GitHub Pages | Asked for; private addresses and computer names were taken out of the files and the history first |
| 52 | 12-23 | Lead | Code formatted with Prettier and Ruff, long files split, names spelled out | A public repository should be readable. Checked to change nothing: same graphics programs, same fish movements to the last digit |
| 53 | 12-23 | Lead | The site is served from a `gh-pages` branch holding the tested build | Visitors get exactly the files that were checked, and pictures are not packed again on another machine |
| 54 | 12-23 | Lead | A tank is data: one file in `src/tanks/` lists its size, lamps, rocks, corals, fish and equipment. A second, small tank proves it | The owner asked for something that can be extended. Before, the layout and the size were spread over the code |
| 55 | 12-23 | Lead | One file per species, for fish and corals, and a list of each. No other code asks for a species by name | Adding a species should not mean changing the simulation or the shaders |
| 56 | 12-23 | Lead | The recorded fish movements (`tests/fish-trace.json`) are swum in a frozen tank of their own, `tests/frozen-world.json` | Otherwise every change of the real reef would look like a change of behaviour |
| 57 | 12-23 | Lead | The simple stand-in fish are removed. A missing model is an error that names the file | They hid real faults. A new fish borrows the model of another until it has its own |
| 58 | 12-23 | Lead | `?lineup` and `?clay` are removed | No tool used them, and both needed special cases in the code. The tour shows the bare shapes |
| 59 | 12-23 | Lead | The drifting specks are drawn now, 4.5 to a litre of water | Ends 41. The repair was left as an exercise, but a reference should not hold a known fault |
| 60 | 12-23 | Lead | Mouths open and gill covers swell a little | A mouth that never moves makes a fish look like a model of one |
| 61 | 12-23 | Lead | The sand follows the true outline of rock and coral, is heaped against the meat coral and darkens near every foot | Corals met the sand in a clean line, a fault named in 38 |
| 62 | 12-23 | Lead | Moonlight no longer lights the room as brightly as day does. A trace of light is left on the glass edges and the cabinet | The room ignored how bright the lamp was. In full darkness the tank seemed to float |
| 63 | 12-23 | Lead | Fins are lit in the same way as bodies | In blue light the tang's fins were bright green beside a darker body |
| 64 | 12-23 | Lead | Fish steer round pumps and the return nozzle | They could swim through them |
| 65 | 12-23 | Lead | Tried and undone: more shading in the tang's colour | By day the body turned mustard, and in evening light and moonlight brown |
| 66 | 12-23 | Lead | Tried and undone: growth on the back glass | Strong, it looked like confetti; weak, it could not be seen from the front and looked like smudges close up |
| 67 | 12-23 | Lead | Tried and undone: polyps on scaled corals measured at the coral's scale | The birdsnest coral lost its polyps close up and looked like bare plastic. `src/coral/polyps.ts` says why it is as it is |
| 68 | 12-23 | Lead | A light is one entry in a list, `src/render/lights.ts`: its label, whether it is night, and its lamp setting. The buttons, the tour and the tools read the list | A new light was spread over five files, and a forgotten button went unnoticed. All three stand in one file, unlike the species, because each is only a few numbers |
| 69 | 12-23 | Owner | The project's own code, models and texts are under the MIT licence | It is published as a reference, so others should be free to build on it |
| 70 | 12-23 | Owner | The page must load fast, but the finished picture may not lose anything. The first download shrank from 41 to 12 MB: small stand-ins for large pictures, and cups and polyps later (`tools/pack.mjs`, `src/util/detail.ts`) | On the public page the tank seemed to hang. Under 2 MB is not possible without plainer models: their shapes alone are larger |
| 71 | 12-23 | Owner | The loading screen is drawn from the tank's definition (`src/app/tank-sketch.ts`), not from a stored picture | Tanks can be rearranged, and a stored picture would then show the wrong one |
| 72 | 12-24 | Owner | Normals and tangents are sent as points on an octahedron (meshopt's filter for directions, 12 bits), and unpacked to plain floats on arrival (`src/util/directions.ts`) | They were half of all shape data, packed with a filter meant for animation. The download shrank by 11 MB, and no direction turns by more than 0.06 degrees |
