# Library and builder of the clownfish (*Amphiprion ocellaris*, female, 75 mm)

**To build the shipped clownfish**, run `blender -b --factory-startup --python-exit-code 1 -P assets/fish2/build_clownfish.py`. It takes the species file and the eye from `assets/fish2/` and the rest from here. Nothing in this folder makes a fish by itself.

**Source.** Built from nothing by the scripts here. Measurements, ray counts, bar positions and colours: `docs/m0/FISH.md`. No scan, photo or downloaded texture is used, so no outside licence applies. Head profile, eye, face colour and the weight of the black fin edges were judged by eye against `reference/private/clowns-torch.png` (looked at only, never copied or sampled into a texture). The fish in it is about 150 px long, so close-up detail has no reference.

| File | Does |
|---|---|
| `fishlib.py` | The library: loft with a mouth-loop front, scales, rayed fins, eyes, normal bake, GLB writer |
| `build.py` | The steps from species file to GLB, run by `build_clownfish.py` (about 35 s; prints a mesh audit per part). Started directly, it stops with a message |
| `../fish2/species/clownfish.py` | The species: stations, head shape, fin tables, painter |
| `render.py` | `blender -b --factory-startup --python-exit-code 1 -P assets/fish/render.py -- clownfish <tile folder>`; reads the shipped GLB, writes `turntable.png` (about 3 min). Optional view list and sample count after the folder. `--vertex-alpha` lights the fins from `COLOR_0` alpha alone, as the runtime does today; the default uses the per-texel mask |

**New species:** start from `assets/fish2/`, whose `build.py` and library are the newer ones.

**Output.** 29,696 triangles, and 1,024 in the cornea. Total length 74.98 mm. Rays: dorsal XI,15; anal II,12; pectoral 17; pelvic I,5; tail 17 (tail count is an estimate).

**Departures from FISH.md.** The front stations (s 0 to .20) are higher and wider, most at the tip (about +60% at s .02, +15% at s .10, +3% at s .20), because the photo shows a blunt dome; eye 0.078 SL with pupil 0.64; mouth narrower and lower; black fin edges up to 0.034 SL on trailing edges (spec: 0.015 everywhere).

**Notes for the runtime**
- Origin is the middle of the total length, on the snout-to-tail axis. The fish's left is -z.
- `COLOR_0` follows ASSETS.md. Both pelvics share id 6: tell them apart by the sign of z. The eyes are id 7 with r = 0.
- **Fin light mask.** The blue channel of `arm` (unused by glTF here, `metallicFactor` is 0) holds how much light a fin passes, 0-1: membrane about .75 (pectoral .6), rays about a third of that, black .10, clear margin .88. It is 0 on body and eyes. `COLOR_0` alpha carries the same thing per vertex, too coarse to show ray branches. Use one or the other, not their product. ASSETS.md does not mention this channel yet.
- The last rows of the body (s above about .98) ramp `COLOR_0` r from 0 to .9 and alpha from .06 to .20, with id 0 and flex 0, so back light does not cut off square at the tail.
- Fins are closed thin solids: front and back sheets meet at the tip and both outer rays. The only open edges are at the roots, buried in the body. The body is open in two hidden places: the back of the mouth pocket, and a slit at the tail end that tapers to nothing inside the tail fin. `doubleSided` is on as the contract asks. Shadow bias needs care.
- The JSON adds `eyeR`, `eyeRadius`, `standardLength`, `triangles`, `maleScale`. `axisL`/`axisR` run from the lower to the upper end of the pectoral base.
- One material per GLB cannot hold a clear part, so the main mesh has an iris and a lens standing out through the pupil. The clear cornea dome is a separate optional file, `clownfish-cornea.glb` (1,024 triangles); it is not in the turntable.
- Skin should reflect very little under water (relative IOR about 1.05).

**The picture.** `turntable.png` shows an earlier version of this fish. The shipped one has another eye and smoother bar edges.

**Known faults**
- Sensory pores and nostrils look slightly drilled; the cheek between them is smooth.
- The end of the body still shows as a faint curved step under the tail rays at close range.
- The gill cover is a clear line at the throat and behind the pectoral, but fades to a soft crease where it crosses the head bar.
- Corners of the tail and tips of the pelvics still show short straight segments when they fill the screen (triangle budget).
- The pale edge of the tail looks grey until the renderer lets the background through.
- 23 of 29,696 triangles face against their normals.
- No view here is lit straight from behind; `fins_backlit` is a low view with the light above.
- No morph target for the mouth: the runtime opens it, see `assets/fish2/SOURCE.md`. There is no lower-detail version.
