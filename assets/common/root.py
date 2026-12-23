"""Feet that fit: how a coral grows on to the rock or sand it stands on (config keys `root` and `droop` of
coral_prep.py). Gives the distance to the real rock under a coral, a thin lip that creeps over it, a flared
dead base, and rock colour and relief for that base, taken from the rock itself. Needs
assets/<name>/ground.npz (ground.py) and, for a dead base, assets/rock/cache/tiles.npz
(assets/rock/tiles.py). Lengths in mm in the coral's own frame."""

from flesh import *
from ground import base_map

TILES = ROOT / 'assets/rock/cache/tiles.npz'


def lattice(lo, hi, st):
    return [np.arange(a, b + st, st, 'f4') for a, b in zip(lo, hi)]


def tril(A, lo, st, P):
    """value of a coarse grid at points"""
    g = np.clip((P - lo) / st, 0, np.array(A.shape) - 1.001)
    i = g.astype('i8')
    f = (g - i).astype('f4')
    o = np.zeros(len(P), 'f4')
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                o += (
                    np.abs(1 - a - f[:, 0])
                    * np.abs(1 - b - f[:, 1])
                    * np.abs(1 - c - f[:, 2])
                    * A[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c]
                )
    return o


def upsample(A, lo, st, axes):
    for k, x in enumerate(axes):
        g = np.clip((x - lo[k]) / st, 0, A.shape[k] - 1.001)
        i = g.astype(int)
        f = (g - i).astype('f4').reshape([-1 if q == k else 1 for q in range(3)])
        A = np.take(A, i, k) * (1 - f) + np.take(A, i + 1, k) * f
    return A


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k / 4


class Ground:
    def __init__(s, name):
        D = np.load(ROOT / f'assets/{name}/ground.npz')
        s.V, s.F, s.U, s.K, s.N, s.scale = (
            D['V'].astype('f8'),
            D['F'].astype('i8'),
            D['U'],
            D['K'],
            D['N'].astype('f8'),
            float(D['scale']),
        )
        s.T = bvh(s.V, s.F)
        s.maps = {}

    def near(s, P):
        """signed distance (+ in open water), nearest point, its triangle"""
        h = [s.T.find_nearest(p) for p in P.tolist()]
        q = np.array([x[0] for x in h])
        f = np.array([x[2] for x in h])
        t = s.V[s.F[f]]
        w = bary(t, q)
        n = np.einsum('ij,ijk->ik', w, s.N[s.F[f]])
        d = P - q
        r = np.linalg.norm(d, axis=1)
        return np.where((d * n).sum(1) >= 0, r, -r), q, f, w

    def grid(s, lo, hi, st=1.0):
        ax = lattice(lo, hi, st)
        P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3).astype('f8')
        return s.near(P)[0].reshape([len(a) for a in ax]).astype('f4'), np.array([a[0] for a in ax])

    def height(s, x, z, top=70.0):
        return np.array(
            [
                (lambda h: h[0][1] if h[0] is not None else np.nan)(s.T.ray_cast((a, top, b), (0, -1, 0)))
                for a, b in zip(np.ravel(x).tolist(), np.ravel(z).tolist())
            ]
        ).reshape(np.shape(x))

    def colour(s, P):
        """the rock's own colour (linear) at the nearest point of its surface, and how far that is"""
        d, q, f, w = s.near(P)
        uv = np.einsum('ij,ijk->ik', w, s.U[s.F[f]])
        out = np.zeros((len(P), 3), 'f4')
        for k in np.unique(s.K[f]):
            if k == 0:
                out[s.K[f] == 0] = (0.6, 0.55, 0.47)
                continue
            if k not in s.maps:
                s.maps[k] = base_map(ROOT / f'public/assets/rock/rock-{k}.glb')
            m = s.K[f] == k
            u = uv[m]
            out[m] = sample(s.maps[k], np.stack([u[:, 0], 1 - u[:, 1]], 1)) ** 2.2
        return out, d


