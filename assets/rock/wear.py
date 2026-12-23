"""Stage 3. Wears the raw rock: opening, thickening, level pads, fine relief, worm tubes; writes the close and bake-source meshes (cache/rock-N.npz).
Blender -b --factory-startup --python-exit-code 1 -P assets/rock/wear.py -- <1..5> [preview.png]"""

import sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

CACHE = pathlib.Path(__file__).parent / 'cache'
ID = int(sys.argv[sys.argv.index('--') + 1])
rng = np.random.default_rng(150 + ID)
R = np.load(CACHE / f'raw-{ID}.npz')
D = R['D'].astype(np.float32)
own = R['own']
lo = R['lo']
h = float(R['h'])
dim = R['dim']
scale = float(R['scale'])
area = float(R['area'])
shp = np.array(D.shape)
pad = 30
log('loaded')
eps = 2 * h


def smin(a, b, k):
    t = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * t - k * t * (1 - t)


def capsule(p, a, b, ra, rb, fl):
    a, b = np.array(a, np.float32), np.array(b, np.float32)
    s = np.array([1, 1, 1 / fl], np.float32)
    p, a, b = p * s, a * s, b * s
    d = b - a
    t = np.clip((p - a) @ d / max(d @ d, 1e-6), 0, 1)
    return (np.linalg.norm(p - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)) * (fl if fl < 1 else 1)


def box_pts(l, n):
    return (
        np.stack(np.meshgrid(*[(np.arange(m) + o) * h for m, o in zip(n, l)], indexing='ij'), -1)
        .reshape(-1, 3)
        .astype(np.float32)
    )


def tube(pts, rad, warp_a=0.35, seed=0, k=1.5, carve=True, idx=250):
    """smooth curve through pts, wandering radius; subtract (or add) it"""
    pts = np.array(pts, float)
    rad = np.array(rad, float)
    m = pad + 4
    l = np.maximum(np.floor((pts.min(0) - rad.max() * 1.8) / h).astype(int) - lo, 0)
    u = np.minimum(np.ceil((pts.max(0) + rad.max() * 1.8) / h).astype(int) - lo, shp)
    if (u - l < 2).any():
        return
    s = tuple(slice(a, b) for a, b in zip(l, u))
    X = box_pts(l + lo, u - l)
    near = np.abs(D[s]).ravel() < 1e9
    d = np.full(len(X), 1e3, np.float32)
    if warp_a:
        X = X + (
            np.stack([vnoise(X, rad.max() * 1.6, seed + i) - 0.5 for i in range(3)], 1)
            * rad.max()
            * 2
            * warp_a
        ).astype(np.float32)
    for a, b, ra, rb in zip(pts[:-1], pts[1:], rad[:-1], rad[1:]):
        d = np.minimum(d, capsule(X, a, b, ra, rb, 1))
    d = d.reshape(u - l)
    e = D[s]
    if carve:
        own[s] = np.where(-d > e, idx, own[s])
        D[s] = -smin(-e, d, k)
    else:
        own[s] = np.where(d < e, idx, own[s])
        D[s] = smin(e, d, k)


def curve(p, r, n=8):
    p = np.array(p, float)
    t = np.linspace(0, len(p) - 1, n)
    i = np.arange(len(p))
    a = np.stack([np.interp(t, i, p[:, k]) for k in range(3)], 1)
    return a, np.interp(t, i, r)


def surface(step=3):
    v = Vol(down(np.clip(D, -4, 4), step), lo / step, h * step)
    v = Vol(v.a, np.round(lo / step), h * step)
    P, F = polys(v, 4)
    return P, normals(P, F)


# --- wear: a true morphological opening. Spikes, knife edges and lobes on thin necks go; what survives thin is thickened; pits are kept
hv = lambda r: int(r / h) + 4


def resdf(A, iso, half, main=False):
    """exact distance to the surface A = iso, over the whole grid"""
    p, f = polys(Vol(A, lo, h), 9.0, iso)
    if main:
        p, f = largest(p, f)
    v = mesh_sdf(p, f, h, half)
    O = np.full(shp, half * h, np.float32)
    l = np.maximum(v.lo - lo, 0)
    u = np.minimum(v.lo - lo + v.a.shape, shp)
    O[tuple(slice(i, j) for i, j in zip(l, u))] = v.a[
        tuple(slice(i - k, j - k) for i, j, k in zip(l, u, v.lo - lo))
    ]
    return O


