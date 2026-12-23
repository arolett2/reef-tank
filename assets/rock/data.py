"""Stage 5. Collision spheres and coral attachment points for one rock -> cache/rock-N.json. Fails if the seats are not good enough.
Blender -b --factory-startup --python-exit-code 1 -P assets/rock/data.py -- <1..5>"""

import sys, pathlib, json, struct

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

CACHE = pathlib.Path(__file__).parent / 'cache'
ID = int(sys.argv[sys.argv.index('--') + 1])
rng = np.random.default_rng(500 + ID)
Z = np.load(CACHE / f'rock-{ID}.npz')
h, fit, off, scale, cP, cF = float(Z['h']), Z['fit'], Z['off'], float(Z['scale']), Z['cP'], Z['cF']
H = 2 * h
fin = lambda p: ((p + off) * fit).astype(np.float32)


def tris(tag):
    b = (ROOT / f'public/assets/rock/rock-{ID}{tag}.glb').read_bytes()
    j = json.loads(b[20 : 20 + struct.unpack('<I', b[12:16])[0]])
    return j['accessors'][j['meshes'][0]['primitives'][0]['indices']]['count'] // 3


# --- spheres: distances are taken to the form with its small pores closed; no fish enters those
b = blur(Z['occ'].astype(np.float32) / 255, max(1, round(2.5 * scale**0.5 / H)), 2)
shell = Vol((0.38 - b).astype(np.float32), Z['occ_lo'].astype(int), H)
sP, sF = largest(*polys(shell, 0.38))
Q = fin(cP)
QN = normals(Q, cF)
stepg = max(4.0, 7 * scale)
G = (
    np.stack(np.meshgrid(*[np.arange(l, u, stepg) for l, u in zip(Q.min(0), Q.max(0))], indexing='ij'), -1)
    .reshape(-1, 3)
    .astype(np.float32)
)
ins = shell.sample((G / fit - off).astype(np.float32)) < 0
G = G[ins]
sub = fin(sP[rng.choice(len(sP), min(12000, len(sP)), replace=False)])
dd = np.concatenate(
    [
        np.sqrt(((g[:, None] - sub[None]) ** 2).sum(-1)).min(1)
        for g in np.array_split(G, max(1, len(G) // 400))
    ]
)
left = np.ones(len(G), bool)
sph = []
while left.mean() > 0.06 and len(sph) < 120:
    cand = rng.choice(len(G), min(1500, len(G)), replace=False, p=(dd + 0.1) / (dd + 0.1).sum())
    gain = [(left & (((G - G[j]) ** 2).sum(1) < (dd[j] + stepg * 0.8) ** 2)).sum() for j in cand]
    j = cand[int(np.argmax(gain))]
    if max(gain) == 0:
        break
    left &= ((G - G[j]) ** 2).sum(1) >= (dd[j] + stepg * 0.8) ** 2
    sph.append([*G[j], float(dd[j] + stepg * 0.6)])
# --- seats, measured on the exported triangles: plane fit, normal agreement, relief, filled area, clear space
E1, E2 = Q[cF[:, 1]] - Q[cF[:, 0]], Q[cF[:, 2]] - Q[cF[:, 0]]
cr = np.cross(E1, E2)
A = np.linalg.norm(cr, axis=1)
FN = cr / np.maximum(A[:, None], 1e-9)
A = A / 2
n_ = np.clip(np.ceil(A / 0.35), 1, 40).astype(int)
t = np.repeat(np.arange(len(cF)), n_)
u = rng.random((len(t), 2))
f = u.sum(1) > 1
u[f] = 1 - u[f]
S = Q[cF[t, 0]] + u[:, :1] * E1[t] + u[:, 1:] * E2[t]
SN = FN[t]
W = (A / n_)[t]  # even samples, so big and small triangles count fairly


def measure(p, n0, R):
    d = S - p
    r2 = (d**2).sum(1)
    near = r2 < (R * 1.3) ** 2
    q, w, nn = S[near], W[near], SN[near]
    up = nn @ n0 > -0.2
    n, c = n0, p
    for _ in range(4):  # plane through what lies within R of the axis
        hgt = (q - c) @ n
        lat = np.linalg.norm(q - c - hgt[:, None] * n, axis=1)
        k = (lat < R) & up & (np.abs(hgt) < 9)
        if k.sum() < 40:
            return None
        c2 = np.average(q[k], 0, w[k])
        X = (q[k] - c2) * np.sqrt(w[k])[:, None]
        v = np.linalg.eigh(X.T @ X)[1][:, 0]
        n = v if v @ n0 > 0 else -v
        c = p + n * ((c2 - p) @ n)
    hgt = (q - c) @ n
    lat = np.linalg.norm(q - c - hgt[:, None] * n, axis=1)
    k = (lat < R) & (np.abs(hgt) < 9)
    rms = math.sqrt(np.average(hgt[k] ** 2, weights=w[k]))
    agree = float(np.average(nn[k] @ n, weights=w[k]))
    cell = np.unique(
        np.floor(
            (q[k] - c) @ np.stack([np.cross(n, [0, 1.0, 0]), np.cross(n, np.cross(n, [0, 1.0, 0]))]).T / 2
        ),
        axis=0,
    )
    fill = len(cell) * 4 / (math.pi * R * R)
    H_ = d @ n
    L_ = np.linalg.norm(d - H_[:, None] * n, axis=1)
    Hc = (c - p) @ n
    clear = H_[(H_ > Hc + 4) & (L_ < R) & (H_ < Hc + 90)]
    clear = float(clear.min() - Hc) if len(clear) else 90.0
    return dict(c=c, n=n, rms=rms, agree=agree, fill=fill, clear=clear)


good = lambda m: (
    m
    and m['agree'] >= 0.80
    and m['rms'] <= 1.5
    and m['fill'] > 0.8
    and m['clear'] >= 40
    and m['n'][2] > (0.70 if ID == 5 else 0.78)
)
want = {1: 12, 2: 11, 3: 10, 4: 8, 5: 6}[ID]
pads = Z['pads']
cands = [(fin(p[None, :3])[0].astype(float), p[3:] / np.linalg.norm(p[3:])) for p in pads]
vA = sum(np.bincount(cF[:, k], A, len(Q)) for k in range(3))
ex = np.flatnonzero(QN[:, 2] > 0.6)
ex = rng.choice(ex, min(700 if ID < 4 else 2500, len(ex)), replace=False)
cands += [(Q[j].astype(float), np.array([0, 0, 1.0])) for j in ex]
led = []
for i, (p, n0) in enumerate(cands):
    if i >= len(pads) and i % 50 == 0 and len(led) >= 3 * want:
        break
    best = None
    for R in (16.0, 14.0, 12.0, 10.0):
        m = measure(p, n0, R)
        if good(m):
            best = (m, R)
            break
    if best:
        m, R = best
        led.append(
            (
                m['n'][2] * 1.2
                - m['rms'] * 0.25
                + m['agree']
                + R * 0.04
                + 0.35 * m['c'][2] / Q[:, 2].max()
                - 0.35 * (m['c'][1] > Q[:, 1].max() * 0.45),
                R,
                m,
            )
        )
led.sort(key=lambda x: -x[0])
out = []
gap = 42 * scale**0.6
while gap > 14:
    out = []
    for l in led:
        if all(np.linalg.norm(l[2]['c'] - o[2]['c']) > gap for o in out) and len(out) < want:
            out.append(l)
    if len(out) >= min(want, 8 if ID < 4 else 6):
        break
    gap *= 0.9
assert len(out) >= 6, f'only {len(out)} seats'
yup = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]
json.dump(
    dict(
        id=f'rock-{ID}',
        size=yup((Q.max(0) - Q.min(0)) / 1000 * np.array([1, -1, 1])),
        triangles=tris(''),
        trianglesMid=tris('-mid'),
        spheres=[[*yup(np.array(s[:3]) / 1000), round(s[3] / 1000, 4)] for s in sph],
        ledges=[[*yup(m['c'] / 1000), *yup(m['n'])] for _, _, m in out],
        ledgeRadii=[round(R / 1000, 4) for _, R, _ in out],
    ),
    open(CACHE / f'rock-{ID}.json', 'w'),
)
log(
    'spheres',
    len(sph),
    'uncovered',
    round(float(left.mean()), 3),
    'ledges',
    len(out),
    'of',
    len(led),
    'gap',
    round(gap, 1),
)
[
    log(
        '  seat',
        yup(m['c'] / 1000),
        'R',
        R,
        'agree',
        round(m['agree'], 2),
        'rms',
        round(m['rms'], 2),
        'clear',
        round(m['clear']),
        'up',
        round(m['n'][2], 2),
    )
    for _, R, m in out
]
