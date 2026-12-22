# Zoanthid mat (*Zoanthus*, built)

**Source:** built from nothing by `build.py`. No scan, photo or download. Licence: own work.

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/zoanthid/build.py` (about 45 s), then `softrender.py -- zoanthid turntable`, `softrender.py -- zoanthid closeup --dir .1,.9,1 --w 29 --f 45` and the same with `--w 14 --out assets/zoanthid/closeup-14mm.png`. Add `--clay` for grey. `softlib.py` and `softrender.py` also serve `assets/mushroom`. Seeds are fixed; layout, counts and sizes repeat, but the files are not byte-identical between runs.

**Method:** 58 polyps packed until rims press; a rim is flattened and lifted where a neighbour stands in the way, or slides over it when one stands higher. 6 are half closed, 3 shut. Each open polyp is one coarse quad cage: mouth, disc, rim, column, and every lash pulled out of a rim cell. Two Catmull-Clark steps make one smooth skin, so lash roots are round fillets. The skin is reduced to the budget; normals and attributes are read back from the smooth skin. Texture coordinates are a function of the attributes: disc, rim and lash share one square, so there is no texture seam at a lash root (only one under the rim, to the column).

| | Triangles | Vertices | Textures (embedded) |
|---|---|---|---|
| `zoanthid.glb` | 249,326 | 171,384 | detail 2048, normal 4096 |
| `zoanthid-mid.glb` | 31,906 | 28,707 | both 1024 |

Size 106 x 107 mm wide, 41 mm high. Disc diameter without lashes: median 12.1 mm, 5.6 (young) to 14.0. y = 0 is the average rock surface; the mat's edge hangs to y = -13 mm so it can sink into the real rock. 10 disc textures, each polyp with its own turn and mirroring.

## Attributes

`COLOR_0` (`color`, uint16 normalised): r thickness mm / 10, g lash tip (and mat edge), b mouth, throat and crease under the rim, a ambient occlusion (14 mm reach).
Thickness is the modelled tissue thickness (disc 0.75-1.45 mm, lash = its own diameter), **not** ray cast: a ray would measure the whole body, which in life is a water-filled bag.

`COLOR_1` (three.js name `color_1`, uint16 normalised):

| Channel | Meaning |
|---|---|
| r | random per polyp, 0-1; same number as the seed in `zoanthid.bin`. The mat is 0.5 |
| g | 0 mouth, 0.7 disc rim, up to 1.0 at the lash tip (inner lashes start at 0.62). On the column it falls from 0.7 to 0. Mat 0 |
| b | sway weight: 0 rock, 0.35 rim, 0.35-1 along the lash |
| a | 1 upper side (disc, lashes), 0 column, mat and shut polyps |

`zoanthid-micro-normal.jpg`: tileable skin grain, one tile = 2 mm. Not referenced by the GLB; used in the pictures.

## Colour recipe used in the pictures (`softrender.py`), for the runtime shader

`d` = detail texture - 0.5, `s` = smoothstep, `h2 = fract(7.31 r)`, `h3 = fract(17.7 r)`; colours are linear.

1. `R = g + 0.24 d + 0.05 (h2 - 0.5)`. The detail texture is drawn as rays, so band borders become streaks along the ridges instead of noise. A band edge on plain `g` loses this.
2. Mouth (.90 .60 .22) to disc (orange .86 .20 .07 or pink .76 .13 .16 by h2): `s(.05, .20, R)`. Dark ring (.05 .012 .036): `s(.41, .50, R)`. Dark green root (.035 .32 .06): `s(.555, .615, R)`.
3. Bright green (.022 .36 .07 to .12 .64 .09, or the warmer .045 .40 .045 to .24 .68 .08, by h3): `s(.66, .80, g + 0.12 d)`; within each pair by `s(-.16, .16, d)`, which gives each lash its own tone.
4. Tip: 38% of COLOR_0.g towards (.34 .80 .20). Mouth and throat: 75% of COLOR_0.b towards (.42 .13 .06), not black.
5. Multiply by `1 + 2 d`. Subsurface distance `2.8 mm x min(r, .25) / .25` with rgb (1, .85, .5), specular level 0.12, roughness .36.
6. Micro normal at UV x 36, strength .5: `normalize(N_atlas + N_micro - N_geometry)`.

## Known faults

- Lashes have about 70 triangles each: outlines and tips look slightly angular when the frame is under about 15 mm wide.
- 74 of 2,426 lash paths still touch another disc or lash; at the worst a short crease shows where they meet.
- About 700 of 249,326 triangles disagree with their smooth normal (1,790 of 31,906 in the mid level, which is not for close viewing).
- A bare strip of mat shows at the back left, beside the shut polyps, and the mat's flank is bare.
- No `close` shape key: opening is fixed in the mesh.
- The mat has its own shape; it follows the real rock only by sinking in.

## Rooted foot (2026-12-22)

The foot is now modelled on the rock or sand the coral really stands on, so position, turn, lean, scale and sink in `src/scene/aquascape.ts` must stay as they were in `assets/mussa/rooted/pose.json`.
If the coral or a rock moves: refresh pose.json from `window.__reef` (world matrices), then `Blender -b --factory-startup --python-exit-code 1 -P assets/mussa/rooted/ground.py -- zoanthid` (writes ground.npz) and rebuild.
build.py now lays mat and polyps on the real rock (ground.npz) and takes off what `drape` in src/coral/soft.ts will add, so the two must stay in step. The mat stops at steep drops: 37 polyps instead of 58. Mat texture is laid by length along the surface.

## Second pass on the foot (2026-12-22)

Where this differs from the section above, this one holds.

build.py now makes the mat as a distance-field sheet over the closed rock (about 1 mm, thinning to lobes, texture laid on from three sides) and grows 58 polyps one by one on the rock face, over the front edge too, tilted with the rock by at most about 42 degrees. `ray` uses the mid rock models, which are what the app casts at. The packing described under Method no longer applies. 138 of 2,455 lash paths still touch another disc or lash.
