"""The living skin of coral_prep.py: the raw coral wrapped in tissue through a distance field, and what each
point of that skin is: thin or thick, open or shaded, seen or hidden, living or dead, near a branch tip or
not."""

from cups import pads, swell
from flesh import *


def thickness(V, N, tree, cone=40, rays=14, cap=10 * MM):
    t, b = frame(N)
    out = np.empty(len(V))
    r = np.tan(np.radians(cone)) * np.sqrt((np.arange(rays) + 0.5) / rays)
    a = np.arange(rays) * 2.39996
    d0 = np.stack([r * np.cos(a), r * np.sin(a), np.ones(rays)], 1)
    d0 = unit(d0)
    for i in range(len(V)):
        D = d0[:, :1] * t[i] + d0[:, 1:2] * b[i] - d0[:, 2:] * N[i]
        o = mathutils.Vector(V[i] - N[i] * 0.03 * MM)
        s = 0.0
        for k in range(rays):
            h = tree.ray_cast(o, D[k].tolist(), cap)
            s += (h[3] if h[0] is not None else cap) * d0[k, 2]
        out[i] = s / rays
    return out


def occlusion(V, N, tree, reach, rays=40):
    t, b = frame(N)
    out = np.empty(len(V))
    q = (np.arange(rays) + 0.5) / rays
    r = np.sqrt(q)
    a = np.arange(rays) * 2.39996
    d0 = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - q)], 1)
    for i in range(len(V)):
        D = d0[:, :1] * t[i] + d0[:, 1:2] * b[i] + d0[:, 2:] * N[i]
        o = mathutils.Vector(V[i] + N[i] * 0.08 * MM)
        s = 0.0
        for k in range(rays):
            h = tree.ray_cast(o, D[k].tolist(), reach)
            s += 1.0 if h[0] is None else (h[3] / reach) ** 0.7 * 0.6
        out[i] = s / rays
    return out


def branch_tips(V, F, lap, N, reach, base_h):
    E = lap.e
    src = np.where(V[:, 1] < base_h)[0]
    d = geodesic(len(V), E, lap.L, src)
    lost = ~np.isfinite(d)
    if lost.any():  # grafted pieces: start from their end nearest the stem
        lab = components(len(V), F)
        R = np.hypot(V[:, 0], V[:, 2])
        s2 = [np.where((lab == c) & (R < R[lab == c].min() + 4 * MM))[0] for c in np.unique(lab[lost])]
        d2 = geodesic(len(V), E, lap.L, np.concatenate(s2))
        d[lost] = d2[lost] + 20 * MM
    d[~np.isfinite(d)] = 0
    d = lap.smooth(d, 2)
    m = d.copy()
    it = max(2, int(reach / lap.mean))
    m = lap.spread_max(m, it)
    conv = ((V - lap.radius(V, reach * 0.5)) * N).sum(1)
    return np.where((d >= m - 1e-9) & (conv > 0.02 * reach) & (d > 4 * reach))[0], d


