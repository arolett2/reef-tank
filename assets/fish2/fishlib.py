"""Fish builder: station table -> lofted body with a modelled head, rayed fins, eyes,
baked 2048 textures and a GLB. Species-independent; see species/clownfish.py.

Working space is (s, v, w) in standard lengths: s from snout to tail, v up, w to the
fish's RIGHT. out() converts to the contract's frame: nose +x, y up, metres.

Every part is a Patch: a dense position grid (one sample per texel) and a coarse vertex
grid sampled from it. The normal map is the exact difference between the two.
"""

import json, struct
import numpy as np

TEX = 2048
PAD = 5
LOD = None  # set by build.py to a species MID table for the lower level
SIDE = 0.006  # the leading edge of a fin carries the dark band but no pale margin


# ---------------------------------------------------------------- numeric helpers
def pchip_coef(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    h = np.diff(x)
    d = np.diff(y) / h
    m = np.zeros_like(y)
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(y) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])
    return x, y, m


def pchip(x, y, q):
    """Monotone cubic, clamped outside the table."""
    x, y, m = pchip_coef(x, y)
    q = np.clip(q, x[0], x[-1])
    i = np.clip(np.searchsorted(x, q, side='right') - 1, 0, len(x) - 2)
    h = x[i + 1] - x[i]
    t = (q - x[i]) / h
    return (
        (2 * t**3 - 3 * t**2 + 1) * y[i]
        + (t**3 - 2 * t**2 + t) * h * m[i]
        + (-2 * t**3 + 3 * t**2) * y[i + 1]
        + (t**3 - t**2) * h * m[i + 1]
    )


def crom(Y, q):
    """Catmull-Rom through rows of Y at integer parameters."""
    Y = np.asarray(Y, float)
    n = len(Y)
    E = np.concatenate([[2 * Y[0] - Y[1]], Y, [2 * Y[-1] - Y[-2]]])
    q = np.clip(q, 0, n - 1)
    i = np.minimum(q.astype(int), n - 2)
    t = q - i
    if Y.ndim > 1:
        t = t[..., None]
    a, b, c, d = E[i], E[i + 1], E[i + 2], E[i + 3]
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def gauss(x, w):
    return np.exp(-((x / w) ** 2))


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def mix(a, b, t):
    return a + (b - a) * (t[..., None] if np.ndim(t) else t)


def rgb(h):
    return np.array([int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)])


def noise(P, freq, seed):
    """Value noise in 3D, about -1..1. P (...,3)."""
    rng = np.random.default_rng(seed)
    T = rng.uniform(-1, 1, 65536).astype(np.float32)
    q = P * freq + 100.0
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * f * (f * (f * 6 - 15) + 10)

    def h(dx, dy, dz):
        return T[
            ((i[..., 0] + dx) * 73856093 ^ (i[..., 1] + dy) * 19349663 ^ (i[..., 2] + dz) * 83492791) & 65535
        ]

    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                r = r + h(dx, dy, dz) * (f[..., 0] if dx else 1 - f[..., 0]) * (
                    f[..., 1] if dy else 1 - f[..., 1]
                ) * (f[..., 2] if dz else 1 - f[..., 2])
    return r


def fbm(P, freq, seed, octaves=4, gain=0.5):
    r, a, n = 0, 1.0, 0
    for o in range(octaves):
        r = r + a * noise(P, freq * 2.03**o, seed + o)
        n += a
        a *= gain
    return r / n


def grid_normals(P):
    """Cross product of the two grid directions (unoriented)."""
    du = np.gradient(P, axis=1)
    dv = np.gradient(P, axis=0)
    return unit(np.cross(du, dv))


# ---------------------------------------------------------------- atlas (pixels: x, y, w, h)
RECT = dict(
    body=(0, 0, 2048, 1152),
    dorsal=(0, 1156, 1300, 440),
    caudal=(1304, 1156, 744, 440),
    pectoral=(0, 1600, 600, 448),
    anal=(604, 1600, 596, 448),
    pelvic=(1204, 1600, 390, 448),
    eye=(1598, 1600, 448, 448),
)


def texel_params(name):
    x, y, w, h = RECT[name]
    u = (np.arange(w) + 0.5 - PAD) / (w - 2 * PAD)
    v = (np.arange(h) + 0.5 - PAD) / (h - 2 * PAD)
    return np.meshgrid(u, v)  # both (h, w)