def closing(A, r):
    return resdf(resdf(A, 0, hv(r)), r, hv(r)) + r


for ax in range(3):
    sl = [slice(None)] * 3
    sl[ax] = [0, 1, -2, -1]
    D[tuple(sl)] = np.maximum(D[tuple(sl)], 3.0)
ro = {1: 2.7, 2: 2.6, 3: 2.6, 4: 2.2, 5: 1.9}[ID]
C = closing(D, 1.8 * scale**0.5)
S = resdf(C, 0, hv(ro * 1.8))
O = resdf(S, -ro, hv(ro), True) - ro
O5 = resdf(S, -ro * 1.75, hv(ro * 1.75)) - ro * 1.75
# lobes joined by a neck under ~8 mm break off, and plates reach only 8-20 mm past solid body: old reef has no fingers
h2 = 2 * h
S2 = down(S, 2)
q = polys(Vol(S2, np.round(lo / 2), h2), 9.0, -ro * 1.45)
L = components(*q)
_, inv, cnt = np.unique(L, return_inverse=True, return_counts=True)
keep = cnt[inv] > 0.05 * len(L)
m = np.cumsum(keep) - 1
v = mesh_sdf(q[0][keep], m[q[1][keep[q[1][:, 0]]]], h2, int(26 / h2))
B2 = np.full(S2.shape, 26.0, np.float32)
l2 = np.round(lo / 2).astype(int)
l = np.maximum(v.lo - l2, 0)
u = np.minimum(v.lo - l2 + v.a.shape, S2.shape)
B2[tuple(slice(a, b) for a, b in zip(l, u))] = v.a[
    tuple(slice(a - k, b - k) for a, b, k in zip(l, u, v.lo - l2))
]
sel = np.flatnonzero((S2 < 3).ravel())
X = ((np.stack(np.unravel_index(sel, S2.shape), 1) + l2) * h2).astype(np.float32)
B2.ravel()[sel] -= (
    ro * 1.45
    + (6 + 13 * sstep(0.3, 0.7, fbm(X, 34 * scale, 3, 91))) * scale**0.5
    + (fbm(X, 6, 2, 95) - 0.5) * 4
)
B2.ravel()[np.setdiff1d(np.arange(B2.size), sel, assume_unique=True)] = 9.0
B2 = np.repeat(np.repeat(np.repeat(blur(B2, 1, 1), 2, 0), 2, 1), 2, 2)
B2 = np.pad(B2, [(0, a - b) for a, b in zip(shp, B2.shape)], mode='edge')
cut = (B2 > -2) & (O < 1)
O[cut] = -smin(-O[cut], -B2[cut], 2.5)
del B2, S2
log('kept lobes', int((cnt > 0.05 * len(L)).sum()), 'of', len(cnt))
thin = blur(np.clip((O5 - O) / 1.5, 0, 1) * (O < 1), max(1, round(2.5 / h)), 2)
D = np.maximum(D, O - 1.2 * scale**0.5)
t_ = thin > 0.02
D[t_] = np.minimum(D, O - 1.3 * ro / 2.7 * thin)[t_]
log('worn, thin share', round(float(thin[np.abs(O) < h].mean()), 3))
del C, S, O5, t_
# broken off by hand: spurs seen in the renders that the neck test lets through (grid mm: centre, radius)
for i, (c, r) in enumerate({1: [((-112, -49, 13), 14.0)], 3: [((-31, -89, 76), 20.0)]}.get(ID, [])):
    l = np.maximum(np.floor((np.array(c) - r - 5) / h).astype(int) - lo, 0)
    u = np.minimum(np.ceil((np.array(c) + r + 5) / h).astype(int) - lo, shp)
    s = tuple(slice(a, b) for a, b in zip(l, u))
    X = box_pts(l + lo, u - l)
    b = (r - np.linalg.norm(X - np.array(c, np.float32), axis=1) + (vnoise(X, 7, 60 + i) - 0.5) * 5).reshape(
        u - l
    )
    D[s] = -smin(-D[s], -b, 2.0)
