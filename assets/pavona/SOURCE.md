# pavona

**Source:** Pavona cactus, Smithsonian NMNH, USNM not recorded in this project. File `assets/src-cache/Pavona_cactus-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/3a956f15f-6219-4640-babb-9a425a2562e7
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- pavona`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 148,000 triangles, 93,651 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 141.4 x 113.8 x 117.4 mm (x, y, z) |
| Polyp points | 9,433, median spacing 2.25 mm |
| Triangle edge | 0.72 mm where the viewer looks, 1.84 mm in hidden places |
| Lowest point | -15.2 mm |

**Sink into rock:** 3 mm at least; the modelled foot reaches 15 mm below the origin and goes into the rockwork.

## What was done

No plinth. The lowest part of the scan is cut and a rock foot about 66 mm wide is modelled under the hollow colony so it can stand. The colony is turned 35 degrees so leaf edges face the front. Corallites run in rows parallel to the leaf margin, with fine ridges (septo-costae) between them.

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the change is feathered over 2 to 3 mm. No polyps are placed on dead areas. 15% of the surface is dead.

**Corallite size:** Kept at about life size (102%).

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

## Known faults

- Corallites and the ridges between them are drawn to a rule, not measured from the scan.
- Leaves are thicker than life at the margin, and in a 32 mm wide view the corallites are faint.
- Leaves at the lower left end in a flat cut at about y = -3 mm; it shows if the rock does not reach it.
- The foot is invented.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.

## Rooted foot (2026-12-22)

The foot is now modelled on the rock or sand the coral really stands on, so position, turn, lean, scale and sink in `src/scene/aquascape.ts` must stay as they were in `assets/mussa/rooted/pose.json`.
If the coral or a rock moves: refresh pose.json from `window.__reef` (world matrices), then `Blender -b --factory-startup --python-exit-code 1 -P assets/mussa/rooted/ground.py -- pavona` (writes ground.npz) and rebuild.
Rebuild with `Blender -b --factory-startup --python-exit-code 1 -P assets/mussa/rooted/prep.py -- pavona` (this replaces assets/common/coral_prep.py for this coral). The turntable picture was not taken again.
The dead base flares into the rock, with relief and tone projected from assets/rock on three axes; loose crumbs removed. Faults: flat dark grey until the crust colours in src/coral/stony.ts are changed; a small green remnant in the hole on the left.

## Second pass on the foot (2026-12-22)

Where this differs from the section above, this one holds.

The foot's detail map is encoded for the shader change in `assets/mussa/rooted/foot-shader.mjs`: -0.44 to -0.09 is stone from dark to light, 0.11 to 0.44 coralline purple from light to dark (`crust` in root.py). Without that change the foot looks flat dark grey. A leaf that showed through a hole in the rock is carved away. Pinholes in the plates are closed (`sdf.close`, `sdf.mend`); one of about 0.5 mm is left in an upper plate.
