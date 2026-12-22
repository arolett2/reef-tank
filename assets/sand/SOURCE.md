# Sand

**Sources (all CC0).** Grain shapes cut from the Goniastrea and birdsnest (p0-Part) scans; shell shards, a Halimeda-like flake and one tiny snail are modelled. Poly Haven coral_gravel gives each grain its tone and mottling, recoloured to pale aragonite.

**Rebuild** (after `assets/rock/bricks.py`): `Blender ... -P assets/sand/build.py -- grains tile face bed`, then `-- view assets/sand/turntable.png`.

| File | Content |
|---|---|
| sand.glb | 1.2 x 0.5 m bed, 40,464 triangles, mean height 45 mm (29-66), rounded front lip. Two materials: `sand` on TEXCOORD_0 (1 = 120 mm) and `sand-face` (the cut face against the glass) on TEXCOORD_1. Reads the jpg files beside it |
| sand-basecolor / normal / orm / height .jpg | 2048, tiling, 120 mm, baked from 78,000 dropped grains. Height covers 4 mm |
| sand-face-basecolor / normal / orm .jpg | 4096 x 1024 for 280 x 70 mm, tiles in u only, v = 1 at the surface. Same grains as the top, with layers and broken algae patches |
| sand-grains.glb | 12 meshes, 90-150 triangles, 1.1-3.8 mm, one shared 1024 atlas. Their `COLOR_0` IS the grain colour (linear) |
| sand.json | Height grid 61 x 26, tile size, grain list, `face`, and `lipGrains`: 1,500 loose grains along the lip (x, y, z, yaw, tilt, roll, scale, grain) |

**Known faults.** The bed is not shaped around the final rock positions. The top tile repeats every 120 mm and the face every 280 mm: rotate or blend the top at run time. Without `lipGrains` instanced, the front edge looks too clean. If the runtime replaces all sand materials with one, the face loses its layers.
