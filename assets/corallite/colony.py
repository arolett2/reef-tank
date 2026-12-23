"""Puts cups on a branching colony: finds its branch ends, shapes the skin of each into a smooth taper
(tips.py), places every cup (branch.py) and writes them to public/assets/<name>/cups.bin and cups.json.

  Blender -b --factory-startup --python-exit-code 1 -P assets/corallite/colony.py -- <name> [--tint]
  --tint: only refresh the skin values in an existing cups.bin

cups.bin, little-endian float32, 20 per cup, glTF axes, metres where a length:
  0-2    skin point
  3      size
  4-6    y axis (out)
  7      piece 0-5 (radial a-d, axial a-b)
  8-10   z axis (to the tip)
  11     mm below the tip
  12-17  foot quadric a..f (piece mm)
  18     skin tip value (COLOR_0.g x 255, whole part) + random
  19     skin occlusion (COLOR_0.a x 255, whole part) + width/2
After the cups the polyps: rows of position, radius, normal, seed, one per cup that shows its polyp, seated
on the cup floor."""

import sys, json, pathlib, time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'common'))
sys.path.insert(1, str(HERE))
import tips
from branch import *

STARTED = time.time()
RULE = json.loads((HERE / 'pieces/corallite.json').read_text())
# mm between two branch ends that both get an axial
END_GAP = {'hyacinthus': 2.8, 'secale': 3.6}


def to_gltf(v):
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def to_blender(v):
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


class SkinColour:
    """COLOR_0 of a colony's skin round a point (glTF axes, mm)"""

    def __init__(s, path):
        skin = tips.Glb(path)
        s.colour = skin.A['COLOR_0'] / 255
        s.near = kdtree(skin.A['POSITION'].astype('f8') * 1e3)

    def at(s, p):
        return np.mean([s.colour[i] for _, i, _ in s.near.find_n(p, 4)], 0)

    def tint(s, cups):
        """every cup carries the tip colour and shade of the very skin it stands on, so the two can never
        disagree"""
        for r in cups:
            c = s.at(r[:3] * 1e3)
            r[18] = np.floor(c[1] * 255) + min(r[18] % 1, 0.996)
            r[19] = np.floor(c[3] * 255) + ((r[19] * 2 % 2) if r[19] > 2 else r[19]) / 2
        return cups


def refresh_tint(folder, colour):
    shape = json.loads((folder / 'cups.json').read_text())['layout']['cups']['shape']
    raw = (folder / 'cups.bin').read_bytes()
    count = shape[0] * shape[1]
    cups = np.frombuffer(raw, '<f4', count).reshape(shape).astype('f8')
    (folder / 'cups.bin').write_bytes(colour.tint(cups).astype('<f4').tobytes() + raw[count * 4 :])
    print('TINT', len(cups))


def scan_ends(name):
    """the branch ends coral_prep.py measured: the first polyp rows, all with the radius of an axial"""
    rows = tips.rows(ROOT, name).astype('f8')
    rows = rows[: np.argmax(rows[:, 3] < rows[0, 3] * 0.999)]
    points, axes = to_blender(rows[:, :3]) * 1e3, to_blender(rows[:, 4:7])
    return [(p, unit(d)) for p, d in zip(points, axes) if unit(d)[2] > 0.15]


def fit_ends(name, folder):
    """(apex, axis, width, branch radius) of every branch that can carry an axial, and the thin or crooked
    ends that cannot"""
    skin = Skin(folder / f'{name}.glb', np.random.default_rng(7))

    def ray(o, d):
        h = skin.bvh.ray_cast(Vector(o), Vector(d), 14)[0]
        return None if h is None else np.array(h)

    ends, blunt, refused = [], [], collections.Counter()
    for p, d in skin.find_ends(RULE['placement']['minTipGap']) + scan_ends(name):
        end, why = tips.branch_fit(p, d, skin.P, skin.N, skin.near, ray)
        if end is None:
            refused[why] += 1
            if why in ('thin', 'axis'):
                blunt.append(p)
        elif any(np.linalg.norm(end[0] - e[0]) < END_GAP[name] for e in ends):
            refused['close'] += 1
        else:
            ends.append(end)
    print('ENDS', name, 'kept', len(ends), 'refused', dict(refused))
    return ends, np.array(blunt).reshape(-1, 3)


