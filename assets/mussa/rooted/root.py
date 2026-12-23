"""Feet that fit. Helpers for prep.py: distance to the real rock under a coral, a thin lip that creeps over it, a flared dead base,
and rock colour and relief for that base, taken from the rock itself. Lengths in mm in the coral's own frame unless a name says world."""

import ground as GR
from ground import *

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


def kd_of(P):
    k = mathutils.kdtree.KDTree(len(P))
    [k.insert(p, i) for i, p in enumerate(P.tolist())]
    k.balance()
    return k


def creep(gr, lo, hi, touch, r, st=1.0, gd=None):
    """a sheet over the rock, thickest where the coral touches it, that ends in a rounded, uneven edge about r['w'] mm further out -> field on a coarse grid"""
    g, o = gd or gr.grid(lo, hi, st)
    g = gauss(g, r.get('even', 1.2) / st)
    ax = lattice(lo, hi, st)
    X = [a.reshape([-1 if i == k else 1 for i in range(3)]) for k, a in enumerate(ax)]
    touch = touch[np.unique(np.round(touch).astype('i8'), axis=0, return_index=True)[1]]
    kd = kd_of(touch)
    c = np.full(g.shape, 99, 'f4')
    I = np.argwhere(np.abs(g) < r.get('h', 0) + r['t'] + 8)
    P = I * st + o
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
    return np.maximum(g - T, -(g + r.get('deep', 5))).astype('f4'), o, g


# ---------------------------------------------------------------- rock skin
class Tiles:
    """the seamless relief and colour windows of assets/rock, laid on from three sides so that nothing stretches"""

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


STONE, CORA = (
    0.50,
    0.20,
)  # linear brightness the coral shader gives the lightest pale stone and the lightest coralline crust (see SOURCE.md)


def crust(gr, tl, P, N):
    """detail value - 0.5 and slope for dead rock. -0.44 to -0.09 is pale stone from dark to light, 0.11 to 0.44 coralline purple from light to dark, so the two meet at their light ends, as real crust has a pale margin"""
    c, d = gr.colour(P)
    X = (P * gr.scale).T.astype('f4')
    lum = c.mean(1) * 1.35
    pur = smoothstep(-0.10, 0.25, (c[:, 2] - c[:, 1]) / np.maximum(c.mean(1), 0.01))
    _, sl, tone = tl.at(P * gr.scale, N)
    w1, w2, w3 = waves(X, 1.3, 75, 24), waves(X, 3.2, 74, 24), waves(X, 9, 72, 24)
    far = smoothstep(
        1.5, 8.0, np.abs(d) + 1.6 * w2 + 0.8 * w1
    )  # next to the rock its own colour, further off the same kind of rock from the tiles, with a ragged change-over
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
