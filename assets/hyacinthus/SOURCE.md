# hyacinthus

**Source:** Acropora hyacinthus (labelled Madrepora surculosa), Smithsonian NMNH, USNM 251. File `assets/src-cache/USNM_251-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/398ef4571-5243-47c0-80b9-d53341f85819
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- hyacinthus`, then `assets/common/turntable.py -- hyacinthus`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 148,000 triangles, 103,177 vertices, normal 4096, detail 4096 |
| Mid level | 32,000 triangles, own 1024 normal and detail on the same UVs |
| Size | 170.4 x 101.2 x 132.7 mm (x, y, z) |
| Polyp points | 17,892, median spacing 1.41 mm |

## What was done

Museum plinth cut off 1 mm above its top face; the cut is closed and sits 2 mm below the origin. The plate keeps its natural forward lean, so the front shows the top.

Tissue: facets rounded, sharp ridges blunted, grooves partly filled, surface moved 0.24 mm at the median. The normal map keeps only detail finer than 0.6 mm from the scan; larger shape comes from the mesh. `detail` is scan brightness divided by its local average, stored so that byte value 0.5 is neutral: read it as raw data, not sRGB. A small cup is drawn into both maps at every polyp point.

**Corallite size:** Colony shrunk to 59% (289 mm to 170 mm), so corallites shrink too: about 0.7 mm across, 1.4 mm apart. Living ones are roughly 1.2 mm.

Polyp rows are the branch-end (axial) polyps first, radius 0.55 mm, then the rest in random order, so any shorter prefix still covers the colony evenly.

## Known faults

- The scan has no usable corallite geometry at this scale: branchlets are 6 to 8 sided at 150k triangles, and tips look faceted on the silhouette closer than about 40 mm. Axial and radial corallite instances should hide much of this. The full-resolution zip would fix it.
- Of 28k candidate polyps, 17k were found from dark mouths in the scan colour and 11k continue the pattern where the scan is worn or shaded. After removing hidden ones and the dead base the file holds the count above.
- The base and the smooth collar on the back are dead rock and old skeleton; nothing in the masks marks them as dead.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.
