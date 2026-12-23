# Reef tank: plan

The original plan, approved 2026-12-21 and kept as it was written. "Owner" is the person who asked for the tank, "lead" is Claude. See [STATUS.md](STATUS.md) for what works and [DECISIONS.md](DECISIONS.md) for each decision.

## What we are building

A home reef aquarium in a dim room, running in the browser with Three.js. You mostly watch it. You can also move around the front, lean in until one coral fills the screen, follow a fish, drop in food, and change the time of day.

Owner's choices (2026-12-21):

| Question | Choice |
|---|---|
| Purpose | Watch it, lean in |
| Setting | Home reef tank |
| Asset sources | Free scans plus Blender |
| The one outstanding thing | Coral up close |

When two goals compete, coral close-ups win.

### Done means

1. Three close-up views and one whole-tank view, each matched to a real photo the owner picked, hold up beside that photo. The owner decides.
2. The coral still looks real while moving: polyps sway, light ripples cross it, and nothing shimmers or pops as the camera moves in.
3. 60 fps at 2560 × 1440 on the M5 Pro Mac, with 95% of frames under 20 ms, measured over a scripted camera move from wide to close-up.
4. Someone can open it and use every control without instructions.

### Not in version 1

Tank building, coral growth, water chemistry, phone support, VR, a species guide, and publishing it online.

## What the asset survey found (2026-12-21, catalogue data only)

| Need | Found | Consequence |
|---|---|---|
| Stony corals (Acropora, Pocillopora, Montipora, Favia, Lobophyllia, Fungia) | Smithsonian scans as GLB at several sizes plus full-resolution files; its coral collection is labelled CC0 | Good source of real shape. They are dry museum skeletons, so living colour, tissue and polyps are ours to add |
| Fleshy corals (torch, hammer, zoanthids) | No usable CC0 or CC-BY result | Built in Blender |
| Fish | CC0 scans of a few preserved wrasses, not rigged. The clownfish found have about 1,600 faces | Built and rigged in Blender. No free shortcut |
| Rock and sand | Poly Haven CC0 coastal sand; CC-BY underwater reef scans on Sketchfab | Usable base for sand; rock needs a closer look at quality |

Not checked yet: the quality of any mesh up close, and the licence on each individual item. Both happen in M0.

## The look: what makes a reef tank read as real

1. **Fluorescence.** Reef LEDs are heavy in blue, and many corals absorb blue and glow green, orange or red. We treat it as light the coral gives off in proportion to the blue light reaching it, so shadows and ripples affect the glow. A plain "emissive" colour would look like neon paint.
2. **Soft tissue.** Light passes through thin polyp tips and tentacles. Thickness is baked per coral in Blender.
3. **Polyps as geometry.** Close up, polyps are real instanced meshes that sway and retract. Further away they fade to a normal map.
4. **Shimmer.** Moving ripple lines come from a simulated water surface lit by small LED sources, and are projected through the water onto everything, fish included.
5. **Flat glass.** Water behind flat glass looks shallower than it is, and shifts as you move. We bend the view at the front pane.
6. **Mirror surfaces.** From below, the water surface reflects the reef. The side panes do the same at steep angles.
7. **Water and lens.** Slight blue-green loss with distance, fine drifting particles, shallow focus in close-ups, and controlled bloom.

## How it is built

- **Runtime:** Three.js with the WebGPU renderer, TypeScript, Vite. Pin 0.187.0; move up only for a feature we need. Official WebGPU examples exist for subsurface scattering, caustics, volume caustics, compute water, depth of field, ambient light and temporal anti-aliasing, so most techniques have a working starting point.
- **Assets:** Blender 4.5 driven by scripts. Each coral is one folder: source, licence record, build script, GLB, textures, thickness map, polyp placement, and a turntable image.
- **Reference renderer:** Blender Cycles renders the same coral and light. If Cycles looks fake, fix the asset. If only the browser looks fake, fix the shader.
- **Scene data:** one file lists corals, positions, colours and flow, so the layout changes without code.

