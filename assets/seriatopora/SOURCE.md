# seriatopora

**Source:** Seriatopora, Smithsonian NMNH, USNM not recorded in this project. File `assets/src-cache/p0-Part-100k-4096.glb`. Record: https://3d-api.si.edu/content/document/3d_package:4313ff92-0816-476e-aa74-46f296f10074/p0-Part-100k-4096.glb
**Licence:** CC0 1.0 for the 3D media (see docs/m0/SCANS.md and DOWNLOADS.md).

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- seriatopora`, then the same with `assets/common/turntable.py`, then `assets/common/check.py`. Settings are in `config.json`; measured results in `report.json`.

## Result

| | |
|---|---|
| Close level | 148,000 triangles, 102,209 vertices |
| Mid level | 32,000 triangles, own 1024 maps on its own reduced UVs |
| Size | 132.4 x 119.8 x 95.7 mm (x, y, z) |
| Polyp points | 13,873, median spacing 1.22 mm |
| Triangle edge | 0.78 mm where the viewer looks, 1.67 mm in hidden places |
| Lowest point | -29.6 mm |

## What was done

Plinth cut off. The Smithsonian file stores OBJECT-space normals in the tangent-space slot; the pipeline detects and converts them. The smooth lump at the rear (glue or another animal) is carved away. 211 of 274 branch ends are tapered to a needle with a short pale tip.

The scan is then rebuilt as one closed surface through a distance field, which removes folds, foil-thin flaps and facets, and covered with a layer of tissue. Triangles are spent on tips, edges and the front. The mesh has a new texture atlas; fine detail comes from the scan by position. `detail` is scan brightness divided by its local average, with byte value 0.5 neutral: read it as raw data, not sRGB. Unused texels are neutral.

**Dead rock and bare skeleton:** `COLOR_0.r` = 0 means dead; draw rock there. Living tissue never goes below 0.06, and the change is feathered over 2 to 3 mm. No polyps are placed on dead areas. 17% of the surface is dead.

**Corallite size:** Colony shrunk to 72%: cups about 0.7 mm across, in rows about 1.2 mm apart.

Polyp rows are otherwise in random order, so any shorter prefix still covers the colony evenly.

## Foot

The dead base flares into the rock, with relief and tone taken from the rock's own tiles (`assets/rock/cache/tiles.npz`, made by `assets/rock/build.sh`) on three axes. On it the detail map holds a colour code instead of brightness, read by `src/coral/stony.ts`: -0.44 to -0.09 is stone from dark to light, 0.11 to 0.44 coralline purple from light to dark (`Root.crust` in `assets/common/root.py`).

The foot is modelled on the very rock or sand the coral stands on, so its place in `src/tanks/home-reef.ts` belongs to the model. If the coral or a rock moves: take `assets/common/pose.json` again (`assets/common/ground.py` says how), run `Blender -b --factory-startup --python-exit-code 1 -P assets/common/ground.py -- seriatopora`, which writes `ground.npz`, and rebuild.

## Known faults

- The needle tips are modelled: the dry tips were broken or worn. About 60 ends were left as they were and some of those are still blunt.
- Polyp rows are a reconstruction; faint cups in the scan slide sideways into rows.
- A few pink patches remain on the slab, where small twigs or bumps are thinner than the rock rule.
- Colours in `turntable.png` are a preview made from the masks, not part of the asset.
