# Clownfish (*Amphiprion ocellaris*, female, 75 mm)

**Source.** Built from nothing by the scripts here. Measurements, ray counts, bar positions and colours: `docs/m0/FISH.md`. No scan, photo or downloaded texture is used, so no outside licence applies. Head profile, eye, face colour and the weight of the black fin edges were judged by eye against `reference/private/clowns-torch.png` (looked at only, never copied or sampled into a texture). The fish in it is about 150 px long, so close-up detail has no reference.

| File | Does |
|---|---|
| `fishlib.py` | Any species: loft with a mouth-loop front, scales, rayed fins, eyes, normal bake, GLB writer |
| `species/clownfish.py` | This species: stations, head shape, fin tables, painter |
| `build.py` | `blender -b --factory-startup --python-exit-code 1 -P assets/fish/build.py -- clownfish` (about 35 s; prints a mesh audit per part) |
| `render.py` | Same, `-- clownfish <tile folder>`; reads the shipped GLB, writes `turntable.png` (about 3 min). Optional view list and sample count after the folder. `--vertex-alpha` lights the fins from `COLOR_0` alpha alone, as the runtime does today; the default uses the per-texel mask |

**New species:** add `species/<name>.py` with the same names: `STATIONS MOUTH EYE SCALE MESH LENGTH TL_SL POWER MALE_SCALE FILL`, `head() micro() fins() paint_body() paint_fin() paint_eye()`. Fin names must stay dorsal, anal, caudal, pectoral, pelvic (texture layout).

**Output.** 29,568 triangles: body 10.1k, dorsal 4.2k, anal 2.1k, tail 3.4k, pectorals 5.8k together, pelvics 2.7k together, eyes 1.5k. Total length 74.98 mm. Rays: dorsal XI,15; anal II,12; pectoral 17; pelvic I,5; tail 17 (tail count is an estimate).

**Departures from FISH.md.** The front stations (s 0 to .20) are higher and wider, most at the tip (about +60% at s .02, +15% at s .10, +3% at s .20), because the photo shows a blunt dome; eye 0.078 SL with pupil 0.57; mouth narrower and lower; black fin edges up to 0.034 SL on trailing edges (spec: 0.015 everywhere).

**Notes for the runtime**
- Origin is the middle of the total length, on the snout-to-tail axis. The fish's left is -z.
- `COLOR_0` follows ASSETS.md. Both pelvics share id 6: tell them apart by the sign of z. The eyes are id 7 with r = 0.
- **Fin light mask.** The blue channel of `arm` (unused by glTF here, `metallicFactor` is 0) holds how much light a fin passes, 0-1: membrane about .75 (pectoral .6), rays about a third of that, black .10, clear margin .88. It is 0 on body and eyes. `COLOR_0` alpha carries the same thing per vertex, too coarse to show ray branches. Use one or the other, not their product. ASSETS.md does not mention this channel yet.
- The last rows of the body (s above about .98) ramp `COLOR_0` r from 0 to .9 and alpha from .06 to .20, with id 0 and flex 0, so back light does not cut off square at the tail.
- Fins are closed thin solids: front and back sheets meet at the tip and both outer rays. The only open edges are at the roots, buried in the body. The body is open in two hidden places: the back of the mouth pocket, and a slit at the tail end that tapers to nothing inside the tail fin. `doubleSided` is on as the contract asks. Shadow bias needs care.
- The JSON adds `eyeR`, `eyeRadius`, `standardLength`, `triangles`, `maleScale`. `axisL`/`axisR` run from the lower to the upper end of the pectoral base.
- One material per GLB cannot hold a clear part, so the main mesh has an iris and a lens standing out through the pupil. The clear cornea dome is a separate optional file, `clownfish-cornea.glb` (1,024 triangles); it is not in the turntable.
- Skin should reflect very little under water (relative IOR about 1.05).

**Known faults**
- Eye: pupil, iris and rim are still concentric circles, and very close up it reads a little like glass set in a socket.
- Sensory pores and nostrils look slightly drilled; the cheek between them is smooth.
- The end of the body still shows as a faint curved step under the tail rays at close range.
- The gill cover is a clear line at the throat and behind the pectoral, but fades to a soft crease where it crosses the head bar.
- Corners of the tail and tips of the pelvics still show short straight segments when they fill the screen (triangle budget).
- Bar outlines step along scale edges; a few steps look cut.
- The pale edge of the tail looks grey until the renderer lets the background through.
- 2 of 29,568 triangles face against their normals, at the top corner of the tail base, next to the fin root.
- No view here is lit straight from behind; `fins_backlit` is a low view with the light above.
- The mouth does not open (no morph target) and there are no lower-detail versions.
- Not tested bending or swimming, or in the runtime.
