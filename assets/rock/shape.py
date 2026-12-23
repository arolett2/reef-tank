"""Stage 2. Builds one rock as a signed distance volume out of scan bricks, carved (cache/raw-N.npz).

Blender -b --factory-startup --python-exit-code 1 -P assets/rock/shape.py -- <1..5>"""

import sys, pathlib, math

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from carve import *

ID = int(sys.argv[sys.argv.index('--') + 1])
rng = np.random.default_rng(100 + ID)
# Armature only: capsules (a, b, ra, rb, flatten z) in mm, z up, front -y. It fixes arches and ledges; what
# you see is the scan bricks laid over it.
# holes: polylines with radii. ledge: Montipora plates (position, outward yaw deg, tilt, scale).
ROCKS = {
    1: dict(
        dim=(380, 240, 220),
        h=0.62,
        s=(1.05, 1.9),
        n=170,
        core=[
            ((-128, 15, 25), (-118, 5, 120), 46, 34, 1),
            ((118, -5, 20), (128, 20, 105), 50, 36, 1),
            ((-118, 10, 142), (20, 5, 168), 30, 26, 0.8),
            ((20, 5, 168), (120, 15, 125), 26, 34, 0.8),
            ((-20, 72, 20), (40, 66, 95), 38, 26, 1),
            ((-100, -48, 118), (-60, -55, 112), 30, 24, 0.45),
            ((95, -62, 78), (130, -50, 82), 32, 28, 0.45),
            ((10, 50, 130), (-20, 40, 150), 26, 24, 1),
        ],
        holes=[
            ([(-30, -60, 150), (-36, 20, 142), (-20, 90, 158)], [13, 11, 15]),
            ([(120, -90, 52), (112, -20, 60), (150, 60, 48)], [13, 12, 15]),
            ([(-190, 0, 70), (-128, 10, 62), (-110, 80, 78)], [14, 13, 14]),
        ],
        ledge=[
            ((-92, -62, 122), 250, 12, 1.0),
            ((118, -72, 84), 285, 8, 0.95),
            ((60, -34, 178), 270, 14, 0.8),
        ],
    ),
    2: dict(
        dim=(300, 200, 180),
        h=0.5,
        s=(0.95, 1.7),
        n=140,
        core=[
            ((-85, 20, 15), (-88, 15, 95), 42, 36, 1),
            ((-88, 10, 118), (60, -10, 134), 32, 24, 0.6),
            ((60, -10, 134), (112, -20, 120), 24, 18, 0.7),
            ((-30, 45, 10), (70, 40, 20), 32, 34, 0.8),
            ((72, 42, 20), (84, 28, 110), 27, 20, 1),
        ],
        holes=[
            ([(-150, -10, 70), (-88, 10, 62), (-60, 90, 74)], [12, 11, 14]),
            ([(10, -30, 170), (6, -5, 130), (16, 10, 80)], [9, 11, 14]),
        ],
        ledge=[
            ((20, -58, 138), 265, 6, 1.0),
            ((108, -34, 128), 320, 10, 0.75),
            ((-112, -32, 84), 230, 12, 0.8),
        ],
    ),
    3: dict(
        dim=(240, 180, 260),
        h=0.5,
        s=(0.95, 1.8),
        n=140,
        core=[
            ((-20, 10, 18), (-52, 12, 110), 48, 28, 1),
            ((-52, 12, 110), (-14, 6, 200), 28, 34, 1),
            ((40, 0, 18), (62, 5, 100), 44, 26, 1),
            ((62, 5, 100), (16, 0, 204), 25, 32, 1),
            ((0, 0, 205), (2, 4, 222), 30, 22, 1),
            ((60, -38, 128), (78, -44, 130), 28, 24, 0.45),
            ((-60, -36, 66), (-72, -44, 66), 30, 24, 0.5),
        ],
        holes=[
            ([(-10, -80, 40), (4, 0, 36), (-6, 80, 50)], [13, 12, 15]),
            ([(-60, -70, 172), (-30, 0, 170), (-50, 70, 180)], [9, 8, 11]),
        ],
        ledge=[
            ((72, -48, 136), 290, 8, 0.85),
            ((-66, -52, 72), 245, 10, 0.85),
            ((0, -34, 214), 270, 16, 0.65),
        ],
    ),
    4: dict(
        dim=(160, 130, 110),
        h=0.36,
        s=(0.7, 1.25),
        n=95,
        core=[
            ((-36, 8, 20), (-34, 0, 60), 30, 26, 1),
            ((-30, 0, 72), (36, 4, 70), 22, 21, 0.9),
            ((40, 6, 20), (44, 4, 56), 28, 24, 1),
            ((-4, 32, 20), (8, 30, 40), 24, 20, 1),
        ],
        holes=[([(-90, -6, 44), (-36, 2, 38), (-20, 60, 46)], [8, 7, 9])],
        ledge=[((8, -34, 78), 265, 8, 0.6), ((52, -28, 44), 310, 10, 0.5)],
    ),
    5: dict(
        dim=(120, 100, 70),
        h=0.3,
        s=(0.6, 1.05),
        n=75,
        core=[
            ((-28, 0, 16), (6, 8, 34), 22, 20, 0.9),
            ((6, 8, 30), (36, -8, 18), 22, 18, 0.9),
            ((8, 24, 14), (-6, 18, 20), 18, 16, 1),
        ],
        holes=[([(-20, -50, 24), (-10, 0, 22), (-20, 50, 26)], [7, 6, 8])],
        ledge=[((14, -24, 38), 280, 10, 0.45)],
    ),
}
R = ROCKS[ID]
h = R['h']
dim = np.array(R['dim'], float)
pad = 30
lo = np.floor((np.array([-dim[0] / 2, -dim[1] / 2, 0]) - pad) / h).astype(int)
shp = np.ceil((dim + 2 * pad) / h).astype(int)
log('rock', ID, 'grid', shp, f'{shp.prod() / 1e6:.0f}M')


