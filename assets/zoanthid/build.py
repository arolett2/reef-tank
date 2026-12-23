"""Zoanthid mat, built from nothing. Lengths in mm until export, y up.
  Blender -b --factory-startup --python-exit-code 1 -P assets/zoanthid/build.py
Each open polyp is one coarse quad cage: mouth, disc, rim, column, and every lash pulled out of a cell of the rim. Catmull-Clark
subdivision turns it into one smooth skin, so lash roots are round fillets. That skin is then reduced to the budget; normals and
attributes are read back from the smooth skin, and texture coordinates are a function of the attributes, so no seam at a root."""

import sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from softlib import *

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'mussa/rooted'))
import root as RT
import ground as GND
from root import Ground

rng = np.random.default_rng(20261221)
clear()
OUT = ROOT / 'public/assets/zoanthid'
HERE = ROOT / 'assets/zoanthid'
TW = 2 * np.pi
# ---------------------------------------------------------------- rock patch and packing
GR = Ground('zoanthid')
TOPY = 22 / GR.scale
REACH = 47.0
NP = 58


def _app_ground():
    """the lighter rock models and the sand, which are what the app casts its rays at, in this colony's frame"""
    M = GND.pose('zoanthid')
    I = np.linalg.inv(M)
    J = json.loads((GND.HERE / 'pose.json').read_text())
    Vs, Fs, n = [], [], 0
    for m, k in [
        (np.array(r['m']).reshape(4, 4).T, f'rock/rock-{k}-mid') for r, k in zip(J['rocks'], GND.ROCK)
    ] + [(np.eye(4), 'sand/sand')]:
        _, _, a, f = GND.read_glb(ROOT / f'public/assets/{k}.glb')
        v = a['POSITION'].astype('f8') @ m[:3, :3].T + m[:3, 3]
        v = (v @ I[:3, :3].T + I[:3, 3]) / MM
        Vs.append(v)
        Fs.append(f + n)
        n += len(v)
    return bvh(np.concatenate(Vs), np.concatenate(Fs))


APP = _app_ground()


def ray(x, z, top=TOPY):
    """height of the first upward surface below `top`, as the app looks for it (mm)"""
    y = top
    for _ in range(12):
        h = APP.ray_cast((x, y, z), (0, -1, 0))
        if h[0] is None:
            return np.nan
        if h[1].y > 0:
            return h[0].y
        y = h[0].y - 0.01
    return np.nan


# the rock as a distance field on a 1 mm grid: pores and cracks a sheet of flesh would bridge are closed, single grains smoothed away
GLO = np.array([-68.0, -44.0, -66.0])
GAX = [np.arange(a, b + 1, 1.0, 'f4') for a, b in zip(GLO, (68, 40, 66))]
_P = np.stack(np.meshgrid(*GAX, indexing='ij'), -1).reshape(-1, 3).astype('f8')


def _rock_field():
    g = np.full(len(_P), 40.0)
    for k in np.unique(GR.K):
        f = GR.F[GR.K == k]
        t = bvh(GR.V, f)
        h = [t.find_nearest(p) for p in _P.tolist()]
        q = np.array([x[0] for x in h])
        i = np.array([x[2] for x in h])
        w = RT.bary(GR.V[f[i]], q)
        n = np.einsum('ij,ijk->ik', w, GR.N[f[i]])
        d = _P - q
        g = np.minimum(g, np.linalg.norm(d, axis=1) * np.where((d * n).sum(1) >= 0, 1, -1))
    return g.reshape([len(a) for a in GAX]).astype('f4')


def _shift(a, o, fill):
    b = np.full(a.shape, fill, 'f4')
    s = tuple(slice(max(0, -k), a.shape[i] - max(0, k)) for i, k in enumerate(o))
    t = tuple(slice(max(0, k), a.shape[i] - max(0, -k)) for i, k in enumerate(o))
    b[s] = a[t]
    return b


def _close(g, R):
    """fill what a ball of radius R cannot reach"""
    k = int(R) + 2
    far = np.maximum(R - g, 0)
    far[g < 0] = 99
    d = np.full(g.shape, 99, 'f4')
    for o in np.argwhere(np.ones((2 * k + 1,) * 3)) - k:
        l = float(np.linalg.norm(o))
        d = np.minimum(d, l + _shift(far, o, 0.0)) if l <= k else d
    return np.minimum(g, R - d)


GRAW = _rock_field()
GF = RT.gauss(_close(GRAW, 4.0), 1.1)
GSM = RT.gauss(GF, 3.2)
at = lambda A, P: RT.tril(A, GLO, 1.0, np.asarray(P, 'f8'))


def grad(A, P, e=1.0):
    return unit(np.stack([at(A, P + np.eye(3)[k] * e) - at(A, P - np.eye(3)[k] * e) for k in range(3)], 1))


def surface(P, it=5):
    for _ in range(it):
        P = P - grad(GF, P) * at(GF, P)[:, None]
    return P


def _patch():
    """points on the open rock face that the colony can reach from the middle without leaving the surface"""
    f = RT.vdb.FloatGrid(9.0)
    f.gridClass = RT.vdb.GridClass.LEVEL_SET
    f.copyFromArray(np.clip(GF, -9, 9), ijk=tuple(int(x) for x in GLO))
    v, q = f.convertToQuads()
    v = v.astype('f8')
    F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype('i8')
    n = grad(GSM, v)
    a = np.arctan2(v[:, 2], v[:, 0])
    lim = REACH * (1 + 0.08 * rnoise(a, 2, 4, 5) + 0.05 * rnoise(a, 5, 11, 6))
    ok = (np.hypot(v[:, 0], v[:, 2]) < lim) & (v[:, 1] > -27) & (v[:, 1] < 20) & (n[:, 1] > -0.05)
    for h in (4, 8, 12):
        ok &= at(GRAW, v + unit(n + [0, 0.7, 0]) * h) > min(h * 0.55, 4.2)  # room for a stalk and its disc
    F = F[ok[F].all(1)]
    lab = components(len(v), F)
    use = np.unique(F)
    c = use[np.linalg.norm(v[use] - [0, 3, 0], axis=1).argmin()]
    use = use[lab[use] == lab[c]]
    print('PATCH', len(use), 'points, y', v[use, 1].min().round(1), v[use, 1].max().round(1), flush=True)
    return v[use], n[use]