def clothe(cfg, Vm, Fm, cups=None, root=None):
    """raw surface -> smooth living surface through a distance field"""
    q = cfg['sdf']
    vx = q['voxel']
    V, F = Vm, Fm
    flag = np.zeros(len(F), bool)
    U = np.zeros((len(F), 3, 2))
    for longer in cfg.get('split', [1.2, 0.8]):
        V, F, U, flag = split_edges(V, F, U, flag, longer * MM, vertex_normals(V, F))
    if q.get('close') or q.get('open'):
        V, F = close_open(V, F, vx, q.get('close', 0), q.get('open', 0))
    ft = cfg.get('foot')
    pad = (
        [np.array(ft['c']) - np.array(ft['r']) * 1.3, np.array(ft['c']) + np.array(ft['r']) * 1.3]
        if ft
        else None
    )
    if root:
        m = root.settings.get('w', 0) * 1.5 + 4
        lo, hi = V.min(0) / MM - [m, 14, m], V.max(0) / MM + [m, 3, m]
        pad = [np.minimum(lo, pad[0]), np.maximum(hi, pad[1])] if ft else [lo, hi]
    S = Field(V, F, vx, q.get('half'), pad)
    G = S.grid()
    rock = lambda: (
        np.maximum(ellipsoid(G, ft['c'], ft['r']), ft['bottom'] - G[1])
        + ft['rough'] * waves(G, ft.get('wave', 12), 5, 24)
        + 0.3 * ft['rough'] * waves(G, 4, 6, 24)
    )
    for b in q.get('mend', []):  # [x, y, z, reach, close]: a pinhole in a thin plate, closed only there
        C = Field(
            *close_open(V, F, vx, b[4], 0),
            vx,
            q.get('half'),
            [S.lo * vx, (S.lo + np.array(S.a.shape) - 1) * vx],
        )
        o = S.lo - C.lo
        ca = C.a[tuple(slice(i, i + n) for i, n in zip(o, S.a.shape))]
        m = (
            1
            - smoothstep(
                b[3] * 0.6, b[3], np.sqrt((G[0] - b[0]) ** 2 + (G[1] - b[1]) ** 2 + (G[2] - b[2]) ** 2)
            )
        ).astype('f4')
        S.a = S.a * (1 - m) + np.minimum(S.a, ca) * m
        del C, ca, m
    for c in cfg.get('carve', []):
        S.carve(ellipsoid(G, c['c'], c['r']) + c.get('rough', 0.5) * waves(G, 7, 3, 24), c.get('k', 3))
    if ft and root:  # scraps of leaf that would only just break through the foot go before it is put in
        if 'clear' in ft:
            S.carve(
                np.maximum(ellipsoid(G, ft['c'], np.array(ft['r']) + ft['clear'][0]), G[1] - ft['clear'][1]),
                1.5,
            )
            V, F = S.mesh()
            lab = components(len(V), F)[F[:, 0]]
            u, n = np.unique(lab, return_counts=True)
            V, F = compact(V, F[lab == u[n.argmax()]])
            S = Field(V, F, vx, q.get('half'), [S.lo * vx, (S.lo + np.array(S.a.shape) - 1) * vx])
            G = S.grid()
    elif ft:
        S.union(rock(), ft['k'])
    if q.get('inset'):
        S.a += np.float32(q['inset'])
    if cups is not None:
        S.smooth(q['round'])
        S.a += np.float32(cfg['swell'].get('under', 0))
        pads(cups, cfg['swell'])
        swell(S, cups, cfg['swell'])
        S.smooth(cfg['swell']['round'])
    else:
        S.smooth(q['round'])
    if root:
        root.join(S, G, V, F, rock() if ft else None)
    V, F = biggest(*S.mesh())
    log('rebuilt surface', len(F), 'triangles, grid', S.a.shape)
    work = cfg.get('work', 1000000)
    if len(F) > work:
        V, F = collapse(V, F, work)
        V, F = biggest(V, F)
    log('working surface', len(F))
    return V, F


def seen(V, F):
    """how open each vertex is to a viewer in front of the glass, slightly above or below, 0-1"""
    Vq, Fq = collapse(V, F, 60000) if len(F) > 60000 else (V, F)
    T = bvh(Vq, Fq)
    N = vertex_normals(Vq, Fq)
    D = [
        unit(np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)]))
        for a in np.radians([-70, -35, 0, 35, 70])
        for e in np.radians([-5, 20, 50])
    ]
    s = np.zeros(len(Vq))
    o = (Vq + N * 0.15 * MM).tolist()
    for d in D:
        f = N @ d
        g = np.where(f > -0.15)[0]
        dl = d.tolist()
        hit = np.array([T.ray_cast(o[i], dl)[0] is None for i in g.tolist()])
        s[g] += hit * (0.4 + 0.6 * np.clip(f[g], 0, 1))
    s = Lap(Vq, Fq).smooth(np.clip(s / 4, 0, 1), 3)
    k = kdtree(Vq)
    return s[[k.find(p)[1] for p in V.tolist()]]


def dead_field(cfg, V, F, sat):
    """1 = rock or bare skeleton, 0 = living tissue, feathered. Rules come from the config: height, balls,
    colour, thickness, distance from a cup"""
    d = cfg.get('dead', {})
    out = np.zeros(len(V))
    lp = Lap(V, F)
    X = V / MM
    X = X + np.stack([waves(X.T, 9, 20 + i, 20) for i in range(3)], 1) * d.get('ragged', 1.2)
    for b in d.get('balls', []):
        r = np.linalg.norm((X - b[:3]) / np.array(b[3:6] if len(b) > 4 else [b[3]] * 3), axis=1) * min(b[3:])
        out = np.maximum(
            out, 1 - smoothstep(min(b[3:]) - d.get('soft', 1.5), min(b[3:]) + d.get('soft', 1.5), r)
        )
    if (
        'core' in d
    ):  # inside those places only what stays after opening by `core` mm is rock; twigs and leaves live on
        T = bvh(*close_open(V, F, 0.8, 0, d['core']))
        near = (
            np.array(
                [(lambda h: h[3] if h[0] is not None else 1)(T.find_nearest(p, 9 * MM)) for p in V.tolist()]
            )
            / MM
        )
        out = out * (1 - smoothstep(0.8, 2.2, lp.radius(near, MM)))
    for b in d.get('sure', []):
        out = np.maximum(
            out, 1 - smoothstep(0.93, 1.07, np.linalg.norm((X - b[:3]) / b[3:], axis=1))
        )  # rock whatever its thickness
    if 'below' in d:
        h = d.get('soft', 1.5)
        out = np.maximum(out, 1 - smoothstep(d['below'] - h, d['below'] + h, X[:, 1]))
    if 'sat' in d:
        w = lp.radius(sat, d['sat'][1] * MM)
        out = np.maximum(out, 1 - smoothstep(d['sat'][0] - 0.03, d['sat'][0] + 0.03, w))
    return np.clip(lp.radius(out, 1.2 * MM), 0, 1)


