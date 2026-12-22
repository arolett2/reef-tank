# Mushroom corals (*Discosoma* / *Rhodactis*, built)

**Source:** built from nothing by `build.py`. No scan, photo or download. Licence: own work.

**Rebuild:** `Blender -b --factory-startup --python-exit-code 1 -P assets/mushroom/build.py` (75 s; `-- --reuse` keeps the simulated sheets), then `assets/zoanthid/softrender.py -- mushroom turntable` and `... -- mushroom closeup --w 72 --f 40 --samples 200 --light 1.5`. Needs `assets/zoanthid/softlib.py`.

**Method:** 9 discs of 27-60 mm. Each is simulated as an elastic sheet with 5-24% too much skin at the rim, so it lifts into broad waves by itself and lies over or under its neighbours; waves shorter than about an eighth of the rim are taken out, so there are no sharp folds. Two discs are folded more strongly. The rim is finely crimped (about 0.15 mm). Upper side, rounded lip (0.66 mm thick) and underside are one closed skin. Veins, bumps and an individual mouth (own angle, length, opening, cone, pleated lips) are a height map per disc, displaced on a fine mesh, then reduced; what the mesh lost is baked into the normal map. Bumps shrink towards an uneven edge.

| | Triangles | Vertices | Textures (embedded) |
|---|---|---|---|
| `mushroom.glb` | 243,268 | 125,355 | detail 2048, normal 4096 |
| `mushroom-mid.glb` | 30,150 | 16,445 | both 1024 |

Size 122 x 114 mm wide, 41 mm high. y = 0 is about the rock; feet reach to y = -8.6 mm to sink in.

## Attributes

`COLOR_0` (`color`, uint16 normalised): r thickness mm / 10 (modelled sheet: 2.3 mm centre, 0.62 mm rim, plus bump height; stalk 6 mm), g rim (outer 4-15%, uneven), b mouth and hollows between bumps, a ambient occlusion (25 mm reach).

`COLOR_1` (three.js name `color_1`, uint16 normalised):

| Channel | Meaning |
|---|---|
| r | random per disc, 0-1; same number as the seed in `mushroom.bin` |
| g | 0 mouth, 1 rim (no lashes, so the rim is 1 here, not 0.7 as on the zoanthids) |
| b | sway weight: 0 foot, 1 rim |
| a | 1 upper side, 0-0.4 underside and stalk |

The detail texture is brighter on veins and bumps, so it can drive the paler vein colour. `mushroom-micro-normal.jpg`: tileable skin grain, one tile = 2 mm; not referenced by the GLB, used in the pictures at UV x 90, strength .28.

## Known faults

- About 90 of 243,268 triangles disagree with their smooth normal.
- Seen from straight above its own mouth, the deepest rim notch is 8-29% of the radius (over 15% on five discs): these are discs bending over their neighbours, not necked arms.
- Fold radius is limited by filtering the waves, not measured.
- Undersides share one texture square.
- No *Rhodactis* fingered bumps and no `shrink` shape key.
- The cluster is set for gently sloping rock; on steep rock some feet will show.
- The dark rock in `closeup.png` is a stand-in, not part of the asset.
- Seeds are fixed; counts and sizes repeat, but the files are not byte-identical between runs.

## Rooted foot (2026-12-22)

The foot is now modelled on the rock or sand the coral really stands on, so position, turn, lean, scale and sink in `src/scene/aquascape.ts` must stay as they were in `assets/mussa/rooted/pose.json`.
If the coral or a rock moves: refresh pose.json from `window.__reef` (world matrices), then `Blender -b --factory-startup --python-exit-code 1 -P assets/mussa/rooted/ground.py -- mushroom` (writes ground.npz) and rebuild.
build.py now stands every stalk on the real rock (ground.npz) and lets the foot creep over it. `-- --reuse` keeps the simulated discs. Mid level 34,543 triangles, 14.6% more than before.

## Second pass on the foot (2026-12-22)

Where this differs from the section above, this one holds.

Foot rings now lie on the rock itself, toes are more uneven, and the feet of discs 3, 4 and 8 are smaller. Fault: the stalk under the front left disc is still a broad smooth blue shape.
