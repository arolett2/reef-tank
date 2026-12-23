"""The large cups of brain and lobed corals: cushions of flesh on them, folds and ribs round them, valleys
between them, mouths in them."""

from flesh import *


def pads(cups, w):
    """Mussa: one smooth sheet per cup, a shallow dish hung from the cup's own rim; the cushion is everything
    within R of it"""
    allp = [c['pts'] for c in cups]
    for k, c in enumerate(cups):
        P = c['pts']
        q = np.unique(np.round(P / (1.2 * MM)).astype('i8'), axis=0, return_index=True)[1]
        P = P[q]
        m = P.mean(0)
        a = c['axis']
        u = c['dir']
        v = np.cross(a, u)
        d = P - m
        x, y, z = d @ u, d @ v, d @ a
        A = max(np.abs(x).max(), 3 * MM)
        B = max(np.abs(y).max(), 3 * MM)
        e = np.sqrt((x / A) ** 2 + (y / B) ** 2)
        near = np.sort(
            [
                np.linalg.norm(Q[::3, None] - P[None, ::3], axis=2).min() / MM
                for j, Q in enumerate(allp)
                if j != k
            ]
        )[:4]
        R = float(np.clip(np.mean(near) * 0.5 + w['over'], *w['r']))
        c['R'] = R * MM
        ring = e > np.quantile(e, 0.6)
        M = np.stack([np.ones(len(x)), x / A, y / B, x * y / (A * B), (x / A) ** 2 - (y / B) ** 2], 1)
        reg = np.diag([1e-6, 0.05, 0.05, 0.3, 0.3]) * ring.sum()
        co = np.linalg.solve(M[ring].T @ M[ring] + reg, M[ring].T @ z[ring])
        zr = M @ co
        c['pad'] = (
            P + a * (zr - z - w['dish'] * MM * (1 - np.clip(e, 0, 1) ** 2) + (w['lift'] - R) * MM)[:, None]
        )
        c['mid'] = m
        c['span'] = (A, B)


def swell(S, cups, w):
    """grow every cushion until it meets its neighbours; where two meet, a tight rounded crease stays between
    them"""
    G = S.grid()
    d1 = np.full(S.a.shape, 30, 'f4')
    d2 = d1.copy()
    for c in cups:
        P = (c['pad'] / MM).astype('f4')
        R = c['R'] / MM
        b = R + w['fillet'] + 2
        i0 = np.maximum(np.floor((P.min(0) - b) / S.vx).astype(int) - S.lo, 0)
        i1 = np.minimum(np.ceil((P.max(0) + b) / S.vx).astype(int) - S.lo + 1, S.a.shape)
        sl = tuple(slice(p, q) for p, q in zip(i0, i1))
        g = [G[k][tuple(sl[k] if j == k else slice(None) for j in range(3))] for k in range(3)]
        m = np.full([q - p for p, q in zip(i0, i1)], 1e9, 'f4')
        for q in P:
            np.minimum(m, (g[0] - q[0]) ** 2 + (g[1] - q[1]) ** 2 + (g[2] - q[2]) ** 2, out=m)
        m = np.sqrt(m) - R
        a1 = d1[sl]
        a2 = d2[sl]
        n = m < a1
        d2[sl] = np.where(n, a1, np.minimum(a2, m))
        d1[sl] = np.where(n, m, a1)
    k = w['fillet']
    b = (d1 - d2) / 2 + w['gap'] / 2
    h = np.maximum(k - np.abs(d1 - b), 0) / k
    flesh = np.maximum(d1, b) + h * h * k / 4
    S.union(flesh, w['join'])