class Patch:
    """P: dense grid (h,w,3) in fish space; us, vs: where the mesh takes vertices."""

    def __init__(s, name, P, us, vs, colour, ref, wrap=False, P_mesh=None, level=None):
        s.name, s.P, s.us, s.vs = name, P, np.asarray(us), np.asarray(vs)
        s.colour, s.ref, s.wrap, s.level = (
            colour,
            ref,
            wrap,
            level,
        )  # level: share by which normals turn sideways
        s.P_mesh = P if P_mesh is None else P_mesh

    def sample(s, G):
        x, y, w, h = RECT[s.name]
        px = np.clip(s.us * (w - 2 * PAD) + PAD - 0.5, 0, w - 1.001)
        py = np.clip(s.vs * (h - 2 * PAD) + PAD - 0.5, 0, h - 1.001)
        i, j = py.astype(int), px.astype(int)
        a = (py - i)[:, None]
        b = (px - j)[None, :]
        if G.ndim == 3:
            a, b = a[..., None], b[..., None]
        g = lambda p, q: G[np.ix_(p, q)]
        return (g(i, j) * (1 - b) + g(i, j + 1) * b) * (1 - a) + (
            g(i + 1, j) * (1 - b) + g(i + 1, j + 1) * b
        ) * a

    def build(s, out):
        """Low grid in metres with normals and tangents."""
        V = out(s.sample(s.P_mesh))
        nr, nc = V.shape[:2]
        if s.wrap:
            V[-1] = V[0]
        a, b, c, d = V[:-1, :-1], V[:-1, 1:], V[1:, 1:], V[1:, :-1]
        n1, n2 = np.cross(b - a, c - a), np.cross(c - a, d - a)
        N = np.zeros_like(V)
        N[:-1, :-1] += n1 + n2
        N[:-1, 1:] += n1
        N[1:, 1:] += n1 + n2
        N[1:, :-1] += n2
        if s.wrap:
            N[0] = N[-1] = N[0] + N[-1]
        N = unit(N)
        s.sign = 1.0 if np.sum(N * s.ref(V)) > 0 else -1.0
        N = s.sideways(N * s.sign, s.half(s.vs, nc), s.sample(s.level)) if s.level is not None else N * s.sign
        us3 = s.us
        T = np.gradient(V, us3, axis=1)
        if s.wrap:
            up = -np.gradient(
                np.concatenate([V[-2:-1], V, V[1:2]]),
                np.concatenate([[s.vs[0] - (s.vs[-1] - s.vs[-2])], s.vs, [s.vs[-1] + s.vs[1] - s.vs[0]]]),
                axis=0,
            )[1:-1]
        else:
            up = -np.gradient(V, s.vs, axis=0)
        T = T - N * np.sum(T * N, -1, keepdims=True)
        bad = np.linalg.norm(T, axis=-1) < 1e-9
        T[bad] = np.cross(up, N)[bad]
        T = unit(T)
        w = np.where(np.sum(np.cross(N, T) * up, -1) >= 0, 1.0, -1.0)
        w[:] = 1.0 if w.mean() > 0 else -1.0
        s.V, s.N, s.T, s.W = V, N, T, w
        x, y, rw, rh = RECT[s.name]
        U, Vv = np.meshgrid(s.us, s.vs)
        s.UV = np.stack([(x + PAD + U * (rw - 2 * PAD)) / TEX, (y + PAD + Vv * (rh - 2 * PAD)) / TEX], -1)
        idx = np.arange(nr * nc).reshape(nr, nc)
        A, B, C, D = idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]
        # split along the shorter diagonal: keeps thin ridges clean
        sd = np.linalg.norm(a - c, axis=-1) <= np.linalg.norm(b - d, axis=-1)
        t = np.where(
            sd[..., None], np.stack([A, B, C, A, C, D], -1), np.stack([A, B, D, B, C, D], -1)
        ).reshape(-1, 3)
        s.F = t if s.sign > 0 else t[:, ::-1]
        ar = np.linalg.norm(
            np.cross(
                V.reshape(-1, 3)[t[:, 1]] - V.reshape(-1, 3)[t[:, 0]],
                V.reshape(-1, 3)[t[:, 2]] - V.reshape(-1, 3)[t[:, 0]],
            ),
            axis=1,
        )
        s.F = s.F[ar > 1e-14]
        s.C = s.sample(s.colour)
        return s

    @staticmethod
    def half(v, n):
        k = v < 0.5 - 1e-9
        m = np.where(np.abs(v - 0.5) <= 1e-9)[0]
        k[m[:1]] = True
        return np.repeat(np.where(k, 1.0, -1.0)[:, None], n, 1)  # which flank a row of the loft is on

    @staticmethod
    def sideways(N, z, w):
        return unit(N + (np.where(z < 0, -1.0, 1.0)[..., None] * [0, 0, 1.0] - N) * w[..., None])

    def bake(s, out):
        """Tangent-space normal map of the dense surface over the coarse mesh."""
        Q = out(s.P)
        N = grid_normals(Q) * s.sign
        if s.level is not None:
            N = s.sideways(N, s.half(texel_params(s.name)[1][:, 0], Q.shape[1]), s.level)
        U, V = texel_params(s.name)
        U, V = np.clip(U[0], 0, 1), np.clip(V[:, 0], 0, 1)
        j = np.clip(np.searchsorted(s.us, U, 'right') - 1, 0, len(s.us) - 2)
        i = np.clip(np.searchsorted(s.vs, V, 'right') - 1, 0, len(s.vs) - 2)
        b = ((U - s.us[j]) / (s.us[j + 1] - s.us[j]))[None, :, None]
        a = ((V - s.vs[i]) / (s.vs[i + 1] - s.vs[i]))[:, None, None]

        def lerp(G):
            return (G[np.ix_(i, j)] * (1 - b) + G[np.ix_(i, j + 1)] * b) * (1 - a) + (
                G[np.ix_(i + 1, j)] * (1 - b) + G[np.ix_(i + 1, j + 1)] * b
            ) * a

        n = unit(lerp(s.N))
        t = lerp(s.T)
        t = unit(t - n * np.sum(t * n, -1, keepdims=True))
        bt = np.cross(n, t) * s.W.flat[0]
        r = np.stack([np.sum(N * t, -1), np.sum(N * bt, -1), np.maximum(np.sum(N * n, -1), 0.25)], -1)
        return unit(r)