def bary(t, p):
    a = t[:, 1] - t[:, 0]
    b = t[:, 2] - t[:, 0]
    c = p - t[:, 0]
    aa, ab, bb, ca, cb = [(x * y).sum(1) for x, y in ((a, a), (a, b), (b, b), (c, a), (c, b))]
    d = np.maximum(aa * bb - ab * ab, 1e-18)
    u = (bb * ca - ab * cb) / d
    v = (aa * cb - ab * ca) / d
    w = np.clip(np.stack([1 - u - v, u, v], 1), 0, 1)
    return w / w.sum(1)[:, None]


def creep(ground_field, axes, touch, r):
    """a sheet over the rock, thickest where the coral touches it, that ends in a rounded, uneven edge about
    r['w'] mm further out
    -> field on the same 1 mm grid as ground_field"""
    g, o = ground_field
    g = gauss(g, r.get('even', 1.2))
    X = [a.reshape([-1 if i == k else 1 for i in range(3)]) for k, a in enumerate(axes)]
    touch = touch[np.unique(np.round(touch).astype('i8'), axis=0, return_index=True)[1]]
    kd = kdtree(touch)
    c = np.full(g.shape, 99, 'f4')
    I = np.argwhere(np.abs(g) < r.get('h', 0) + r['t'] + 8)
    P = I + o
    c[tuple(I.T)] = [kd.find(p)[2] for p in P.tolist()]
    w = r['w'] * np.maximum(1 + 0.34 * waves(X, 17, 61, 24) + 0.07 * waves(X, 6, 62, 24), 0.35)
    u = c / w
    T = r['t'] * np.sqrt(np.maximum(1 - u**3, 0)) + r.get('h', 0) * np.exp(-((c / (0.45 * r['w'])) ** 2)) * (
        u < 1
    )
    T = np.where(u < 1, T, np.maximum(-(u - 1) * w * 1.2, -30))
    T += (
        r.get('rough', 0)
        * (waves(X, 7, 63, 24) * 0.6 + waves(X, 3.2, 64, 24) * 0.35)
        * np.clip(1.2 - 1.2 * u, 0, 1)
    )
    return np.maximum(g - T, -(g + r.get('deep', 5))).astype('f4')


# ---------------------------------------------------------------- rock skin
class Tiles:
    """the seamless relief and colour windows of assets/rock, laid on from three sides so that nothing
    stretches"""

    def __init__(s, names=('porous', 'pits'), soft=1.5):
        Z = np.load(TILES)
        s.t = []
        for n in names:
            H, C, mm = Z[n + '_H'], Z[n + '_C'].mean(2), float(Z[n + '_mm'])
            h2 = lambda a: a.reshape(768, 2, 768, 2).mean((1, 3))
            H, C = h2(H), h2(C)
            px = mm / 768
            k2 = np.fft.fftfreq(768)[:, None] ** 2 + np.fft.rfftfreq(768)[None] ** 2
            L = np.fft.irfft2(np.fft.rfft2(H) * np.exp(-2 * (np.pi * soft / px) ** 2 * k2), s=H.shape)
            R = H - L
            s.t.append(
                (
                    mm,
                    np.stack(
                        [
                            L,
                            R,
                            (np.roll(R, -1, 1) - np.roll(R, 1, 1)) / (2 * px),
                            (np.roll(R, -1, 0) - np.roll(R, 1, 0)) / (2 * px),
                            C,
                        ],
                        -1,
                    ).astype('f4'),
                )
            )

    def at(s, Pw, N):
        """world mm -> large relief (mm), slope of the fine relief as a vector, tone about 1"""
        w = np.abs(N) ** 4
        w = (w / w.sum(1)[:, None]).astype('f4')
        mix = smoothstep(-0.35, 0.35, waves(Pw.T.astype('f4'), 17, 71, 16))[:, None]
        big = 0
        sl = np.zeros((len(Pw), 3), 'f4')
        tone = 0
        pore = 0
        for (mm, A), m in zip(s.t, (mix, 1 - mix)):
            for k in range(3):
                i, j = [q for q in range(3) if q != k]
                u = (Pw[:, i] / mm + 0.37 * k) % 1 * 768
                v = (Pw[:, j] / mm + 0.61 * k) % 1 * 768
                a, b = u.astype(int) % 768, v.astype(int) % 768
                f, g = (u - np.floor(u))[:, None], (v - np.floor(v))[:, None]
                a1, b1 = (a + 1) % 768, (b + 1) % 768
                q = (
                    (1 - g) * ((1 - f) * A[b, a] + f * A[b, a1]) + g * ((1 - f) * A[b1, a] + f * A[b1, a1])
                ) * (m * w[:, k : k + 1])
                big = big + q[:, 0]
                sl[:, i] += q[:, 2]
                sl[:, j] += q[:, 3]
                tone = tone + q[:, 4]
                pore = pore + q[:, 1]
        return big, sl, 1 + 2.0 * (tone - 1) - 1.1 * smoothstep(-0.12, -0.7, pore)