scale = float(np.clip(dim[0] / 300, 0.45, 1))
# --- armature at 4 mm, then resampled
k = 4.0
cl = np.floor(lo * h / k).astype(int) - 1
cn = np.ceil(shp * h / k).astype(int) + 3
X = box_points(cl, cn, k)
warp = (
    np.stack([vnoise(X, 55, 10 * ID + i) - 0.5 for i in range(3)], 1) * 34
    + np.stack([vnoise(X, 24, 10 * ID + 5 + i) - 0.5 for i in range(3)], 1) * 14
)
inset = 9 * np.mean(R['s'])
core = None
for c in R['core']:
    d = capsule(X + warp, *c)
    core = d if core is None else smin(core, d, 14)
core = Vol(core.reshape(cn).astype(np.float32), cl, k)
CP, CF = polys(core, 1e3)
CN = normals(CP, CF)
D = core.sample(box_points(lo, shp, h)).reshape(shp)
own = np.zeros(shp, np.uint8)
log('armature')
# --- bricks
B = {f.stem[6:]: np.load(f) for f in sorted(CACHE.glob('brick_*.npz'))}
B = {n: dict(P=b['P'], F=b['F']) for n, b in B.items()}


def add(name, T, idx, k=2.2):
    """union brick with 3x3+offset transform T into D"""
    b = B[name]
    A, t = T
    P = b['P'] @ A.T.astype(np.float32) + t.astype(np.float32)
    F = b['F'][:, ::-1] if np.linalg.det(A) < 0 else b['F']
    v = mesh_sdf(P, F, h, 9)
    l = np.maximum(v.lo - lo, 0)
    u = np.minimum(v.lo - lo + v.a.shape, shp)
    if (u <= l).any():
        return
    s = tuple(slice(a, c) for a, c in zip(l, u))
    sv = tuple(slice(a - o, c - o) for a, c, o in zip(l, u, v.lo - lo))
    d = v.a[sv]
    e = D[s]
    own[s] = np.where(d < e, idx, own[s])
    D[s] = smin(d, e, k)


def frame(n, spin, mir=False):
    n = n / np.linalg.norm(n)
    a = np.cross((0, 0, 1) if abs(n[2]) < 0.9 else (0, 1, 0), n)
    a /= np.linalg.norm(a)
    b = np.cross(n, a)
    c, s = math.cos(spin), math.sin(spin)
    M = np.stack([a * c + b * s, -a * s + b * c, n], 1)
    M[:, 0] *= -1 if mir else 1
    return M


names = (
    ['gon_under'] * 11
    + ['gon_back'] * 4
    + ['gon_right'] * 3
    + ['gon_left'] * 3
    + ['hya_a'] * 2
    + ['hya_b'] * 2
    + ['hya_c'] * 1
    + ['mus_side'] * 1
)
depth = -np.min(
    [core.sample(CP - CN * t) for t in range(6, 70, 6)], 0
)  # local half thickness of the armature
inst = []
pick = [int(rng.integers(len(CP)))]
dist = np.linalg.norm(CP - CP[pick[0]], axis=1)
while len(pick) < R['n']:
    j = int(np.argmax(dist * rng.uniform(0.75, 1, len(CP))))
    pick.append(j)
    dist = np.minimum(dist, np.linalg.norm(CP - CP[j], axis=1))
