# Coral scans and sand textures: M0 shortlist

Checked 2026-12-21. No model, image or zip was saved. GLB headers and zip file listings were read remotely, in memory. **No scan has been seen as an image or a model**, so growth form and crispness still need the owner's or lead's eye before M1.

"Sourced" facts carry a link or a source tag. Anything else is marked "estimate".

## Answer

- **Licence: every scan below is CC0 for the 3D media itself**, not just the metadata.
- **Download 8 files, 251,507,102 bytes (252 MB).** Seven are GLBs (58 MB together); one is the hero's full-resolution zip.
- **Role (b) changed.** The suggested "Madrepora hyacinthus" scan (USNM 246) is now catalogued as *Acropora humilis*. The real *A. hyacinthus* is the "Madrepora surculosa" scan (USNM 251).
- **Role (d) is unresolved.** No Montipora scan was confirmed as plating. Look at it before downloading.

## Recommended files

All GLBs: 150k triangles, 4096 x 4096 JPEG maps, Draco compressed (read from each GLB header). Bytes are from HEAD requests, or the file API for the zip.

| # | Role | Scan | USNM | Size, cm | Bytes | Media licence |
|---|---|---|---|---|---:|---|
| 1 | a. Hero branching | Acropora valenciennesi | 47056 | 13.3 x 9.6 x 6.1 | 7,023,244 | CC0, [record](http://n2t.net/ark:/65665/36d18f5fd-6814-47a1-b29f-74c26e04d80c) |
| 2 | a. Hero, bake source | same specimen | 47056 | 13.3 x 9.6 x 6.1 | 193,281,750 | CC0, [record](http://n2t.net/ark:/65665/36d18f5fd-6814-47a1-b29f-74c26e04d80c) |
| 3 | a. Macro | Acropora digitifera: Detail View | 48086 | 2.9 x 5.2 x 2.5 | 5,326,008 | CC0, [record](http://n2t.net/ark:/65665/3f8f06337-835d-4e20-a085-1c6d32b2fb0f) |
| 4 | b. Tabular | Madrepora surculosa = Acropora hyacinthus | 251 | 28.9 x 23.5 x 22.9 | 10,687,432 | CC0, [record](http://n2t.net/ark:/65665/398ef4571-5243-47c0-80b9-d53341f85819) |
| 5 | c. Pocillopora | Pocillopora damicornis | 93379 | 15.7 x 9.1 x 15.7 | 8,653,948 | CC0, [record](http://n2t.net/ark:/65665/3261c6112-f66d-4b8a-a6c5-8e4a2ec82edd) |
| 6 | d. Montipora (provisional) | Manopora capitata = Montipora capitata | 305 | 22.6 x 16.5 x 29.0 | 7,261,604 | CC0, [record](http://n2t.net/ark:/65665/3d6c991cb-d8ea-4803-8616-8fd3f868efe0) |
| 7 | e. Brain-type | Goniastrea favulus | 91201 | 7.9 x 3.6 x 6.8 | 10,828,916 | CC0, [record](http://n2t.net/ark:/65665/382be60eb-bff9-45a8-8171-cc9d89cb83aa) |
| 8 | f. Fleshy skeleton | Mussa cactus | 44 | 20.7 x 16.4 x 18.3 | 8,444,200 | CC0, [record](http://n2t.net/ark:/65665/3d2aa3a8a-2def-47da-86d5-18f03b0a6ef5) |

Exact URLs:

1. `https://3d-api.si.edu/content/document/3d_package:ce579ce4-d647-47dc-a111-ccc931760d0b/USNM_47056-150k-4096-high.glb`
2. `https://3d-api.si.edu/content/document/3d_package:ce579ce4-d647-47dc-a111-ccc931760d0b/resources/usnm_47056-full_resolution-obj_std.zip`
3. `https://3d-api.si.edu/content/document/3d_package:bfcdeb60-2d75-4a04-8d16-52f216b33351/USNM_48086_macro-150k-4096-high.glb`
4. `https://3d-api.si.edu/content/document/3d_package:fb975479-5faf-4ab7-aaae-6fad92f7fd55/USNM_251-150k-4096-high.glb`
5. `https://3d-api.si.edu/content/document/3d_package:1951c814-3758-4b7f-b0ba-8f996534ff2b/USNM_93379-150k-4096-high.glb`
6. `https://3d-api.si.edu/content/document/3d_package:958101a1-62c7-4e00-8d85-1703dabe0113/USNM_305-150k-4096-high.glb`
7. `https://3d-api.si.edu/content/document/3d_package:009463d3-6f58-4f5b-8e60-915805a876ee/USNM_91201-150k-4096-high.glb`
8. `https://3d-api.si.edu/content/document/3d_package:7b0bcf89-4494-4f39-a507-ba4dae0f21d2/Mussa_cactus-150k-4096-high.glb`

What the maps are:

- Whole-coral GLBs carry base colour, normal and ambient occlusion. No roughness map is referenced.
- **Macro "Detail View" GLBs carry only normal and ambient occlusion, no colour.** Their full-resolution zips hold an OBJ and no texture. That is fine here, because living colour is ours to add.

Why these:

- **1 and 2, *A. valenciennesi* over *A. cervicornis*.** It comes from Palau; the *cervicornis* scans come from Florida and Mexico (catalogue records), so they are out of place beside clownfish. Its source mesh is also denser for its size. If it looks poor, use *A. cervicornis* USNM 15478 below.
- **3, *A. digitifera*.** It covers about 5 cm of coral. The *cervicornis* macro covers under 2 cm. Use it as the reference for corallite shape and to bake a tiling detail normal.
- **7, *Goniastrea*.** Described as having [groups of polyps in a shared wall, or meandering valleys](https://en.wikipedia.org/wiki/Goniastrea_favulus). *Favia matthaii* has separate round corallites (estimate), so it reads less like a brain. *Diploria* is the classic grooved brain coral, but Atlantic.
- **8, *Mussa cactus*.** GBIF lists it as a synonym of [*Lobophyllia corymbosa*](https://www.gbif.org/species/2260328).

## Licence evidence

| Source | What it says | Covers |
|---|---|---|
| Smithsonian Open Access API, per-item record | The media entry with `type: 3d_voyager` and `id: 3d_package:<uuid>` has `usage.access: "CC0"`, and its `resources` list the downloadable GLB and zip files | **The 3D media, per item** |
| Same API, all 906 invertebrate zoology records with 3D models | All 944 `3d_voyager` media entries say CC0; none differ | The whole set |
| [AWS open data registry](https://registry.opendata.aws/smithsonian-open-access/) | Licence CC0; describes "2-D and 3-D images" plus metadata | The programme |
| Voyager `document.json`, `asset.copyright` | "(c) Smithsonian Institution. All rights reserved." | Identical in all 89 documents checked, including CC0 items |

Reproduce with: `https://api.si.edu/openaccess/api/v1.0/search?q=online_media_type:"3D Models" AND unit_code:"NMNHINV"&rows=1000&api_key=DEMO_KEY`, then find the package id under `online_media.media[]`.

**Reading of the conflict.** The per-item rights field governs. The Voyager line is the same in every file whatever the item, so it looks like a default written by the authoring tool (estimate; no Smithsonian statement about it was found).

Two limits on that evidence:

- `3d.si.edu` and `www.si.edu` refused automated access (403), so the object pages and terms of use were **not read**. Someone should open one object page in a browser and save the CC0 notice with the asset.
- The API lists the `_std.glb` and zip files by name. The `-150k-4096-high.glb` files belong to the same CC0 package, as its viewer copies, but are not listed by name. For the strictest paper trail, use the `_std` files below.

[CC0](https://creativecommons.org/publicdomain/zero/1.0/) does not cover trademarks, gives no warranty, and must not be used to imply endorsement. Credit is optional; keep the USNM number and record link in each asset folder anyway.

### Listed-by-name alternatives to the GLBs

| # | File | Bytes | Triangles / maps |
|---|---|---:|---|
| 1 | `https://3d-api.si.edu/content/document/3d_package:ce579ce4-d647-47dc-a111-ccc931760d0b/resources/usnm_47056-100k-4096_std.glb` | 9,144,164 | 100k / 4096 |
| 3 | `https://3d-api.si.edu/content/document/3d_package:bfcdeb60-2d75-4a04-8d16-52f216b33351/resources/USNM_48086_macro-100k-2048_std.glb` | 5,059,200 | 100k / 2048 |
| 4 | `https://3d-api.si.edu/content/document/3d_package:fb975479-5faf-4ab7-aaae-6fad92f7fd55/resources/usnm_251-100k-2048_std.glb` | 6,656,156 | 100k / 2048 |
| 5 | `https://3d-api.si.edu/content/document/3d_package:1951c814-3758-4b7f-b0ba-8f996534ff2b/resources/usnm_93379-100k-2048_std.glb` | 6,021,400 | 100k / 2048 |
| 6 | `https://3d-api.si.edu/content/document/3d_package:958101a1-62c7-4e00-8d85-1703dabe0113/resources/usnm_305-100k-2048_std.glb` | 4,836,900 | 100k / 2048 |
| 7 | `https://3d-api.si.edu/content/document/3d_package:009463d3-6f58-4f5b-8e60-915805a876ee/resources/usnm_91201-100k-2048_std.glb` | 6,010,316 | 100k / 2048 |
| 8 | `https://3d-api.si.edu/content/document/3d_package:7b0bcf89-4494-4f39-a507-ba4dae0f21d2/resources/Mussa_cactus-150k-4096_std.glb` | 12,729,604 | 150k / 4096 |

Numbers 1 and 8 keep 4096 maps in this form; the others drop to 2048.

## Will it survive a close-up?

**All figures here are estimates.** They treat the coral's surface area as equal to its bounding box and assume 70% of the texture is used. Branching corals have more surface than that, so real detail is coarser.

At 1440 pixels high, a 15 cm tall view needs about 0.10 mm per pixel; a 5 cm view needs about 0.035 mm.

| Scan | GLB triangle edge | GLB texel | Full-resolution triangle edge |
|---|---:|---:|---:|
| A. valenciennesi | 0.91 mm | 0.067 mm | 0.14 mm (6M) |
| A. cervicornis 15478 | 1.53 mm | 0.114 mm | 0.37 mm (about 2.6M, from file size) |
| A. digitifera macro | 0.33 mm | 0.025 mm | 0.05 mm (6M) |
| A. cervicornis macro | 0.15 mm | 0.011 mm | 0.03 mm (3M) |
| A. hyacinthus (surculosa) | 2.40 mm | 0.179 mm | 0.21 mm (20M) |
| P. damicornis | 1.28 mm | 0.095 mm | 0.11 mm (20M) |
| M. capitata | 2.15 mm | 0.160 mm | 0.19 mm (20M) |
| G. favulus | 0.58 mm | 0.043 mm | 0.05 mm (20M) |
| Mussa cactus | 1.77 mm | 0.132 mm | 0.31 mm (about 5M, from file size) |

Full-resolution counts of 3M, 6M and 20M are read from the OBJ file names.

- **One coral filling the screen:** the 4096 GLBs should hold for the smaller corals. *A. hyacinthus* and *M. capitata* will be softer.
- **Closer than that:** corallites on the GLBs exist mostly in the normal map, not the mesh, so their outlines will look smooth. Only the full-resolution zip can fix this: rebuild a denser mesh and bake new maps from it.
- That is why the hero, and only the hero, gets its zip now. Fetch others only if M1 shows the need.

## Full-resolution zips, if needed later

| Scan | Zip bytes | Contents | Unpacked OBJ |
|---|---:|---|---:|
| [A. valenciennesi (pick 2)](https://3d-api.si.edu/content/document/3d_package:ce579ce4-d647-47dc-a111-ccc931760d0b/resources/usnm_47056-full_resolution-obj_std.zip) | 193,281,750 | 6M OBJ, TIFF (size not read) | 732,264,858 |
| [A. cervicornis 15478](https://3d-api.si.edu/content/document/3d_package:8e3e67d1-591a-4488-b437-dee35e796d9e/resources/Acropora_cervicornis-full_resolution-obj_std.zip) | 187,821,324 | OBJ, TIFF 8192 (from byte count) | 339,954,245 |
| [A. digitifera macro](https://3d-api.si.edu/content/document/3d_package:bfcdeb60-2d75-4a04-8d16-52f216b33351/resources/USNM_48086_macro-full_resolution-obj_std.zip) | 181,305,857 | 6M OBJ, no texture | 1,038,472,737 |
| [A. cervicornis macro](https://3d-api.si.edu/content/document/3d_package:673b3269-ec6f-434b-b30b-67b7e520a780/resources/USNM_74016_macro-full_resolution-obj_std.zip) | 101,110,390 | 3M OBJ, no texture | 560,274,454 |
| [A. hyacinthus (surculosa)](https://3d-api.si.edu/content/document/3d_package:fb975479-5faf-4ab7-aaae-6fad92f7fd55/resources/usnm_251-full_resolution-obj_std.zip) | 669,892,475 | 20M OBJ, JPEG 16384 | 2,670,095,501 |
| [P. damicornis](https://3d-api.si.edu/content/document/3d_package:1951c814-3758-4b7f-b0ba-8f996534ff2b/resources/usnm_93379-full_resolution-obj_std.zip) | 460,083,586 | 20M OBJ, JPEG 8192 | 2,052,696,836 |
| [M. capitata](https://3d-api.si.edu/content/document/3d_package:958101a1-62c7-4e00-8d85-1703dabe0113/resources/usnm_305-full_resolution-obj_std.zip) | 597,811,101 | 20M OBJ, PNG 8192 | 2,507,470,816 |
| [G. favulus](https://3d-api.si.edu/content/document/3d_package:009463d3-6f58-4f5b-8e60-915805a876ee/resources/usnm_91201-full_resolution-obj_std.zip) | 582,463,365 | 20M OBJ, JPEG 8192 | 2,682,040,874 |
| [Mussa cactus](https://3d-api.si.edu/content/document/3d_package:7b0bcf89-4494-4f39-a507-ba4dae0f21d2/resources/Mussa_cactus-full_resolution-obj_std.zip) | 221,819,451 | OBJ, PNG 8192 | 656,959,739 |
| [Favia matthaii](https://3d-api.si.edu/content/document/3d_package:38525e39-31cd-484f-a09d-974eeeb54047/resources/Favia_matthaii-full_resolution-obj_std.zip) | 123,521,707 | OBJ, PNG 8192 | 185,797,877 |

## Considered, not picked

All CC0 by the same per-item field. Bytes are for the 150k / 4096 GLB, linked.

| Role | Scan | USNM | Size, cm | Bytes | Note |
|---|---|---|---|---:|---|
| a | [Acropora cervicornis](https://3d-api.si.edu/content/document/3d_package:8e3e67d1-591a-4488-b437-dee35e796d9e/Acropora_cervicornis-150k-4096-high.glb) | [15478](http://n2t.net/ark:/65665/3147268f9-134a-4e56-abc4-5747d0236cc8) | 21.6 x 15.5 x 11.4 | 7,282,972 | **Backup hero.** Zip is 188 MB |
| a | [A. cervicornis: Detail View](https://3d-api.si.edu/content/document/3d_package:673b3269-ec6f-434b-b30b-67b7e520a780/USNM_74016_macro-150k-4096-high.glb) | [74016](http://n2t.net/ark:/65665/38cd9e6f3-77ac-4729-8a93-818fab8c5344) | 1.5 x 1.4 x 1.8 | 6,031,996 | Finest mesh at small size, but under 2 cm of coral |
| a | [Acropora secale](https://3d-api.si.edu/content/document/3d_package:cb2e1f4d-8eaa-454b-b61d-cc78b6b64b7b/usnm_268-150k-4096-high.glb) | [268](http://n2t.net/ark:/65665/3efb74358-0814-465f-8c7e-263836c4f72d) | 25.8 x 22.3 x 16.8 | 9,529,048 | Has a small *Tubipora* colony attached (record note); zip is 712 MB |
| b | [Madrepora hyacinthus](https://3d-api.si.edu/content/document/3d_package:1a0a3b2d-5ef6-4bc0-af39-0a35d95f1f01/USNM_246-150k-4096-high.glb) | [246](http://n2t.net/ark:/65665/3fdf539df-6f98-4b91-a91c-53aa88a67457) | 13.2 x 9.5 x 11.1 | 9,521,964 | **Now catalogued as *A. humilis***, so not a table coral |
| d | [Manopora lichen](https://3d-api.si.edu/content/document/3d_package:b7144484-d99d-46a3-9793-73bf0990b8a4/USNM_336-150k-4096-high.glb) | [336](http://n2t.net/ark:/65665/3d08e9534-675b-48eb-9444-d5201fc2ae7c) | 11.1 x 13.1 x 12.8 | 7,757,964 | Now *Montipora lichen*; form unknown |
| d | [Montipora danae](https://3d-api.si.edu/content/document/3d_package:ff14a4a3-2c3b-4813-976d-b605e1040e80/Montipora_danae-150k-4096-high.glb) | [307](http://n2t.net/ark:/65665/3f530c219-71bf-4aa0-8b00-79bbcd5d76f4) | 14.3 x 10.5 x 8.0 | 5,947,372 | Smithsonian groups it with encrusting corals (search result text) |
| e | [Favia matthaii](https://3d-api.si.edu/content/document/3d_package:38525e39-31cd-484f-a09d-974eeeb54047/Favia_matthaii-150k-4096-high.glb) | [38381](http://n2t.net/ark:/65665/3ea1387e0-6166-444e-a45b-cf5724677baf) | 8.4 x 7.1 x 7.3 | 7,530,940 | Smallest useful zip, 124 MB. Good if a round-polyp coral is wanted |
| e | [Diploria labyrinthiformis](https://3d-api.si.edu/content/document/3d_package:87738412-3acd-45d1-bff4-3ab67093470e/USNM_74947-150k-4096-high.glb) | [74947](http://n2t.net/ark:/65665/3043336fc-ef60-46be-b406-92f5e71c9f4e) | 10.0 x 10.8 x 10.0 | 11,278,748 | True brain pattern; from Belize |
| f | [Lobophyllia wellsi](https://3d-api.si.edu/content/document/3d_package:1b636045-956c-44e3-a420-365b8394c74e/Lobophyllia_wellsi-150k-4096-high.glb) | [100258](http://n2t.net/ark:/65665/36ce2f1a5-c16e-4995-bba1-e7b4bf6c6328) | 18.6 x 20.4 x 15.9 | 6,992,080 | From the Red Sea coast of Egypt |

### Plating coral: what to look at

*M. capitata* [can be encrusting, plating or branching, even within one colony](https://reefbuilders.com/2021/07/27/montipora-capitata-the-plating-branching-bumpy-monti), and Smithsonian's coral pages group this specimen with encrusting corals (search result text; page not opened). If it is not plate-like, view these CC0 scans next:

| Scan | Size, cm | Bytes | Record | Form |
|---|---|---:|---|---|
| [Montipora marshallensis](https://3d-api.si.edu/content/document/3d_package:7aea8f79-772b-4a97-b8a0-7b9d7b6ed7c1/Montipora_marshallensis-150k-4096-high.glb) | 15.4 x 15.8 x 7.1 | 6,580,212 | [CC0](http://n2t.net/ark:/65665/36539ca43-fb13-4de0-8340-bc9aef53a617) | Flattest Montipora found; form unknown |
| [Pavona cactus](https://3d-api.si.edu/content/document/3d_package:1b481481-8f5d-492e-8b52-23a6fe2d9cd9/Pavona_cactus-150k-4096-high.glb) | 15.4 x 12.4 x 9.2 | 6,648,444 | [CC0](http://n2t.net/ark:/65665/3a956f15f-6219-4640-babb-9a425a2562e7) | Thin upright leaves (estimate); not a Montipora |
| [Agaricia lamarcki](https://3d-api.si.edu/content/document/3d_package:ec2c0385-05c2-4591-9550-6e7a810b5d9f/Agaricia_lamarcki-150k-4096-high.glb) | 14.4 x 14.5 x 5.6 | 4,219,860 | [CC0](http://n2t.net/ark:/65665/37d657fef-eacb-46f4-a9c2-d34150352b72) | Flat plates (estimate); Atlantic, not a Montipora |

If none works, build the plate in Blender and use the [*Manopora lichen* Detail View](https://3d-api.si.edu/content/document/3d_package:0b96ef57-e30b-4e78-a6cb-a2662c32e9f6/resources/USNM_336_macro-100k-2048_std.glb) (5,642,608 bytes, CC0) for surface detail.

## Poly Haven sand and rubble, 4k JPEG

Both are by Rob Tuytel, cover 2 x 2 m, and are [CC0](https://polyhaven.com/license). Sizes are from `https://api.polyhaven.com/files/<id>`.

Take the four marked "yes". `arm` packs ambient occlusion, roughness and metalness (estimate, by its name), so the separate files are not needed.

**coral_gravel** ([info](https://api.polyhaven.com/info/coral_gravel))

| Map | Take | Bytes | URL |
|---|---|---:|---|
| Diffuse | yes | 12,133,953 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_gravel/coral_gravel_diff_4k.jpg |
| nor_gl | yes | 19,920,020 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_gravel/coral_gravel_nor_gl_4k.jpg |
| arm | yes | 4,979,366 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_gravel/coral_gravel_arm_4k.jpg |
| Displacement | yes | 2,875,552 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_gravel/coral_gravel_disp_4k.jpg |
| Rough | no | 7,916,287 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_gravel/coral_gravel_rough_4k.jpg |
| AO | no | 9,526,420 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_gravel/coral_gravel_ao_4k.jpg |
| rough_ao | no | 16,622,902 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_gravel/coral_gravel_rough_ao_4k.jpg |
| nor_dx | no | 20,290,974 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_gravel/coral_gravel_nor_dx_4k.jpg |

Four maps: 39,908,891 bytes.

**coral_ground_02** ([info](https://api.polyhaven.com/info/coral_ground_02))

| Map | Take | Bytes | URL |
|---|---|---:|---|
| Diffuse | yes | 9,219,183 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_ground_02/coral_ground_02_diff_4k.jpg |
| nor_gl | yes | 14,850,632 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_ground_02/coral_ground_02_nor_gl_4k.jpg |
| arm | yes | 4,683,521 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_ground_02/coral_ground_02_arm_4k.jpg |
| Displacement | yes | 1,737,481 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_ground_02/coral_ground_02_disp_4k.jpg |
| Rough | no | 7,209,959 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_ground_02/coral_ground_02_rough_4k.jpg |
| AO | no | 8,068,155 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_ground_02/coral_ground_02_ao_4k.jpg |
| rough_ao | no | 13,565,995 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_ground_02/coral_ground_02_rough_ao_4k.jpg |
| nor_dx | no | 15,011,759 | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/coral_ground_02/coral_ground_02_nor_dx_4k.jpg |

Four maps: 30,490,817 bytes.

At 2 m across 4096 pixels, one texel is about 0.5 mm (calculated). That suits the wide view. Close-ups of the sand need real grains or a detail texture on top.

## Added later: the birdsnest coral

Used in the tank in place of Pocillopora. The same Smithsonian API lists its package as CC0.

| Scan | USNM | Bytes | Media licence |
|---|---|---:|---|
| [Seriatopora hystrix](https://3d-api.si.edu/content/document/3d_package:4313ff92-0816-476e-aa74-46f296f10074/p0-Part-100k-4096.glb) | 346 | 6,477,848 | CC0, [record](http://n2t.net/ark:/65665/3f8a294a9-4a57-4ee9-b04b-f97cd1122201) |

## Before downloading

1. Look at scans 1, 4 and 6 in the viewer: `https://3d-api.si.edu/voyager/3d_package:<uuid>` (the uuid is in each URL above).
2. Save the CC0 notice from one object page on `3d.si.edu`.
3. Owner approves the list.
