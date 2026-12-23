"""Mushroom corals (Discosoma / Rhodactis), built from nothing. Lengths in mm until export, y up.
  Blender -b --factory-startup --python-exit-code 1 -P assets/mushroom/build.py [-- --reuse]
1 sheet simulation: each disc is an elastic sheet that has grown a little too much skin near the rim, so it lifts into broad waves and lies over its neighbours
2 bumps and veins as a height map per disc, displaced on a fine mesh   3 reduce, bake the rest into a normal map, export"""

import sys, pathlib, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'zoanthid'))
from softlib import *

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'mussa/rooted'))
from root import Ground

t0 = time.time()
clear()
OUT = ROOT / 'public/assets/mushroom'
HERE = ROOT / 'assets/mushroom'
TW = 2 * np.pi
rng = np.random.default_rng(77)
say = lambda *a: print('MUSH', round(time.time() - t0, 1), *a, flush=True)
#        x    z   dia  stalk  tilt x,z      grown skin
DISC = [
    (-3, -3, 60, 21, (-0.04, 0.16), 0.20),
    (-35, 4, 47, 12.5, (-0.20, 0.10), 0.12),
    (31, 9, 52, 13.5, (0.17, 0.15), 0.24),
    (-16, 30, 45, 8.5, (-0.07, 0.26), 0.10),
    (14, 38, 35, 5.5, (0.06, 0.34), 0.08),
    (-27, -31, 42, 15, (-0.18, -0.16), 0.20),
    (15, -33, 49, 16, (0.10, -0.18), 0.12),
    (48, -17, 32, 7.5, (0.30, -0.06), 0.07),
    (-46, 31, 27, 5, (-0.30, 0.30), 0.05),
]
ND = len(DISC)
C0 = np.array([[d[0], 0, d[1]] for d in DISC], 'f8')
RAD = np.array([d[2] / 2 for d in DISC])
STEM = np.array([d[3] for d in DISC], 'f8')
AX = unit(np.array([[d[4][0], 1, d[4][1]] for d in DISC]))
GROW = np.array([d[5] for d in DISC])
SEED = (np.arange(ND) * 0.61803398 + 0.21) % 1


def rock(x, z):
    P = np.stack([x, z], -1)
    return 2.4 * noise(P, 60, 3) + 1.0 * noise(P, 26, 4) - 0.0011 * (x * x + z * z) + 1.5


FOOT = C0 - AX * [1, 0, 1] * (STEM * 0.7)[:, None]
FOOT[:, 1] = rock(FOOT[:, 0], FOOT[:, 2])
CEN = C0.copy()
CEN[:, 1] = rock(C0[:, 0], C0[:, 2]) + STEM
GR = Ground('mushroom')


def cling(P):
    """points of the real rock nearest to P, with its smooth outward normal"""
    d, q, f, w = GR.near(P)
    return q, unit(np.einsum('ij,ijk->ik', w, GR.N[GR.F[f]]))


BASE, BN = cling(FOOT + [0, 2.0, 0])  # every stalk stands on the rock that is really there
NF = 9


def foot(d, a, r0, wide):
    """the foot creeps outward over the rock in short steps, each ring found on the rock from the one before -> rings x angle, height above rock included"""
    n = BN[d]
    e1 = unit(E1[d] - (E1[d] @ n) * n)
    e2 = np.cross(n, e1)
    dr = np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2
    reach = (
        r0
        * wide
        * np.clip(
            0.78
            + 0.24 * rnoise(a, 1, 3, 500 + d)
            + 0.34 * rnoise(a, 4, 7, 520 + d)
            + 0.07 * rnoise(a, 9, 15, 540 + d),
            0.12,
            1.5,
        )
    )
    steps = 30
    P = np.broadcast_to(BASE[d], dr.shape).copy()
    path = [P]
    N_ = np.broadcast_to(n, dr.shape)
    nn = [N_]
    tot = r0 * 0.82 + reach
    for k in range(steps):
        t = unit(dr - (dr * N_).sum(1)[:, None] * N_)
        P, N_ = cling(P + t * (tot / steps)[:, None])
        P = P * 0.6 + 0.2 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
        N_ = unit(N_ * 0.5 + 0.25 * (np.roll(N_, 1, 0) + np.roll(N_, -1, 0)))
        path.append(P)
        nn.append(N_)
    path, nn = np.array(path), np.array(nn)
    at = r0 * 0.82 / tot
    u = np.concatenate([[0], np.linspace(0.12, 0.86, NF - 4), [0.94, 1.0, 1.0]])
    s = (at[None] + (1 - at[None]) * u[:, None]) * steps
    i = np.clip(np.floor(s).astype(int), 0, steps - 1)
    f = (s - i)[..., None]
    j = np.arange(len(a))[None]
    q = path[i, j] * (1 - f) + path[i + 1, j] * f
    m = unit(nn[i, j] * (1 - f) + nn[i + 1, j] * f)
    q0 = q.reshape(-1, 3)
    q1, _ = cling(q0)
    q = (q0 + (q1 - q0) * np.repeat(smoothstep(0.1, 0.5, u), len(a))[:, None]).reshape(
        q.shape
    )  # outside the stalk every ring lies on the rock itself
    h = (1.35 * np.sqrt(np.clip(1 - u**3, 0, 1)) + 0.9 * np.exp(-u / 0.16))[:, None] * (
        1 + 0.22 * rnoise(a, 5, 12, 560 + d)
    )[None] + 0.22 * noise(q, 5.0, 580 + d) * (u < 0.97)[:, None]
    h[-2] = 0.22
    h[-1] = -1.6
    return q + m * h[..., None], u, m