def around(c, P):
    """place of points round a cup: phase 0-1 along its outline, distance out (1 = rim), direction round,
    millimetres of outline per phase"""
    a = c['axis']
    u = c['dir']
    v = np.cross(a, u)
    A, B = c['span']
    d = P - c['mid']
    x, y = d @ u, d @ v
    L = max(A - B, 0)
    q = np.clip(x, -L, L)
    X = x - q
    rho = np.maximum(np.hypot(X, y), 1e-6)
    th = np.arctan2(y, X)
    T = np.pi * B
    per = 2 * T + 4 * L
    end = np.abs(x) >= L
    s = np.where(
        x >= L,
        B * th,
        np.where(
            x <= -L,
            np.where(y >= 0, B * th + 2 * L, B * th - 2 * L),
            np.where(y >= 0, B * np.pi / 2 + L - q, -(B * np.pi / 2 + L - q)),
        ),
    )
    t = np.where(end, -np.sin(th), -np.sign(y))[:, None] * u + np.where(end, np.cos(th), 0)[:, None] * v
    return s / per, rho / B, t * np.where(end, B / rho, 1)[:, None], per / MM


def folds(c, P, wave, seed):
    """radial folds: height -1..1 and its slope per mm"""
    s, e, t, per = around(c, P)
    n = max(5, round(per / wave))
    w = 0.9 * np.sin(2 * np.pi * (e * 0.45 + seed * 0.37) + 2 * np.pi * 3 * s)
    ph = 2 * np.pi * n * s + w + seed
    env = smoothstep(0.3, 0.75, e) * (1 - smoothstep(1.7, 2.6, e))
    return env * np.cos(ph), (-env * np.sin(ph) * 2 * np.pi * n / per)[:, None] * t, e


def costae(c, P, wave, seed):
    """ribs that run on from the folds down the outer wall, with small teeth along them: height -1..1 and
    slope per mm"""
    s, e, t, per = around(c, P)
    n = max(8, round(per / wave))
    q = n * s
    ph = 2 * np.pi * q
    k = np.floor(q + 0.5)
    a = c['axis']
    z = (P - c['mid']) @ a / MM
    tz = 2 * np.pi * z / 1.7 + k * 2.4 + seed
    env = smoothstep(0.35, 0.7, e)
    h = np.cos(ph)
    return env * h * (1 + 0.35 * np.cos(tz)), (
        -env * np.sin(ph) * (1 + 0.35 * np.cos(tz)) * 2 * np.pi * n / per
    )[:, None] * t - (env * np.maximum(h, 0) * 0.35 * np.sin(tz) * 2 * np.pi / 1.7)[:, None] * a


def to_wall(P, C, k=4):
    """nearest centre, distance to it, and distance (mm) to the wall half-way to the next one"""
    kd = kdtree(C)
    own = np.empty(len(P), int)
    d1 = np.empty(len(P))
    b = np.empty(len(P))
    for i, p in enumerate(P.tolist()):
        h = kd.find_n(p, k)
        c0, j0, r0 = h[0]
        own[i] = j0
        d1[i] = r0 / MM
        b[i] = min((r * r - r0 * r0) / (2 * max((c - c0).length, 1e-6)) for c, _, r in h[1:]) / MM
    return own, d1, b


