"""Fine relief laid on by position, so that no texture seam shows: samples of the skin on a sparse grid, polyp
rows, stamped cups, grain."""

from flesh import *


class Cloud:
    def __init__(s, P, h, **sig):
        s.h = h
        s.org = P.min(0)
        q = np.floor((P - P.min(0)) / h).astype('i8') + 4
        s.dim = q.max(0) + 8
        k = (q[:, 0] * s.dim[1] + q[:, 1]) * s.dim[2] + q[:, 2]
        s.k, inv, c = np.unique(k, return_inverse=True, return_counts=True)
        inv = inv.reshape(-1)
        s.n = len(s.k)
        s.c = c
        s.P = scatter(s.n, inv, P) / c[:, None]
        [setattr(s, a, scatter(s.n, inv, v) / (c if v.ndim == 1 else c[:, None])) for a, v in sig.items()]
        s.nb = []
        for st in (s.dim[1] * s.dim[2], s.dim[2], 1):
            for sg in (-1, 1):
                j = np.searchsorted(s.k, s.k + sg * st)
                j = np.minimum(j, s.n - 1)
                s.nb.append((j, s.k[j] == s.k + sg * st))

    def blur(s, x, it):
        w = np.ones(s.n)
        x = x.astype('f8').copy()
        for _ in range(it):
            for a in range(3):
                y = 2 * x
                v = 2 * w
                for j, ok in s.nb[2 * a : 2 * a + 2]:
                    y = y + (x[j] * ok if x.ndim == 1 else x[j] * ok[:, None])
                    v = v + w[j] * ok
                x, w = y / 4, v / 4
        return x / (w if x.ndim == 1 else w[:, None])

    def peaks(s, x, it):
        m = x.copy()
        for _ in range(it):
            for a in range(3):
                y = m.copy()
                for j, ok in s.nb[2 * a : 2 * a + 2]:
                    y = np.maximum(y, np.where(ok, m[j], -np.inf))
                m = y
        return x >= m

    def relief(s, D, it):
        """> 0 on bumps, < 0 in pits, from detail normals D alone"""
        return s.blur((D * s.P).sum(1), it) - (s.blur(D, it) * s.P).sum(1)


def into_rows(P, V, F, d, tree, gap, it=14):
    """Seriatopora: slide polyps sideways until they queue up along the branch"""
    p = V[F]
    n = face_normals(V, F)
    A2 = (n * n).sum(1)[:, None]
    G = sum(
        d[F[:, k]][:, None] * np.cross(n, p[:, (k + 2) % 3] - p[:, (k + 1) % 3]) for k in range(3)
    ) / np.maximum(A2, 1e-20)
    T = np.zeros_like(V)
    for k in range(3):
        T += scatter(len(V), F[:, k], G)
    T = unit(Lap(V, F).smooth(unit(T), 6))
    N = unit(n)
    for _ in range(it):
        h = [tree.find_nearest(q) for q in P.tolist()]
        P = np.array([x[0] for x in h])
        fi = np.array([x[2] for x in h])
        nn = N[fi]
        t = T[F[fi]].mean(1)
        t = unit(t - (t * nn).sum(1)[:, None] * nn)
        s = np.cross(nn, t)
        kd = kdtree(P)
        mv = np.zeros(len(P))
        ma = np.zeros(len(P))
        for i, q in enumerate(P.tolist()):
            j = [x[1] for x in kd.find_range(q, 2.1 * gap) if x[1] != i]
            if not j:
                continue
            v = P[j] - P[i]
            a = v @ t[i]
            b = v @ s[i]
            same = (np.abs(a) > 0.55 * gap) & (np.abs(b) < 0.5 * gap)
            side = np.abs(a) <= 0.55 * gap
            if same.any():
                mv[i] += 0.45 * np.average(b[same], weights=1 / np.abs(a[same]))
            if side.any():
                e = b[side]
                mv[i] -= 0.25 * (np.sign(e) * np.maximum(0, 0.95 * gap - np.abs(e))).sum()
            c = a[np.abs(b) < 0.4 * gap]
            if len(c):
                ma[i] -= 0.25 * (np.sign(c) * np.maximum(0, gap - np.abs(c))).sum()
        P = (
            P
            + np.clip(mv, -0.3 * gap, 0.3 * gap)[:, None] * s
            + np.clip(ma, -0.3 * gap, 0.3 * gap)[:, None] * t
        )
    return P


