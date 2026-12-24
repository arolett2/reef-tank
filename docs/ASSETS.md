# Models

What the running tank expects of a model file, and where each one comes from. The code relies on this. Change it here first, then in code.

A model is built by a Blender script in `assets/<name>/` and written to `public/assets/<name>/`. "Runtime" means the code in the browser. A "level" is one of two versions of a shape, detailed or light.

## Where each model comes from

| In `public/assets/` | Made by | Starts from | Licence of the source |
|---|---|---|---|
| `hyacinthus`, `secale`, `goniastrea`, `mussa`, `pavona`, `seriatopora` | `assets/common/coral_prep.py`, settings in `assets/<name>/config.json` | One Smithsonian scan each. The feet of `pavona` and `seriatopora` also take relief and tone from the rock | CC0 |
| `corallite` (cups and polyps) | `assets/corallite/` | Outlines measured on a Smithsonian scan of *Acropora digitifera*; the rest is modelled | CC0 |
| `rock` | `assets/rock/` | Four Smithsonian scans and a Poly Haven texture | CC0 |
| `sand` | `assets/sand/` | Grains cut from two Smithsonian scans and a Poly Haven texture | CC0 |
| `torch` | `assets/torch/` | Modelled from nothing; the surface of the stalks takes detail from a Smithsonian scan and a Poly Haven texture | CC0 |
| `zoanthid`, `mushroom` | `assets/zoanthid/`, `assets/mushroom/` | Modelled from nothing | None |
| `fish` | `assets/fish2/`, with a library in `assets/fish/` | Modelled from nothing | None |
| `hardware` | `assets/hardware/` | Modelled from nothing | None |

Each `assets/<name>/SOURCE.md` names the specimen, its record at the museum, the steps and the known faults. `assets/downloads.json` lists the files the scripts read, with their addresses; `tools/fetch.py` downloads them. The project's own work, models included, is under the [MIT licence](../LICENSE).

The program itself also contains other people's code: three.js, the decoder of meshoptimizer and a few smaller parts. Their licences are in [`public/third-party-licences.txt`](../public/third-party-licences.txt), which every build copies. After an update, `tests/licences.test.ts` says whether the texts of three.js, meshoptimizer, MaterialX and Vite, or the version of Earcut, have changed. The Earcut text and the list of smaller parts at the end of the file must be checked by hand.

## For all models

**Space.** Metres, true living size, y up, front faces +z. Origin = the point where the asset sits on rock (corals) or the body centre (fish). Applied transforms, no parent nodes, one mesh per GLB, one material; sand and equipment differ, see below.

**Blender.** `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P <script> -- <args>`. On another system use the path of your own Blender. Random numbers have fixed seeds, but a few scripts do not give the same file to the last byte. The downloaded sources belong in `assets/src-cache`.

## Coral: `assets/<name>/` builds `public/assets/<name>/`