# ---------------------------------------------------------------- body
class Body:
    """Loft whose front pole is opened into a mouth: rings start as a loop round the lips
    (confocal ellipses about the mouth line) and become ordinary cross-sections."""

    def __init__(b, sp):
        b.sp = sp
        S = sp.STATIONS
        s, top, bot, hw = (np.array(S[k], float) for k in ('s', 'top', 'bot', 'hw'))
        # nose cap in front, and the tail base thinned to a wedge that the caudal fin leaves
        # and drawn out so far that its skin meets the fin's at a glancing angle, without a rim
        s = np.r_[-0.005, s, 1 + getattr(sp, 'TAIL_END', 1.0) * np.array([0.020, 0.045, 0.070, 0.090])]
        z = lambda a, *k: np.r_[0.0, a, a[-1] * np.array(k)]
        top, bot, hw = (
            z(top, 0.99, 0.93, 0.72, 0.10),
            z(bot, 0.99, 0.93, 0.72, 0.10),
            z(hw, 0.64, 0.30, 0.10, 0.02),
        )
        r = (top + bot) / 4 + hw / 2
        a = np.r_[0, np.cumsum(np.hypot(np.diff(s), np.diff(r)))]
        b.a, b.s, b.top, b.bot, b.hw = a, s, top, bot, hw
        b.U, b.PHI = texel_params('body')
        # spread the rows by arc length on a deep, thin body; without this the flanks get few texels
        f = np.linspace(0, 1, 4001)
        b.PHI = np.interp(b.PHI, f, b.even(f))
        b._eval()

    def even(b, f):
        k = getattr(b.sp, 'EVEN', 0.0)
        if not k:
            return f
        g = np.linspace(0, 1, 8001)
        q = b.surf(
            np.cos(g * 2 * np.pi - np.pi / 2) * b.a_of_s(0.45),
            np.sin(g * 2 * np.pi - np.pi / 2) * b.a_of_s(0.45),
        )
        c = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
        c = c / c[-1]
        return np.interp(f, (1 - k) * g + k * c, g)

    def sect(b, a):
        return [pchip(b.a, y, a) for y in (b.s, b.top, b.bot, b.hw)]

    def top_at(b, s):
        return pchip(b.s, b.top, s)

    def bot_at(b, s):
        return pchip(b.s, b.bot, s)

    def surf(b, py, pz):
        """Point of the undisplaced loft for polar disc coordinates about the snout."""
        a = np.hypot(py, pz)
        th = np.arctan2(pz, py)
        c, d = np.cos(th), np.sin(th)
        s, top, bot, hw = b.sect(a)
        n = b.sp.POWER
        r = (np.abs(c) ** n + np.abs(d) ** n) ** (-1 / n)
        k = smooth(-0.35, 0.35, d)
        h = bot * (1 - k) + top * k
        y = r * d
        for sg, s0, s1, amt in getattr(
            b.sp, 'PINCH', ()
        ):  # flanks draw in, hollow, to a thin ridge under a long fin
            hw = hw * (
                1
                - amt
                * smooth(0.60, 0.985, y * sg)
                * smooth(s0, s0 + 0.07, s)
                * (1 - smooth(s1 - 0.03, s1 + 0.03, s))
            )
        return np.stack([s, h * r * d, hw * r * c], -1)

    def _eval(b):
        sp, m = b.sp, b.sp.MOUTH
        t = np.clip(b.U, 0, 1)
        phi = b.PHI * 2 * np.pi - np.pi / 2  # seam on the belly
        tp = 0.035  # share of u inside the mouth
        amax = b.a[-1]
        kt = np.array([tp, 0.20, 0.50, 1.0])
        kr = np.array([m['gap'], m.get('r1', 0.055), b.a_of_s(0.31), amax])
        rho = pchip(kt, kr, t)
        c = m['half'] * np.exp(-((rho / m.get('fade', 0.17)) ** 2))
        cp, sn = np.cos(phi), np.sin(phi)
        py = np.sqrt(rho**2 + c**2) * cp
        pz = rho * sn
        near = np.exp(-((rho / m.get('near', 0.05)) ** 2))
        pz = pz + near * (m['v'] - m['droop'] * (py / m['half']) ** 2)
        P = b.surf(py, pz)
        k = np.clip((tp - t) / tp, 0, 1)  # mouth pocket
        P[..., 0] += m.get('deep', 0.030) * k
        P[..., 2] *= 1 - 0.35 * k
        mid = m['v']
        P[..., 1] = mid + (P[..., 1] - mid) * (1 + 0.5 * np.sin(np.pi * k) - 0.5 * k)
        N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
        N = unit(N)
        ax = P - np.stack([P[..., 0], 0 * k, 0 * k], -1)
        if np.sum((N * ax)[:, 1000:]) < 0:
            N = -N
        N[:, 0] = N[:, 1]
        b.t, b.phi, b.rho, b.pocket, b.P0, b.N0 = t, phi, rho, k, P, N
        b.sn = sn
        b.eyes = {}
        for side in (1, -1):
            e = sp.EYE
            q = P[:, 300:]
            d = (q[..., 0] - e['s']) ** 2 + (q[..., 1] - e['v']) ** 2 + 1e3 * (q[..., 2] * side < 0)
            i = np.unravel_index(np.argmin(d), d.shape)
            E = q[i]
            n = N[i[0], i[1] + 300]
            n = unit(n * 0.6 + np.array([-0.10, 0.06, side]) * 0.4)
            b.eyes[side] = (E.copy(), n)
        b.s0, b.v0 = P[..., 0], P[..., 1]
        b.side = np.sign(P[..., 2])
        D, b.cavity = sp.head(b)  # macro shape, in the mesh
        D = D * (1 - smooth(0, 0.3, k))
        b.Pm = P + N * D[..., None]
        b.scale = b.scales()
        b.level = b.lateral_weight()
        micro = sp.micro(b) * (1 - smooth(0, 0.1, k))
        b.P = b.Pm + N * micro[..., None]

    def rel(b, s, v):
        """Height as a share of the back or belly line, the same for body and fins, so that colour runs on."""
        q = np.minimum(s, 0.985)
        return np.clip(
            v / np.where(v > 0, np.maximum(b.top_at(q), 0.02), np.maximum(b.bot_at(q), 0.02)), -1, 1
        )

    def lateral_weight(b):
        """Where a median fin leaves the body, 0-1: there the skin turns to face sideways as the fin does, so light has no edge to catch."""
        s, y = b.s0, b.rel(b.s0, b.v0)
        w = smooth(0.965, 1.005, s)
        for sg, s0, s1, _ in getattr(b.sp, 'PINCH', ()):
            w = np.maximum(
                w,
                smooth(*getattr(b.sp, 'LEVEL', (0.66, 0.93)), y * sg)
                * smooth(s0, s0 + 0.10, s)
                * (1 - smooth(s1 - 0.03, s1 + 0.03, s)),
            )
        return w

    def a_of_s(b, s):
        return np.interp(s, b.s, b.a)

    def scales(b):
        """Overlapping scales on a lattice that follows the body and tightens to the tail."""
        sp = b.sp
        g = np.linspace(-0.01, 1.05, 2000)
        pitch = sp.SCALE['pitch'] * pchip(sp.SCALE['s'], sp.SCALE['size'], g)
        cum = np.r_[0, np.cumsum(np.diff(g) / ((pitch[1:] + pitch[:-1]) / 2))]
        X = np.interp(b.s0, g, cum)
        pt = np.interp(b.s0, g, pitch)
        step = np.linalg.norm(np.diff(b.P0, axis=0), axis=-1)
        arc = np.concatenate([np.zeros((1, b.P0.shape[1])), np.cumsum(step, 0)])
        phi = b.phi[:, 0]
        W = np.zeros_like(arc)
        i0, it, i1 = (np.argmin(abs(phi - v)) for v in (0, np.pi / 2, np.pi))
        W = np.where((phi < np.pi / 2)[:, None], arc - arc[i0], arc[i1] - arc) / pt
        rowh, R = 0.56, 0.80
        side = (phi < np.pi / 2)[:, None] * 1
        q = sp.SCALE.get('warp', 0.0)
        if q:
            X, W = (
                X + q * fbm(b.P0, 13, 131, 3),
                W + q * fbm(b.P0, 13, 137, 3),
            )  # rows wander and crowd a little, as on a real flank
        best = np.full(X.shape, 1e9)
        du = np.zeros_like(X)
        e = np.zeros_like(X)
        ident = np.zeros(X.shape, np.int64)
        dw = np.zeros_like(X)
        j0 = np.round(W / rowh).astype(int)
        for dj in (-1, 0, 1):
            j = j0 + dj
            off = 0.5 * (j & 1)
            i0_ = np.floor(X - off).astype(int)
            for di in (-1, 0, 1):
                i = i0_ + di
                h = i * 7919 + j * 104729 + side * 31
                cx = i + off + sp.SCALE.get('loose', 0.05) * np.sin(h * 1.7)
                x, y = X - cx, W - j * rowh
                dist = np.hypot(x, y * (1 + 0.10 * np.sin(h * 0.9))) * (
                    1 + sp.SCALE.get('sizes', 0.0) * np.sin(h * 2.3)
                )
                ok = (dist < R) & (cx < best)
                best = np.where(ok, cx, best)
                du = np.where(ok, x, du)
                dw = np.where(ok, y, dw)
                e = np.where(ok, 1 - dist / R, e)
                ident = np.where(ok, h, ident)
        rnd = np.modf(np.abs(np.sin(ident * 12.9898) * 43758.5453))[0]
        return dict(X=X, W=W, du=du, dw=dw, edge=e, rnd=rnd, pitch=pt, R=R)

    def patch(b):
        n = LOD or b.sp.MESH
        t = np.r_[
            np.linspace(0, 0.035, 2 if LOD else 4)[:-1],
            np.linspace(0.035, 0.20, n['lips'])[:-1],
            np.linspace(0.20, 0.50, n['head'])[:-1],
            np.linspace(0.50, 1, n['trunk']),
        ]
        v = np.linspace(0, 1, n['around'] + 1)
        dense = getattr(b.sp, 'DENSE', ())
        if dense:  # closer rows at the eye and the pectoral base
            x, y = np.linspace(0, 1, 4001), 0
            col = b.P0[:, np.argmin(np.abs(b.s0[0] - 0.26))]
            y = np.interp(x, np.clip(texel_params('body')[1][:, 0], 0, 1), col[:, 1])
            g = np.r_[0, np.cumsum(1 + sum(k * np.exp(-(((y - at) / w) ** 2)) for at, w, k in dense))[1:]]
            v = np.interp(v, g / g[-1], x)
        i = np.argmin(np.abs(v - 0.5))
        v = np.r_[
            v[:i], 0.5, 0.5, v[i + 1 :]
        ]  # the ridge line twice, so that each flank keeps its own normals up to it
        col = np.zeros(b.P.shape[:2] + (4,))
        col[..., 3] = 0.06
        return Patch('body', b.P, t, v, col, lambda V: V * [0, 1, 1], wrap=True, P_mesh=b.Pm, level=b.level)