# linear brightness the coral shader gives the lightest pale stone and the lightest coralline crust
# (crustColour in src/coral/stony.ts)
STONE, CORA = 0.50, 0.20


def crust(gr, tl, P, N):
    """detail value - 0.5 and slope for dead rock. -0.44 to -0.09 is pale stone from dark to light, 0.11 to
    0.44 coralline purple from light to dark, so the two meet at their light ends, as real crust has a pale
    margin"""
    c, d = gr.colour(P)
    X = (P * gr.scale).T.astype('f4')
    lum = c.mean(1) * 1.35
    pur = smoothstep(-0.10, 0.25, (c[:, 2] - c[:, 1]) / np.maximum(c.mean(1), 0.01))
    _, sl, tone = tl.at(P * gr.scale, N)
    w1, w2, w3 = waves(X, 1.3, 75, 24), waves(X, 3.2, 74, 24), waves(X, 9, 72, 24)
    # next to the rock its own colour, further off the same kind of rock from the tiles, with a ragged change-over
    far = smoothstep(1.5, 8.0, np.abs(d) + 1.6 * w2 + 0.8 * w1)
    t = np.clip(1 + 2.0 * (tone - 1), 0.12, 2.2)
    pits = smoothstep(0.95, 1.7, w2 * 0.7 + w1 * 0.75)
    l2 = 0.27 * t * (1 + 0.26 * w3) * (1 + 0.16 * w1) * (1 - 0.78 * pits)
    p2 = smoothstep(0.2, 1.7, waves(X, 15, 73, 24) + 0.22 * w2 + 0.08 * w1)
    l2 = l2 * (1 - 0.62 * p2)
    lum = lum * np.clip(0.45 + 0.55 * tone, 0.2, 1.6) * (1 - far) + l2 * far
    pur = pur * (1 - far) + p2 * far
    a = np.clip(lum / STONE / 2.45 - 0.47, -0.44, -0.09)
    b = np.clip(0.47 - lum / CORA / 2.6, 0.11, 0.44)
    return (a * (1 - pur) + b * pur).astype('f4'), sl.astype('f4')


