"""Torch coral: place heads on a colony, grow tentacles, settle them against each other in a current.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P assets/torch/settle.py

Units are metres, y up, colony base at the origin. Writes public/assets/torch/torch.json + torch.bin:
  heads      float32 [H, 8]     centre xyz, disc radius, axis xyz, seed
  tentacles  float32 [N, 4]     base radius, bulb radius, phase, head index
  refs       float32 [N, 4]     normal of the plane each tentacle mostly bends in, and its length
  chains     float32 [N, K, 4]  centreline xyz, distance along the tentacle 0..1
"""

import json, math, pathlib, time
import numpy as np

SEED, K = 7, 14
HEADS, COLONY_R, COLONY_H = 8, 0.056, 0.080
PER_HEAD = (84, 100)
LENGTH = (
    0.034,
    0.048,
)  # shorter and fatter than CORAL.md 7.1: measured against reference/private/torch-green.png
MAX_BEND = math.radians(14)  # per link; sharper reads as a broken straw
RADIUS, BULB = 0.00250, 0.00196  # belly and knob radius
FLOW = np.array([0.80, 0.10, 0.25])
OUT = pathlib.Path(__file__).resolve().parents[2] / 'public/assets/torch'
rng = np.random.default_rng(SEED)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def heads():
    """Heads on a dome, spread by repulsion so that they crowd without a visible grid."""
    a, r = rng.uniform(0, 2 * np.pi, HEADS), np.sqrt(rng.uniform(0, 1, HEADS)) * 0.95
    p = np.stack([r * np.cos(a), r * np.sin(a)], 1)
    for _ in range(300):
        d = p[:, None] - p[None]
        q = np.linalg.norm(d, axis=-1) + np.eye(HEADS) * 9
        p += (d / q[..., None] * np.maximum(0.80 - q, 0)[..., None]).sum(1) * 0.15
        n = np.linalg.norm(p, axis=1, keepdims=True)
        p = np.where(n > 0.95, p / n * 0.95, p)
    rr = np.linalg.norm(p, axis=1)
    c = np.stack(
        [p[:, 0] * COLONY_R, COLONY_H * (1 - 0.45 * rr**2) + rng.normal(0, 0.004, HEADS), p[:, 1] * COLONY_R],
        1,
    )
    axis = unit(
        np.stack([p[:, 0] * 0.75, np.ones(HEADS), p[:, 1] * 0.75], 1) + rng.normal(0, 0.08, (HEADS, 3))
    )
    return c, axis, rng.uniform(0.0150, 0.0175, HEADS)


def grow(c, axis, disc):
    root, direc, length, rad, bulb, head = [], [], [], [], [], []
    for h in range(HEADS):
        n = int(rng.integers(*PER_HEAD))
        u = unit(np.cross(axis[h], [0.3, 0.1, 1.0]))
        v = np.cross(axis[h], u)
        i = np.arange(n)
        t = np.sqrt((i + 0.5) / n)  # sunflower spacing, then jitter
        ang = i * 2.399963 + rng.normal(0, 0.16, n)
        t = np.sqrt(0.18 + 0.82 * t**2) + rng.normal(0, 0.02, n)  # bare centre round the mouth
        lobe = 1 + 0.13 * np.cos(2 * ang + h)  # discs are oval, not round
        out = np.cos(ang)[:, None] * u + np.sin(ang)[:, None] * v
        root.append(c[h] + out * (disc[h] * t * lobe)[:, None] + axis[h] * (0.002 * (1 - t**2))[:, None])
        splay = 0.10 + 1.42 * np.clip((t - 0.42) / 0.58, 0, 1) ** 1.10
        direc.append(
            unit(
                axis[h] * np.cos(splay)[:, None] + out * np.sin(splay)[:, None] + rng.normal(0, 0.045, (n, 3))
            )
        )
        odd = rng.uniform(0, 1, n)
        length.append(
            rng.uniform(*LENGTH, n)
            * (0.92 + 0.13 * t)
            * np.where(odd < 0.02, 1.35, np.where(odd > 0.94, 0.6, 1))
        )
        s = rng.normal(1, 0.09, n)
        rad.append(RADIUS * s)
        bulb.append(BULB * s * rng.normal(1, 0.06, n))
        head.append(np.full(n, h))
    return map(np.concatenate, (root, direc, length, rad, bulb, head))


def pairs(p, cell):
    """Index pairs of points in neighbouring cells of a hash grid."""
    g = np.floor((p - p.min(0)) / cell).astype(np.int64) + 1
    dim = g.max(0) + 2
    key = lambda q: (q[:, 0] * dim[1] + q[:, 1]) * dim[2] + q[:, 2]
    k = key(g)
    order = np.argsort(k, kind='stable')
    ks = k[order]
    I, J = [], []
    for dx, dy, dz in np.ndindex(3, 3, 3):
        nk = key(g + np.array([dx - 1, dy - 1, dz - 1]))
        lo = np.searchsorted(ks, nk, 'left')
        cnt = np.searchsorted(ks, nk, 'right') - lo
        if not cnt.sum():
            continue
        i = np.repeat(np.arange(len(p)), cnt)
        off = np.arange(cnt.sum()) - np.repeat(np.cumsum(cnt) - cnt, cnt)
        I.append(i)
        J.append(order[np.repeat(lo, cnt) + off])
    i, j = np.concatenate(I), np.concatenate(J)
    m = i < j
    return i[m], j[m]