def stamp(Pt, Nt, tx, P, nn, rad, rng, st):
    """slope and shade of a small raised cup around every polyp, evaluated at the scan's own texels"""
    w = float(rad.max()) * 2.4
    lo = Pt.min(0) - 2 * w
    dim = np.ceil((Pt.max(0) - lo) / w).astype('i8') + 3
    cell = lambda q: (q[:, 0] * dim[1] + q[:, 1]) * dim[2] + q[:, 2]
    kt = cell(np.floor((Pt - lo) / w).astype('i8'))
    o = np.argsort(kt)
    ks = kt[o]
    qp = np.floor((P - lo) / w).astype('i8')
    n = len(Pt)
    dN = np.zeros((n, 3), 'f4')
    dD = np.zeros(n, 'f4')
    amp = rng.uniform(0.6, 1.25, len(P))
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                k = cell(qp + [a, b, c])
                s = np.searchsorted(ks, k)
                e = np.searchsorted(ks, k, 'right')
                m = e - s
                pi = np.repeat(np.arange(len(P)), m)
                if not len(pi):
                    continue
                t = o[np.repeat(s, m) + np.arange(m.sum()) - np.repeat(np.cumsum(m) - m, m)]
                v = Pt[t] - P[pi]
                h = (v * nn[pi]).sum(1)[:, None]
                v = v - h * nn[pi]
                d = np.linalg.norm(v, axis=1)
                x = d / rad[pi]
                g = (x < 2.3) & (np.abs(h[:, 0]) < 1.6 * rad[pi]) & ((Nt[t] * nn[pi]).sum(1) > 0.15)
                t, v, d, x, pi = t[g], v[g], d[g], x[g], pi[g]
                # height = lip minus cup; its slope along the radius bends the normal
                H = st['h'] * MM * amp[pi]
                r0, r1 = 1.25, 0.62
                sl = (
                    H
                    / rad[pi]
                    * (
                        -4 * x**3 / r0**4 * np.exp(-((x / r0) ** 4))
                        + st['cup'] * 2 * x / r1**2 * np.exp(-((x / r1) ** 2))
                    )
                )
                dN += scatter(n, t, v / np.maximum(d, 1e-9)[:, None] * sl[:, None]).astype('f4')
                dD += scatter(
                    n,
                    t,
                    -st['dark'] * np.exp(-((x / 0.6) ** 2)) + st['pale'] * np.exp(-(((x - 1.05) / 0.4) ** 2)),
                ).astype('f4')
                if st.get('septa'):  # fine radial blades, running out to meet the neighbours'
                    u1, u2 = frame(nn)
                    th = np.arctan2((v * u2[pi]).sum(1), (v * u1[pi]).sum(1))
                    q = st['septa']
                    e = smoothstep(0.3, 0.6, x) * np.exp(-((x / 1.75) ** 6)) * st['blade'] * MM * amp[pi]
                    ph = th * q + pi % 7
                    dir_ = np.cross(nn[pi], v / np.maximum(d, 1e-9)[:, None])
                    dN += scatter(n, t, dir_ * (-e * q * np.sin(ph) / np.maximum(d, 1e-9))[:, None]).astype(
                        'f4'
                    )
                    dD += scatter(n, t, 0.06 * np.cos(ph) * e / (st['blade'] * MM)).astype('f4')
    g = np.abs(dN).sum(1) > 1e-4
    return tx[g], dN[g], dD[g]


class Grain:
    """periodic volume of band-limited noise: value and slope at any point, for skin where the scan has
    nothing to say"""

    def __init__(s, wave, seed, n=96, per=5.0):
        s.c = wave / per
        s.n = n
        f = [
            np.fft.fftfreq(n)[:, None, None],
            np.fft.fftfreq(n)[None, :, None],
            np.fft.rfftfreq(n)[None, None],
        ]
        k = np.sqrt(sum(x * x for x in f))
        z = np.fft.rfftn(np.random.default_rng(seed).normal(size=(n, n, n))) * np.exp(
            -(((k * per - 1) / 0.45) ** 2)
        )
        z[0, 0, 0] = 0
        v = np.fft.irfftn(z, s=(n, n, n), axes=(0, 1, 2))
        v /= v.std()
        s.v = (
            np.stack([v] + [(np.roll(v, -1, a) - np.roll(v, 1, a)) / (2 * s.c) for a in range(3)], -1)
            .reshape(-1, 4)
            .astype('f4')
        )

    def at(s, P):
        """P in mm -> value, slope per mm"""
        g = P / s.c
        i = np.floor(g).astype('i8')
        f = (g - i).astype('f4')
        out = np.zeros((len(P), 4), 'f4')
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    out += (np.abs(1 - a - f[:, 0]) * np.abs(1 - b - f[:, 1]) * np.abs(1 - c - f[:, 2]))[
                        :, None
                    ] * s.v[(((i[:, 0] + a) % s.n) * s.n + (i[:, 1] + b) % s.n) * s.n + (i[:, 2] + c) % s.n]
        return out[:, 0], out[:, 1:]