# ---------------------------------------------------------------- fins
class Fin:
    """rays: list of dict(root, dir, len, spine, curl). nrm(q): sideways direction per ray."""

    def __init__(
        f,
        name,
        fid,
        rays,
        nrm,
        *,
        notch_soft=0.05,
        notch_spine=0.25,
        wave=(0.012, 1.2, 0.0),
        pleat=0.0022,
        root_t=0.006,
        edges=(),
        cols=4,
        rows=10,
        trans=(0.15, 0.45),
        rod=0.0021,
        seed=1,
        nicks=0,
        raycut=0.45,
        ragged=0.009,
        corrug=0.0,
        rise=(-1.0, -0.5),
        corner=(None, None),
        quick=None,
        stagger=0.0,
    ):
        # quick: flex reaches .36 between these shares of the length. The runtime lights skin as fin from .35 on; for upright fins that change is hidden in the body
        # rise: share of the length over which rays grow out of a smooth fleshy root
        if LOD:
            cols, rows = LOD['cols'].get(name, 1), LOD['rows']
        f.name, f.id, f.rays, f.edges = name, fid, rays, edges
        n = len(rays)
        f.n = n
        U, V = texel_params(name)
        q = np.clip(U, 0, 1) * (n - 1)
        p = 1 - np.clip(V, 0, 1)
        f.q, f.p = q, p
        R = crom([r['root'] for r in rays], q)
        D = unit(crom([unit(np.array(r['dir'], float)) for r in rays], q))
        L = crom(np.array([r['len'] for r in rays], float), q)
        C = crom([r.get('curl', (0, 0, 0)) for r in rays], q)
        sp = np.interp(q, range(n), [float(r['spine']) for r in rays])
        f.spine = sp
        i = np.round(q).astype(int)
        fr = q - i
        f.fr = fr
        f.near = i
        near_sp = np.array([bool(r['spine']) for r in rays])[i]
        f.near_sp = near_sp
        k = np.abs(q - np.floor(q) - 0.5) * 2  # 1 on a ray, 0 between
        nrng = np.random.default_rng(seed)
        jit = crom(nrng.uniform(-1, 1, n), q)
        notch = (notch_soft * (1 - sp) + notch_spine * sp) * (
            1 + 0.35 * np.repeat(nrng.uniform(-1, 1, n), 1)[np.floor(np.clip(q, 0, n - 1.001)).astype(int)]
        )
        lobe = np.where(sp > 0.5, 1 - k**1.6, 0.5 + 0.5 * np.cos(np.pi * k))
        m = 1 - notch * lobe + ragged * jit * (1 - sp)
        for _ in range(nicks):  # small tears and healed bites
            c0, w0, d0 = (
                nrng.uniform(0.08, 0.95) * (n - 1),
                nrng.uniform(0.16, 0.55),
                nrng.uniform(0.02, 0.075),
            )
            m = m - d0 * np.maximum(1 - np.abs(q - c0) / w0, 0) ** 1.3 * (1 - 0.5 * sp)
        for c, e in zip(
            corner, (q, n - 1 - q)
        ):  # (rays, share of length): free edge turns into the end ray in a quarter circle
            if c:
                m = m * (1 - c[1] * (1 - np.sqrt(np.clip(1 - np.clip(1 - e / c[0], 0, 1) ** 2, 0, 1))))
        f.len = L * m
        Nq = unit(crom([nrm(j) for j in range(n)], q))
        f.Nq = Nq
        amp, wn, ph = wave
        fold = (
            amp * p**1.5 * np.sin(2 * np.pi * (wn * q / (n - 1) + ph + 0.10 * p))
            + pleat * p * np.cos(np.pi * q) * (1 + 0.5 * jit)
            + 0.35 * amp * p**2 * np.sin(2 * np.pi * (wn * 2.7 * q / (n - 1) + ph * 3))
            + corrug * p**1.3 * np.sin(2 * np.pi * (q / 3.7 + 0.6 * jit + 0.35 * p))
        )
        mid = R + D * (f.len * p)[..., None] + C * (L * p * p * m)[..., None] + Nq * fold[..., None]
        # ray relief. Soft rays split at 55% and 80%; joints every ~.007 SL
        dq = np.linalg.norm(np.gradient(mid, axis=1), axis=-1) / np.maximum(np.gradient(q, axis=1), 1e-9)
        f.gap = np.maximum(dq, 1e-4)
        x = fr * f.gap  # distance from the ray, SL
        s1, s2 = smooth(0.46, 0.66, p) * (~near_sp), smooth(0.74, 0.92, p) * (~near_sp)
        o1, o2 = 0.20 * f.gap * s1, 0.10 * f.gap * s2
        wsoft = rod * (1 - 0.62 * p)
        wsp = rod * 1.35 * (1 - 0.72 * p)
        w = np.where(near_sp, wsp, wsoft * (1 - 0.35 * s1 - 0.15 * s2))
        ax = np.abs(x)
        br = np.abs(np.abs(ax - o1) - o2)
        f.rel = smooth(
            *rise, p + stagger * nrng.uniform(-1, 1, n)[i]
        )  # stagger: rays start at uneven heights
        rodp = np.sqrt(np.maximum(1 - (br / (1.25 * w)) ** 2, 0)) * f.rel
        f.ray = np.exp(-((br / (1.1 * w)) ** 2)) * f.rel
        coarse = np.exp(-((ax / (0.18 * f.gap)) ** 2)) * (1 - 0.75 * s1) * f.rel
        joints = 0.5 + 0.5 * np.cos(2 * np.pi * f.len * p / 0.0065)
        f.joint = np.where(near_sp, 0, smooth(0.80, 1, joints) * smooth(0.12, 0.3, p))
        base = root_t * (1 - p) ** 3 + 0.0016 * (1 - p) + 0.0005
        th_mesh = base / 2 + w * 0.75 * coarse * smooth(0, 0.04, 1 - p)
        fibre = (
            0.00003
            * np.sin(2 * np.pi * (f.q * 7 + 0.35 * noise(mid, 14, seed + 7)))
            * (1 - f.ray)
            * smooth(0.05, 0.3, p)
        )
        th_hi = base / 2 + w * 0.80 * np.maximum(rodp, 0.25 * f.ray) * (1 - 0.16 * f.joint * f.ray) + fibre
        e = np.clip(np.minimum(q, n - 1 - q) / 0.6, 0, 1)
        e = 0.06 + 0.94 * np.sqrt(e * (2 - e))
        th_mesh, th_hi = th_mesh * e, th_hi * e  # both sheets meet at the end rays
        shut = smooth(0, 0.05, 1 - p)
        f.mid = mid
        f.hi, f.lo = (
            mid + Nq * (th_hi)[..., None],
            [mid + Nq * (sg * th_mesh * (0.15 + 0.85 * shut))[..., None] for sg in (1, -1)],
        )
        f.d_edge = f.len * (1 - p)  # distance to the free edge, SL
        if 'first' in edges:
            f.d_edge = np.minimum(f.d_edge, SIDE + q * f.gap + 0.03 * (1 - smooth(0.05, 0.4, p)))
        if 'last' in edges:
            f.d_edge = np.minimum(f.d_edge, SIDE + (n - 1 - q) * f.gap + 0.03 * (1 - smooth(0.05, 0.4, p)))
        col = np.zeros(q.shape + (4,))
        col[..., 0] = 1
        col[..., 1] = p**1.15 if quick is None else pchip([0, *quick, 0.75, 1], [0, 0.005, 0.36, 0.78, 1], p)
        col[..., 2] = fid / 7
        col[..., 3] = (trans[0] + (trans[1] - trans[0]) * p**0.8) * (
            1 - raycut * np.maximum(coarse, 0.9 * sp * coarse)
        )
        f.colour = col
        f.us = np.linspace(0, 1, (n - 1) * cols + 1)
        if not LOD:
            x = np.array([0.04, 0.13, 0.37, 0.62]) / (n - 1)
            f.us = np.unique(
                np.round(np.r_[f.us, x[: 4 if corner[0] else 0], 1 - x[: 4 if corner[1] else 0]], 7)
            )
        f.vs = 1 - np.linspace(1, 0, rows) ** 1.0
        if quick and name != 'caudal':
            f.vs = np.r_[np.linspace(0, 0.80, len(f.vs) - 2), 1 - quick[1], 1.0]
        f.vs = np.unique(np.r_[f.vs, 0.03])

    def patches(f, mirror=False, fid=None):
        M = np.array([1, 1, -1.0]) if mirror else np.ones(3)
        col = f.colour.copy()
        if fid is not None:
            col[..., 2] = fid / 7
        r = []
        for sg, lo in zip((1, -1), f.lo):
            hi = f.mid + (f.hi - f.mid) * sg
            ref = (f.Nq * sg * M) * [-1, 1, 1]
            p = Patch(f.name, hi * M, f.us, f.vs, col, None, P_mesh=lo * M)
            R = p.sample(ref)
            p.ref = lambda V, R=R: R
            r.append(p)
        return r