SP_, SN_ = _patch()
r = np.clip(rng.normal(5.7, 0.8, NP), 4.1, 6.8)
r[rng.permutation(NP)[:9]] = rng.uniform(2.7, 4.1, 9)
r[:18] = np.maximum(r[:18], 4.6)
hc = rng.uniform(4.5, 12.5, NP) * (0.5 + 0.5 * r / 5.5)
shy = rng.permutation(NP)
half, shut = shy[:5], shy[5:8]
lean = SN_ * [1, 1, 1]
up_ = np.stack([0.0 + 0 * lean[:, 0], np.ones(len(lean)), 0.16 + 0 * lean[:, 0]], 1)
ang_ = np.arccos(np.clip((lean * unit(up_)).sum(1), -1, 1))
k_ = np.minimum(1, np.radians(42) / np.maximum(ang_, 1e-6))
TILT = unit(
    unit(up_) * (1 - k_)[:, None] + lean * k_[:, None]
)  # discs look along the rock's normal, but never more than about 42 degrees from the light
pick, C, A, B, Bn = [], [], [], [], []
reach = r * np.where(np.isin(np.arange(NP), half), 0.75, np.where(np.isin(np.arange(NP), shut), 0.55, 1.0))
for i in range(NP):  # one at a time, each as close to the others as its disc allows
    t = unit(TILT + rng.normal(0, 0.13, (1, 3)))
    c = SP_ + (0.45 * SN_ + 0.55 * t) * hc[i]
    if i == 0:
        j = np.linalg.norm(SP_ - [0, 3, 4], axis=1).argmin()
    else:
        D = np.linalg.norm(c[:, None] - np.array(C)[None], axis=2)
        need = 0.90 * (reach[i] + reach[np.arange(i)])
        foot_ = np.linalg.norm(SP_[:, None] - np.array(B)[None], axis=2).min(1) > 4.6
        slack = (D - need).min(1)
        s_ = (
            np.where((slack > 0) & foot_, slack, 1e3)
            + rng.uniform(0, 2.6, len(c))
            - 0.085 * SP_[:, 2]
            + 0.03 * np.abs(SP_[:, 0])
        )
        j = s_.argmin()  # more of them on the open front than behind
        if s_[j] > 900:
            print('no room after', i)
            break
    pick.append(j)
    C.append(c[j])
    A.append(t[j])
    Bn.append(SN_[j])
    B.append(SP_[j] - SN_[j] * 1.4)
NP = len(pick)
r, hc, reach = r[:NP], hc[:NP], reach[:NP]
half, shut = half[half < NP], shut[shut < NP]
C, A, B, Bn = map(np.array, (C, A, B, Bn))
phi = np.radians(rng.normal(15, 13, NP))
phi[half] = np.radians(rng.uniform(56, 80, len(half)))
hub = rng.uniform(0, TW, NP)
gap = np.sort(np.linalg.norm(C[:, None] - C[None], axis=2) - (r[:, None] + r[None]) + np.eye(NP) * 99, 1)[
    :, :3
]
E1 = unit(np.cross(A, np.stack([np.cos(hub), np.zeros(NP), np.sin(hub)], 1) + 0.01))
E2 = np.cross(A, E1)
SEED = (np.arange(NP) * 0.61803398 + 0.137) % 1
warp = rng.normal(0, 1, (NP, 4))
NT = 10
TILE = rng.permutation(np.arange(NP) % NT)
TURN = rng.uniform(0, TW, NP)
FLIP = rng.choice([-1.0, 1.0], NP)
print(
    'LAYOUT polyps',
    NP,
    'disc dia',
    np.percentile(2 * r, [0, 25, 50, 75, 100]).round(1),
    'rim to rim, 1st 2nd 3rd neighbour',
    np.median(gap, 0).round(2),
    flush=True,
)
NB = []  # neighbours in each polyp's own plane
for i in range(NP):
    d = C - C[i]
    u = d @ E1[i]
    v = d @ E2[i]
    w = d @ A[i]
    L = np.hypot(u, v)
    j = np.where((L < 22) & (np.arange(NP) != i) & (~np.isin(np.arange(NP), shut)))[0]
    NB.append([(np.arctan2(v[k], u[k]), L[k] * r[i] / (r[i] + r[k]), w[k]) for k in j])


def press(i, th):
    """rim distance by angle: own wavy outline, flattened where a neighbour stands in the way; discs at different heights slide over each other"""
    R = r[i] * (1 + 0.04 * rnoise(th, 2, 3, 100 + i) + 0.025 * rnoise(th, 4, 8, 300 + i))
    p = R**-11.0
    wv = 1 + 0.045 * rnoise(th, 4, 11, 1100 + i)
    for a, d, w in NB[i]:
        c = np.cos(th - a)
        lim = wv * (d * 1.0 + min(0.55 * max(abs(w) - 1.0, 0), 1.6)) / np.maximum(c, 0.05)
        p = p + np.where(c > 0.05, lim, 1e3) ** -11.0
    return p ** (-1 / 11.0)


def disc(i, rho, th, R=None):
    """-> local x, y, height of the oral disc without its mouth"""
    R = press(i, th) if R is None else R
    f = phi[i]
    m = 1.75
    s = np.linspace(0, 1, 33)
    an = f * s**m - 0.10 * np.exp(-(((s - 0.36) / 0.16) ** 2)) * (1 if f < 1 else 0.3)
    cq = np.concatenate([[0], np.cumsum((np.cos(an[1:]) + np.cos(an[:-1])) / 2)]) / 32
    cz = np.concatenate([[0], np.cumsum((np.sin(an[1:]) + np.sin(an[:-1])) / 2)]) / 32
    q = np.interp(rho, s, cq)
    z = np.interp(rho, s, cz)
    Re = lerp(r[i], R, smoothstep(0.15, 1, rho))
    W = warp[i]
    up = (
        rho**2 * r[i] * (0.06 * W[0] * np.cos(2 * th + 3 * W[1]) + 0.04 * W[2] * np.cos(3 * th + 3 * W[3]))
        + 0.75 * rho**3 * np.maximum(r[i] - R, 0)
        + rho**2 * r[i] * 0.022 * rnoise(th, 5, 9, 500 + i)
    )
    return q * Re * np.cos(th), q * Re * np.sin(th), z * r[i] + up + r[i] * 0.05 * np.exp(-((rho / 0.2) ** 2))


def to_world(i, x, y, z):
    return C[i] + x[..., None] * E1[i] + y[..., None] * E2[i] + z[..., None] * A[i]


