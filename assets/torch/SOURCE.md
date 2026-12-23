# Torch coral base: discs and skeleton

| Item | Source | Licence |
|---|---|---|
| Head positions, tentacles | `settle.py` (this project) | own |
| Shape of discs, stalks, crusts | `torchlib.py`, `skeleton.py`, `disc.py` (this project, built from nothing) | own |
| Fine relief and tone on the stalks | Two patches from the side of the *Goniastrea* scan, Smithsonian USNM 91201 (`donor.py`) | CC0 |
| Grain under 0.3 mm on the stalks | Poly Haven `coral_ground_02`, as grey tone and bump only | CC0 |

No reference photo was used in any texture.

**Rebuild:** `assets/torch/run.sh` runs `donor.py` (3 s), `skeleton.py` (about 90 s), `disc.py` (10 s), `turntable.py` (40 s) in that order; `assets/torch/run.sh skeleton disc` runs only those. `donor.py` and `skeleton.py` leave `build/donor.npz` and `build/skeleton.npz` for the steps after them. `settle.py` runs apart: it writes `public/assets/torch/torch.json`, and everything else has to follow it.

| Output | Triangles | Textures (embedded JPEG) |
|---|---|---|
| `public/assets/torch/torch-disc.glb` | 29,952 | 2048 x 1024: grey `detail` in the base-colour slot, normal |
| `public/assets/torch/torch-skeleton.glb` | 15,958 | 2048 x 2048: base colour (real colour, not grey), normal |

**COLOR_0** is data and must not multiply the texture; a standard glTF viewer does multiply it and shows a red skeleton. Disc: r distance to skeleton in mm / 10, g lip edge, b mouth and grooves, a occlusion. Skeleton: r thickness, g the band just under the flesh, b crevices, a occlusion. Occlusion counts discs and skeleton, not tentacles.

**Skeleton.** Four stems on one encrusting foot (100 x 81 mm); each carries one bud that leaves it 36, 52, 61 or 76 mm below the origin. Single stalks are 14-20 mm wide, stems 16-27 mm, more only where a section cuts through a fork. 48 ribs per stalk run down to about y -0.06. Colour is layered by cause: bare skeleton under the flesh, a film of algae that darkens downwards and in the valleys, coralline plates low down and on shaded faces. Texture density is 8.4 texels/mm on the upper outside, 4 low down, 4.5 on inward faces.

**Disc.** Rim is a 4.5 mm roll; the hem hangs 5-12 mm in uneven lobes and thins to 0.3 mm. 96 segments on rim and hem, 48 elsewhere.

`turntable.png`: front, right, back, left (tentacles hidden to show the discs), top, close-up. Tentacle and flesh colours there are placeholders.

## Known faults
- **Placement:** standing free, the colony is still a crown on about 100 mm of stalks. Rock should reach local y -0.02 to 0, or the colony should sink 60-80 mm. That is a change in `src/tanks/home-reef.ts`, not here.
- The stems stand rather upright and are 20-25 mm wide in places below y -0.04, against a brief of 14-20.
- Below y -0.045 there are only 4 texels/mm: soft at under 100 mm distance.
- Tentacles start as open tubes and overlap heavily at the root (median spacing 1.6 mm, tube radius 2.4 mm), so they still meet the disc in a hard line; the blend belongs in the tentacle shader.
- The bare disc is smooth and shiny in the turntable; the gloss is the placeholder material.
- Tentacles (`settle.py`) cross, and tips bunch in the close-up. In life they are more and less tangled; here gaps show.