```
assets/   one folder per coral, rock, fish; build scripts; licences
src/      render/ (light, water, glass, coral material), life/ (fish, polyps), ui/, scene.json
tools/    capture, side-by-side sheets, frame timing
docs/     PLAN, STATUS, reference board
```

## Milestones

Each one ends in something you can open in the browser.

### M0. References and asset check
- Collect candidate photos: three close-ups and one whole tank, with camera angle and lighting noted. Keep them private.
- Build an exact download list (file, source, size, licence) for approval, then inspect those scans close up.
- **Owner:** picks the photos and approves the downloads.

### M1. One corner that looks real (go / no-go)
- About 30 cm of tank: rock, sand, one Acropora from a scan, and one torch coral built in Blender.
- Final-quality light, fluorescence, soft tissue, moving polyps and shimmer.
- Camera matched to two of the chosen photos, compared side by side with the photo and the Cycles render.
- **Owner:** decides whether it is real enough. The rest of the tank waits for this.

These two corals are chosen on purpose. One tests "real scan plus living tissue" and the other tests "built from nothing". If only one works, version 1 uses that kind of coral.

### M2. The whole tank (MVP)
- 120 × 60 × 50 cm tank with glass, water surface, light fixture, dim room, full rock layout and the M1 corals placed several times.
- A pair of clownfish, first version, living around the torch coral.
- Camera: whole-tank view, smooth lean-in, and an idle drift.
- Frame-rate target met here, before more is added.

### M3. Fish that belong there
- Final clownfish, a yellow tang, and a small group of blue-green chromis.
- Swimming driven by speed and turning, plus fins, eyes, resting, avoiding rock and glass, and grouping.
- Feeding and follow-a-fish.

### M4. Fill the reef
- Grow to about eight corals. From scans: a second Acropora, Pocillopora, plating Montipora, and a brain-type coral. Built: zoanthids and mushrooms.
- Day, evening-blue and moonlight settings. Polyps partly close at night.

### M5. Finish
- Full side-by-side review, long-run stability, load time, and controls tried by hand.
- Optional, if wanted: quiet pump and water sound.

## Rules carried over from earlier projects

| What went wrong before | Rule here |
|---|---|
| Assets began as code shapes and were patched | No hero coral starts from primitives and gets patched. Start from a scan or a properly modelled mesh |
| References came late and cameras never matched | Photos and matched cameras come before modelling |
| Look checks stalled over repeated rounds | After three rounds without visible gain, stop tuning, show the owner, and change the mesh or the method |
| Tests passed but nobody had played it | Use every milestone by hand in a real browser before calling it done |
| Contact and shape mattered more than the engine | Check form and contact shadows in grey before adding colour |

A reviewer that has not seen the work compares unlabelled captures with photos at M1, M2 and M5. That is advice. The owner's verdict is what passes a milestone.

## Main risks

| Risk | How we find out | Fallback |
|---|---|---|
| Torch coral looks like rubber | M1 | Lead with scan-based stony corals |
| Dry skeletons do not convince as living coral | M0 inspection, M1 | Use CC-BY scans of living reef where the licence and quality allow |
| Built fish look like toys near the glass | M3 | Keep fish mid-tank, or revisit buying one or two models |
| Polyps, ripples and soft tissue together are too slow | Timed in M1, again in M2 | Fewer polyps away from the focus point; ripples at lower resolution |
| Bending the view at the glass breaks shadows or reflections | Prototype in M1 | Front pane only, with a limited camera angle |

## Assumptions to correct if wrong

- Desktop Chrome on the M5 Pro Mac is the target. The MacBook is a bonus.
- The camera stays in front of the tank, with some side angle.
- Nothing is pushed or published without asking. (It was published on 2026-12-23, at the owner's request.)
- Paid assets stay off the table unless the owner reopens that.