def inside_neighbour(i, P):
    """how far points sit in the flesh of other polyps' discs, mm (0 = free)"""
    bad = np.zeros(len(P))
    for j in np.where((np.linalg.norm(C - C[i], axis=1) < 24) & (np.arange(NP) != i))[0]:
        d = P - C[j]
        u, v, w = d @ E1[j], d @ E2[j], d @ A[j]
        L = np.hypot(u, v)
        if j in shut:
            bad = np.maximum(bad, np.where((w < 1.5) & (w > -hc[j]), np.maximum(r[j] * 0.62 - L, 0), 0))
            continue
        th = np.arctan2(v, u)
        R = PR[j][np.round(th / TW * 360).astype(int) % 360]
        cosf = np.cos(phi[j] * 0.55)
        rho = np.clip(L / (R * cosf), 0, 1.3)
        z = disc(j, np.minimum(rho, 1), th, R)[2]
        bad = np.maximum(bad, np.where((rho < 1.03) & (w < z + 0.3) & (w > z - 2.2), z + 0.3 - w, 0))
    return bad


PR = [press(i, np.arange(360) * TW / 360) for i in range(NP)]
# ---------------------------------------------------------------- charts in the 4096 atlas, 4 x 4 cells of 1024
S = 4096
cell = lambda cx, cy, k=1: (cx * 1024 + 4, cy * 1024 + 4, k * 1024 - 8)
DT = [cell(k % 4, k // 4) for k in range(8)] + [cell(0, 2), cell(1, 2)]
COL = [cell(0, 3), cell(1, 3)]
MATC = cell(2, 2, 2)
SP = 1.5  # a disc square reaches out to rho 1.5: lashes lie in it as rays


def chart(c, u, v):
    return np.stack(
        [(c[0] + 0.5 + np.clip(u, 0, 1) * (c[2] - 1)) / S, (c[1] + 0.5 + np.clip(v, 0, 1) * (c[2] - 1)) / S],
        -1,
    )


def tri(x):
    x = np.mod(x, 2)
    return np.where(x > 1, 2 - x, x)


def spin(i, x, y):
    c, s = np.cos(TURN[i]), np.sin(TURN[i])
    y = y * FLIP[i]
    return c * x - s * y, s * x + c * y


class Mesh:
    def __init__(s):
        s.V, s.F, s.U, s.N, s.c0, s.c1, s.n = [], [], [], [], [], [], 0

    def add(s, V, F, U, c0, c1, N=None):
        s.V.append(V)
        s.F.append(F + s.n)
        s.U.append(U)
        s.N.append(vertex_normals(V, F) if N is None else N)
        s.c0.append(c0)
        s.c1.append(c1)
        s.n += len(V)

    def done(s):
        return [np.concatenate(x) for x in (s.V, s.F, s.U, s.N, s.c0, s.c1)]


PLACED = [[] for _ in range(NP)]


def near_lashes(i):
    js = [j for j in range(NP) if PLACED[j] and np.linalg.norm(C[j] - C[i]) < 21]
    return np.concatenate([q for j in js for q in PLACED[j]]) if js else np.zeros((0, 3))


# ---------------------------------------------------------------- one polyp as a cage. Attributes per point: px py (disc chart, or direction on the column), column 0-1, lash 0-1, thickness mm, mouth, radius code, sway
def cage(i):
    g = np.random.default_rng(4000 + i)
    f = phi[i]
    ri = r[i]
    n = int(g.choice([22, 22, 24, 24, 26])) if ri >= 4.6 else 2 * int(round(np.clip(4 + 1.6 * ri, 7, 11)))
    K = 2 * n
    V, At, F, tag = [], [], [], []
    cnt = 0

    def add(P, a):
        nonlocal cnt
        V.append(P.reshape(-1, 3))
        At.append(np.broadcast_to(a, (len(V[-1]), 8)) if np.ndim(a) == 1 else a.reshape(-1, 8))
        cnt += len(V[-1])
        return np.arange(cnt - len(V[-1]), cnt)

    def att(px, py, c=0.0, s=0.0, th=1.0, m=0.0, rad=0.0, sw=0.0):
        return np.stack(
            [np.broadcast_to(np.asarray(q, 'f8'), np.shape(px)) for q in (px, py, c, s, th, m, rad, sw)], -1
        )

    # uneven sectors; at the outer row odd sectors are wide, at the inner row even ones
    jit = np.cumsum(np.exp(g.normal(0, 0.16, K)))
    base = (jit - jit[0]) / jit[-1] * TW * (K - 1) / K + g.uniform(0, 1)
    pitch = TW / K
    alt = np.where(np.arange(K) % 2 == 0, 1.0, -1.0)
    # mouth: a slit with puffy lips, mostly shut
    m4 = K // 4
    t4 = base[::4]
    op = ri * (g.uniform(0.05, 0.075) if g.random() < 0.17 else g.uniform(0.006, 0.018))
    sl = ri * g.uniform(0.085, 0.15) * (1 if op < 0.03 * ri else 0.75)
    bow = g.normal(0, 0.10) * sl
    ang = g.uniform(0, TW)
    zc = lambda x, y: disc(i, np.hypot(x, y) / ri, np.arctan2(y, x))[2]
    rings = []
    puff = 1 + 0.35 * rnoise(t4, 1, 3, 1500 + i) + 0.2 * g.normal(0, 1, m4)
    for off, z, mth in (
        (op * 0.25, -0.17, 1.0),
        (op * 0.7, -0.10, 0.95),
        (op, -0.030, 0.6),
        (op + 0.018 * ri, 0.012, 0.12),
        (op + 0.055 * ri, 0.043, 0),
        (op + 0.115 * ri, 0.008, 0),
    ):
        t = t4 - ang
        o = off * (1 + 0.10 * (off > op * 1.1) * (puff - 1))
        x = np.sign(np.cos(t)) * np.abs(np.cos(t)) ** 0.8 * (sl + o)
        y = np.sin(t) * o + bow * np.cos(2 * t)
        z = z * ri * (puff if z > 0 else 1)
        x, y = x * np.cos(ang) - y * np.sin(ang), x * np.sin(ang) + y * np.cos(ang)
        q = np.hypot(x, y) / ri
        rings.append(
            add(to_world(i, x, y, zc(x, y) + z), att(x / ri, y / ri, th=0.9, m=mth, rad=0.7 * q, sw=0.35))
        )
    F.append(rings[0].tolist())
    quad = lambda a, b: [
        F.append([a[j], b[j], b[(j + 1) % len(b)], a[(j + 1) % len(a)]]) for j in range(len(a))
    ]
    penta = lambda a, b: [
        F.append([a[j], b[2 * j], b[2 * j + 1], b[(2 * j + 2) % len(b)], a[(j + 1) % len(a)]])
        for j in range(len(a))
    ]
    [quad(a, b) for a, b in zip(rings, rings[1:])]

    def row(rho, th):
        R = PR[i][np.round(th / TW * 360).astype(int) % 360]
        rr_ = np.full(len(th), rho)
        x, y, z = disc(i, rr_, th, R)
        return add(
            to_world(i, x, y, z),
            att(rho * np.cos(th), rho * np.sin(th), th=0.75 + 0.7 * rho**2, rad=0.7 * rho, sw=0.35 * rho**2),
        )

    h1, h2 = row(0.315, base[::2]), row(0.39, base[::2])
    penta(rings[-1], h1)
    quad(h1, h2)
    full = [row(q, base) for q in (0.47, 0.59, 0.70, 0.785)]
    penta(h2, full[0])
    wide = lambda sgn: base + sgn * alt * pitch * 0.13
    fi, fo = row(0.835, wide(1)), row(0.925, wide(1))
    rim = row(0.995, wide(-1))
    full += [fi, fo, rim]
    th = wide(-1)
    er = np.cos(th)[:, None] * E1[i] + np.sin(th)[:, None] * E2[i]
    sn = -np.sin(f) * er + np.cos(f) * A[i]
    tg = np.cos(f) * er + np.sin(f) * A[i]
    l = 0.080 * ri
    allV = lambda: np.concatenate(V)
    roll = [
        add(
            allV()[rim] + l * np.sin(a) * tg - l * (1 - np.cos(a)) * sn,
            att(k * np.cos(th), k * np.sin(th), th=1.1, rad=0.7, sw=0.35),
        )
        for a, k in ((np.radians(75), 1.04), (np.radians(135), 1.07))
    ]
    full += roll
    hole = {}
    ns = len(full)
    last = allV()[full[-1]]
    # lashes: rows (4,5) carry the inner ring on even sectors, rows (6,7) the outer ring on odd sectors
    pts = allV()
    atn = np.concatenate(At)
    for ring, q in ((1, 4), (0, 6)):
        js = np.arange(1 - ring, K, 2)
        mid_ = (base[js] + np.append(base, base[0] + TW)[js + 1]) / 2
        mood = 12 * rnoise(mid_, 1, 4, 900 + i + 40 * ring)
        lm = 1 + 0.12 * rnoise(mid_, 1, 3, 950 + i + 40 * ring)
        for kk, j in enumerate(js):
            if g.random() < 0.035:
                continue
            j2 = (j + 1) % K
            loop = np.array([full[q][j], full[q + 1][j], full[q + 1][j2], full[q][j2]])
            P = pts[loop]
            o = P.mean(0)
            a = mid_[kk]
            er1 = E1[i] * np.cos(a) + E2[i] * np.sin(a)
            et = -E1[i] * np.sin(a) + E2[i] * np.cos(a)
            fd = np.degrees(f)
            ln = (
                ri
                * (0.54 if ring == 0 else 0.46)
                * np.clip(g.normal(1, 0.17), 0.62, 1.38)
                * lm[kk]
                * (1 if g.random() > 0.06 else 0.5)
            )
            ln = max(ln, 1.1)
            wd = (
                min(TW * PR[i][int(round(a / TW * 360)) % 360] * np.cos(f * 0.5) / K * 1.05, 0.86)
                * g.uniform(0.86, 1.12)
                * (1 if ring == 0 else 0.94)
            )
            el = fd * 0.9 + (0 if ring == 0 else 30) + mood[kk] + g.normal(0, 9)
            curl = g.normal(14, 26) if fd < 45 else g.normal(38, 14)
            side = g.normal(0, 17)
            kink = g.normal(0, 9)
            R = PR[i][int(round(a / TW * 360)) % 360]
            el += np.clip((ri - R) / ri, 0, 0.35) * 150
            e0 = fd + (90 if ring else -38)
            ss = np.linspace(0, 1, 25)
            lead = smoothstep(0, 0.42, ss) * 0.72 + 0.28 * smoothstep(0, 0.1, ss)
            best = None

            def line(e_, side):
                e = np.radians(lerp(e0, e_, lead) + curl * ss**1.3 + kink * np.sin(TW * ss * 0.8))
                sd = np.radians(side * ss * 1.6 + kink * np.sin(5 * ss + j))
                T = (
                    np.cos(e)[:, None] * (np.cos(sd)[:, None] * er1 + np.sin(sd)[:, None] * et)
                    + np.sin(e)[:, None] * A[i]
                )
                return o + np.concatenate([[np.zeros(3)], np.cumsum((T[1:] + T[:-1]) / 2, 0)]) * ln / 24, T

            for de, ds in (
                (0, 0),
                (11, 0),
                (0, 14),
                (0, -14),
                (-12, 0),
                (22, 0),
                (14, 16),
                (14, -16),
                (33, 0),
                (-14, 18),
                (-14, -18),
                (44, 0),
                (55, 0),
                (66, 0),
                (77, 0),
                (88, 0),
            ):  # step out of the flesh of other discs and of lashes already placed
                Pc, T = line(np.clip(el + de, fd - 55, 155), side + ds)
                b = inside_neighbour(i, Pc[[8, 13, 19, 24]]).sum()
                L_ = near_lashes(i)
                b += (
                    1.5
                    * np.maximum(
                        wd * 0.8 - np.linalg.norm(Pc[[7, 12, 17, 22]][:, None] - L_[None], axis=2).min(1), 0
                    ).sum()
                    if len(L_)
                    else 0
                )
                if best is None or b < best[0] - 0.05:
                    best = (b, Pc, T)
                if b < 0.04:
                    break
            HIT.append(best[0])
            PLACED[i].append(best[1][[6, 9, 12, 15, 18, 21, 24]])
            Pc, T = best[1:]
            hole[(q, j)] = 1
            prev = loop
            ac = atn[loop].mean(0)
            dirp = np.array([np.cos(a), np.sin(a)])
            shape0 = P - o
            tap = g.uniform(0.40, 0.60)
            for s in (0.10, 0.27, 0.50, 0.74, 0.93, 1.0):
                p = np.array([np.interp(s, ss, Pc[:, c]) for c in range(3)])
                t = unit(np.array([np.interp(s, ss, T[:, c]) for c in range(3)]))
                X = unit(et - (t @ et) * t)
                Y = np.cross(t, X)
                w = (
                    1.5
                    * 0.5
                    * wd
                    * (1 - tap * s**1.15)
                    * (1 if s < 0.9 else 0.80 if s < 0.99 else 0.36)
                    * g.uniform(0.96, 1.04)
                )
                sq = np.stack([-X + Y, -X - Y, X - Y, X + Y]) * w * 0.7071  # corner order follows the cell
                sh = lerp(shape0 * 0.86, sq, smoothstep(0, 0.27, s))
                pxy = atn[loop][:, :2] - ac[:2]
                new = add(
                    p + sh,
                    np.concatenate(
                        [
                            dirp * (np.hypot(*ac[:2]) + 0.44 * s)
                            + lerp(
                                pxy,
                                np.array([-0.5, -1, 1, 0.5])[:, None] * 0.095 * np.array([-dirp[1], dirp[0]]),
                                smoothstep(0, 0.2, s),
                            ),
                            np.tile(
                                [
                                    0,
                                    s,
                                    max(wd * (1 - tap * s), 0.25),
                                    0,
                                    lerp(ac[6], 1, s),
                                    lerp(0.35, 1, s**1.2),
                                ],
                                (4, 1),
                            ),
                        ],
                        1,
                    ),
                )
                [F.append([prev[c], prev[(c + 1) % 4], new[(c + 1) % 4], new[c]]) for c in range(4)]
                prev = new
            F.append(prev.tolist())
    for q in range(ns - 1):
        for j in range(K):
            if (q, j) not in hole:
                F.append([full[q][j], full[q + 1][j], full[q + 1][(j + 1) % K], full[q][(j + 1) % K]])
    # column
    c = np.array([0.10, 0.28, 0.60, 1.03])
    tc = base[::2]
    top = C[i] - A[i] * 0.42 * ri
    h = np.linalg.norm(top - B[i])
    cc = np.concatenate([[0], c])
    p1 = top - A[i] * h * 0.45
    p2 = B[i] + Bn[i] * h * 0.3
    k_ = cc[:, None]
    cen = (1 - k_) ** 3 * top + 3 * (1 - k_) ** 2 * k_ * p1 + 3 * (1 - k_) * k_**2 * p2 + k_**3 * B[i]
    ax = unit(lerp(A[i], Bn[i], smoothstep(0.2, 1, k_)))
    e1 = unit(E1[i] - (ax @ E1[i])[:, None] * ax)
    e2 = np.cross(ax, e1)
    rad = max(1.35, 0.43 * ri) * (
        1 + 0.05 * np.sin(7 * cc + i) + 0.75 * np.exp(-cc / 0.16) + 0.95 * smoothstep(0.70, 1.03, cc) ** 2
    )
    wob = 1 + 0.06 * rnoise(tc, 2, 5, 700 + i)[None]
    Kc = cen[:, None] + (rad[:, None] * wob)[..., None] * (
        np.cos(tc)[None, :, None] * e1[:, None] + np.sin(tc)[None, :, None] * e2[:, None]
    )
    Kc = Kc + (last[::2][None] - Kc[:1]) * (1 - smoothstep(0, 0.62, cc))[:, None, None]
    prev = full[-1]
    for q, cq in enumerate(c):
        new = add(
            Kc[q + 1],
            att(
                np.cos(tc),
                np.sin(tc),
                c=cq,
                th=(1.4 + 0.8 * cq) * ri / 5.5,
                rad=0.7 * (1 - cq),
                sw=max(0.35 * max(1 - cq, 0) ** 1.3, 0.004),
            ),
        )
        if q == 0:
            [
                F.append(
                    [prev[2 * j], new[j], new[(j + 1) % len(new)], prev[(2 * j + 2) % K], prev[2 * j + 1]]
                )
                for j in range(len(new))
            ]
        else:
            quad(prev, new)
        prev = new
    return np.concatenate(V), [f_[::-1] for f_ in F], np.concatenate(At)


def bead_cage(i):
    """a shut polyp: the column's mouth drawn together over the lashes, puckered folds at the top"""
    K = 22
    th = np.arange(K) * TW / K + np.random.default_rng(i).normal(0, 0.05, K)
    h = max(hc[i] * 0.8, 4.0)
    b = max(1.7, 0.5 * r[i])
    v = np.array([0, 0.12, 0.3, 0.5, 0.68, 0.82, 0.92, 0.98, 1.0])
    kv = [0, 0.15, 0.45, 0.7, 0.86, 0.95, 1]
    R0 = np.interp(v, kv, [1.45, 1.0, 0.95, 1.16, 0.92, 0.45, 0.16])
    y0 = np.interp(v, kv, [0, 0.16, 0.5, 0.8, 0.97, 1.0, 0.86])
    fold = np.interp(v, [0, 0.5, 0.8, 0.95, 1], [0, 0.02, 0.07, 0.24, 0.4])
    fr = (
        1
        + fold[:, None] * (np.where(np.arange(K) % 2, 1, -1) * (1 + 0.5 * rnoise(th, 1, 5, 40 + i)))[None]
        + 0.06 * rnoise(th, 2, 4, 50 + i)[None]
    )
    ax = unit(lerp(Bn[i], A[i], v[:, None]))
    e1 = unit(E1[i] - (ax @ E1[i])[:, None] * ax)
    e2 = np.cross(ax, e1)
    X = (B[i] + ax * (y0 * h)[:, None])[:, None] + (b * R0[:, None] * fr)[..., None] * (
        np.cos(th)[None, :, None] * e1[:, None] + np.sin(th)[None, :, None] * e2[:, None]
    )
    n = len(v)
    F = [
        [q * K + j, q * K + (j + 1) % K, (q + 1) * K + (j + 1) % K, (q + 1) * K + j][::-1]
        for q in range(n - 1)
        for j in range(K)
    ]
    F.append(((n - 1) * K + np.arange(K))[::-1].tolist())
    vv = np.repeat(v, K)
    t = np.tile(th, n)
    return (
        X.reshape(-1, 3),
        F,
        np.stack(
            [
                np.cos(t),
                np.sin(t),
                0.02 + 0.97 * vv,
                0 * vv,
                2.6 + 0 * vv,
                np.clip(
                    smoothstep(0.93, 1, vv) * 0.7 + np.maximum(-(fr.ravel() - 1) * 2.5, 0) * (vv > 0.6), 0, 1
                ),
                0.7 * vv,
                0.3 * vv**1.3,
            ],
            1,
        ),
    )


def skin(V, F, At, levels=2):
    """Catmull-Clark -> fine triangles with attributes"""
    me = bpy.data.meshes.new('c')
    me.from_pydata(V.tolist(), [], F)
    for k in (0, 1):
        me.color_attributes.new(f'a{k}', 'FLOAT_COLOR', 'POINT').data.foreach_set(
            'color', At[:, 4 * k : 4 * k + 4].astype('f4').ravel()
        )
    o = bpy.data.objects.new('c', me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new('s', 'SUBSURF')
    m.levels = levels
    bpy.context.view_layer.update()
    e = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    n = len(e.vertices)
    v = np.empty(n * 3, 'f4')
    e.vertices.foreach_get('co', v)
    a = [np.empty(n * 4, 'f4') for _ in (0, 1)]
    [e.color_attributes[f'a{k}'].data.foreach_get('color', a[k]) for k in (0, 1)]
    f = np.empty(len(e.loops), 'i4')
    e.loops.foreach_get('vertex_index', f)
    f = f.reshape(-1, 4).astype('i8')
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(e)
    return (
        v.reshape(-1, 3).astype('f8'),
        np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]),
        np.concatenate([q.reshape(-1, 4) for q in a], 1).astype('f8'),
    )


def reduce(V, F, count):
    o = new_object('h', V, F)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1, count / len(F))
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, 'i4')
    me.loop_triangles.foreach_get('vertices', t)
    v = np.empty(len(me.vertices) * 3, 'f4')
    me.vertices.foreach_get('co', v)
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    return v.reshape(-1, 3).astype('f8'), t.reshape(-1, 3).astype('i8')


