# secale

**Source:** Acropora secale, Smithsonian NMNH, USNM 268. File `assets/src-cache/usnm_268-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/3efb74358-0814-465f-8c7e-263836c4f72d
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- secale`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. After a rebuild run `assets/corallite/colony.py -- secale`, then `assets/corallite/pores.py -- secale`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 150,000 triangles, 99,650 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 149.6 x 74.5 x 146.5 mm (x, y, z) |
| Polyp points | 10,164, median spacing 1.95 mm |
| Triangle edge | 0.71 mm where the viewer looks, 1.88 mm in hidden places |
| Lowest point | -3.1 mm |

**Sink into rock:** 2 mm.

## What was done

Plinth cut off and the scan turned upright. The red organ-pipe coral at the back was removed, the gap closed, and a sector of branches copied from the front stands in front of it.

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the change is feathered over 2 to 3 mm. No polyps are placed on dead areas. 4% of the surface is dead.

**Corallite size:** Colony shrunk to 58%: corallites about 0.9 mm across, 2 mm apart.

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

**Branch tips and pores:** after the build, `assets/corallite/colony.py -- secale` and then `assets/corallite/pores.py -- secale` change the exported files (see `assets/corallite/SOURCE.md`). 228 branch ends reshaped, all carry an axial corallite; 1 of 10,164 polyp rows dropped. `turntable.png` shows the colony before this. `before-tips.npz` and `before-tips-mid.npz` hold the skin as it was before the tips were shaped, so `colony.py` can run again without the scan; `colony.py` writes them itself after a fresh `coral_prep.py` build.

## Known faults

- Branches at the back are a copy of the front.
- Some branch ends are flat, as if snapped: they are broken on the specimen and were only rounded at the edge.
- At least one thin web remains deep between branches near the base (seen in a 32 mm wide view).
- About half the polyps continue the pattern where the scan shows no mouth.
- Radial cups are in the maps only, as for hyacinthus.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.