for j in pick:
    nm = names[rng.integers(len(names))]
    s = (
        float(np.clip((depth[j] + 9 * scale) / 40, 0.42, R['s'][1]))
        * rng.uniform(0.72, 1.2)
        * (0.55 if nm.startswith(('mus', 'hya')) else 1)
    )
    n = CN[j] + rng.normal(0, 0.16, 3)
    M = frame(n, rng.uniform(0, 6.28), rng.random() < 0.5) @ np.diag(
        s * rng.uniform(0.88, 1.14, 3) * (1, 1, 0.8)
    )
    inst.append((nm, M, CP[j] + CN[j] * (rng.uniform(0.1, 0.5) * inset * min(1, s))))
for p, yaw, tilt, s in R[
    'ledge'
]:  # plates lie nearly flat, bumpy or smooth side up, sunk into the body at the back
    y = math.radians(yaw)
    out = np.array([math.cos(y), math.sin(y), 0])
    n = np.array([0, 0, 1]) * math.cos(math.radians(tilt)) - out * math.sin(math.radians(tilt)) * rng.choice(
        [-1, 1]
    )
    inst.append(
        (
            ('mon_bumpy', 'mon_smooth')[int(rng.integers(2))],
            frame(n, rng.uniform(0, 6.28)) @ np.diag([s * 0.8, s * 0.8, s * 0.62]),
            np.array(p, float),
        )
    )
    for q in range(3):
        v = out * rng.uniform(-14, 26) * s + np.cross(out, (0, 0, 1)) * rng.uniform(-45, 45) * s
        inst.append(
            (
                'gon_under',
                frame(
                    np.array([0, 0, rng.choice([-1, 1])]) + rng.normal(0, 0.25, 3) + out * 0.4,
                    rng.uniform(0, 6.28),
                )
                @ np.diag(np.full(3, s * rng.uniform(0.6, 0.95))),
                np.array(p, float) + v,
            )
        )
for i, (nm, M, t) in enumerate(inst):
    add(nm, (M, t), i + 1)
log('bricks', len(inst))


# --- carving
for q, (p, r) in enumerate(R['holes']):
    tube(D, own, lo, h, *curve(p, r), wander=0.55, seed=700 + q, k=7)


SP, SN = surface(D, lo, h)
area = len(SP) * (3 * h) ** 2
log('area m2', round(area / 1e6, 3))


def burrow(j, r, L):
    p = SP[j] + SN[j] * r
    d = -SN[j] + rng.normal(0, 0.35, 3)
    pts = [p]
    rs = [r * 1.25]
    for q in range(4):
        d = d / np.linalg.norm(d) + rng.normal(0, 0.3, 3)
        pts.append(pts[-1] + d * L / 4)
        rs.append(r * rng.uniform(0.75, 1.15))
    tube(D, own, lo, h, pts, rs, 0.35, int(rng.integers(1e6)), k=float(np.clip(r * 0.6, 0.5, 4)))


for _ in range(int(area / 2600)):
    r = rng.uniform(3.2, 9) * scale
    burrow(int(rng.integers(len(SP))), r, r * rng.uniform(2.5, 6))  # caves and burrows
for _ in range(int(area / 6500)):  # clusters of bored holes
    j = int(rng.integers(len(SP)))
    near = np.flatnonzero(np.linalg.norm(SP - SP[j], axis=1) < 17 * scale**0.5)
    for q in rng.choice(near, min(len(near), int(rng.integers(5, 16))), replace=False):
        r = rng.uniform(0.8, 2.3) * scale**0.3
        burrow(int(q), r, r * rng.uniform(3, 5))
log('carved')
# --- fine relief from the Goniastrea underside, laid on the bare armature and tunnel walls (scan detail, not
# noise)
zone = blur((own == 0).astype(np.float32) + (own >= 250), 3, 1)
sel = np.flatnonzero((np.abs(D) < 7).ravel() & (zone.ravel() > 0.02))
_, rel = relief_at(sel, D, lo, h, 1.25, 0.31)
D.ravel()[sel] -= rel * 0.95 * zone.ravel()[sel] * scale**0.5
log('relief on', len(sel))
np.savez(
    CACHE / f'raw-{ID}.npz',
    D=np.clip(D, -20, 20).astype(np.float16),
    own=own,
    lo=lo,
    h=h,
    dim=dim,
    scale=scale,
    area=area,
    names=np.array([i[0] for i in inst]),
    M=np.array([i[1] for i in inst]),
    t=np.array([i[2] for i in inst]),
)
log('raw saved')