def polyp(M, i, budgets):
    V, F, At = bead_cage(i) if i in shut else cage(i)
    V, F, At = skin(V, F, At, 2)
    up = (face_normals(V, F) @ A[i])[np.hypot(*At[F].mean(1)[:, :2].T) < 0.7].sum()
    F = F if up > 0 or i in shut else F[:, ::-1]
    N = vertex_normals(V, F)
    s, c = At[:, 3], At[:, 2]
    V = (
        V
        + N
        * ((0.013 * noise(V, 1.3, 60 + i % 7)) * (0.12 + 0.88 * smoothstep(0, 0.2, s)) * (1 - At[:, 5]))[
            :, None
        ]
    )
    N = vertex_normals(V, F)
    tree = bvh(V, F)
    for m, cnt in zip(M, budgets):
        v, f = reduce(V, F, cnt)
        SHARE.append([len(v), 0])
        near = [tree.find_nearest(p) for p in v.tolist()]
        fi = np.array([q[2] for q in near])
        p = np.array([q[0][:] for q in near])
        t = V[F[fi]]
        a, b, c_ = t[:, 0], t[:, 1], t[:, 2]
        e0, e1, e2 = b - a, c_ - a, p - a
        d00, d01, d11, d20, d21 = [
            (x * y).sum(1) for x, y in ((e0, e0), (e0, e1), (e1, e1), (e2, e0), (e2, e1))
        ]
        dn = np.maximum(d00 * d11 - d01**2, 1e-18)
        w1 = (d11 * d20 - d01 * d21) / dn
        w2 = (d00 * d21 - d01 * d20) / dn
        w = np.clip(np.stack([1 - w1 - w2, w1, w2], 1), 0, 1)
        w /= w.sum(1)[:, None]
        at = np.einsum('ij,ijk->ik', w, At[F[fi]])
        nn = unit(np.einsum('ij,ijk->ik', w, N[F[fi]]))
        px, py, c, s, th, mo, rad, sw = at.T
        SHARE[-1][1] = (s > 0.02).sum()
        x, y = spin(i, px, py)
        ux, uy = x[f], y[f]
        cf = c[f]
        col = cf.mean(1) > 0.02
        ln = np.maximum(np.hypot(ux, uy), 1e-6)
        k = (1 - 0.62 * np.clip(cf, 0, 1)) / ln if i not in shut else (1 - 0.95 * np.clip(cf, 0, 1)) / ln
        U = np.where(
            col[:, None, None],
            chart(COL[i % 2], ux * k * 0.49 + 0.5, uy * k * 0.49 + 0.5),
            chart(DT[TILE[i]], ux / SP * 0.5 + 0.5, uy / SP * 0.5 + 0.5),
        )
        one = np.ones(len(v))
        tip = smoothstep(0.45, 1, s) if i not in shut else 0.35 * smoothstep(0.9, 1, c)
        m.add(
            v,
            f,
            U,
            np.stack(
                [th / 10, tip, np.maximum(mo, 0.3 * np.exp(-(((c - 0.1) / 0.1) ** 2)) * (c > 0.02)), one], 1
            ),
            np.stack(
                [
                    SEED[i] * one,
                    rad,
                    sw,
                    np.where(c > 0, 1 - smoothstep(0, 0.08, c), 1.0) if i not in shut else 0 * one,
                ],
                1,
            ),
            nn,
        )


