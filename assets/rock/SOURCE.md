# Reef rock

**Sources (all CC0).** Smithsonian scans USNM_91201 (Goniastrea), USNM_251 (A. hyacinthus, broken base only), Mussa_cactus (stalks), Montipora_marshallensis (ledge plates); Poly Haven coral_ground_02 (micro relief and grit). Nothing from `reference/private` was used.

**Rebuild.** `assets/rock/build.sh [1..5]`: `bricks.py` (scans to closed solids and colour volumes) and `tiles.py` (scan windows to height and colour tiles, detail maps), then per rock `shape.py` (scan bricks, tunnels, burrows), `wear.py` (removes thin plates and spurs, cuts coral seats, fine relief, worm tubes, close mesh), `paint.py` (colour, charts, bakes, export), `data.py` (spheres, seats), `view.py`, `macro.py`; then `finish.py` and `stack.py` (needs the sand). `cache/` is git-ignored and is rebuilt.

| Piece | Size x, y, z mm | Close / mid triangles | Texel close | Median visible edge | Ledges | Spheres |
|---|---|---|---|---|---|---|
| rock-1 arch | 379 x 219 x 239 | 150,000 / 14,498 | 0.21 mm | 2.2 mm | 10 | 120 |
| rock-2 window and shelf | 299 x 179 x 200 | 130,000 / 14,500 | 0.16 mm | 1.9 mm | 8 | 120 |
| rock-3 tower | 240 x 259 x 179 | 130,000 / 14,500 | 0.17 mm | 2.0 mm | 8 | 120 |
| rock-4 lump | 160 x 110 x 130 | 70,000 / 14,498 | 0.09 mm | 1.5 mm | 6 | 90 |
| rock-5 rubble | 120 x 70 x 100 | 60,000 / 14,500 | 0.06 mm | 1.1 mm | 6 | 48 |

**Maps.** Base colour, tangent normal, ORM (AO in r, roughness in g), JPEG inside each GLB; 4096 close, 1024 mid. `COLOR_0` is data (r coralline, g dust, b crevice, a AO with cavities): do not let the renderer multiply it into the base colour. `rock-detail-normal.jpg` and `rock-detail-albedo.jpg` tile every 36 mm; blend them in below about 0.25 m (`rock.json` `detail`).

**Ledges.** `[x, y, z, nx, ny, nz]` from a plane fitted to the exported triangles. Each seats a 20 mm base: at least 80% of the surface agrees with the plane, relief under 1.5 mm RMS, 40 mm clear above. `ledgeRadii` gives the usable radius, 10-16 mm.

**Differs from the contract.** Rocks 1-3 have 130,000-150,000 triangles, not 40,000-70,000: 70,000 showed facets. The mid level has its own mesh, UVs and maps.

**Known faults.** Rock-1 is still slightly faceted and soft closer than about 13 cm. Hole rims on rocks 1-3 are slightly polygonal. Some plates and lobes look like flat pebbles, mostly on rock-3. Coralline is glossy and smooth on rock-5. Rock-5 seats are only 17 mm apart, so neighbours overlap at 20 mm; use every other one. Its seats may lean up to 45 degrees. Spheres leave 6-18% of the sampled interior uncovered. Rock-1 has a gap under its middle leg: bury it 5-10 mm. Five 4096 sets are about 1.3 GB of GPU memory uncompressed: compress (KTX2) or halve rock-4 and rock-5.