def polyp_of(cup, rng):
    """a polyp row, seated on the floor of the cup"""
    calice = RULE['pieces'][cup.kind]['calice']
    axis = np.array(calice['axis'])
    floor = np.array(calice['floor']) + axis * 0.03
    by_foot = 1 - smoothstep(0, 0.5, floor[1] - SKIN)
    M = np.stack([cup.x, cup.y, cup.z], 1)
    p = cup.at + M @ ((floor + [0, by_foot * cup.foot[5] - SKIN, 0]) * cup.scale)
    n = to_gltf(unit(M @ axis))
    return [*to_gltf(p) * 1e-3, calice['radius'] * cup.scale * 1e-3, *n, rng.random()]


def cup_rows(cups, colour, rng):
    """the cups and polyps as the rows of cups.bin. No cups on dead rock (COLOR_0.r = 0), and half of them
    along its feathered edge."""
    share = sum(RULE['placement']['polypShare'])
    rows, polyps = [], []
    for c in cups:
        if colour.at(to_gltf(c.at))[0] < 0.015 + 0.03 * c.seed:
            continue
        up = unit(c.y)
        place = [*to_gltf(c.at) * 1e-3, c.scale, *to_gltf(up), KINDS.index(c.kind), *to_gltf(c.z), c.below]
        rows.append([*place, *c.foot, c.seed, np.linalg.norm(c.x)])
        if rng.random() < share or c.kind.startswith('axial'):
            polyps.append(polyp_of(c._replace(y=up), rng))
    return np.array(rows, 'f8'), np.array(polyps, '<f4')


def save(folder, cups, polyps):
    assert np.isfinite(cups).all() and np.isfinite(polyps).all()
    (folder / 'cups.bin').write_bytes(cups.tobytes() + polyps.tobytes())
    layout = dict(
        cups=dict(offset=0, shape=list(cups.shape)), polyps=dict(offset=cups.nbytes, shape=list(polyps.shape))
    )
    conform = {k: RULE['conform'][k] for k in ('radialRadius', 'axialRadius')}
    (folder / 'cups.json').write_text(json.dumps(dict(layout=layout, skinY=RULE['skinY'], conform=conform)))


def plant(name, folder):
    tips.restore(ROOT, name)
    ends, blunt = fit_ends(name, folder)
    points, axes, widths, radii = (np.array(c) for c in zip(*ends))
    rng = np.random.default_rng(23)
    scales = np.clip(0.62 + 0.26 * widths, 0.74, 0.95) * rng.uniform(0.9, 1.1, len(ends))
    reach = rng.uniform(2.6, 5.6, len(ends)) * np.clip(radii / 1.7, 0.7, 1.15)
    tips.shape(ROOT, name, to_gltf(points), to_gltf(axes), widths, radii, reach, to_gltf(blunt))

    skin = Skin(folder / f'{name}.glb', np.random.default_rng(7))
    planting = Planting(skin, RULE, points, axes, scales, widths)
    colour = SkinColour(folder / f'{name}.glb')
    rows, polyps = cup_rows(planting.cups, colour, skin.rng)
    save(folder, colour.tint(rows).astype('<f4'), polyps)
    bare = len(planting.cups) - len(rows)
    print('CUPS', len(rows), 'left off dead rock', bare, 'axial', len(ends), 'polyps', len(polyps))
    print('no foothold', dict(planting.refused), 'seconds', round(time.time() - STARTED))


args = sys.argv[sys.argv.index('--') + 1 :]
folder = ROOT / 'public/assets' / args[0]
if '--tint' in args:
    refresh_tint(folder, SkinColour(folder / f'{args[0]}.glb'))
else:
    plant(args[0], folder)