E1 = unit(np.cross(AX, [0.3, 0, 1.0]))
E2 = np.cross(AX, E1)
NR, NT = 17, 84
RHO = np.linspace(0.06, 1, NR)
TH = np.arange(NT) * TW / NT


# ---------------------------------------------------------------- 1 sheet
def broad(X, k0=8.0):
    """take short waves out of the sheet: no fold tighter than the flesh is thick"""
    f = np.fft.rfft(X, axis=2)
    k = np.arange(f.shape[2])
    X = np.fft.irfft(f * np.exp(-((k / k0) ** 6))[None, None, :, None], n=NT, axis=2)
    Y = X.copy()
    Y[:, 1:-1] = X[:, 1:-1] * 0.74 + 0.13 * (X[:, 2:] + X[:, :-2])
    return Y


def simulate(steps=900):
    R = RAD[:, None, None]
    out = np.stack(
        [1 + 0.045 * rnoise(TH, 2, 4, 20 + d) + 0.012 * rnoise(TH, 5, 8, 40 + d) for d in range(ND)]
    )[:, None]
    rh = RHO[None, :, None] * np.where(
        RHO[None, :, None] > 0.3, lerp(1, out, smoothstep(0.3, 1, RHO)[None, :, None]), 1
    )
    lift = np.stack([rnoise(TH, 3, 7, 60 + d) for d in range(ND)])[:, None] * RHO[None, :, None] ** 2 * 2.2
    cu = 0.06 * RHO[None, :, None] ** 2 * R * 0.0
    X = (
        CEN[:, None, None]
        + (R * rh * np.cos(TH))[..., None] * E1[:, None, None]
        + (R * rh * np.sin(TH))[..., None] * E2[:, None, None]
        + (lift + cu)[..., None] * AX[:, None, None]
    )
    X0 = X.copy()
    V = np.zeros_like(X)
    g = (
        np.stack([np.clip(1 + 0.55 * rnoise(TH, 1, 4, 80 + d), 0.15, 2.1) for d in range(ND)])[:, None]
        * GROW[:, None, None]
        * smoothstep(0.38, 1, RHO)[None, :, None] ** 1.35
    )
    fine = 1 + g
    L = lambda A, B: np.linalg.norm(A - B, axis=-1)
    roll = lambda A, k: np.roll(A, -k, 2)
    rc = L(X, roll(X, 1)) * fine
    rr = L(X[:, 1:], X[:, :-1]) * 1.03
    rc2 = L(X, roll(X, 2)) * (1 + 0.92 * (fine - 1))
    rr2 = L(X[:, 2:], X[:, :-2]) * 1.03
    gm = (fine[:, 1:] + fine[:, :-1]) / 2
    dc = (rc[:, 1:] + rc[:, :-1]) / 2
    dg = np.sqrt(rr**2 + dc**2)
    w = np.ones((1, NR, 1, 1))
    w[:, RHO < 0.30] = 0

    def fix(i, j, rest, k, wa, wb):
        d = X[j] - X[i]
        l = np.linalg.norm(d, axis=-1, keepdims=True)
        c = k * (l - rest[..., None]) / np.maximum(l, 1e-6) / np.maximum(wa + wb, 1e-6) * d
        np.add.at(X, i, 0) if False else None
        return c * wa, -c * wb

    q0l = X0.reshape(-1, 3).tolist()
    S = np.s_
    every = np.arange(NT)
    for it in range(steps):
        k0 = min(1, it / 350)
        V *= 0.93
        V[..., 1] -= 0.0022 * (RHO[None, :, None] ** 1.5)
        P = X.copy()
        X = X + V * w
        rcs = L(X0, roll(X0, 1)) * (1 + (fine - 1) * k0)
        rc2s = L(X0, roll(X0, 2)) * (1 + 0.92 * (fine - 1) * k0)
        for par in (0, 1):
            a = every[every % 2 == par]
            b = (a + 1) % NT
            q = fix(S[:, :, a], S[:, :, b], rcs[:, :, a], 0.9, w, w)
            X[:, :, a] += q[0]
            X[:, :, b] += q[1]
            a = np.arange(par, NR - 1, 2)
            b = a + 1
            q = fix(S[:, a], S[:, b], rr[:, a], 0.9, w[:, a], w[:, b])
            X[:, a] += q[0]
            X[:, b] += q[1]
            for s in (1, -1):
                b2 = (every + s) % NT
                q = fix(
                    S[:, a],
                    (slice(None), (a + 1)[:, None], b2[None]),
                    dg[:, a] * 0 + np.sqrt(rr[:, a] ** 2 + ((rcs[:, a] + rcs[:, a + 1]) / 2) ** 2),
                    0.35,
                    w[:, a],
                    w[:, a + 1],
                )
                X[:, a] += q[0]
                X[:, (a + 1)[:, None], b2[None]] += q[1]
        # bending: keep points two apart from closing up
        for par in range(4):
            a = every[every % 4 == par]
            b = (a + 2) % NT
            q = fix(S[:, :, a], S[:, :, b], rc2s[:, :, a], 0.28, w, w)
            X[:, :, a] += q[0]
            X[:, :, b] += q[1]
        for par in range(4):
            a = np.arange(par, NR - 2, 4)
            b = a + 2
            q = fix(S[:, a], S[:, b], rr2[:, a], 0.5, w[:, a], w[:, b])
            X[:, a] += q[0]
            X[:, b] += q[1]
        hold = 0.012 * (1 - smoothstep(0.3, 0.75, RHO))[None, :, None, None]
        X += hold * (X0 - X)
        if it % 5 == 0:
            X = lerp(X, broad(X), 0.35 if it < steps - 60 else 0.7)
            fl = rock(X[..., 0], X[..., 2]) + 1.6
            X[..., 1] = np.maximum(X[..., 1], fl)
            kd = mathutils.kdtree.KDTree(X[..., 0].size)
            Q = X.reshape(-1, 3)
            [kd.insert(p, i) for i, p in enumerate(Q.tolist())]
            kd.balance()
            mv = np.zeros_like(Q)
            own = np.arange(len(Q))
            did = own // (NR * NT)
            ri = own // NT % NR
            gap = 3.5
            ql, dl = Q.tolist(), did.tolist()
            for i in np.where(ri >= 4)[0].tolist():
                a0, a1, a2 = q0l[i]
                di = dl[i]
                pi = ql[i]
                m0 = m1 = m2 = 0.0
                for p, j, dd in kd.find_range(pi, gap):
                    if di == dl[j]:
                        b0, b1, b2 = q0l[j]
                        if dd >= 2.6 or (a0 - b0) ** 2 + (a1 - b1) ** 2 + (a2 - b2) ** 2 < 36:
                            continue
                        g2 = 2.6
                    else:
                        g2 = gap
                    if 1e-6 < dd:
                        k_ = (g2 - dd) * 0.5 / dd
                        m0 += (pi[0] - p[0]) * k_
                        m1 += (pi[1] - p[1]) * k_
                        m2 += (pi[2] - p[2]) * k_
                mv[i] = m0, m1, m2
            X = (Q + np.clip(mv, -1.2, 1.2)).reshape(X.shape)
        V = np.clip(X - P, -0.8, 0.8)
    X = broad(X)
    X = broad(X)
    for d in range(ND):  # outline seen from above the disc: depth of the deepest notch
        q = X[d, -1] - CEN[d]
        rr_ = np.hypot(q @ E1[d], q @ E2[d]) / RAD[d]
        say(
            'outline',
            d,
            'min',
            rr_.min().round(2),
            'max',
            rr_.max().round(2),
            'notch',
            (
                max(rr_.max() * 0, 1)
                * np.array(
                    [
                        min(rr_[(i + np.arange(-9, 0)) % NT].max(), rr_[(i + np.arange(1, 10)) % NT].max())
                        - rr_[i]
                        for i in range(NT)
                    ]
                ).max()
            ).round(2),
        )
    say(
        'sheet excess skin kept', (L(X, roll(X, 1))[:, -1].sum(1) / L(X0, roll(X0, 1))[:, -1].sum(1)).round(2)
    )
    return X


