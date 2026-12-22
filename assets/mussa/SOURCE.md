# mussa

**Source:** Mussa cactus (= Lobophyllia corymbosa), Smithsonian NMNH, USNM 44. File `assets/src-cache/Mussa_cactus-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/3d2aa3a8a-2def-47da-86d5-18f03b0a6ef5
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- mussa`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 148,000 triangles, 90,551 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 150.0 x 96.8 x 169.7 mm (x, y, z) |
| Polyp points | 40, median spacing 21.86 mm |
| Triangle edge | 0.85 mm where the viewer looks, 1.77 mm in hidden places |
| Lowest point | -2.7 mm |

**Sink into rock:** 2 mm.

## What was done

Plinth cut off and the sawn stub carved away. The skeleton is wrapped in inflated flesh, each cup has an oral disc (blue mask) and a slit mouth. Two cups with broken rims were added by hand (`cups.add` in the config).

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the change is feathered over 2 to 3 mm. No polyps are placed on dead areas. 54% of the surface is dead.

**Corallite size:** Colony shrunk to 78%: cups about 12 to 20 mm across. Real Lobophyllia cups are larger, so this reads as a young colony.

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

## Known faults

- The flesh, its fine grain and the mouths are modelled, not scanned.
- At 32 mm view width the flesh is still rather plain: it needs colour variation and translucency from the shader.
- A few long cups have two polyps; one lobe at the back right edge is ragged.
- Below the cups the stalks are rough dead skeleton.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.