def mat(Ms, counts):
    """one thin living sheet over the closed rock: thickest at the feet, thinning to nothing in small round lobes some millimetres outside the last polyp. Texture from three sides"""
    feet = B + Bn * 1.4
    X = [a.reshape([-1 if i == k else 1 for i in range(3)]) for k, a in enumerate(GAX)]
    kf = RT.kd_of(feet)
    d = np.array([kf.find(p)[2] for p in SP_.tolist()])
    inner = SP_[d < 9]
    kd = RT.kd_of(inner)
    c = np.full(GF.shape, 60, 'f4')
    I = np.argwhere(np.abs(GF) < 6)
    P = I + GLO
    c[tuple(I.T)] = [kd.find(p)[2] for p in P.tolist()]
    w = 4.2 * np.maximum(1 + 0.38 * RT.waves(X, 10, 61, 24) + 0.16 * RT.waves(X, 5, 62, 24), 0.25)
    u = c / w
    T = 0.15 + 1.05 * np.sqrt(np.maximum(1 - u**2.4, 0))
    T = np.where(u < 1, T, 0.15 - (u - 1) * w * 0.8)
    T += (0.22 * RT.waves(X, 6, 63, 24) + 0.13 * RT.waves(X, 3, 64, 24)) * np.clip(1 - u, 0, 1)
    st = 0.5
    hi = np.array([a[-1] for a in GAX])
    ax = [np.arange(l, h, st, 'f4') for l, h in zip(GLO, hi)]
    up = lambda q: RT.upsample(q.astype('f4'), GLO, 1.0, ax)
    g = up(GF)
    f = np.maximum(g - up(T), -(g + 1.6))
    f = RT.gauss(f, 0.8)
    fl = RT.vdb.FloatGrid(3.0)
    fl.gridClass = RT.vdb.GridClass.LEVEL_SET
    fl.transform = RT.vdb.createLinearTransform(st)
    fl.copyFromArray(np.clip(f, -3, 3), ijk=tuple(np.round(GLO / st).astype(int).tolist()))
    v, q = fl.convertToQuads()
    v = v.astype('f8')
    F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype('i8')[:, ::-1]
    keep = (at(GF, v) > -0.9)[F].any(1)
    v, F = compact(v, F[keep])
    lab = components(len(v), F)[F[:, 0]]
    un, ct = np.unique(lab, return_counts=True)
    v, F = compact(v, F[np.isin(lab, un[ct > 0.04 * len(F)])])
    N0 = vertex_normals(v, F)
    t0 = bvh(v, F)
    if (N0 * grad(GF, v)).sum(1).mean() < 0:
        F = F[:, ::-1]
        N0 = -N0
    for M, cnt in zip(Ms, counts):
        V, G = reduce(v, F, cnt)
        fi = np.array([t0.find_nearest(p)[2] for p in V.tolist()])
        N = unit(N0[F[fi]].mean(1))
        N = np.where(((vertex_normals(V, G) * N).sum(1) < 0.3)[:, None], vertex_normals(V, G), N)
        a_ = np.abs(face_normals(V, G))
        k = a_.argmax(1)
        U = np.zeros((len(G), 3, 2))
        for ax_ in range(3):
            i, j = [q for q in range(3) if q != ax_]
            m = k == ax_
            Q = V[G[m]]
            U[m] = chart(MATC, tri(Q[..., i] / 27 + 0.31 * ax_ + 2), tri(Q[..., j] / 27 + 0.57 * ax_ + 2))
        thin = 1 - smoothstep(0.1, 1.0, at(GF, V))
        one = np.ones(len(V))
        M.add(
            V,
            G,
            U,
            np.stack([0.24 - 0.15 * thin, 0.35 * thin * (at(c, V) > 2), 0 * one, one], 1),
            np.stack([0.5 * one, 0 * one, 0 * one, 0 * one], 1),
            N,
        )
    print('MAT', len(F), 'fine faces, low', v[:, 1].min().round(1), flush=True)