# --- worn pads: near-level seats where a coral base can sit
SP, SN = surface()
dn = Vol(np.clip(D, -6, 6), lo, h)
sN = SN.copy()
cellv = SP[:, 2]
cand = np.flatnonzero(SN[:, 2] > 0.3)
cand = rng.choice(cand, min(1600, len(cand)), replace=False)
sc_ = []
PR = {1: 13.0, 2: 13.0, 3: 13.0, 4: 12.5, 5: 12.0}[ID]
for j in cand:
    e = SP - SP[j]
    r2 = (e * e).sum(1)
    s_ = r2 < (PR * 1.15) ** 2
    nn = SN[s_].mean(0)
    nn /= max(np.linalg.norm(nn), 1e-6)
    q = e @ nn
    lat = np.sqrt(np.maximum(r2 - q * q, 0))
    rms = q[s_].std()
    block = ((q > 7) & (lat < PR + 0.3 * q) & (q < 60)).sum()
    fill = s_.sum() * (3 * h) ** 2 / (math.pi * PR**2)
    t1 = np.cross(nn, (0, 1, 0.1))
    t1 /= np.linalg.norm(t1)
    t2 = np.cross(nn, t1)
    solid = np.mean(
        [
            dn.sample((SP[j] - nn * dp + (t1 * a_ + t2 * b_) * PR * 0.6)[None].astype(np.float32))[0] < 0
            for dp in (6, 13)
            for a_, b_ in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))
        ]
    )
    sc_.append(
        (
            nn[2] * 2
            - rms * 0.35
            - min(block, 40) * 0.06
            - max(0, 0.75 - fill) * 2
            + 0.5 * SP[j, 2] / SP[:, 2].max()
            - 0.4 * (SP[j, 1] > dim[1] * 0.25)
            - 3.5 * max(0, 0.95 - solid),
            nn,
            q[s_].mean(),
            nn[2] if solid > 0.65 else 0,
        )
    )
val = np.array([x[0] if x[3] > 0.72 else -99 for x in sc_])
pads = []
while len(pads) < {1: 16, 2: 14, 3: 12, 4: 8, 5: 6}[ID] and val.max() > -20:
    i = int(val.argmax())
    nn = sc_[i][1].copy()
    nn[2] += 0.25
    nn /= np.linalg.norm(nn)
    c = SP[cand[i]] + nn * (sc_[i][2])
    pads.append((c, nn))
    val[np.linalg.norm(SP[cand] - c, axis=1) < PR * (2.1 if ID < 4 else 1.7)] = -99
padm = np.zeros(shp, np.float32)
for i, (c, nn) in enumerate(pads):
    l = np.maximum(np.floor((c - 24) / h).astype(int) - lo, 0)
    u = np.minimum(np.ceil((c + 24) / h).astype(int) - lo, shp)
    s = tuple(slice(a, b) for a, b in zip(l, u))
    X = box_pts(l + lo, u - l)
    e = X - c.astype(np.float32)
    q = e @ nn.astype(np.float32)
    lat = np.sqrt(np.maximum((e * e).sum(1) - q * q, 0)) + (vnoise(X, 9, 40 + i) - 0.5) * 5
    m = (
        (1 - sstep(PR * 0.8, PR * 1.45, lat))
        * (1 - sstep(6, 11, np.abs(q)))
        * (1 - sstep(2, 5.5, D[s].ravel()))
    )
    pl = q + 0.55 * np.clip(D[s].ravel() - q, -2.2, 2.2)  # the seat keeps its own texture, only flatter
    D[s] = D[s] * (1 - m.reshape(u - l)) + (pl * m).reshape(u - l)
    padm[s] = np.maximum(padm[s], m.reshape(u - l))
log('pads', len(pads))
b = np.load(CACHE / 'brick_gon_under.npz')
P = b['P']
n = 512
ext = 46.0
g = np.full((n, n), -30, np.float32)
ij = np.clip(((P[:, :2] + [8, 0]) / ext + 0.5) * n, 0, n - 1).astype(int)
np.maximum.at(g, (ij[:, 1], ij[:, 0]), P[:, 2])
for _ in range(6):
    q = g < -9
    m = blur((~q)[None].astype(np.float32), 1, 1)[0]
    w = blur(np.where(q, 0, g)[None], 1, 1)[0]
    g[q] = np.where(m[q] > 1e-3, w[q] / np.maximum(m[q], 1e-3), -30)
