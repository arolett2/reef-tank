# hyacinthus

**Source:** Acropora hyacinthus (labelled Madrepora surculosa), Smithsonian NMNH, USNM 251. File `assets/src-cache/USNM_251-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/398ef4571-5243-47c0-80b9-d53341f85819
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- hyacinthus`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 150,000 triangles, 103,012 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 169.8 x 100.9 x 132.3 mm (x, y, z) |
| Polyp points | 16,515, median spacing 1.39 mm |
| Triangle edge | 0.61 mm where the viewer looks, 2.09 mm in hidden places |
| Lowest point | -2.3 mm |

**Sink into rock:** 2 mm.

## What was done

Museum plinth cut off. The plate keeps its natural forward lean, so the front shows the top. A larger (axial) polyp sits on the end of 462 branches; these rows come first in the file.

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the change is feathered over 2 to 3 mm. No polyps are placed on dead areas. 6% of the surface is dead.

**Corallite size:** Colony shrunk to 59% of the specimen, so corallites shrink too: about 0.7 mm across, 1.4 mm apart. Living ones are roughly 1.2 mm.

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

## Known faults

- Radial corallite cups are drawn in the normal and detail maps only; they do not break the silhouette. Real relief needs the `corallite` instances, or a rebuild from the full-resolution scan.
- About 11,000 of the 28,000 candidate polyps continue the pattern where the scan shows no mouth.
- A few small living-coloured specks remain on the rim of the rock at the back.
- Crevices between branches are coarse (about 2 mm edges).
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.
