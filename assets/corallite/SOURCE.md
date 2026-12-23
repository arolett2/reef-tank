# Corallite pieces for the table Acropora

**Source.** `assets/src-cache/USNM_48086_macro-150k-4096-high.glb`, Smithsonian USNM 48086, *Acropora digitifera*, macro scan (CC0, http://n2t.net/ark:/65665/3f8f06337-835d-4e20-a085-1c6d32b2fb0f). Remodelled, not cut out: the scan's cups fuse with their neighbours, have no septa and are about twice the size wanted here.

**What comes from the scan.** `measure.py` finds the opening axis of 15 real cups and ray-casts pit and outer-wall radius against angle and height into `cups.json`. `build.py` uses six of those outlines (low harmonics, scaled to size). Sizes come from `docs/m0/CORAL.md` section 2. **Modelled by hand:** height, tilt, lip, foot, 6+6 septa, bumps, polyps.

Each axial also carries 24 random layouts of 3-8 small radials, up to 0.5 mm below its lip (`whorls` in the JSON).

**New axials wait in `pieces/`.** `build.py -- --staged` writes a full set there; `colony.py` reads that set. Only `axial-a/-b.glb`, their `-low.glb`, `corallite-normal.png` (axial cells) and `corallite.json` differ from `public/assets/corallite`. Copy those six files there to install them. `cups.bin` also works with the old axials, which are taller, more tapered and have a thin lip.

**Rebuild.** Run with Blender as in `docs/ASSETS.md`: `measure.py` (only if picks change), `build.py`, `sheet.py` (`turntable.png`), `closeup.py` (`closeup.png`, a patch of a planted colony; `--low --out assets/corallite/closeup-low.png` for the low level). `build.py` gives byte-identical files on a rerun.

| Piece | Form | Close | Low |
|---|---|---|---|
| radial-a | nariform, swollen lower lip | 936 | 90 |
| radial-b | plump bud, nearly closed | 936 | 90 |
| radial-c | wide scale | 936 | 90 |
| radial-d | small, half immersed | 936 | 90 |
| axial-a, -b | nearly cylindrical tube, thick round lip, deep dark pit, fine pits instead of ribs | 1392 | 272 |
| polyp-a (half open), polyp-b (extended) | 12 tentacles | 900 | 114 |

**Use.** `corallite.json` holds sizes, calice seat for a polyp, spacing, colour rule, the foot-conform rule and the placement rule. The code that places cups is `branch.py`; `bend` in `closeup.py` shows the conform rule. All cups share `corallite-normal.png` (OpenGL green up, bitangent = cross(N, T)); the GLBs do not reference it. `skin-grain.png` is the same tissue pattern as a 2.4 mm tile for the branch skin and the cup's foot. Polyps have no normal map. COLOR_0 is uint16 normalised. On cups **g** is a soft gradient up the wall; multiply it by the tip mask.

**Foot.** The foot is baked for a branch of 1.9 mm radius. Without the conform rule it will lift or sink on thinner, thicker or lumpy skin.

**On a whole colony** (`colony.py -- <name>`, then `pores.py -- <name>`; both change the colony's public files):
1. `tips.py` puts the scan back from `assets/<name>/before-tips*.npz`. Then `branch.py` looks for branch ends (its own search plus the ends listed first in `<name>.bin`), fits an axis and a radius to the skin normals below each, and rejects fused lobes, spikes and ends inside another branch.
2. The skin of both levels is reshaped into a paraboloid at each end; stout branches taper over a longer way (up to 6 mm). Faces that turn over are slid back. Near an end the skin takes the paraboloid's exact normal, as the axial's foot does. Five splinters on hyacinthus, listed by hand in `MELT` (`tips.py`), are smoothed away.
   COLOR_0 g is repainted as distance to the end (gone about 2-6 mm down, different on each branch), times how open the skin is, times the share of sky above the end: low, covered ends keep more of the body colour. COLOR_0 a is darkened in the depths. Polyp rows in `<name>.bin` move with the skin; a few under folds are dropped.
3. The axial is set down on the skin as it came out (`settle`), its foot fitted to three rings of ray hits. Side cups near it are smaller, mostly the round `radial-d`, and a cup whose foot would stretch is swapped for that piece. Rough spots get two more tries with smaller buds.
4. `pores.py` adds 0.4 mm pits to the two textures of the close level and fades the scan's own lumps out within 4 mm of an axial, once (`asset.extras.pores`). To run it again, start from a fresh `coral_prep.py` build: the textures without pores are not kept here.
A rerun gives the same data; only the order of two marks in the GLB header can differ.
The sizes in `placement` of `corallite.json` hold for all but the ends: near an axial, `branch.py` sets its own scale, clearance and mix of pieces (`plant_axial`, `plant_radial`).

**Known faults.** Fused lobes and very thin fingers get no axial and stay mostly green. A few feet still show a short edge where they meet the 0.6 mm skin triangles. Skin that folds sharply stays bare. A fine shading line shows under some buds on an axial. The low level has creases and spiky polyps; not for close use. 5-16 triangles per close cup, in the pit, face against their averaged normal. Not tested in Three.js.
