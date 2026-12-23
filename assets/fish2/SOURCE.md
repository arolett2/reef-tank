# Yellow tang (*Zebrasoma flavescens*, 140 mm), blue-green chromis (*Chromis viridis*, 67 mm) and the shipped clownfish (*Amphiprion ocellaris*, 75 mm)

**Source.** Built from nothing by the scripts here, which started as a copy of `assets/fish/` on 2026-12-21. Measurements, ray counts and colours: `docs/m0/FISH.md`. No scan, photo or downloaded texture is used, so no outside licence applies. `reference/private/` holds no picture named for either species: **not compared with a photo.**

| File | Does |
|---|---|
| `fishlib.py` | The clownfish library plus: rows spread by arc length on deep bodies, fin nicks and folds, shared head and paired-fin parts, a lower level |
| `species/tang.py`, `species/chromis.py` | Stations, head shape, fin tables, painters |
| `build.py` | `blender -b --factory-startup --python-exit-code 1 -P assets/fish2/build.py -- tang` (or `chromis`; add ` mid` for the lower level) |
| `build_clownfish.py`, `species/clownfish.py` | The clownfish: `blender ... -P assets/fish2/build_clownfish.py`. Reads library and builder from `assets/fish/`, takes species file and eye from here. **Running `assets/fish/build.py` would bring back the old fish.** No mid level exists |
| `render.py` | Same, `-- tang <tile folder> all 24` (CPU, 6 threads); writes `turntable-tang.png`. A view list and sample count are optional |
| `check.py` | `python3 -I assets/fish2/check.py`: every GLB against `docs/ASSETS.md` |

**Triangles**

| | close | mid | cornea |
|---|---|---|---|
| tang | 29,824 | 8,580 | 1,024 |
| chromis | 29,176 | 6,512 | 1,024 |
| clownfish | 29,696 | - | 1,024 |

**Notes for the runtime**
- Frame, part ids and JSON fields are as for the clownfish, without `maleScale`. Both levels share one JSON and one cornea.
- The mid files are lofted again with fewer rings, not decimated. Same UV layout, own normal map, textures embedded at 1024.
- The tang's white tail spine is a small separate shell with body values (r = 0, b = 0). It is in the folded position.
- The chromis normal map carries a lean per scale (dome plus a random angle), so single scales light up. The runtime also adds its own random tilt on a different grid.
- Chromis total length is measured to the filament tips.
- `render.py` adds see-through fins and a coloured sheen with values taken from `src/fish/drawing/skin.ts`; its sheen is a simple stand-in for the runtime's.

- The eye is one smooth ball that goes on under the skin. JSON `eye` is the point it turns about, inside the head, so the ball slides in its socket when `eyeYaw` moves it. Pupil, iris and cornea are concentric.
- Pectorals are built 42 (tang) and 40 degrees (chromis) off the flank, because the runtime folds them in by up to 0.5 rad when gliding. Folded that far, the blade clears the flank and only its root is sunk. Built flatter, it cuts into the body.
- Rays grow out of a smooth, fleshy fin root (`rise` in `Fin`). The body ends in a long thin wedge on the caudal root (`TAIL_END`). Those last vertices carry the tail fin's id, flex and alpha (`join_tail`), so body end and fin bend and shade as one.
- `lateral_weight`: under dorsal, anal and tail fin the body's normals turn sideways, as the fin's are (`LEVEL`). The ridge row is doubled so each flank keeps its own normals. Skin colour uses the same height share (`rel`) on body and fins.
- `join_sails` (tang): the body's ridge under the dorsal and anal fins carries r = 1, **fin id 0** and flex rising to .36 at the outline (`RAMP`), so the change from flesh to fin light lies inside the flank and nothing steps at the outline. Id 0 keeps those vertices out of `foldHeights` and of folding. `field` looks the fin's own colour and roughness up by position for the skin over a fin's root.
- Clownfish: the end of the body takes the tail fin's id, flex, light and colour (`Body` in `build_clownfish.py`).
- Iris runs on under the skin to the rim of the ball, so a turned eye shows iris and no bare ball.
- `quick`: flex of the median fins rises to .36 while still inside the body, because the runtime changes from flesh to fin light between flex 0 and .35. `foldHeights` in the runtime needs flex below .02 on the root row only.
- Tang skin: scale rows at pitch .0074 SL, warped rows, sizes and places uneven (`SCALE`), each with its own value, shade behind and a paler rough edge in colour and roughness; about 13 texels long, so a much smaller scale would alias.
- Clownfish: black runs to the fin edge, over it a thin uneven grey margin, .20 on the tail and .05 elsewhere. Bar edges follow smooth noise, not scale edges.
- `PINCH` in the species file draws the flanks in, hollow, to a thin ridge under the dorsal and anal fins, so the body runs into the fin sheet without an outline.
- `corner` in `Fin` turns the free edge into the end rays in a quarter circle; both sheets of a fin meet at its end rays.
- Tang median fins: free edge is one B-spline (`SAIL`, `KEEL` in `species/tang.py`), and every ray is cut to it.
- Tang median fins and tail hold alpha 0.85 at the root and 0.55 at the edge, pectorals 0.45-0.95.
- The tang's spine is pale cream in the texture. The runtime takes nearly all blue out of the tang's skin, so it shows as light yellow-green there.
- The normal map is dithered; without it 8 bits show as contour lines on the smooth skin.
- Chromis scale pitch .0278 SL, regular rows; relief half of the first build, little random lean, a quarter of both on the belly.

**Changed from FISH.md by eye.** Tang: eye at .226/.150 (was .167 high), pupil .54 of the eye, bulge .17, tail length about .16 with drawn-out corners; forehead between the first build and the table. Chromis: blunter snout, tail tips at about 1.33 SL, pupil .62 of the eye, colours darker than the table.

**Known faults**
- Tail root: a faint warm band remains where flesh light changes to fin light (`thicknessMM` in the runtime).
- In evening light the tang's fins are greener than its flank; the change is gradual now, but only bodies get `scatterNode`.
- Eyes: turned by the full 15 degrees the pupil sits at the front of its socket, with iris behind it.
- `render.py` shows an orange band along the tang's back and belly that the tank page does not have: its light model is a stand-in.
- Pelvic fins: the front corner of the root stands out of the belly slightly.
- Tang: small mottled highlight on the nape in some light.
- The mouths have no morph target; `src/fish/drawing/swim.ts` opens them along the line that `mouth` in the JSON gives. The pocket behind the lips is open at its end, so the runtime paints the inside of the body black.
- Not compared with a photo. Seen in the tank page in held poses and at t=3, not in motion.
