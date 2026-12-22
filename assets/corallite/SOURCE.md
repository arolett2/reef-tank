# Corallite pieces for the table Acropora

**Source.** `assets/src-cache/USNM_48086_macro-150k-4096-high.glb`, Smithsonian USNM 48086, *Acropora digitifera*, macro scan (CC0, http://n2t.net/ark:/65665/3f8f06337-835d-4e20-a085-1c6d32b2fb0f). Remodelled, not cut out: the scan's cups fuse with their neighbours, have no septa and are about twice the size wanted here.

**What comes from the scan.** `measure.py` finds the opening axis of 15 real cups and ray-casts pit and outer-wall radius against angle and height into `cups.json`. `build.py` uses six of those outlines (low harmonics, scaled to size). Sizes come from `docs/m0/CORAL.md` section 2. **Modelled by hand:** height, tilt, lip, foot, 6+6 septa, bumps, polyps.

Each axial also carries four ready layouts of 5-7 small radials on its lower third (`whorls` in the JSON).

**Rebuild.** Run with Blender as in `docs/ASSETS.md`: `measure.py` (only if picks change), `build.py`, `sheet.py` (`turntable.png`), `branch.py` (`branch.png`; `--low` for `branch-low.png`; needs `public/assets/hyacinthus/hyacinthus.glb`). `build.py` gives byte-identical files on a rerun.

| Piece | Form | Close | Low |
|---|---|---|---|
| radial-a | nariform, swollen lower lip | 936 | 90 |
| radial-b | plump bud, nearly closed | 936 | 90 |
| radial-c | wide scale | 936 | 90 |
| radial-d | small, half immersed | 936 | 90 |
| axial-a, -b | tapered, slightly bent tube | 1392 | 108 |
| polyp-a (half open), polyp-b (extended) | 12 tentacles | 900 | 114 |

**Use.** `corallite.json` holds sizes, calice seat for a polyp, spacing, colour rule, the foot-conform rule and the placement rule; `branch.py` is the reference code. All cups share `corallite-normal.png` (OpenGL green up, bitangent = cross(N, T)); the GLBs do not reference it. `skin-grain.png` is the same tissue pattern as a 2.4 mm tile for the branch skin and the cup's foot. Polyps have no normal map. COLOR_0 is uint16 normalised. On cups **g** is a soft gradient up the wall; multiply it by the tip mask.

**Foot.** The foot is baked for a branch of 1.9 mm radius. Without the conform rule it will lift or sink on thinner, thicker or lumpy skin.

**Known faults.** The tip rule leaves some blunt scan fingers without an axial, so they stay green. Skin that folds sharply stays bare. A fine shading line shows under some buds on an axial. The low level has creases and spiky polyps; not for close use. 5-16 triangles per close cup, in the pit, face against their averaged normal. Not tested in Three.js.