def cut_valleys(V, F, cups, live, q, rep):
    """Goniastrea: where the skeleton was chipped or worn flat, cut the missing cups into the flesh, spaced
    and walled like the sound ones"""
    lp = Lap(V, F)
    N = unit(lp.radius(vertex_normals(V, F), 1.5 * MM))
    rn = ((V - lp.radius(V, q['reach'] * MM)) * N).sum(1) / MM
    rel = np.sqrt(np.maximum(lp.radius(rn * rn, q['reach'] * MM), 0))
    rep['relief_mm'] = np.percentile(rel[live > 0.9], [5, 25, 50, 75, 95]).round(3).tolist()
    w = (1 - smoothstep(*q['flat'], rel)) * smoothstep(0.6, 0.95, live)
    V = V + N * (q['deepen'] * np.minimum(rn, 0) * live * (1 - w) * MM)[:, None]
    C0 = np.array([p for c in cups for p in c['centres']])
    kd = kdtree(C0)
    i = np.where(w > 0.5)[0]
    i = i[[kd.find(V[k].tolist())[2] > q['gap'] * MM for k in i]]
    rng = np.random.default_rng(21)
    i = i[thin_out(V[i], rng.random(len(i)), q['gap'] * MM)]
    C1 = V[i]
    cand = np.where(w > 0.3)[0]
    cand = cand[:: max(1, len(cand) // 60000)]
    kv = kdtree(V[cand])
    for _ in range(5):  # let the new centres spread evenly between the old ones
        own, *_ = to_wall(V[cand], np.concatenate([C0, C1]))
        n = np.bincount(own, minlength=len(C0) + len(C1))
        m = scatter(len(n), own, V[cand]) / np.maximum(n, 1)[:, None]
        ok = n[len(C0) :] > 0
        C1 = np.where(ok[:, None], m[len(C0) :], C1)
        C1 = np.array([kv.find(p)[0] for p in C1.tolist()])
    C = np.concatenate([C0, C1])
    X = (V / MM).T
    own, d1, b = to_wall(V + np.stack([waves(X, 3.1, 70 + k) for k in range(3)], 1) * 0.16 * MM, C)
    h = -q['h'] * smoothstep(0.12, q['slope'], b) + q['crest'] * (1 - smoothstep(0, 0.55, b))
    V = V + N * (h * w * MM)[:, None]
    V = lp.smooth(V, 1, 0.3)
    N = vertex_normals(V, F)
    kd = kdtree(V)
    for p in C1:
        k = kd.find(p.tolist())[1]
        a = unit(N[k] * 0.4 + unit(lp_near(kd, N, V[k], 1.5 * MM)))
        f = frame(a[None])[0][0]
        vs = np.array([x[1] for x in kd.find_range(V[k].tolist(), 1.2 * MM)])
        cups.append(
            dict(verts=vs, centres=[V[k]], axis=a, semi=(q['semi'] * MM, q['semi'] * MM), dir=f, rim=2.5)
        )
    rep['cut_cups'] = len(C1)
    log('cut', len(C1), 'new cups; relief mm', rep['relief_mm'], 'worn share', round(float(w.mean()), 3))
    return V


def mouth_discs(V, F, cups, m, rep):
    """Mussa: raise the cup floor into a soft disc and set a small slit mouth with a lip on it"""
    kd = kdtree(V)
    N = vertex_normals(V, F)
    D = np.zeros_like(V)
    W = np.zeros(len(V))
    mouth = np.zeros(len(V))
    for c in cups:
        a = c['axis']
        u = c['dir']
        v = np.cross(a, u)
        A, B = c['semi']
        r0 = max(A, B)
        for p in c['centres']:
            i = np.array([x[1] for x in kd.find_range(p.tolist(), r0 * 1.3)])
            d = V[i] - p
            x, y, z = d @ u, d @ v, d @ a
            e = np.sqrt((x / A) ** 2 + (y / B) ** 2)
            up = (N[i] @ a > 0.15) & (z < c['rim'] * MM)
            ring = up & (e > 0.3) & (e < m['disc'] + 0.1)
            if ring.sum() < 8:
                continue
            zf = np.percentile(z[ring], 55)
            t = zf + m['dome'] * MM * np.clip(1 - (e / m['disc']) ** 2, 0, 1)
            w = (1 - smoothstep(m['disc'] * 0.55, m['disc'] * 1.15, e)) * up
            s = np.sqrt((x / (m['mouth'][0] * MM)) ** 2 + (y / (m['mouth'][1] * MM)) ** 2)
            t = t + MM * (
                m['lip'] * np.exp(-(((s - 1.25) / 0.5) ** 2)) - m['slit'] * np.exp(-((s / 0.62) ** 2))
            )
            b = w > W[i]
            i, w, t, z, s = i[b], w[b], t[b], z[b], s[b]
            W[i] = w
            D[i] = a * ((t - z) * w)[:, None]
            mouth[i] = np.exp(-((s / 0.8) ** 2)) * w
    l = Lap1(len(V), F)
    D = l.smooth(D, 1, 0.4)
    return V + D, mouth
