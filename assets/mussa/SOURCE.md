# mussa

**Source:** Mussa cactus (= Lobophyllia corymbosa), Smithsonian NMNH, USNM 44. File `assets/src-cache/Mussa_cactus-150k-4096-high.glb`. Record: http://n2t.net/ark:/65665/3d2aa3a8a-2def-47da-86d5-18f03b0a6ef5
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- mussa`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 148,000 triangles, 86,624 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 148.1 x 94.3 x 169.2 mm (x, y, z) |
| Polyp points | 40, median spacing 21.90 mm |
| Triangle edge | 0.86 mm where the viewer looks, 1.86 mm in hidden places |
| Lowest point | -1.6 mm |

**Sink into rock:** 2 mm.

## What was done

Plinth cut off and the sawn stub carved away. The skeleton is shrunk 1.6 mm and used as the core. On every cup sits a modelled cushion (`swell` in the config): everything within 7 to 8 mm of a shallow dish hung from the cup's own rim, so it keeps the cup's outline, rolls under at the edge and stops 0.9 mm short of a neighbour. Between and below the cushions the core is covered with skin. Each cup has a slightly sunken oral disc (blue mask) and a slit mouth. Radial folds (1.7 and 0.9 mm) and blisters of three sizes are in the normal map, with ribs (2.1 mm, small teeth) down the outer wall; every polyp has its own slight shade; soft lobes are in the mesh. Two cups with broken rims were added by hand (`cups.add` in the config).

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the line lies about 9 mm above the origin, under the sand in the tank, with red falling evenly over the feather. No polyps are placed on dead areas. 3% of the surface is dead.

**Corallite size:** Colony shrunk to 78%: cups about 12 to 20 mm across. Real Lobophyllia cups are larger, so this reads as a young colony.

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

## Known faults

- The flesh, its fine grain and the mouths are modelled, not scanned.
- At 32 mm view width the flesh is still rather plain: it needs colour variation and translucency from the shader.
- A few long cups have two polyps; a few cushions are joined by a bridge of flesh.
- The hollow underside at the back is plain skin with one dark hole; it cannot be seen in the tank.
- The ribs on the front wall wander like wood grain and hardly show in the shade there.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.

## Rooted foot (2026-12-22)

The foot is now modelled on the rock or sand the coral really stands on, so position, turn, lean, scale and sink in `src/scene/aquascape.ts` must stay as they were in `assets/mussa/rooted/pose.json`.
If the coral or a rock moves: refresh pose.json from `window.__reef` (world matrices), then `Blender -b --factory-startup --python-exit-code 1 -P assets/mussa/rooted/ground.py -- mussa` (writes ground.npz) and rebuild.
Rebuild with `Blender -b --factory-startup --python-exit-code 1 -P assets/mussa/rooted/prep.py -- mussa` (this replaces assets/common/coral_prep.py for this coral). The turntable picture was not taken again.
Lobes are lowered 6 mm in the mesh and droop up to 14.5 mm more to the sand; each polyp has its own depth of tone in the detail map. Faults: a small shadowed gap stays under one front lobe, and the right rear lobe ends in a pointed drip.

## Second pass on the foot (2026-12-22)

Where this differs from the section above, this one holds.

More polyps are mid to deep red (`tone.pow`), though about half of those seen from the front are still salmon, the front lobe that hung over the sand is pressed down (`droop.press`), and the right rear lobe ends in a rounded body (`root.fill`). Faults: the lowest skin of dark polyps is still lighter than the polyp above; the added lobe end is plain.