| File | Content |
|---|---|
| `<name>.glb` | Close level, 90-150k triangles, soft corals about 250k. POSITION, NORMAL, TANGENT, TEXCOORD_0, COLOR_0 |
| `<name>-mid.glb` | 20-35k triangles, the same attributes, and 1024 px textures embedded; it may have UVs of its own |
| `<name>.json` / `.bin` | `{layout:{polyps:{offset,shape:[N,8]}}, spheres:[[x,y,z,r]...], size:[x,y,z], source:{usnm,licence}}`. Little-endian float32. Polyp row = position xyz, radius, normal xyz, seed 0-1. `spheres` stand in for the coral when fish steer round it |
| `cups.json` / `.bin` | Only for a stony coral with modelled cups, see [Cups](#cups) |

The torch coral has files of its own: `torch-disc.glb` and `torch-skeleton.glb` for what stands still, and `torch.json` / `.bin` for the resting shape of its tentacles, which the graphics card draws.

`COLOR_0` (vec4, linear data, not a colour): **r** local tissue thickness, mm / 10, by inward ray casts averaged over a cone; **g** growth edge or branch tip, 0-1, soft; **b** valley, pit or mouth, 0-1; **a** ambient occlusion, 0-1. On corals **r = 0 means dead skeleton** (feathered edge; living tissue is never below 0.06).

`COLOR_1` (vec4, 16 bits each; three.js calls it `color_1`): only on soft corals, which move and close polyp by polyp.

| | Content |
|---|---|
| **r** | A random number for each polyp, the same on all its vertices: the runtime tells polyps apart by it |
| **g** | From 0 at the middle of the mouth to 1 at the outermost point, the rim or the tips of the lashes |
| **b** | How freely the vertex moves with the water, 0-1. 0 on the mat between polyps |
| **a** | 1 on the side that faces the light (disc and lashes), 0 on stalks and mat |

Textures: normal (from the scan, softened where the tissue would bridge sharp skeleton) and `detail` in the base-colour slot: greyscale, mean 0.5, high-pass of the scan colour, **no museum lighting, dust, stain or colour**. No roughness picture: the shader gives a number, and the packed build leaves such pictures out of everything but fish.
Tissue: living flesh covers skeleton. Push out along smoothed normals 0.2-0.4 mm (0.5-1.0 mm on Goniastrea and Mussa) and round sharp edges.

## Fish: `assets/fish/` and `assets/fish2/` build `public/assets/fish/`

| File | Content |
|---|---|
| `<model>.glb` | The fish. POSITION, NORMAL, TANGENT, TEXCOORD_0, COLOR_0, three pictures |
| `<model>-cornea.glb` | The clear dome over both eyes, about 1,000 triangles, in the same place and with the same `COLOR_0` as the eyes, so that it turns with them. No pictures: only the glint of the lamps is drawn |
| `<model>.json` | Measures, see below |

All three must exist: a fish without its cornea is an error. The folder also holds light versions, `chromis-mid.glb` and `tang-mid.glb`, which nothing uses yet.

Nose towards +x, y up, metres at adult aquarium size. 15-30k triangles, fins as thin two-sided geometry with modelled rays. COLOR_0: **r** 0 body, 1 fin; **g** fin flex, 0 at its base to 1 at its free edge; **b** fin id / 7 (1 dorsal, 2 anal, 3 caudal, 4 left pectoral, 5 right pectoral, 6 pelvics, 7 eye); **a** translucency. On the tang, body skin under the dorsal and anal fins has r = 1 with fin id 0 and g up to 0.36: skin that is lit like fin, so the join does not show.
JSON: `{length, height, pivots:{pectoralL:[x,y,z],pectoralR:[...],axisL:[...],axisR:[...]}, eye:[x,y,z], mouth:{middle:[x,y,z], corner:[x,y,z]}}`. `mouth` says where the lips meet in front and at the left corner; the runtime splits the lips there, so the model needs a real opening with a pocket behind it.
Textures 2048: base colour, normal (scales), and one with ambient occlusion in red and roughness in green. The eye is separate geometry, a ball that goes on under the skin.

## Evidence for every asset

`assets/<name>/turntable.png`: usually 6 views on neutral grey, rendered in Blender (4 round, 1 top, 1 close-up), clay above, textured or attribute colours below. Rocks and fish have one picture each, such as `turntable-tang.png`. `assets/<name>/SOURCE.md`: source, licence, what was done, triangle counts, known faults.

## Rock and sand

Rocks 1-3 have 130-150k triangles. `rock.json`: per piece `spheres` (solids for fish), `ledges` (point and normal of flat seats) and `ledgeRadii`. Rocks 4 and 5 are scaled to 2048 px maps by `tools/shrink-glb.py`. `rock-detail-*.jpg` tile for extreme close-ups; not used yet.

`sand.glb` has two parts, each with its material: the top (TEXCOORD_0) and `sand-face`, the cut against the glass (TEXCOORD_1). `sand.json`: a height grid, which the runtime does not read, and `lipGrains`, 1,500 loose grains along the front edge drawn from `sand-grains.glb`.

## Equipment: `assets/hardware/` builds `public/assets/hardware/<key>.glb`

Metres, y up, made for the back pane: the origin is the point that `along` and `height` in a tank definition give, the pane is the plane z = 0, and the piece reaches into the water along +z. For a side pane the runtime turns it. It may have several meshes. One whose name contains `propeller` turns about the z axis of the whole model, so its shaft must lie there (x = 0, y = 0).

COLOR_0 (data, not a colour) is required on every mesh: **r** ambient occlusion, 0-1; **g** purple crust, 0-1, which shows from 0.6 up. Blue is not read. Material and pictures in the file are not used: the colour comes from the list in `src/scene/hardware.ts`. `hardware.json` holds measurements, for whoever hangs or remodels a piece; the runtime does not read it.

## Cups

`<name>/cups.bin` and `cups.json`, written by `assets/corallite/colony.py`: 20 floats per cup, layout in that file's header. It must be re-run whenever the colony's GLB changes. It also rewrites the colony's GLBs, `.bin` and `.json`, and reads the cup pieces from `assets/corallite/pieces`; order: `build.py -- --staged`, `colony.py -- <name>`, `pores.py -- <name>` (pores once per texture), then copy the pieces to `public/assets/corallite`.