def taper_tips(V, F, t, rep):
    """Seriatopora: draw each branch end out to a needle, shrinking it towards its own centre line"""
    lp = Lap(V, F)
    N = vertex_normals(V, F)
    tips, along = branch_tips(V, F, lp, N, t['gap'] * MM, 4 * MM)
    L = t['len'] * MM
    E, Ln = lp.e, lp.L
    own = np.full(len(V), -1)
    d = np.full(len(V), np.inf)
    adj = [[] for _ in range(len(V))]
    for (a, b), l in zip(E.tolist(), Ln.tolist()):
        adj[a].append((b, l))
        adj[b].append((a, l))
    hp = [(0.0, int(i), k) for k, i in enumerate(tips)]
    heapq.heapify(hp)
    while hp:
        x, i, k = heapq.heappop(hp)
        if own[i] >= 0:
            continue
        own[i] = k
        d[i] = x
        for j, l in adj[i]:
            if own[j] < 0 and x + l < L * 1.15:
                heapq.heappush(hp, (x + l, j, k))
    out = V.copy()
    done = 0
    o = np.argsort(own, kind='stable')
    s0 = np.searchsorted(own[o], np.arange(len(tips)))
    s1 = np.searchsorted(own[o], np.arange(len(tips)), 'right')
    mark = np.full(len(V), np.inf)
    for k in range(len(tips)):
        allv = o[s0[k] : s1[k]]
        for Lk in (L, 0.7 * L, 0.5 * L, 0.35 * L):
            i = allv[d[allv] < Lk * 1.15]
            nb = max(6, int(14 * Lk / L))
            P = V[i]
            q = np.minimum((d[i] / (Lk * 1.15) * nb).astype(int), nb - 1)
            c = np.bincount(q, minlength=nb)
            if len(i) < 30 or (c[1:] < 3).any():
                continue
            C = scatter(nb, q, P) / c[:, None]
            C[0] = P[d[i].argmin()] * 0.4 + C[0] * 0.6
            C[1:-1] = 0.5 * C[1:-1] + 0.25 * (C[:-2] + C[2:])
            r = np.sqrt(np.bincount(q, ((P - C[q]) ** 2).sum(1), nb) / c)
            m = nb // 2
            if r[-2:].mean() > t['max_r'] * MM or r[m - 1 :].max() > 1.6 * r[m - 1 :].min():
                continue  # a fork or a broken knuckle within reach: try a shorter taper
            x = np.clip(d[i] / (Lk * 1.15) * nb - 0.5, 0, nb - 1.001)
            a = x.astype(int)
            fr = (x - a)[:, None]
            c0 = C[a] * (1 - fr) + C[a + 1] * fr
            ax = unit(C[0] - C[m - 1])
            u = d[i] / Lk
            full = r[m:].mean()
            want = t['end'] * MM + (full - t['end'] * MM) * np.clip(u, 0, 1) ** t.get('pow', 0.8)
            now = np.maximum(r[a] * (1 - fr[:, 0]) + r[a + 1] * fr[:, 0], 1e-9)
            sc = np.minimum(want / np.maximum(now, 0.5 * full), 1)
            sc = sc + (1 - sc) * smoothstep(0.85, 1.1, u)
            out[i] = (
                c0
                + (P - c0) * sc[:, None]
                + ax * (t.get('draw', 1.5) * MM * (Lk / L) ** 0.5 * np.clip(1 - u, 0, 1) ** 1.5)[:, None]
            )
            mark[i] = d[i]
            done += 1
            break
    rep['tapered_tips'] = done
    log('tapered', done, 'of', len(tips), 'ends')
    l = Lap1(len(V), F)
    w = np.where(np.isfinite(mark), 1.0, 0.0)
    w = l.smooth(w, 2)[:, None]
    for _ in range(3):
        out = out + 0.4 * w * (l.avg(out) - out)
    return out