def join_tail(patch, body, f):
    """The end of the body lies on the tail fin: give it the fin's id, flex and light, so both bend and shade as one."""
    s, v = patch.sample(body.s0), patch.sample(body.v0)
    Q = f.mid[::4, ::4].reshape(-1, 3)[:, :2]
    G = f.colour[::4, ::4].reshape(-1, 4)
    at = np.argwhere(s > 0.985)
    for i, j in at:
        d = (Q[:, 0] - s[i, j]) ** 2 + (Q[:, 1] - v[i, j]) ** 2
        w = np.exp(-(d - d.min()) / 0.004**2)
        g = (G * w[:, None]).sum(0) / w.sum()
        g[1] *= smooth(0.985, 1.0, s[i, j])
        patch.C[i, j] = g


# ---------------------------------------------------------------- eye
REACH = 1.24  # the ball goes on under the skin to this many eye radii, so that no edge shows when it turns
PIVOT = 0.60  # depth of the point it turns about, in ball depths. Nearer the front the pupil moves less, but the hidden rim breaks through the skin (.20 did)


class Eye:
    """Iris sloping up to the pupil and the lens standing out through it, which is what a
    fish eye shows under water. The clear cornea dome is a second, optional mesh."""

    def __init__(e, body, side):
        c = e.C = body.sp.EYE
        R = c['dia'] / 2
        U, V = texel_params('eye')
        e.side = side
        e.R = R
        e.E, n = body.eyes[side]
        fwd = np.array([-1.0, 0, 0])
        fwd = unit(fwd - n * (fwd @ n))
        up = np.cross(fwd, n) * side
        up = up if up[1] > 0 else -up
        e.n, e.fwd, e.up = n, fwd, up
        # u angle, v radius: polar strip keeps rings crisp
        e.ang = U * 2 * np.pi
        e.r = np.clip(V, 0, 1) * REACH
        pr = c['pupil']
        b = c['bulge'] * c['dia']
        e.ball = (R * R + b * b) / (2 * b)
        e.pivot = (
            e.E - n * (e.ball - b) * PIVOT
        )  # the runtime turns the eye about this point, so it slides in its socket
        h = e.dome(e.r, 0)
        e.P = e.place(e.r, h)

    def dome(e, r, lift):
        q = e.ball + lift
        return np.sqrt(np.maximum(q * q - (r * e.R) ** 2, 1e-9)) - (e.ball - e.C['bulge'] * e.C['dia'])

    def place(e, r, h):
        ca, sa = np.cos(e.ang), np.sin(e.ang)
        return e.E + (e.fwd * (r * ca)[..., None] + e.up * (r * sa)[..., None]) * e.R + e.n * h[..., None]

    def patch(e):
        col = np.zeros(e.P.shape[:2] + (4,))
        col[..., 2] = 1
        ref = e.n * [-1, 1, 1]
        pr = e.C['pupil']
        v = (
            np.array(
                [
                    0,
                    0.25 * pr,
                    0.5 * pr,
                    0.75 * pr,
                    0.92 * pr,
                    pr,
                    1.05 * pr,
                    1.18 * pr,
                    0.75,
                    0.87,
                    0.97,
                    1.06,
                    REACH,
                ]
            )
            / REACH
        )
        v = np.unique(np.round(v, 5))
        if LOD:
            v = np.array([0, 0.5 * pr, 0.92 * pr, 1.05 * pr, 0.78, 1.0, REACH]) / REACH
            v = np.unique(np.round(v, 5))
        return Patch(
            'eye', e.P, np.linspace(0, 1, 17 if LOD else 33), v, col, lambda V: np.broadcast_to(ref, V.shape)
        )

    def cornea(e):
        r = np.clip(e.r / REACH, 0, 1) * 1.16
        P = e.place(r, e.dome(r, 0.0016 * (e.R / 0.035)))
        col = np.zeros(P.shape[:2] + (4,))
        col[..., 2] = 1
        col[..., 3] = 1
        ref = e.n * [-1, 1, 1]
        return Patch(
            'eye',
            P,
            np.linspace(0, 1, 33),
            np.linspace(0, 1, 9),
            col,
            lambda V: np.broadcast_to(ref, V.shape),
        )