def undrape(Ms, at_y=0.0):
    """the app lays the colony over the rock by a coarse, smoothed height grid (src/coral/soft.ts, drape). The colony is built on the real rock,
    so what the app will add is taken off here. Polyps move as one, by the height at their middle; the mat and shut polyps point by point"""
    A = np.concatenate([V for M in Ms for V in M.V])
    lo, hi = A.min(0), A.max(0)
    n = 29
    gx = lo[0] + (hi[0] - lo[0]) * np.arange(n) / (n - 1)
    gz = lo[2] + (hi[2] - lo[2]) * np.arange(n) / (n - 1)
    H = np.array([[np.clip(np.nan_to_num(ray(x, z), nan=-50 / GR.scale), -30, 12) for x in gx] for z in gz])
    for _ in range(3):
        S_, W_ = np.zeros((n, n)), np.zeros((n, n))
        for q in (-1, 0, 1):
            for w in (-1, 0, 1):
                k = 1 if q or w else 2
                j, i = np.mgrid[0:n, 0:n]
                y, x = j + q, i + w
                ok = (y >= 0) & (x >= 0) & (y < n) & (x < n)
                S_ += np.where(ok, H[np.clip(y, 0, n - 1), np.clip(x, 0, n - 1)], 0) * k
                W_ += ok * k
        H = S_ / W_

    def h(x, z):
        u = np.clip((x - lo[0]) / (hi[0] - lo[0]), 0, 0.9999) * (n - 1)
        t = np.clip((z - lo[2]) / (hi[2] - lo[2]), 0, 0.9999) * (n - 1)
        i, j = u.astype(int), t.astype(int)
        a, b = u - i, t - j
        return (H[j, i] * (1 - a) + H[j, i + 1] * a) * (1 - b) + (
            H[j + 1, i] * (1 - a) + H[j + 1, i + 1] * a
        ) * b

    out = []
    for M in Ms:
        dy = []
        for V, N, c1 in zip(M.V, M.N, M.c1):
            top = (c1[:, 3] > 0.5) & (c1[:, 1] < 0.62)
            if top.any():
                m = V[top].mean(0)
                dy.append(np.full(len(V), h(m[0], m[2])))
            else:
                dy.append(h(V[:, 0], V[:, 2]))
                e = 1.0
                gx_, gz_ = (
                    (h(V[:, 0] + e, V[:, 2]) - h(V[:, 0] - e, V[:, 2])) / 2,
                    (h(V[:, 0], V[:, 2] + e) - h(V[:, 0], V[:, 2] - e)) / 2,
                )
                N[:] = unit(np.stack([N[:, 0] + gx_ * N[:, 1], N[:, 1], N[:, 2] + gz_ * N[:, 1]], 1))
        out.append(np.concatenate(dy))
    return out