g = np.maximum(g, -9)
w = np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1]) / 90.0)
W = np.minimum(w[:, None], w[None])
g = g - g.mean()
T = sum(W2 * np.roll(g, s, (0, 1)) for W2, s in ((W, (0, 0)), (1 - W, (n // 2, n // 2))))
T -= blur(T[None], 80, 2)[0]
T = np.clip(T, -6, 5)
T3 = np.repeat(T[..., None], 1, 2)
sm = Vol(blur(down(np.clip(D, -6, 6), 2), 4, 2), np.round(lo / 2), h * 2)
sel = np.flatnonzero((np.abs(D) < 2.4).ravel())
I = np.stack(np.unravel_index(sel, shp), 1)
X = ((I + lo) * h).astype(
    np.float32
)  # the same relief again, small, everywhere: old reef is porous at every scale
N = np.stack(
    [
        sm.sample(X + np.eye(3, dtype=np.float32)[i] * eps)
        - sm.sample(X - np.eye(3, dtype=np.float32)[i] * eps)
        for i in range(3)
    ],
    1,
)
N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
w = np.abs(N) ** 4
w /= w.sum(1, keepdims=True)
amt = (0.35 + 0.9 * sstep(0.35, 0.65, fbm(X, 22 * scale, 2, 77))) * (
    1 - 0.6 * padm.ravel()[sel]
) + 0.55 * scale * thin.ravel()[sel]
rel = sum(
    w[:, i] * sample_uv(T, X[:, [(i + 1) % 3, (i + 2) % 3]] / (ext * 0.36) + 0.17 * i) for i in range(3)
)
D.ravel()[sel] -= np.clip(rel, -3.5, 2) * 0.30 * amt
log('fine relief on', len(sel))
occ = blur(np.clip(0.5 - D / (2 * h), 0, 1), max(1, round(1.7 * scale**0.5 / h)), 2)
D = np.maximum(D, np.clip((0.31 - occ) * 9, -4, 1.5))
del occ, thin  # slivers left by the relief
# --- worm tubes: calcareous tubes that crawl over the surface and lift at the mouth
SP, SN = surface()
fine = Vol(D, lo, h)


def grad(p, e=1.2):
    q = np.repeat(p[None], 6, 0)
    q[[0, 1, 2], [0, 1, 2]] += e
    q[[3, 4, 5], [0, 1, 2]] -= e
    v = fine.sample(q.astype(np.float32))
    g = v[:3] - v[3:]
    return g / max(np.linalg.norm(g), 1e-6)


for _ in range(int(area / 7000)):
    j = int(rng.integers(len(SP)))
    r = rng.uniform(0.8, 1.7) * max(scale, 0.6)
    p = SP[j].astype(float)
    n = SN[j]
    d = np.cross(n, rng.normal(0, 1, 3))
    turn = rng.normal(0, 0.12)
    pts = []
    for q in range(int(rng.integers(14, 42))):
        g = grad(p)
        v = float(fine.sample(p[None].astype(np.float32))[0])
        if v > 1.6 * r and q:
            break
        p = p - g * np.clip(v - r * 0.35, -1.5, 1.5)
        turn = 0.85 * turn + rng.normal(0, 0.12)
        d = d - g * (d @ g)
        d /= max(np.linalg.norm(d), 1e-6)
        d = d * math.cos(turn) + np.cross(g, d) * math.sin(turn)
        pts.append(p.copy())
        p = p + d * 1.3
    if len(pts) < 8:
        continue
    for q in range(3):
        p = p + (d + g * 0.5 * q) * 0.8
        pts.append(p.copy())
    pts = np.array(pts)
    rs = r * np.linspace(0.6, 1, len(pts)) * (1 + 0.08 * np.sin(np.arange(len(pts)) * 2.1))
    tube(pts, rs, 0, k=0.7, carve=False, idx=251)
    tube(pts[-4:] + (pts[-1] - pts[-2]) * 0.6, np.full(4, r * 0.62), 0, k=0.2, idx=252)
log('worm tubes')
# --- meshes
D = np.clip(D, -3 * h, 3 * h)
D[[0, -1]] = 3 * h
D[:, [0, -1]] = 3 * h
D[..., [0, -1]] = 3 * h
D = blur(D, 1, 1) * 0.2 + D * 0.8
P, F = largest(*polys(Vol(D, lo, h), 3 * h))
P0, P1 = P.min(0), P.max(0)
log('bake source tris', len(F), 'size', (P1 - P0).round(1))
fit = dim / (P1 - P0)
fit = np.clip(fit, 0.7, 1.3)
off = np.array([-(P0[0] + P1[0]) / 2, -(P0[1] + P1[1]) / 2, -P0[2]])
log('fit', fit.round(3))
# close mesh: pores under ~3 mm are left to the maps; triangles go where people look
Dc = closing(D, 1.25 * scale**0.4)
Dc = blur(np.clip(Dc, -3 * h, 3 * h), 1, 1)
step = 2
q = polys(Vol(down(Dc, step), np.round(lo / step), h * step), 3 * h)
CP, CF = largest(*q)
CP = CP + h * 0.5 * (step - 1)
log('coarse tris', len(CF))
vw = visible(CP, CF, D, lo, h, scale)


def decimate(P, F, w, target):
    wipe()
    o = to_mesh('low', P, F)
    g = o.vertex_groups.new(name='w')
    lv = np.round(np.clip(w, 0, 1) * 20).astype(int)
    for k in range(21):
        g.add(np.flatnonzero(lv == k).tolist(), 1 - k / 20 * 0.94, 'REPLACE')
    m = o.modifiers.new('d', 'DECIMATE')
    m.vertex_group = 'w'
    m.vertex_group_factor = DF
    m.ratio = target / len(F)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    x = bpy.data.objects.new('x', me)
    return from_mesh(x)


DF = 4.0
target = {1: 150000, 2: 130000, 3: 130000, 4: 70000, 5: 60000}[ID]
res = dict(close=decimate(CP, CF, vw, target))
Q, G = res['close']
e = np.linalg.norm(Q[G] - Q[G[:, [1, 2, 0]]], axis=2).mean(1)
fw = visible(Q, G, D, lo, h, scale)[G].mean(1)
log(
    'close',
    len(G),
    'edge mm: visible',
    np.percentile(e[fw > 0.75], [50, 90]).round(2),
    'hidden',
    np.percentile(e[fw < 0.35], [50, 90]).round(2),
    'visible share',
    round(float((fw > 0.75).mean()), 2),
)
np.savez(
    CACHE / f'rock-{ID}.npz',
    P=P,
    F=F.astype(np.int32),
    own=own.ravel()[np.ravel_multi_index(np.clip(np.round(P / h).astype(int) - lo, 0, shp - 1).T, shp)],
    cP=res['close'][0],
    cF=res['close'][1],
    occ=(np.clip(0.5 - down(D, 2) / (6 * h), 0, 1) * 255).astype(np.uint8),
    occ_lo=np.round(lo / 2),
    h=h,
    fit=fit,
    off=off,
    names=R['names'],
    M=R['M'],
    t=R['t'],
    scale=scale,
    pads=np.array([[*c, *n_] for c, n_ in pads]),
)
log('saved')
if len(sys.argv) > sys.argv.index('--') + 2:
    out = sys.argv[-1]
    wipe()
    cycles(32, 700)
    world(0.3)
    tmp = []
    c = mat_clay()
    r = float(np.linalg.norm(dim)) / 2
    a = to_mesh('hi', (P + off) * fit, F)
    a.data.materials.append(c)
    b = to_mesh('lo', (res['close'][0] + off) * fit, res['close'][1])
    b.data.materials.append(c)
    b.hide_render = True
    for q, (d, z, ob) in enumerate(
        [
            ((0.25, -1, 0.3), 3.9, a),
            ((-1, -0.5, 0.35), 3.9, a),
            ((0.4, 1, 0.4), 3.9, a),
            ((0.1, -0.5, 1), 3.9, a),
            ((0.35, -1, 0.4), 1.5, a),
            ((0.25, -1, 0.3), 3.9, b),
        ]
    ):
        a.hide_render = ob is not a
        b.hide_render = ob is not b
        t = str(CACHE / f'prev_{ID}_{q}.png')
        shot(t, (0, 0, dim[2] / 2), d, r * z)
        tmp.append(t)
    montage(tmp, 3, out)
    log('done')