# ---------------------------------------------------------------- shared head and fin parts
def field(f, G, s, v, step=0.0005):
    """Look a fin texture G up by position (s, v), for the skin that lies over the fin's root. Returns values and where they hold."""
    lo = f.mid[..., :2].min((0, 1))
    i = np.round((f.mid[..., :2] - lo) / step).astype(int)
    n = i.max((0, 1)) + 1
    k = (i[..., 0] * n[1] + i[..., 1]).ravel()
    m = np.bincount(k, minlength=n[0] * n[1]).astype(float)
    T = [np.bincount(k, G[..., c].ravel(), n[0] * n[1]).reshape(n) for c in range(G.shape[-1])]
    m = m.reshape(n)
    box = lambda A: sum(np.roll(A, (x, y), (0, 1)) for x in (-1, 0, 1) for y in (-1, 0, 1))
    hole = m == 0
    m2 = box(m)
    T = [np.where(hole, box(t) / np.maximum(m2, 1), t / np.maximum(m, 1)) for t in T]
    ok = m2 > 0
    x, y = (np.asarray(s) - lo[0]) / step, (np.asarray(v) - lo[1]) / step
    a, b = np.clip(np.floor(x), 0, n[0] - 2).astype(int), np.clip(np.floor(y), 0, n[1] - 2).astype(int)
    fx, fy = np.clip(x - a, 0, 1), np.clip(y - b, 0, 1)
    inside = (
        (x > 0)
        & (y > 0)
        & (x < n[0] - 1)
        & (y < n[1] - 1)
        & ok[a, b]
        & ok[a + 1, b + 1]
        & ok[a + 1, b]
        & ok[a, b + 1]
    )
    return np.stack(
        [
            (t[a, b] * (1 - fx) + t[a + 1, b] * fx) * (1 - fy)
            + (t[a, b + 1] * (1 - fx) + t[a + 1, b + 1] * fx) * fy
            for t in T
        ],
        -1,
    ), inside


