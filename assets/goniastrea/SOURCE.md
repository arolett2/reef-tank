# goniastrea

**Source:** Goniastrea favulus, Smithsonian NMNH, USNM 91201. File `assets/src-cache/USNM_91201-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/382be60eb-bff9-45a8-8171-cc9d89cb83aa
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- goniastrea`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 146,000 triangles, 87,107 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 90.2 x 45.8 x 80.5 mm (x, y, z) |
| Polyp points | 298, median spacing 3.18 mm |
| Triangle edge | 0.38 mm where the viewer looks, 1.15 mm in hidden places |
| Lowest point | -8.1 mm |

## What was done

No plinth. Turned so the living face points up and forward; the lowest dead underside is cut away. Cups are found by watershed on the tissue surface, long valleys get several points, and discs are shrunk or dropped until they only touch. Where the skeleton was chipped or worn flat, 299 new cups are cut into the flesh (`valleys` in the config), spaced and walled like the sound ones; they are modelled, not scanned. Septa run from every mouth over the crest in the normal map (`skin.septa`).

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the change is feathered over about 6 mm. Only the lower back is dead; chips and the broken left edge are closed with tissue. `COLOR_0.b` rises with valley depth and stays below 0.42, so the green fades up the wall. Living skin low on the colony has COLOR_0.a of at least 0.8 (`form.low_ao`), because the app reads low and dark as dead crust. No polyps are placed on dead areas. 8% of the surface is dead.

**Corallite size:** Colony enlarged to 113%: valleys about 4 to 5 mm wide (natural range not checked against a source).

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

## Foot

The margin is a rounded lip, 1.5 mm wide and 0.8 mm thick, that follows the rock; small cups are cut down to about 1 mm from it.

The foot is modelled on the very rock or sand the coral stands on, so its place in `src/tanks/home-reef.ts` belongs to the model. If the coral or a rock moves: take `assets/common/pose.json` again (`assets/common/ground.py` says how), run `Blender -b --factory-startup --python-exit-code 1 -P assets/common/ground.py -- goniastrea`, which writes `ground.npz`, and rebuild.

## Known faults

- The back is broken skeleton: tissue with modelled cups above, dead below. Place it against rock.
- Which mouths share a valley is a guess; the smallest discs (0.7 mm radius) sit in crowded valleys.
- Where the skeleton was chipped or worn (left edge, lower right front) the cups are modelled, shallower and less regular than elsewhere.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.
- The lip at the foot is plain and pale, without cups.