# ---------------------------------------------------------------- joining a colony to the ground
class Root:
    """what one colony stands on, and which part of its finished body is the foot"""

    def __init__(s, name, settings):
        s.settings = settings
        s.ground = Ground(name)
        s.on_sand = settings['kind'] == 'sand'
        s.dead = bool(settings.get('dead'))
        s.tiles = Tiles() if s.dead else None

    def join(s, S, G, V, F, foot):
        """grows the body S (a Field, G its points) on to the ground. V, F is the raw colony, foot the field
        of a modelled dead foot or None.
        Keeps the field from before, to tell later what is colony and what is foot."""
        r = s.settings
        lo = S.lo * S.vx
        hi = lo + (np.array(S.a.shape) - 1) * S.vx
        top = min(hi[1], r.get('top', 45))
        s.ground_field = s.ground.grid(lo, np.array([hi[0], top, hi[2]]))
        s.colony_field = (S.a.copy(), lo, S.vx)
        if s.on_sand:
            s.hang_down(S, G)
        else:
            s.creep_over(S, G, V, F, foot, top)

    def hang_down(s, S, G):
        """flesh hangs down behind the outer lobes, all the way into the sand"""
        r = s.settings
        below = np.minimum.accumulate(S.a[:, ::-1], 1)[:, ::-1]
        curtain = gauss(below, r['blur'] / S.vx) + np.float32(r['inset']) + 0.7 * waves(G, 16, 65, 20)
        g = upsample(*s.ground_field, 1.0, [x.ravel() for x in G])
        S.union(np.maximum(curtain, -(g + 6)), r['k'])
        for b in r.get('fill', []):
            S.union(ellipsoid(G, b['c'], b['r']), b['k'])

    def creep_over(s, S, G, V, F, foot, top):
        """a lip creeps over the rock from wherever the colony, or its dead base, touches it"""
        r = s.settings
        lo = S.lo * S.vx
        hi = lo + (np.array(S.a.shape) - 1) * S.vx
        coarse = lattice(lo, [hi[0], top, hi[2]], 1.0)
        fine = [x.ravel() for x in G]
        body = foot
        if foot is None and 'slab' in r:
            body = upsample(old_base(V, F, coarse, r['slab']), lo, 1.0, fine)
            body = np.maximum(body, ellipsoid(G, r['slab']['c'], r['slab']['r']))
            body = gauss(body, 0.8 / S.vx)
            colony, *place = s.colony_field
            s.colony_field = (np.maximum(colony, -body), *place)
        if body is None:
            P = S.mesh()[0][::7] / MM
        else:
            P = np.argwhere(np.abs(body[::3, ::3, ::3]) < 1.5 * S.vx) * 3 * S.vx + lo
        touch = P[np.abs(tril(*s.ground_field, 1.0, P)) < r.get('touch', 1.2)]
        assert len(touch) > 50, 'the colony does not touch the rock'
        log('lip from', len(touch), 'points of contact')
        lip = upsample(creep(s.ground_field, coarse, touch, r), s.ground_field[1], 1.0, fine)
        lip = np.where(G[1] > top - 1, 20, lip)
        if body is not None:
            lip = smin(body, lip, r['flare'])
        S.union(lip, r['k'])
        near = 1 - smoothstep(1.5, 6, lip)
        S.a = np.where(near > 0, gauss(S.a, r.get('round', 0.35) / S.vx), S.a) * near + S.a * (1 - near)

    def above_ground(s, V):
        """mm from points V (metres) to the ground, negative inside it"""
        return tril(*s.ground_field, 1.0, V / MM)

    def outside_colony(s, V):
        """mm from points V (metres) to the colony as it was before the foot, negative inside it"""
        return tril(*s.colony_field, V / MM)

    def dead_share(s, V, F, dead):
        """0-1 per vertex: how much of the skin is dead, given what the colony's own rules say"""
        r = s.settings
        if s.on_sand:
            return 1 - smoothstep(-4, -1.5, s.above_ground(V))
        if not s.dead:
            return dead
        # flesh creeps a little way down on to the foot and stops in an uneven line
        outside = s.outside_colony(V) + 0.7 * waves((V / MM).T, 6, 66, 20)
        dead = np.maximum(dead * ('slab' in r), smoothstep(r['skin'], r['skin'] + 1.6, outside))
        l = Lap(V, F)
        dead = np.clip(l.radius(dead, 0.5 * MM), 0, 1)
        area = np.linalg.norm(face_normals(V, F), axis=1) / 2 / MM**2
        alive = (dead < 0.5)[F].all(1)
        patch = components(len(V), F[alive])
        patch_area = np.bincount(patch[F[alive][:, 0]], area[alive], len(V))
        crumb = (patch_area[patch] < r['isle']) & (dead < 0.5)
        dead[crumb] = 1
        log('crumbs of flesh turned to rock', int(crumb.sum()), 'points')
        return np.clip(l.radius(dead, 0.4 * MM), 0, 1)

    def crust(s, P, N):
        """detail value and slope of dead rock at points P (mm); see the function crust"""
        return crust(s.ground, s.tiles, P, N)

    def relief(s, V, N):
        """mm by which the rock's own bumps lift each point V (metres) of a dead foot"""
        scale = s.ground.scale
        return s.tiles.at(V / MM * scale, N)[0] / scale * s.settings.get('relief', 1.0)