# flex over the distance inside the outline. The runtime turns flesh light into fin light between flex 0 and .35, with a dark middle, which is passed quickly
RAMP = [0, 0.020, 0.055, 0.080, 0.112], [0.36, 0.335, 0.28, 0.08, 0]


def sail_depth(b, s, v, f):
    """Distance of skin inside the back or belly line, growing past both ends of fin f so that its field tapers off there, and 0-1 where there is any."""
    up = f.name == 'dorsal'
    g = 0.06 if up else 0.13
    x = [r['root'][0] for r in f.rays]
    h = b.top_at(s) if up else b.bot_at(s)
    return np.where((v > 0) == up, (h - np.abs(v)) * np.maximum(1, 0.20 / h), 9.0) + 0.14 * (
        1 - smooth(x[0] - g, x[0] + 0.015, s) * (1 - smooth(x[-1] - 0.02, x[-1] + 0.045, s))
    ), smooth(x[0] - g, x[0] - g + 0.01, s) * (1 - smooth(x[-1] + 0.035, x[-1] + 0.045, s))


def lift_mid(c, flex):
    """Skin half way from flesh to fin gets least light in the runtime, and warm light; the pigment is paler there by as much."""
    k = smooth(0, 0.35, flex)
    return c * (1 + (4 * k * (1 - k))[..., None] * [0.03, 0.05, 0])


def join_sails(patch, b, fins):
    """The ridge under a long fin is lit as fin up to its outline (r = 1, rising flex, id 0: it takes no part in folding), so the outline shows no step of light."""
    s, v = patch.sample(b.s0), patch.sample(b.v0)
    for f in fins:
        d, on = sail_depth(b, s, v, f)
        d = np.maximum(d, 0)
        r = smooth(0.150, 0.118, d)
        x = pchip(*RAMP, d)
        m = (d < 0.16) & (on > 0) & (s < 0.985)
        patch.C[m] = np.stack([r, x, 0 * r, 0.06 + 0.79 * r], -1)[m]


def orbit(b, D, cav, *, sink=0.0022, rim=0.0010, crease=0.7, reach=1.65, wide=0.0050):
    """Seat each eye on a flat bed so that it meets the skin in a clean ring."""
    R = b.sp.EYE['dia'] / 2
    k = R / 0.040
    for sd, (E, n) in b.eyes.items():
        q = b.P0 - E
        d = np.linalg.norm(q, axis=-1) / k
        h = np.sum(q * n, -1)
        flat = 1 - smooth(0.045, 0.040 * reach, d)
        D = (
            D * (1 - flat)
            + flat * np.clip(-sink - h, -0.03, 0.03)
            + rim * np.exp(-(((d - 0.0445 - wide) / wide) ** 2))
        )
        cav = cav + crease * np.exp(-(((d - 0.0402) / 0.0024) ** 2))
    return D, cav


def pits(b, D, cav, spots, depth=0.004, dark=1.0):
    for (s, v), rad in spots:
        d = np.hypot(b.s0 - s, b.v0 - v)
        D = (
            D
            + 0.0004 * np.exp(-(((d - rad * 1.5) / (rad * 0.6)) ** 2))
            - depth * (1 - smooth(rad * 0.4, rad * 1.1, d))
        )
        cav = cav + dark * (1 - smooth(rad * 0.5, rad * 1.25, d))
    return D, cav


def flap(b, D, cav, edge, lo, hi, amp, run, dark, w=1.0, ends=(0.04, 0.035)):
    """Raised plate ending along s = edge(v), then a drop and a crease: gill cover, preopercle."""
    x = b.s0 - pchip(*edge, b.v0)
    f = smooth(lo, lo + ends[0], b.v0) * (1 - smooth(hi - ends[1], hi, b.v0))
    D = D + f * (
        amp * smooth(-run, -0.005, x) * (1 - smooth(-0.003 * w, 0.0035 * w, x))
        - 0.5 * amp * gauss(x - 0.0055 * w, 0.0055 * w)
    )
    return D, cav + dark * f * gauss(x - 0.0035 * w, 0.0040 * w), x, f


def pectoral(
    b,
    at,
    base_deg,
    half,
    splay_deg,
    fan,
    length,
    edge,
    n,
    curl=0.16,
    first=(0.84, 0.955, 0.995),
    last=(0.84, 0.955, 0.995),
    sink=(0.006, 0.008),
    bow=0.16,
    **kw,
):
    """Right-hand fin; the builder mirrors it. fan: (half spread, middle) in degrees above the tailward axis.
    edge: control polygon of the free edge, (tailward, up the base line) in fin lengths. sink: root ahead of and under the plain body."""
    edge = hull(edge)
    base = np.radians(base_deg)
    up = np.array([-np.cos(base), np.sin(base), 0])
    sp = np.radians(splay_deg)
    back = np.array([np.cos(sp), 0, np.sin(sp)])
    R = []
    f = np.where((b.P0[..., 2] > 0), 0, 9)
    for x in np.linspace(1, -1, n):
        q = np.array([*at, 0]) + up * x * half
        j = np.unravel_index(np.argmin((b.s0 - q[0]) ** 2 + (b.v0 - q[1]) ** 2 + f), f.shape)
        a = np.radians(fan[0] * x + fan[1])
        R.append(
            dict(
                root=b.P0[j] - back * sink[0] - np.array([0, 0, sink[1]]),
                dir=back * np.cos(a) + up * np.sin(a),
                len=length * reach_edge((0, x * half / length), np.degrees(a), edge),
                spine=False,
                curl=np.array([0.05 * abs(x), -bow * x, -curl]),
            )
        )
    nr = unit(np.cross(up, back))
    nr = nr if nr[2] > 0 else -nr
    round_ends(R, first, last)
    return Fin('pectoral', 5, R, lambda j: nr, **kw)


