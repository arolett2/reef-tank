# mussa

**Source:** Mussa cactus (= Lobophyllia corymbosa), Smithsonian NMNH, USNM 44. File `assets/src-cache/Mussa_cactus-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/3d2aa3a8a-2def-47da-86d5-18f03b0a6ef5
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- mussa`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 148,000 triangles, 86,667 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 147.6 x 96.7 x 169.1 mm (x, y, z) |
| Polyp points | 42, median spacing 21.05 mm |
| Triangle edge | 0.88 mm where the viewer looks, 1.67 mm in hidden places |
| Lowest point | -9.9 mm |

## What was done

Plinth cut off and the sawn stub carved away. The skeleton is shrunk 1.6 mm and used as the core. On every cup sits a modelled cushion (`swell` in the config): everything within 7 to 8 mm of a shallow dish hung from the cup's own rim, so it keeps the cup's outline, rolls under at the edge and stops 0.9 mm short of a neighbour. Between and below the cushions the core is covered with skin. Each cup has a slightly sunken oral disc (blue mask) and a slit mouth. Radial folds (1.7 and 0.9 mm) and blisters of three sizes are in the normal map, with ribs (2.1 mm, small teeth) down the outer wall; every polyp has its own slight shade; soft lobes are in the mesh. Two cups with broken rims were added by hand (`cups.add` in the config).

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the line lies about 9 mm above the origin, under the sand in the tank, with red falling evenly over the feather. No polyps are placed on dead areas. 19% of the surface is dead.

**Corallite size:** Colony shrunk to 78%: cups about 12 to 20 mm across. Real Lobophyllia cups are larger, so this reads as a young colony.

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

## Foot

Lobes are lowered 6 mm in the mesh and droop up to 14.5 mm more to the sand. The front lobe that would hang over the sand is pressed down (`droop.press`), and the right rear lobe ends in a rounded body (`root.fill`). Each polyp has its own depth of tone in the detail map (`tone`).

The foot is modelled on the very rock or sand the coral stands on, so its place in `src/tanks/home-reef.ts` belongs to the model. If the coral or a rock moves: take `assets/common/pose.json` again (`assets/common/ground.py` says how), run `Blender -b --factory-startup --python-exit-code 1 -P assets/common/ground.py -- mussa`, which writes `ground.npz`, and rebuild.

## Known faults

- The flesh, its fine grain and the mouths are modelled, not scanned.
- At 32 mm view width the flesh is still rather plain: it needs colour variation and translucency from the shader.
- A few long cups have two polyps; a few cushions are joined by a bridge of flesh.
- The hollow underside at the back is plain skin with one dark hole; it cannot be seen in the tank.
- The ribs on the front wall wander like wood grain and hardly show in the shade there.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.
- About half of the polyps seen from the front are still salmon, not deep red; the lowest skin of dark polyps is lighter than the polyp above.
- A small shadowed gap stays under one front lobe; the added end of the right rear lobe is plain.