def lay(x, root, direc, seg):
    """Root to tip: give every link its length and hold the bend between links under MAX_BEND."""
    was, lim = direc, math.cos(MAX_BEND)
    for k in range(1, K):
        d = unit(x[:, k] - x[:, k - 1])
        c = (d * was).sum(1, keepdims=True)
        side = unit(d - was * c)
        d = np.where(c < lim, was * lim + side * math.sin(MAX_BEND), d)
        x[:, k] = x[:, k - 1] + d * seg[:, None]
        was = d
    return x


def settle(root, direc, length, rad, bulb, c, steps=520):
    N = len(root)
    s = np.linspace(0, 1, K)
    seg = length / (K - 1)
    x = root[:, None] + direc[:, None] * (length[:, None] * s)[..., None]
    bow = unit(rng.normal(0, 1, (N, 3))) * rng.uniform(0.02, 0.15, N)[:, None]
    x += bow[:, None] * (length[:, None] * s**2)[..., None]
    r = rad[:, None] * (0.7 + 0.3 * np.sin(np.pi * np.minimum(s / 0.8, 1))) + (bulb - rad * 0.80)[
        :, None
    ] * np.exp(-(((s - 0.95) / 0.05) ** 2))
    R = r.ravel()
    owner = np.repeat(np.arange(N), K)
    flow = unit(FLOW)
    limp = rng.uniform(0.6, 1.3, N)
    for it in range(steps):
        damp = 1 - 0.7 * it / steps
        x += (
            (flow * 0.00016 + np.array([0, -0.00011, 0]))
            * (s**1.3)[None, :, None]
            * limp[:, None, None]
            * damp
            * 0.62
        )  # current and slight sag
        lap = np.zeros_like(x)
        lap[:, 1:-1] = (x[:, :-2] + x[:, 2:]) / 2 - x[:, 1:-1]
        x += 0.10 * lap  # bending stiffness
        x[:, 1] += 0.25 * (root + direc * seg[:, None] - x[:, 1])
        if it % 6 == 0:
            i, j = pairs(x.reshape(-1, 3), 0.0100)
            keep = owner[i] != owner[j]
            i, j = i[keep], j[keep]
        p = x.reshape(-1, 3)
        d = p[i] - p[j]
        q = np.linalg.norm(d, axis=1) + 1e-9
        push = np.maximum((R[i] + R[j]) * 1.06 - q, 0) * 0.22
        f = d / q[:, None] * push[:, None]
        for a in range(3):
            p[:, a] += np.bincount(i, f[:, a], len(p)) - np.bincount(j, f[:, a], len(p))
        x = p.reshape(N, K, 3)
        x[:, 0] = root
        for h in range(HEADS):  # stay outside the fleshy heads
            dv = x[:, 2:] - (c[h] - np.array([0, 0.007, 0]))
            q = np.linalg.norm(dv, axis=-1, keepdims=True)
            x[:, 2:] += dv / q * np.maximum(0.015 - q, 0) * 0.5
        x = lay(x, root, direc, seg)
    link = unit(np.diff(x, axis=1))
    bend = np.degrees(np.arccos(np.clip((link[:, 1:] * link[:, :-1]).sum(-1), -1, 1)))
    assert bend.max() < math.degrees(MAX_BEND) + 0.5, bend.max()
    p = x.reshape(-1, 3)
    i, j = pairs(p, 0.0100)
    keep = owner[i] != owner[j]
    i, j = i[keep], j[keep]
    depth = np.maximum(R[i] + R[j] - np.linalg.norm(p[i] - p[j], axis=1), 0)
    inner = (i % K > 2) & (j % K > 2)  # roots share a fleshy disc and are meant to touch
    return x, dict(
        touching=int((depth > 0).sum()),
        p95_overlap_mm=round(float(np.percentile(depth[inner & (depth > 0)], 95)) * 1000, 2)
        if (inner & (depth > 0)).any()
        else 0,
    )


t0 = time.time()
c, axis, disc = heads()
root, direc, length, rad, bulb, head = grow(c, axis, disc)
x, stats = settle(root, direc, length, rad, bulb, c)
N = len(root)
chains = np.concatenate([x, np.broadcast_to(np.linspace(0, 1, K)[None, :, None], (N, K, 1))], -1)
H = np.concatenate([c, disc[:, None], axis, rng.uniform(0, 1, (HEADS, 1))], 1)
T = np.stack([rad, bulb, rng.uniform(0, 1, N), head], 1)
ref = np.linalg.svd(x - x.mean(1, keepdims=True), full_matrices=False)[2][
    :, 2
]  # never parallel to the tentacle: a stable frame
refs = np.concatenate([ref, length[:, None]], 1)
OUT.mkdir(parents=True, exist_ok=True)
blob, layout, off = b'', {}, 0
for name, a in dict(heads=H, tentacles=T, refs=refs, chains=chains).items():
    b = a.astype('<f4').tobytes()
    layout[name] = dict(offset=off, shape=list(a.shape))
    blob += b
    off += len(b)
(OUT / 'torch.bin').write_bytes(blob)
(OUT / 'torch.json').write_text(
    json.dumps(dict(units='m', heads=HEADS, tentacles=N, points=K, layout=layout))
)
lo, hi = x.reshape(-1, 3).min(0), x.reshape(-1, 3).max(0)
print(
    'TORCH',
    dict(
        tentacles=N,
        size_mm=[round(float(v) * 1000) for v in hi - lo],
        seconds=round(time.time() - t0, 1),
        finite=bool(np.isfinite(x).all()),
        **stats,
    ),
)