# ---------------------------------------------------------------- textures: height in mm and a grey detail
def rays(nth, lrho, seed, W=2048, Hh=256):
    """noise in polar coordinates, drawn out along the radius: nth waves round the disc, lrho long (in rho); -> function of angle, rho"""
    g = np.random.default_rng(seed)
    fy, fx = np.fft.fftfreq(Hh) * Hh / 2, np.fft.rfftfreq(W) * W
    q = np.sqrt((fy[:, None] * lrho) ** 2 + (fx[None] / nth) ** 2)
    z = np.fft.irfft2(np.fft.rfft2(g.normal(size=(Hh, W))) * np.exp(-(((q - 1) / 0.5) ** 2)), s=(Hh, W))
    z /= z.std()

    def f(th, rho):
        u = np.mod(th / TW, 1) * W
        v = np.mod(rho / 2, 1) * Hh
        i, j = v.astype(int) % Hh, u.astype(int) % W
        a, b = v - np.floor(v), u - np.floor(u)
        i1, j1 = (i + 1) % Hh, (j + 1) % W
        return (1 - a) * ((1 - b) * z[i, j] + b * z[i, j1]) + a * ((1 - b) * z[i1, j] + b * z[i1, j1])

    return f


def paint():
    D = np.full((S, S), 0.5, 'f4')
    NM = np.zeros((S, S, 3), 'f4')
    NM[..., 2] = 1

    def put(c, h, d, mm):
        x, y, w = c
        e = 4
        pad = lambda a: np.pad(a, e, mode='edge')
        NM[y - e : y + w + e, x - e : x + w + e] = np.stack(
            [pad(q) for q in np.moveaxis(height_normal(h, mm), -1, 0)], -1
        )
        D[y - e : y + w + e, x - e : x + w + e] = pad(d)

    for t, c in enumerate(DT):
        g = np.random.default_rng(80 + t)
        n = c[2]
        q = ((np.arange(n) + 0.5) / n * 2 - 1) * SP
        X, Y = np.meshgrid(q, q)
        rho = np.hypot(X, Y)
        th = np.arctan2(Y, X)
        mm = 2 * SP * 6 / n
        g1, g2, g3, g4 = (grain(n, n, p / mm, 10 * t + k) for k, p in enumerate((3.2, 0.8, 0.22, 0.09)))
        N = int(g.integers(38, 58))
        amp = g.uniform(0.7, 1.25)
        wob = th + 0.030 * g1 * np.minimum(rho * 2, 1) + 0.05 * rays(9, 0.5, 700 + t)(th, rho)
        env = smoothstep(0.16, 0.36, rho)
        inn = 1 - smoothstep(0.80, 0.95, rho)
        st, st2, st3, ln = (
            rays(70, 0.35, 100 + t)(th, rho),
            rays(150, 0.16, 200 + t)(th, rho),
            rays(26, 0.8, 300 + t)(th, rho),
            rays(11, 0.9, 400 + t)(th, rho),
        )
        ridge = (0.5 + 0.5 * np.cos(N * wob)) ** 0.7
        ridge2 = (0.5 + 0.5 * np.cos(2 * N * wob + 0.8)) ** 0.7 * smoothstep(0.45, 0.7, rho)
        mod = np.clip(1 + 0.45 * st3, 0.2, 2)
        h = (
            env * (0.075 * amp * ridge * mod + 0.028 * ridge2) * (0.25 + 0.75 * inn)
            + 0.018 * st * env
            + 0.010 * st2 * env
            + 0.014 * g2
            + 0.0045 * g3
            + 0.0012 * g4
        )
        d = (
            0.5
            + env * (0.075 * (ridge - 0.55) * amp * mod + 0.055 * st + 0.035 * st2) * (0.45 + 0.55 * inn)
            + 0.045 * st3 * env
            + 0.055 * ln * (1 - inn)
            + 0.030 * g1
            + 0.016 * g2
            + 0.010 * g3
            + g.uniform(0.05, 0.16)
            * smoothstep(1.3, 2.4, grain(n, n, g.uniform(0.25, 0.6) / mm, 70 + t))
            * env
            * inn
        )
        put(c, h, d, mm)
    for t, c in enumerate(COL):
        n = c[2]
        q = ((np.arange(n) + 0.5) / n * 2 - 1) / 0.98
        X, Y = np.meshgrid(q, q)
        rho = np.hypot(X, Y)
        th = np.arctan2(Y, X)
        mm = 0.011
        g1, g2, g3, g4 = (grain(n, n, p, 200 + 10 * t + k) for k, p in enumerate((150, 50, 18, 7)))
        a, b, e = (
            rays(17, 0.5, 500 + t)(th, rho),
            rays(46, 0.25, 510 + t)(th, rho),
            rays(6, 0.05, 520 + t)(th, rho),
        )
        put(
            c,
            0.06 * a + 0.012 * b + 0.006 * e + 0.014 * g2 + 0.007 * g3 + 0.0025 * g4,
            0.5 + 0.05 * a + 0.03 * b + 0.04 * g1 + 0.03 * g2 + 0.025 * g3,
            mm,
        )
    n = MATC[2]
    g1, g2, g3, g4 = (grain(n, n, p, 300 + k) for k, p in enumerate((480, 170, 64, 22)))
    put(
        MATC,
        0.16 * g1 + 0.10 * g2 - 0.10 * np.maximum(g3 - 0.9, 0) + 0.04 * g3 + 0.010 * g4,
        0.47
        + 0.045 * g1
        + 0.045 * g2
        + 0.035 * g3
        + 0.022 * g4
        + 0.08 * np.maximum(grain(n, n, 34, 9) - 1.6, 0),
        30 / n,
    )
    D += 0.5 - D.mean()
    return NM * 0.5 + 0.5, np.clip(D, 0.03, 0.97)


