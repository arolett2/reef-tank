# Yellow tang (*Zebrasoma flavescens*, 141 mm) and blue-green chromis (*Chromis viridis*, 67 mm)

**Source.** Built from nothing by the scripts here, which started as a copy of `assets/fish/` on 2026-12-21. Measurements, ray counts and colours: `docs/m0/FISH.md`. No scan, photo or downloaded texture is used, so no outside licence applies. `reference/private/` holds no picture named for either species: **not compared with a photo.**

| File | Does |
|---|---|
| `fishlib.py` | The clownfish library plus: rows spread by arc length on deep bodies, fin nicks and folds, shared head and paired-fin parts, a lower level |
| `species/tang.py`, `species/chromis.py` | Stations, head shape, fin tables, painters |
| `build.py` | `blender -b --factory-startup --python-exit-code 1 -P assets/fish2/build.py -- tang` (or `chromis`; add ` mid` for the lower level) |
| `render.py` | Same, `-- tang <tile folder> all 64`; writes `turntable-tang.png`. A view list and sample count are optional |
| `check.py` | `python3 -I assets/fish2/check.py`: every GLB against `docs/ASSETS.md` |

**Triangles**

| | close | mid | cornea |
|---|---|---|---|
| tang | 29,264 | 8,580 | 1,024 |
| chromis | 28,816 | 6,512 | 1,024 |

**Notes for the runtime**
- Frame, part ids and JSON fields are as for the clownfish, without `maleScale`. Both levels share one JSON and one cornea.
- The mid files are lofted again with fewer rings, not decimated. Same UV layout, own normal map, textures embedded at 1024.
- The tang's white tail spine is a small separate shell with body values (r = 0, b = 0). It is in the folded position.
- The chromis normal map carries a lean per scale (dome plus a random angle), so single scales light up. The runtime also adds its own random tilt on a different grid.
- Chromis total length is measured to the filament tips.
- `render.py` adds see-through fins and a coloured sheen with values taken from `src/fish/body.ts`; its sheen is a simple stand-in for the runtime's.

**Changed from FISH.md by eye.** Tang: slimmer snout, eye at .226/.146 (was .167 high), tail corners .154. Chromis: blunter snout, tail tips at about 1.33 SL, pupil .56 of the eye.

**Known faults**
- Tang yellow turns lemon-green under strongly blue light, because the paint holds almost no blue.
- Tang: narrow gap in shadow where the front of the dorsal fin leaves the nape; pectoral outline slightly angular at close range.
- Chromis: scale outlines are very regular, and the pelvic tips look cut off.
- The mouths do not open (no morph target).
- Not tested bending, swimming or in the tank page.
