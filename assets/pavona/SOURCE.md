# pavona

**Source:** Pavona cactus, Smithsonian NMNH, USNM not recorded in this project. File `assets/src-cache/Pavona_cactus-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/3a956f15f-6219-4640-babb-9a425a2562e7
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- pavona`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 148,000 triangles, 96,526 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 147.4 x 132.2 x 124.5 mm (x, y, z) |
| Polyp points | 7,870, median spacing 2.24 mm |
| Triangle edge | 0.86 mm where the viewer looks, 1.78 mm in hidden places |
| Lowest point | -34.8 mm |

## What was done

No plinth. The lowest part of the scan is cut and a rock foot is modelled under the hollow colony. The colony is turned 35 degrees so leaf edges face the front. Corallites run in rows parallel to the leaf margin, with fine ridges (septo-costae) between them.

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the change is feathered over 2 to 3 mm. No polyps are placed on dead areas. 33% of the surface is dead.

**Corallite size:** Kept at about life size (102%).

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

## Foot

The dead base flares into the rock, with relief and tone taken from the rock's own tiles (`assets/rock/cache/tiles.npz`, made by `assets/rock/build.sh`) on three axes. On it the detail map holds a colour code instead of brightness, read by `src/coral/stony.ts`: -0.44 to -0.09 is stone from dark to light, 0.11 to 0.44 coralline purple from light to dark (`Root.crust` in `assets/common/root.py`). A leaf that would show through a hole in the rock is carved away. Pinholes in the plates are closed (`sdf.close`, `sdf.mend`).

The foot is modelled on the very rock or sand the coral stands on, so its place in `src/tanks/home-reef.ts` belongs to the model. If the coral or a rock moves: take `assets/common/pose.json` again (`assets/common/ground.py` says how), run `Blender -b --factory-startup --python-exit-code 1 -P assets/common/ground.py -- pavona`, which writes `ground.npz`, and rebuild.

## Known faults

- Corallites and the ridges between them are drawn to a rule, not measured from the scan.
- Leaves are thicker than life at the margin, and in a 32 mm wide view the corallites are faint.
- The foot is invented.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.
- A small green remnant shows in the hole on the left; a pinhole of about 0.5 mm is left in an upper plate.