def pelvic(b, s0, ds, w, vmax, ang, lens, out_, curl, **kw):
    R = []
    for i, l in enumerate(lens):
        x = i / 5
        q0 = s0 + ds * x
        j = np.unravel_index(
            np.argmin((b.s0 - q0) ** 2 + (b.P0[..., 2] - w) ** 2 + 9 * (b.v0 > vmax)), b.s0.shape
        )
        a = np.radians(ang[0] + (ang[1] - ang[0]) * x)
        R.append(
            dict(
                root=b.Pm[j] + np.array([0, 0.019, -0.006]),
                dir=(np.cos(a), np.sin(a), out_ * (1 - 0.45 * x)),
                len=l,
                spine=i == 0,
                curl=curl,
            )
        )
    return Fin('pelvic', 6, R, lambda j: unit(np.array([0.25, 0.15, 1.0])), **kw)


def round_ends(R, first=(), last=()):
    """Shorten the outermost rays so the free edge turns its corners in a curve."""
    for i, k in enumerate(first):
        R[i]['len'] *= k
    for i, k in enumerate(last):
        R[-1 - i]['len'] *= k
    return R


def ray(root, ang, length, spine=False, curl=0.0):
    a = np.radians(ang)
    return dict(
        root=root,
        dir=(np.cos(a), np.sin(a), 0),
        len=length,
        spine=spine,
        curl=(curl * abs(np.sin(a)), -curl * np.sin(a) * 0.5, 0),
    )


def voronoi(X, Y, seed, jitter=0.9):
    """Distance to the nearest cell centre and a random number for the cell."""
    rng = np.random.default_rng(seed)
    T = rng.uniform(0, 1, (65536, 3))
    i, j = np.floor(X).astype(np.int64), np.floor(Y).astype(np.int64)
    best = np.full(X.shape, 9.0)
    idr = np.zeros(X.shape)
    for a in (-1, 0, 1):
        for c in (-1, 0, 1):
            h = T[((i + a) * 73856093 ^ (j + c) * 19349663) & 65535]
            d = np.hypot(
                X - i - a - 0.5 - jitter * (h[..., 0] - 0.5), Y - j - c - 0.5 - jitter * (h[..., 1] - 0.5)
            )
            k = d < best
            best = np.where(k, d, best)
            idr = np.where(k, h[..., 2], idr)
    return best, idr


def hull(ctrl, n=1200):
    """Smooth free edge: clamped cubic B-spline. A convex control polygon gives a convex edge."""
    C = np.asarray(ctrl, float)
    m = len(C)
    K = np.r_[[0.0] * 3, np.arange(m - 2), [m - 3.0] * 3]
    t = np.linspace(0, m - 3 - 1e-9, n)
    out = np.zeros((n, 2))
    for i, x in enumerate(t):
        k = min(int(x), m - 4) + 3
        d = [C[j + k - 3].copy() for j in range(4)]
        for r in range(1, 4):
            for j in range(3, r - 1, -1):
                a = (x - K[j + k - 3]) / (K[j + 1 + k - r] - K[j + k - 3])
                d[j] = (1 - a) * d[j - 1] + a * d[j]
        out[i] = d[3]
    return out


def reach_edge(root, ang, edge):
    """Length of a ray from root at ang (degrees) to the free edge."""
    a = np.radians(ang)
    u = np.array([np.cos(a), np.sin(a)])
    q = edge - np.array(root[:2])
    c = u[0] * q[:, 1] - u[1] * q[:, 0]
    al = q @ u
    best = None
    for i in np.where(c[:-1] * c[1:] <= 0)[0]:
        f = c[i] / (c[i] - c[i + 1] + 1e-15)
        l = al[i] + f * (al[i + 1] - al[i])
        if l > 0:
            best = l if best is None else max(best, l)
    assert best is not None, (root, ang)
    return best


# ---------------------------------------------------------------- GLB
def write_glb(path, name, patches, images, material):
    pos, nrm, tan, uv, col, idx, k = [], [], [], [], [], [], 0
    for p in patches:
        n = p.V.shape[0] * p.V.shape[1]
        pos.append(p.V.reshape(-1, 3))
        nrm.append(p.N.reshape(-1, 3))
        tan.append(np.concatenate([p.T, p.W[..., None]], -1).reshape(-1, 4))
        uv.append(p.UV.reshape(-1, 2))
        col.append(np.clip(p.C, 0, 1).reshape(-1, 4))
        idx.append(p.F + k)
        k += n
    A = [np.concatenate(a).astype('<f4') for a in (pos, nrm, tan, uv, col)]
    I = np.concatenate(idx).astype('<u4').ravel()
    blob, views, acc = b'', [], []

    def add(data, target=None):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4)
        v = dict(buffer=0, byteOffset=len(blob), byteLength=len(data))
        if target:
            v['target'] = target
        views.append(v)
        blob += data
        return len(views) - 1

    for a, ty in zip(A, ('VEC3', 'VEC3', 'VEC4', 'VEC2', 'VEC4')):
        d = dict(bufferView=add(a.tobytes(), 34962), componentType=5126, count=len(a), type=ty)
        if not acc:
            d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(d)
    acc.append(dict(bufferView=add(I.tobytes(), 34963), componentType=5125, count=len(I), type='SCALAR'))
    imgs = [dict(bufferView=add(d), mimeType=m, name=n) for n, m, d in images]
    g = dict(
        asset=dict(version='2.0', generator='reef-tank fishlib'),
        scene=0,
        scenes=[dict(nodes=[0])],
        nodes=[dict(mesh=0, name=name)],
        meshes=[
            dict(
                name=name,
                primitives=[
                    dict(
                        attributes=dict(POSITION=0, NORMAL=1, TANGENT=2, TEXCOORD_0=3, COLOR_0=4),
                        indices=5,
                        material=0,
                    )
                ],
            )
        ],
        materials=[material],
        accessors=acc,
        bufferViews=views,
    )
    if imgs:
        g.update(
            images=imgs,
            textures=[dict(source=i, sampler=0) for i in range(len(imgs))],
            samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)],
        )
    blob += b'\0' * (-len(blob) % 4)
    g['buffers'] = [dict(byteLength=len(blob))]
    j = json.dumps(g, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(
            struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob))
            + struct.pack('<II', len(j), 0x4E4F534A)
            + j
            + struct.pack('<II', len(blob), 0x004E4942)
            + blob
        )
    return len(I) // 3, k