def old_base(V, F, axes, slab):
    """distance to the scan's own dead base on a coarse grid: what stays of the colony after opening it by
    slab['core'] mm"""
    T = bvh(*close_open(V, F, 0.8, 0, slab['core']))
    Q = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3).astype('f8')
    near = np.linalg.norm((Q - slab['c']) / slab['r'], axis=1) < 1.35
    hits = [T.find_nearest(p) for p in (Q[near] * MM).tolist()]
    d = Q[near] - np.array([h[0] for h in hits]) / MM
    n = np.array([h[1] for h in hits])
    out = np.full(len(Q), 20, 'f4')
    out[near] = np.linalg.norm(d, axis=1) * np.where((d * n).sum(1) >= 0, 1, -1)
    return out.reshape([len(a) for a in axes])


class Droop:
    """let the outer lobes sink until they lie on the sand: each azimuth gets its own drop, growing from the
    middle to the rim"""

    def __init__(s, V, q, gr):
        s.q = q
        P = V / MM
        s.c = (P[:, [0, 2]].min(0) + P[:, [0, 2]].max(0)) / 2
        n = 36
        a, r = s.polar(P)
        k = np.round(a / (2 * np.pi) * n).astype(int) % n
        R = np.array([np.quantile(r[(k == i)], 0.995) for i in range(n)])
        d = np.zeros(n)
        for i in range(n):
            m = np.isin(k, [(i - 1) % n, i, (i + 1) % n]) & (r > 0.74 * R[i])
            y = P[m]
            low = y[y[:, 1] <= np.quantile(y[:, 1], 0.04)]
            d[i] = (
                np.median(
                    low[:, 1]
                    - q['swell']
                    - gr.height(low[:: max(1, len(low) // 60), 0], low[:: max(1, len(low) // 60), 2])[
                        :1
                    ].repeat(len(low))
                )
                + q['into']
                - q.get('all', 0)
                if len(low)
                else 0
            )
        d = np.clip(d, 0, q['most'])
        sm = lambda x: (np.roll(x, 1) + 2 * x + np.roll(x, -1)) / 4
        s.d = sm(sm(np.maximum(d, (np.roll(d, 1) + np.roll(d, -1)) / 2)))
        s.R = sm(sm(R))
        s.n = n
        log('droop mm by azimuth', s.d.round(1).tolist())

    def polar(s, P):
        x, z = P[:, 0] - s.c[0], P[:, 2] - s.c[1]
        return np.arctan2(z, x) % (2 * np.pi), np.hypot(x, z)

    def drop(s, P):
        """mm, for points in mm"""
        a, r = s.polar(P)
        u = a / (2 * np.pi) * s.n
        i = np.floor(u).astype(int) % s.n
        f = u - np.floor(u)
        j = (i + 1) % s.n
        return (
            s.q.get('all', 0)
            + (s.d[i] * (1 - f) + s.d[j] * f) * smoothstep(*s.q['from'], r / (s.R[i] * (1 - f) + s.R[j] * f))
            + sum(
                m * np.exp(-((P[:, 0] - x) ** 2 + (P[:, 2] - z) ** 2) / w**2)
                for x, z, w, m in s.q.get('press', [])
            )
        )

    def __call__(s, V, unit_=MM):
        P = np.asarray(V, 'f8').reshape(-1, 3) / unit_
        P = P.copy()
        P[:, 1] -= s.drop(P)
        return (P * unit_).reshape(np.shape(V))
