"""Merge per-rock data into public/assets/rock/rock.json and make assets/rock/turntable.png (row per rock)."""

import sys, pathlib, json

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

H = pathlib.Path(__file__).parent
R = [json.load(open(H / f'cache/rock-{i}.json')) for i in range(1, 6)]
json.dump(
    dict(
        units='metres, y up, origin at centre of the footprint, y = 0 at the lowest point',
        color0='r coralline, g up-facing dust, b crevice, a ambient occlusion',
        spheres='[x, y, z, r]',
        ledges='[x, y, z, nx, ny, nz], best first; plane fitted to the surface',
        ledgeRadii='metres, same order: the disc within which relief stays under 2 mm RMS',
        detail=dict(
            normal='rock-detail-normal.jpg',
            albedo='rock-detail-albedo.jpg',
            tile=0.036,
            note='tiling, albedo mean 0.5 (multiply by 2x); blend in below about 0.25 m',
        ),
        source=dict(
            usnm=[
                'USNM_91201 Goniastrea',
                'USNM_251 Acropora hyacinthus',
                'Mussa_cactus',
                'Montipora_marshallensis',
            ],
            textures='Poly Haven coral_ground_02',
            licence='CC0',
        ),
        pieces=R,
    ),
    open(ROOT / 'public/assets/rock/rock.json', 'w'),
    indent=None,
    separators=(',', ':'),
)
rows = [read_img(H / f'turntable-{i}.png', 'Non-Color') for i in range(1, 6)]
A = np.concatenate(rows[::-1], 0)
h, w = A.shape[:2]
A = A[: h // 2 * 2, : w // 2 * 2].reshape(h // 2, 2, w // 2, 2, 4).mean((1, 3))
np_img('t', A, 'Non-Color', H / 'turntable.png')
log([(r['id'], r['size'], r['triangles'], r['trianglesMid'], len(r['spheres']), len(r['ledges'])) for r in R])