if '--reuse' in sys.argv and (HERE / 'build/sheet.npz').exists():
    X = np.load(HERE / 'build/sheet.npz')['X']
else:
    X = simulate()
    np.savez(HERE / 'build/sheet.npz', X=X)


# ---------------------------------------------------------------- finer sheet: periodic by Fourier, along the radius by Catmull-Rom
def finer(x, nt, rho):
    f = np.fft.rfft(x, axis=1)
    y = (
        np.fft.irfft(np.pad(f, ((0, 0), (0, nt // 2 + 1 - f.shape[1]), (0, 0))), n=nt, axis=1)
        * nt
        / x.shape[1]
    )
    ang = np.arange(nt) * TW / nt
    e = np.concatenate([2 * y[:1] - y[1:2], y, 2 * y[-1:] - y[-2:-1]])
    u = np.clip((np.asarray(rho) - RHO[0]) / (RHO[1] - RHO[0]), -0.999, NR - 1 + 0.6)
    i = np.clip(np.floor(u).astype(int), 0, NR - 2)
    t = (u - i)[:, None, None]
    p0, p1, p2, p3 = (e[i + k] for k in range(4))
    return 0.5 * (
        2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t**3
    )


SZ = 4096
T3 = SZ // 3
PAD = 6
_o = np.argsort(-RAD)
_c = [(k % 3 * T3 + PAD, k // 3 * T3 + PAD, T3 - 2 * PAD) for k in range(6)] + [
    (k * 1002 + PAD, 2 * T3 + PAD, 1002 - 2 * PAD) for k in range(3)
]
TOP = [_c[int(np.where(_o == d)[0][0])] for d in range(9)]
UNDER = (3006 + PAD, 2 * T3 + PAD, 1090 - 2 * PAD)
SPAN = 1.06  # one square per disc, rho = SPAN at its edge


def tile(d, x, y, under=False):
    c = UNDER if under else TOP[d]
    return np.stack([(c[0] + (x / SPAN + 1) / 2 * c[2]) / SZ, (c[1] + (y / SPAN + 1) / 2 * c[2]) / SZ], -1)


# ---------------------------------------------------------------- 2 height map per disc, mm
def relief(d):
    n = TOP[d][2]
    g = ((np.arange(n) + 0.5) / n * 2 - 1) * SPAN
    gx, gy = np.meshgrid(g, g)
    rho = np.hypot(gx, gy)
    th = np.arctan2(gy, gx)
    R = RAD[d]
    mm = 2 * SPAN * R / n
    r = np.random.default_rng(900 + d)
    g1, g2, g3, g4 = (grain(n, n, p / mm, 1000 + 10 * d + k) for k, p in enumerate((9, 2.6, 0.8, 0.3)))
    N = int(r.integers(17, 23) * np.sqrt(R / 25))
    wob = th + 0.040 * g1 + 0.005 * g2
    ph = r.uniform(0, TW)
    vein = lambda m, p, k: np.exp(-((np.abs(np.sin(m * wob / 2 + p)) * rho * R * 2 / m / k) ** 2))
    V = (
        vein(N, ph, 0.55) * smoothstep(0.03, 0.09, rho)
        + 0.75 * vein(2 * N, ph, 0.45) * smoothstep(0.34, 0.5, rho) * (1 - vein(N, ph, 0.9))
        + 0.55 * vein(4 * N, ph, 0.36) * smoothstep(0.68, 0.84, rho) * (1 - vein(2 * N, ph, 0.8))
    )
    H = (
        0.17 * V * (1 - 0.7 * smoothstep(0.86, 1, rho))
        + 0.035 * g2 * smoothstep(0.1, 0.4, rho)
        + 0.012 * g3
        + 0.003 * g4
    )
    B = np.zeros((n, n))
    # vesicles in rows between the veins, more rows further out, each its own size
    pts = []
    for lv, (m, lo, hi) in enumerate(((N, 0.085, 0.975), (2 * N, 0.50, 0.985))):
        for k in range(m):
            if lv and k % 2 == 0 and False:
                continue
            a = (k + 0.5) * TW / m * 1.0
            a = 2 * (k * np.pi + np.pi / 2 - ph) / m
            q = lo + r.uniform(0, 1.6) / R
            while q < hi:
                room = q * R * TW / (N * (2 if q > 0.5 else 1) * (1))
                s = (
                    np.clip(r.lognormal(0, 0.2), 0.6, 1.5)
                    * (0.30 + 0.52 * smoothstep(0.06, 0.6, q))
                    * (1 - 0.72 * smoothstep(0.66 + 0.10 * np.sin(3 * a + d) * r.uniform(0.3, 1), 0.985, q))
                )
                if (lv == 0 and q < 0.5) or lv == 1:
                    if r.random() > 0.13:
                        pts.append(
                            (
                                q + r.normal(0, 0.3) / R,
                                a + r.normal(0, 0.22) / (q * R),
                                min(s, room * 0.46),
                                r.uniform(0.75, 1.15),
                            )
                        )
                q += (1.55 + 1.7 * s + r.exponential(0.55)) / R
    for q, a, s, hh in pts:
        a = a - 0.05 * 0
        x, y = q * np.cos(a), q * np.sin(a)
        cx, cy = (x / SPAN + 1) / 2 * n, (y / SPAN + 1) / 2 * n
        w = int(s * 1.9 / mm) + 2
        x0, y0 = max(0, int(cx) - w), max(0, int(cy) - w)
        sl = np.s_[y0 : int(cy) + w, x0 : int(cx) + w]
        dd = np.hypot(gx[sl] - x, gy[sl] - y) * R / s
        B[sl] = np.maximum(B[sl], s * hh * np.where(dd < 1.9, np.exp(-((dd / 0.98) ** 2.6)), 0))
    an, hl, op, ch, cw = (
        r.uniform(0, np.pi),
        r.uniform(0.55, 1.5) * (R / 25) ** 0.5,
        r.choice([r.uniform(0.05, 0.12), r.uniform(0.12, 0.3)]),
        r.uniform(0.7, 1.9),
        r.uniform(1.9, 3.0),
    )
    mx, my = gx * R, gy * R
    ca, sa = np.cos(an), np.sin(an)
    u_ = mx * ca + my * sa
    v_ = -mx * sa + my * ca - r.normal(0, 0.22) * (u_ / hl) ** 2 * hl - 0.05 * np.sin(4 * u_ + d)
    sl2 = np.hypot(np.maximum(np.abs(u_) - hl, 0), v_ * (1 + 0.35 * (np.abs(u_) / hl) ** 2))
    ta = np.arctan2(v_, u_)
    pl = 0.5 + 0.5 * np.cos(int(r.integers(13, 20)) * ta + 0.9 * g2 + r.uniform(0, 6))
    bump_ = 1 + 0.25 * rnoise(ta, 1, 3, 77 + d)
    cone = ch * np.exp(-((np.hypot(u_ / 1.15, v_) / cw) ** 2.2))
    lips = (0.30 + 0.10 * pl) * bump_ * np.exp(-(((sl2 - op - 0.38) / 0.27) ** 2))
    throat = smoothstep(op + 0.12, op * 0.4, sl2)
    H = (
        H * smoothstep(op + 0.2, op + 1.4, sl2)
        + B * smoothstep(op + 0.3, op + 1.0, sl2)
        + cone
        + lips
        + 0.05 * pl * np.exp(-(((sl2 - 1.1) / 0.6) ** 2))
        - 1.5 * throat
    )
    mouth = 0.85 * smoothstep(op + 0.22, op * 0.5, sl2)
    D = (
        0.5
        + 0.14 * V
        + 0.24 * np.clip(B / 0.9, 0, 1)
        - 0.10 * (1 - np.clip(V + B, 0, 1))
        + 0.03 * g2
        + 0.02 * g3
        + 0.012 * g4
        + 0.03 * g1
    )
    return H, B, V, mouth, D + 0.5 - D[rho < 1].mean(), mm


def pick(im, x, y):
    """bilinear from a disc's square, x y in rho units"""
    n = im.shape[0]
    u = np.clip((x / SPAN + 1) / 2 * n - 0.5, 0, n - 1.001)
    v = np.clip((y / SPAN + 1) / 2 * n - 0.5, 0, n - 1.001)
    i, j = u.astype(int), v.astype(int)
    a, b = u - i, v - j
    e = (slice(None),) * 0
    w = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b]
    w = [q[..., None] for q in w] if im.ndim == 3 else w
    return w[0] * im[j, i] + w[1] * im[j, i + 1] + w[2] * im[j + 1, i] + w[3] * im[j + 1, i + 1]


def thickness(rho):
    return lerp(2.3, 0.62, smoothstep(0.15, 0.97, rho))


def reduce(V, F, U, count):
    o = new_object('h', V, F, U)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = count / len(F)
    bpy.context.view_layer.update()
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new_from_object(e)
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    t = np.empty(n * 3, 'i4')
    me.loop_triangles.foreach_get('loops', t)
    li = np.empty(len(me.loops), 'i4')
    me.loops.foreach_get('vertex_index', li)
    v = np.empty(len(me.vertices) * 3, 'f4')
    me.vertices.foreach_get('co', v)
    u = np.empty(len(me.loops) * 2, 'f4')
    me.uv_layers[0].data.foreach_get('uv', u)
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    return (
        v.reshape(-1, 3).astype('f8'),
        li[t].reshape(-1, 3).astype('i8'),
        u.reshape(-1, 2)[t].reshape(-1, 3, 2).astype('f8'),
    )


def quads(nr, nt, up):
    i, j = np.meshgrid(np.arange(nr - 1), np.arange(nt), indexing='ij')
    i, j = i.ravel(), j.ravel()
    k = (j + 1) % nt
    a, b, c, d = i * nt + j, (i + 1) * nt + j, (i + 1) * nt + k, i * nt + k
    F = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    return F if up else F[:, ::-1]


def build_disc(d, top_tris, low_tris):
    R = RAD[d]
    H, B, VE, mouth, D, mm = relief(d)
    nt = int(round(TW * R * 1.35 / 0.30 / 8)) * 8
    nr = int(R / 0.34)
    rho = np.linspace(0.012, 1, nr)
    th = np.arange(nt) * TW / nt
    f = (th[None], rho[:, None])
    inner = finer(X[d], nt, np.maximum(rho, RHO[0]))
    c0 = X[d][0].mean(0)
    k = np.clip(rho / RHO[0], 0, 1)[:, None, None]
    S0 = c0 + (inner - c0) * k
    dr = np.gradient(S0, rho, axis=0)
    dt = (np.roll(S0, -1, 1) - np.roll(S0, 1, 1)) / (2 * TW / nt)
    n_ = unit(np.cross(dr, dt))
    o_ = unit(dr)
    w_ = smoothstep(0.86, 1, rho)[:, None, None]
    S0 = S0 + w_ * (
        n_ * (0.13 * rnoise(th, 24, 60, 170 + d) + 0.10 * rnoise(th, 11, 24, 171 + d))[None, :, None]
        + o_ * (0.16 * rnoise(th, 18, 60, 172 + d))[None, :, None]
    )  # living rims are finely crimped
    dr = np.gradient(S0, rho, axis=0)
    dt = (np.roll(S0, -1, 1) - np.roll(S0, 1, 1)) / (2 * TW / nt)
    N0 = unit(np.cross(dr, dt))
    N0[: max(2, int(0.05 * nr))] = AX[d]
    N0 = np.where((N0 * AX[d]).sum(-1, keepdims=True).mean() < 0, -N0, N0)
    x, y = rho[:, None] * np.cos(th), rho[:, None] * np.sin(th)
    T = S0 + N0 * pick(H, x, y)[..., None]
    t = thickness(rho)[:, None, None]
    # rolled rim, then a short way in underneath, all from the top's square
    out = unit(dr[-1] - (dr[-1] * N0[-1]).sum(1)[:, None] * N0[-1])
    h = 0.66 / 2
    Hr = pick(H, x[-1:], y[-1:])[0][:, None]
    roll_ = np.stack(
        [
            S0[-1] - N0[-1] * h + (out * np.sin(a) + N0[-1] * np.cos(a)) * (h + Hr * np.cos(a / 2) ** 2)
            for a in np.radians([22, 45, 68, 90, 112, 135, 158])
        ]
    )
    ub = np.linspace(0.985, 0.40, 34)
    ii = np.round((ub - rho[0]) / (rho[1] - rho[0])).astype(int)
    und = S0[ii] - N0[ii] * (thickness(ub) + 0.04)[:, None, None]
    topV = np.concatenate([T, roll_, und])
    nroll = len(roll_)
    rx = np.concatenate([rho, 1 + 0.0065 * np.arange(1, nroll + 1), ub])[:, None]
    F = quads(len(topV), nt, True)
    fr_ = np.repeat(np.tile(np.arange(len(topV) - 1), 1), nt)
    fr_ = np.concatenate([fr_, fr_])
    V = topV.reshape(-1, 3)
    isu = fr_ >= nr + nroll - 1
    px_, py_ = (rx * np.cos(th)).ravel(), (rx * np.sin(th)).ravel()
    uv3 = np.where(isu[:, None, None], tile(d, px_[F], py_[F], True), tile(d, px_[F], py_[F]))
    hub = topV[0].mean(0)
    V = np.concatenate([V, hub[None]])
    j = np.arange(nt)
    FH = np.stack([np.full(nt, len(V) - 1), j, (j + 1) % nt], 1)
    F = np.concatenate([F, FH])
    pz = np.append(px_, 0), np.append(py_, 0)
    uv3 = np.concatenate([uv3, tile(d, pz[0][FH], pz[1][FH])])
    tops = [reduce(V, F, uv3, c) for c in top_tris]
    # underside and stalk, smooth, own small square is not needed: it reuses the disc's grain with a plain normal
    un = []
    for lv, (m, nu, ns) in enumerate(low_tris):
        pc = np.round(np.arange(m) * nt / m).astype(int) % nt
        ru = np.array([0.43, 0.41, 0.40])
        ii = np.round((ru - rho[0]) / (rho[1] - rho[0])).astype(int).clip(0, nr - 1)
        W = S0[ii][:, pc] - N0[ii][:, pc] * (thickness(ru) + 0.03)[:, None, None]
        a = th[pc]
        c = np.linspace(0, 1, ns + 1)[1:-1]
        r0 = R * 0.30
        FR, fu, FN = foot(d, a, r0, 0.40 if d in (3, 4, 8) else 0.75)
        top = CEN[d] - AX[d] * thickness(0.3) * 1.2
        base = FR[0].mean(0)
        hgt = max(np.linalg.norm(top - base), 3.0)
        p1, p2 = top - AX[d] * hgt * 0.4, base + BN[d] * hgt * 0.34
        cc = np.concatenate([[0], c])[:, None]
        cen = (1 - cc) ** 3 * top + 3 * (1 - cc) ** 2 * cc * p1 + 3 * (1 - cc) * cc**2 * p2 + cc**3 * base
        axn = unit(lerp(AX[d], BN[d], smoothstep(0.1, 1, cc)))
        e1 = unit(E1[d] - (axn @ E1[d])[:, None] * axn)
        e2 = np.cross(axn, e1)
        rad = R * np.interp(cc[:, 0], [0, 0.3, 0.7, 1], [0.36, 0.295, 0.27, 0.29])
        wr = (
            1
            + 0.06 * rnoise(a, 2, 5, 60 + d)[None]
            + (0.05 * np.cos(11 * a + d + 2.5 * cc) + 0.03 * np.cos(19 * a + 2 * d))
            * np.exp(-(((cc - 0.7) / 0.35) ** 2))
        )
        ring = lambda q, e1_, e2_, r_: q + r_ * (np.cos(a)[:, None] * e1_ + np.sin(a)[:, None] * e2_)
        K = np.stack([ring(cen[k], e1[k], e2[k], (rad[k] * wr[k])[:, None]) for k in range(len(cc))])
        K = K + (W[-1][None] - K[:1]) * (1 - smoothstep(0, 0.6, cc))[..., None]
        K = (
            K
            + (
                FR[0][None]
                - ring(
                    base,
                    unit(E1[d] - (BN[d] @ E1[d]) * BN[d]),
                    np.cross(BN[d], unit(E1[d] - (BN[d] @ E1[d]) * BN[d])),
                    r0,
                )[None]
            )
            * (smoothstep(0.45, 1, cc))[..., None]
        )
        G = np.concatenate([W, K[1:], FR])
        qs = np.linspace(0.38, 0.27, ns - 1)
        q = np.concatenate([ru, qs, np.full(len(FR), 0.25)])
        uvr = np.concatenate([ru, np.linspace(0.38, 0.60, ns - 1), 0.60 + 0.36 * fu])
        fo = np.concatenate([np.zeros(3 + ns - 1), fu + 0.01])
        un.append(
            (
                G.reshape(-1, 3),
                quads(len(G), m, True),
                np.stack([(uvr[:, None] * np.cos(a)).ravel(), (uvr[:, None] * np.sin(a)).ravel()], 1),
                np.repeat(q, m),
                np.repeat(fo, m),
            )
        )
    # exact world normal for each texel of the square
    n = TOP[d][2]
    g = ((np.arange(n) + 0.5) / n * 2 - 1) * SPAN
    gx, gy = np.meshgrid(g, g)
    rr = np.clip(np.hypot(gx, gy), rho[1], 1)
    tt = np.mod(np.arctan2(gy, gx), TW)
    u = (rr - rho[0]) / (rho[1] - rho[0])
    i = np.clip(u.astype(int), 0, nr - 2)
    fu = (u - i)[..., None].astype('f4')
    v = tt / TW * nt
    j0 = v.astype(int) % nt
    fv = (v - np.floor(v))[..., None].astype('f4')
    j1 = (j0 + 1) % nt
    bil = lambda A: (
        lambda A: (
            (1 - fu) * ((1 - fv) * A[i, j0] + fv * A[i, j1])
            + fu * ((1 - fv) * A[i + 1, j0] + fv * A[i + 1, j1])
        )
    )(A.astype('f4'))
    Dr, Dt, Nn = bil(dr), bil(dt / rho[:, None, None]), unit(bil(N0))
    cs, sn = np.cos(tt)[..., None], np.sin(tt)[..., None]
    Pu, Pv = Dr * cs - Dt * sn, Dr * sn + Dt * cs
    Hv, Hu = np.gradient(H, 2 * SPAN / n)
    wn = unit(np.cross(Pu + Hu[..., None] * Nn, Pv + Hv[..., None] * Nn))
    wn = np.where((wn * Nn).sum(-1, keepdims=True) < 0, -wn, wn)
    say('disc', d, 'fine', len(F), [len(t_[1]) for t_ in tops])
    return tops, un, wn.astype('f4'), dict(B=B, V=VE, mouth=mouth, D=D)


def bake(V, F, UV, N, W, S, TS):
    """world normals of the fine surface, written in this mesh's tangent frame"""
    T, sg = TS
    x, fi, b = raster(UV, S)
    n = unit(np.einsum('ij,ijk->ik', b, N[F[fi]]))
    t = np.einsum('ij,ijk->ik', b, T[fi])
    bt = np.cross(n, t) * sg[fi][:, :1]
    k = SZ // S
    yy, xx = np.divmod(x, S)
    w = W[yy * k + k // 2, xx * k + k // 2]
    none = np.linalg.norm(w, axis=1) < 0.5
    w = np.where(none[:, None], n, w)
    e = np.stack([(w * t).sum(1), (w * bt).sum(1), (w * n).sum(1)], 1)
    e[:, 2] = np.maximum(e[:, 2], 0.12)
    I = np.zeros((S, S, 3), 'f4')
    I[..., 2] = 1
    I.reshape(-1, 3)[x] = unit(e)
    m = np.zeros((S, S), bool)
    m.reshape(-1)[x] = True
    I, _ = dilate(I, m, 5)
    return unit(I)


def export(lv, parts, W, DET, S, path):
    V, F, U, c0, c1, UN, k = [], [], [], [], [], [], 0
    for d, (tops, un, _, mp) in enumerate(parts):
        v, f, u = tops[lv]
        isu = (u.mean(1)[:, 0] * SZ > UNDER[0] - PAD) & (u.mean(1)[:, 1] * SZ > UNDER[1] - PAD)
        uvv = np.zeros((len(v), 2))
        isv = np.zeros(len(v), bool)
        c = np.where(isu[:, None], [UNDER], [TOP[d]])
        xy = ((u * SZ - c[:, None, :2]) / c[:, None, 2:] * 2 - 1) * SPAN
        uvv[f[isu]] = xy[isu]
        isv[f[isu]] = True
        uvv[f[~isu]] = xy[~isu]
        isv[f[~isu]] = False
        x, y = uvv.T
        q = np.hypot(x, y)
        rq = np.minimum(q, 1)
        top_ = ~isv
        b = pick(mp['B'], x, y) * top_
        V.append(v)
        F.append(f + k)
        U.append(u)
        UN.append(isu)
        k += len(v)
        side = np.where(top_, 1 - smoothstep(1.02, 1.05, q) * 0.6, 0.4 * smoothstep(0.95, 0.985, q))
        c0.append(
            np.stack(
                [
                    (thickness(rq) + b) / 10,
                    smoothstep(
                        0.915 + 0.04 * np.clip(rnoise(np.arctan2(y, x), 2, 11, 30 + d), -1.5, 1.2), 1.01, q
                    )
                    * np.where(top_, 1, 0.6),
                    top_
                    * np.maximum(
                        pick(mp['mouth'], x, y),
                        0.30
                        * (1 - np.clip(pick(mp['V'], x, y) + b / 0.5, 0, 1))
                        * smoothstep(0.1, 0.2, q)
                        * (1 - smoothstep(0.85, 0.95, q)),
                    ),
                    1 + 0 * q,
                ],
                1,
            )
        )
        c1.append(np.stack([SEED[d] + 0 * q, rq, 0.15 + 0.85 * rq**1.6, side], 1))
        v, f, xy, q, fo = un[lv]
        V.append(v)
        F.append(f + k)
        U.append(tile(d, xy[:, 0], xy[:, 1], True)[f])
        UN.append(np.ones(len(f), bool))
        k += len(v)
        stalk = smoothstep(0.40, 0.10, q) if False else 1 - smoothstep(0.10, 0.40, q)
        sk_ = smoothstep(0.27, 0.39, q)
        c0.append(
            np.stack(
                [
                    np.where(q > 0.39, thickness(q), 6 - 4.4 * smoothstep(0, 0.6, fo)) / 10,
                    0 * q,
                    0 * q,
                    1 + 0 * q,
                ],
                1,
            )
        )
        c1.append(
            np.stack(
                [SEED[d] + 0 * q, q, np.where(q > 0.39, 0.15 + 0.85 * q**1.6, 0.33 * sk_) * (fo == 0), 0 * q],
                1,
            )
        )
    V, F, U, c0, c1, UN = map(np.concatenate, (V, F, U, c0, c1, UN))
    a = np.linalg.norm(face_normals(V, F), axis=1) > 1e-9
    F, U, under = F[a], U[a], UN[a]
    N = vertex_normals(V, F)
    VM = V * MM
    rk = new_object('rock', GR.V * MM, GR.F)
    c0[:, 3] = np.clip(ao_bake(VM, F, N, 25 * MM), 0, 1)
    bpy.data.objects.remove(rk)
    TS = tangents(VM, F, U, N)
    I = bake(V, F[~under], U[~under], N, W, S, (TS[0][~under], TS[1][~under]))
    say('baked', len(F))
    return VM, F, U, N, c0, c1, I, TS


if __name__ == '__main__':
    share = RAD**2 / (RAD**2).sum()
    hi, mi = 220000, 27500
    parts = [
        build_disc(d, [int(hi * share[d]), int(mi * share[d])], [(96, 3, 9), (28, 3, 4)]) for d in range(ND)
    ]
    W = np.zeros((SZ, SZ, 3), 'f4')
    D = np.full((SZ, SZ), 0.5, 'f4')
    for d, p in enumerate(parts):
        x, y, n = TOP[d]
        W[y : y + n, x : x + n] = p[2]
        D[y : y + n, x : x + n] = p[3]['D']
    n = UNDER[2]
    g = ((np.arange(n) + 0.5) / n * 2 - 1) * SPAN
    gx, gy = np.meshgrid(g, g)
    th_ = np.arctan2(gy, gx)
    g1, g2, g3 = (grain(n, n, p, 40 + p) for p in (90, 30, 9))
    w_ = np.hypot(gx, gy)
    fib = np.cos(64 * th_ + 1.5 * g1) * smoothstep(0.2, 0.5, w_)
    UM = height_normal(
        0.03 * fib * (1 - 0.5 * smoothstep(0.8, 1, w_)) + 0.03 * g1 + 0.012 * g2 + 0.003 * g3,
        2 * SPAN * 23 / n,
    )
    D[UNDER[1] : UNDER[1] + n, UNDER[0] : UNDER[0] + n] = (
        0.46 + 0.03 * fib + 0.035 * g1 + 0.02 * g2 + 0.012 * g3
    )
    D = np.clip(D, 0.03, 0.97)
    shr = lambda a, k: a.reshape(SZ // k, k, SZ // k, k, *a.shape[2:]).mean((1, 3))
    for lv, (S, nm, sf) in enumerate(((4096, 'mushroom', ''), (2048, 'mushroom-mid', '-mid'))):
        V, F, U, N, c0, c1, I, TS = export(lv, parts, W, D, S, None)
        y0, x0, n0 = UNDER[1], UNDER[0], UNDER[2]
        kk = SZ // S
        I[y0 // kk : (y0 + n0) // kk, x0 // kk : (x0 + n0) // kk] = (
            UM[: n0 // kk * kk, : n0 // kk * kk].reshape(n0 // kk, kk, n0 // kk, kk, 3).mean((1, 3))
        )
        I = I if lv == 0 else unit(I.reshape(1024, 2, 1024, 2, 3).mean((1, 3)))
        save_image(HERE / f'build/normal{sf}.jpg', I * 0.5 + 0.5, 91)
        save_image(HERE / f'build/detail{sf}.jpg', shr(D, 2 if lv == 0 else 4), 90)
        write_glb(
            OUT / f'{nm}.glb',
            V,
            F,
            U,
            N,
            c0,
            c1,
            dict(detail=HERE / f'build/detail{sf}.jpg', normal=HERE / f'build/normal{sf}.jpg'),
            0.45,
            TS,
        )
        if lv == 0:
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
                'mushroom',
                X[:, 0].mean(1) * MM,
                RAD * MM,
                AX,
                SEED,
                V,
                dict(usnm=None, licence='own work'),
                dict(channels=dict(COLOR_1=['disc random', 'radius: 0 mouth, 1 rim', 'sway', 'top side'])),
            )
    h = sum(a * grain(512, 512, p, 700 + p) for p, a in ((70, 0.012), (24, 0.006), (10, 0.002)))
    save_image(
        OUT / 'mushroom-micro-normal.jpg',
        height_normal(np.pad(h, 1, mode='wrap'), 2 / 512)[1:-1, 1:-1] * 0.5 + 0.5,
        93,
    )
    say('done')