def micro():
    """tileable skin grain, 2 mm across 512 px"""
    h = sum(a * grain(512, 512, p, 600 + p) for p, a in ((64, 0.010), (26, 0.006), (11, 0.0022)))
    q = np.pad(h, 1, mode='wrap')
    return height_normal(q, 2 / 512)[1:-1, 1:-1] * 0.5 + 0.5


HIT, SHARE = [], []
if __name__ == '__main__':
    half_ = lambda a, k: a.reshape(S // k, k, S // k, k, *a.shape[2:]).mean((1, 3))
    (HERE / 'build').mkdir(exist_ok=True)
    T = lambda n: HERE / f'build/{n}.jpg'
    NM, D = paint()
    save_image(T('normal'), NM, 90)
    save_image(T('detail'), half_(D, 2), 90)
    save_image(OUT / 'zoanthid-micro-normal.jpg', micro(), 93)
    u = lambda a: unit(a * 2 - 1) * 0.5 + 0.5
    save_image(T('normal-mid'), u(half_(NM, 4)), 91)
    save_image(T('detail-mid'), half_(D, 4), 90)
    del NM, D
    share = np.where(np.isin(np.arange(NP), shut), 0.35, (r / 6) ** 0.9)
    share = share / share.sum()
    hi, mi = Mesh(), Mesh()
    mat((hi, mi), (15000, 2600))
    for i in range(NP):
        polyp((hi, mi), i, (int(236000 * share[i]), int(29600 * share[i])))
    hit = np.array(HIT)
    print('LASHES', len(hit), 'still in a neighbour', int((hit > 0.3).sum()), flush=True)
    TN = [np.concatenate(M.N).copy() for M in (hi, mi)]
    DY = undrape((hi, mi))
    print('DRAPE taken off, mm', np.percentile(DY[0], [0, 5, 50, 95, 100]).round(1), flush=True)
    for M, nm, sf, dy, tn in ((hi, 'zoanthid', '', DY[0], TN[0]), (mi, 'zoanthid-mid', '-mid', DY[1], TN[1])):
        V, F, U, N, c0, c1 = M.done()
        V = V * MM
        e = V[F]
        sh = np.array(SHARE)[(1 if sf else 0) :: 2].sum(0)
        print('lash share of points', sh, (sh[1] / sh[0]).round(2))
        ok = np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > 1e-12
        F, U = F[ok], U[ok]
        rk = new_object('rock', GR.V * MM, GR.F)
        c0[:, 3] = np.clip(ao_bake(V, F, tn, 14 * MM), 0, 1)
        bpy.data.objects.remove(rk)
        write_glb(
            OUT / f'{nm}.glb',
            V - np.stack([0 * dy, dy, 0 * dy], 1) * MM,
            F,
            U,
            N,
            c0,
            c1,
            dict(detail=T('detail' + sf), normal=T('normal' + sf)),
        )
        if not sf:
            print(
                'SIZE mm',
                (np.ptp(V, 0) / MM).round(1),
                'low',
                (V.min(0) / MM).round(1),
                'AO',
                np.percentile(c0[:, 3], [5, 50, 95]).round(2),
            )
            write_layout(
                OUT,
                'zoanthid',
                C * MM,
                r * MM,
                A,
                SEED,
                V,
                dict(usnm=None, licence='own work'),
                dict(
                    channels=dict(
                        COLOR_1=['polyp random', 'radius: 0 mouth, 0.7 rim, 1 lash tip', 'sway', 'top side']
                    )
                ),
            )
