# Yellow tang (*Zebrasoma flavescens*, 141 mm) and blue-green chromis (*Chromis viridis*, 67 mm)

**Source.** Built from nothing by the scripts here, which started as a copy of `assets/fish/` on 2026-12-21. Measurements, ray counts and colours: `docs/m0/FISH.md`. No scan, photo or downloaded texture is used, so no outside licence applies. `reference/private/` holds no picture named for either species: **not compared with a photo.**

| File | Does |
|---|---|
| `fishlib.py` | The clownfish library plus: rows spread by arc length on deep bodies, fin nicks and folds, shared head and paired-fin parts, a lower level |
| `species/tang.py`, `species/chromis.py` | Stations, head shape, fin tables, painters |
| `build.py` | `blender -b --factory-startup --python-exit-code 1 -P assets/fish2/build.py -- tang` (or `chromis`; add ` mid` for the lower level) |
| `render.py` | Same, `-- tang <tile folder> all 24` (CPU, 6 threads); writes `turntable-tang.png`. A view list and sample count are optional |
| `check.py` | `python3 -I assets/fish2/check.py`: every GLB against `docs/ASSETS.md` |

**Triangles**

| | close | mid | cornea |
|---|---|---|---|
| tang | 29,824 | 8,580 | 1,024 |
| chromis | 29,176 | 6,512 | 1,024 |

**Notes for the runtime**
- Frame, part ids and JSON fields are as for the clownfish, without `maleScale`. Both levels share one JSON and one cornea.
- The mid files are lofted again with fewer rings, not decimated. Same UV layout, own normal map, textures embedded at 1024.
- The tang's white tail spine is a small separate shell with body values (r = 0, b = 0). It is in the folded position.
- The chromis normal map carries a lean per scale (dome plus a random angle), so single scales light up. The runtime also adds its own random tilt on a different grid.
- Chromis total length is measured to the filament tips.
- `render.py` adds see-through fins and a coloured sheen with values taken from `src/fish/body.ts`; its sheen is a simple stand-in for the runtime's.

- The eye is one smooth ball that goes on under the skin. JSON `eye` is the point it turns about, inside the head, so the ball slides in its socket when `eyeYaw` moves it. Pupil, iris and cornea are concentric.
- Pectorals are built 42 (tang) and 40 degrees (chromis) off the flank, because the runtime folds them in by up to 0.5 rad when gliding. Folded that far, the blade clears the flank and only its root is sunk. Built flatter, it cuts into the body.
- Rays grow out of a smooth, fleshy fin root (`rise` in `Fin`); the body ends as a rounded wedge inside the caudal root.
- `PINCH` in the species file draws the flanks in, hollow, to a thin ridge under the dorsal and anal fins, so the body runs into the fin sheet without an outline.
- `corner` in `Fin` turns the free edge into the end rays in a quarter circle; both sheets of a fin meet at its end rays.
- Tang median fins: free edge is one B-spline (`SAIL`, `KEEL` in `species/tang.py`), and every ray is cut to it.
- Tang median fins and tail hold alpha 0.85 at the root and 0.55 at the edge, pectorals 0.45-0.95.
- The tang's spine is pale cream in the texture. The runtime takes nearly all blue out of the tang's skin, so it shows as light yellow-green there.
- The normal map is dithered; without it 8 bits show as contour lines on the smooth skin.
- Chromis scale pitch .0278 SL, regular rows; relief half of the first build, little random lean, a quarter of both on the belly.

**Changed from FISH.md by eye.** Tang: eye at .226/.150 (was .167 high), pupil .58 of the eye, bulge .17, tail length about .16 with drawn-out corners; forehead between the first build and the table. Chromis: blunter snout, tail tips at about 1.33 SL, pupil .62 of the eye, colours darker than the table.

**Known faults**
- Tail root: the end of the body still shows as an edge, uneven when the tail bends, because the runtime lights and bends fin and body differently.
- Pelvic fins: the front corner of the root stands out of the belly slightly.
- Tang: small mottled highlight on the nape in some light.
- The mouths do not open (no morph target).
- Not compared with a photo. Seen in the tank page in held poses and at t=3, not in motion.
