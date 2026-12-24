"""Fish builder: station table -> lofted body with a modelled head, rayed fins, eyes,
baked 2048 textures and a GLB. Species-independent; see assets/fish2/species/clownfish.py.

Working space is (s, v, w) in standard lengths: s from snout to tail, v up, w to the
fish's RIGHT. out() converts to the contract's frame: nose +x, y up, metres.

Every part is a Patch: a dense position grid (one sample per texel) and a coarse vertex
grid sampled from it. The normal map is the exact difference between the two.
"""

import json, struct
import numpy as np

TEX = 2048
PAD = 5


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

    def __init__(s, name, P, us, vs, colour, ref, wrap=False, P_mesh=None):
        s.name, s.P, s.us, s.vs = name, P, np.asarray(us), np.asarray(vs)
        s.colour, s.ref, s.wrap = colour, ref, wrap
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
        N = N * s.sign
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

    def bake(s, out):
        """Tangent-space normal map of the dense surface over the coarse mesh."""
        N = grid_normals(out(s.P)) * s.sign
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
        s = np.r_[-0.005, s, 1.028, 1.062]
        z = lambda a, k1, k2: np.r_[0.0, a, a[-1] * k1, a[-1] * k2]
        top, bot, hw = z(top, 0.99, 0.93), z(bot, 0.99, 0.93), z(hw, 0.62, 0)
        r = (top + bot) / 4 + hw / 2
        a = np.r_[0, np.cumsum(np.hypot(np.diff(s), np.diff(r)))]
        b.a, b.s, b.top, b.bot, b.hw = a, s, top, bot, hw
        b.U, b.PHI = texel_params('body')
        b._eval()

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
        return np.stack([s, h * r * d, hw * r * c], -1)

    def _eval(b):
        sp, m = b.sp, b.sp.MOUTH
        t = np.clip(b.U, 0, 1)
        phi = b.PHI * 2 * np.pi - np.pi / 2  # seam on the belly
        tp = 0.035  # share of u inside the mouth
        amax = b.a[-1]
        kt = np.array([tp, 0.20, 0.50, 1.0])
        kr = np.array([m['gap'], 0.055, b.a_of_s(0.31), amax])
        rho = pchip(kt, kr, t)
        c = m['half'] * np.exp(-((rho / 0.17) ** 2))
        cp, sn = np.cos(phi), np.sin(phi)
        py = np.sqrt(rho**2 + c**2) * cp
        pz = rho * sn
        near = np.exp(-((rho / 0.05) ** 2))
        pz = pz + near * (m['v'] - m['droop'] * (py / m['half']) ** 2)
        P = b.surf(py, pz)
        h = np.where(
            P[..., 1] > 0, b.top_at(P[..., 0]), b.bot_at(P[..., 0])
        )  # the tail base ends in a rounded fan, not a straight cut
        P[..., 0] -= (
            0.050 * np.clip((P[..., 0] - 0.985) / 0.077, 0, 1) ** 2 * np.clip(P[..., 1] / h, -1, 1) ** 2
        )
        k = np.clip((tp - t) / tp, 0, 1)  # mouth pocket
        P[..., 0] += 0.030 * k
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
        micro = sp.micro(b) * (1 - smooth(0, 0.1, k))
        b.P = b.Pm + N * micro[..., None]

    def a_of_s(b, s):
        return np.interp(s, b.s, b.a)

    def scales(b):
        """Overlapping scales on a lattice that follows the body and tightens to the tail."""
        step = np.linalg.norm(np.diff(b.P0, axis=0), axis=-1)
        arc = np.concatenate([np.zeros((1, b.P0.shape[1])), np.cumsum(step, 0)])
        phi = b.phi[:, 0]
        W = np.zeros_like(arc)
        i0, it, i1 = (np.argmin(abs(phi - v)) for v in (0, np.pi / 2, np.pi))
        W = np.where((phi < np.pi / 2)[:, None], arc - arc[i0], arc[i1] - arc)
        b.g_s = np.linspace(0.2, 1, 60)
        js = [np.argmin(abs(b.s0[i0] - x)) for x in b.g_s]
        b.g_top, b.g_bot = W[it - 1, js], -W[0, js]  # girth from the mid-side to the back and belly
        return b.lattice(b.s0, W, (phi < np.pi / 2)[:, None] * 1)

    def scales_on(b, P):
        """The same lattice carried off the body on to a median fin."""
        s, v = P[..., 0], P[..., 1]
        q = np.clip(s, 0.2, 1)
        top, bot = b.top_at(q), b.bot_at(q)
        up = np.minimum(v / top, 1) * np.interp(q, b.g_s, b.g_top) + np.maximum(v - top, 0)
        dn = np.minimum(-v / bot, 1) * np.interp(q, b.g_s, b.g_bot) + np.maximum(-v - bot, 0)
        return b.lattice(s, np.where(v > 0, up, -dn), 1)

    def lattice(b, s, W, side):
        sp = b.sp
        g = np.linspace(-0.01, 1.25, 2400)
        pitch = sp.SCALE['pitch'] * pchip(sp.SCALE['s'], sp.SCALE['size'], g)
        cum = np.r_[0, np.cumsum(np.diff(g) / ((pitch[1:] + pitch[:-1]) / 2))]
        X = np.interp(s, g, cum)
        pt = np.interp(s, g, pitch)
        W = W / pt
        rowh, R = 0.56, 0.80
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
                cx = i + off + 0.05 * np.sin(h * 1.7)
                x, y = X - cx, W - j * rowh
                dist = np.hypot(x, y * (1 + 0.10 * np.sin(h * 0.9)))
                ok = (dist < R) & (cx < best)
                best = np.where(ok, cx, best)
                du = np.where(ok, x, du)
                dw = np.where(ok, y, dw)
                e = np.where(ok, 1 - dist / R, e)
                ident = np.where(ok, h, ident)
        rnd = np.modf(np.abs(np.sin(ident * 12.9898) * 43758.5453))[0]
        return dict(X=X, W=W, du=du, dw=dw, edge=e, rnd=rnd, pitch=pt, R=R)

    def patch(b):
        n = b.sp.MESH
        t = np.r_[
            np.linspace(0, 0.035, 4)[:-1],
            np.linspace(0.035, 0.20, n['lips'])[:-1],
            np.linspace(0.20, 0.50, n['head'])[:-1],
            np.linspace(0.50, 1, n['trunk']),
        ]
        v = np.linspace(0, 1, n['around'] + 1)
        col = np.zeros(b.P.shape[:2] + (4,))
        e = smooth(0.0, 0.055, b.s0 - (1.0 - 0.02 * np.clip(b.v0 / 0.09, -1, 1) ** 2))
        col[..., 0] = 0.9 * e
        col[..., 3] = 0.06 + 0.14 * e  # the tail base thins into the fin: light starts to pass
        return Patch('body', b.P, t, v, col, lambda V: V * [0, 1, 1], wrap=True, P_mesh=b.Pm)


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
        cols=4,
        seg=0.0085,
        rows=10,
        trans=(0.12, 0.80),
        rod=0.0019,
        ridge=(0.0, 0.16),
        oval=False,
        seed=1,
    ):
        f.name, f.id, f.rays = name, fid, rays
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
        for e, x, a, b in (
            (0, q, 0, 1),
            (n - 1, n - 1 - q, n - 1, n - 2),
        ):  # the outline leaves an outer soft ray along the ray itself, so the corner is round
            if not rays[e]['spine']:
                y = np.clip(x, 0, 1)
                L = L + (rays[b]['len'] - rays[a]['len']) * (np.sqrt(y) - y) * (1 - y)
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
            1 + 0.40 * nrng.uniform(-1, 1, n)[np.floor(np.clip(q, 0, n - 1.001)).astype(int)]
        )
        lobe = 0.5 + 0.5 * np.cos(np.pi * k)
        lobe = np.where(sp > 0.5, 0.35 * (1 - k**2) + 0.65 * lobe, lobe)
        m = 1 - notch * lobe + 0.009 * jit * (1 - sp)
        f.len = L * m
        Nq = unit(crom([nrm(j) for j in range(n)], q))
        f.Nq = Nq
        amp, wn, ph = wave
        fold = (
            amp * p**1.5 * np.sin(2 * np.pi * (wn * q / (n - 1) + ph + 0.10 * p))
            + pleat * p * np.cos(np.pi * q) * (1 + 0.5 * jit)
            + 0.35 * amp * p**2 * np.sin(2 * np.pi * (wn * 2.7 * q / (n - 1) + ph * 3))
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
        rodp = np.sqrt(np.maximum(1 - (br / (1.25 * w)) ** 2, 0))
        f.ray = np.exp(-((br / (1.1 * w)) ** 2))
        coarse = np.exp(-((ax / (0.18 * f.gap)) ** 2)) * (1 - 0.75 * s1)
        f.coarse = coarse
        grow = smooth(*ridge, p)  # ridges rise out of a fleshy base
        joints = 0.5 + 0.5 * np.cos(2 * np.pi * f.len * p / 0.0065)
        f.joint = np.where(near_sp, 0, smooth(0.80, 1, joints) * smooth(0.12, 0.3, p))
        base = root_t * (1 - p) ** 3 + 0.0016 * (1 - p) + 0.0005
        if oval:
            base = base * (0.1 + 0.9 * np.clip(4 * q * (n - 1 - q) / (n - 1) ** 2, 0, 1) ** 0.7)
        th_mesh = base / 2 + w * 0.75 * coarse * grow * smooth(0, 0.04, 1 - p)
        fibre = (
            0.000006
            * np.sin(2 * np.pi * (f.q * 7 + 0.35 * noise(mid, 14, seed + 7)))
            * (1 - f.ray)
            * smooth(0.05, 0.3, p)
        )
        th_hi = (
            base / 2 + w * 0.80 * np.maximum(rodp, 0.25 * f.ray) * (1 - 0.16 * f.joint * f.ray) * grow + fibre
        )
        shut = smooth(0.006, 0.05, 1 - p) * smooth(0.02, 0.15, np.minimum(q, n - 1 - q))
        f.mid = mid  # both sheets share their rim, so the fin is closed
        f.hi, f.lo = (
            mid + Nq * (th_hi)[..., None],
            [mid + Nq * (sg * th_mesh * shut)[..., None] for sg in (1, -1)],
        )
        f.d_edge = f.to_outline(mid)
        col = np.zeros(q.shape + (4,))
        col[..., 0] = 1
        col[..., 1] = p**1.15
        col[..., 2] = fid / 7
        thin = trans[0] + (trans[1] - trans[0]) * smooth(
            0.08, 0.75, p
        )  # light through: per vertex between rays, per texel round every branch
        col[..., 3] = thin * (1 - 0.68 * coarse)
        f.clear = thin * (1 - 0.68 * f.ray)
        # more columns where the tip runs far between two rays, so no outline has corners
        tip = mid[np.argmax(p[:, 0])]
        run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(tip, axis=0), axis=1))]
        at = np.interp(range(n), q[0], run)
        cnt = np.maximum(cols, np.ceil(np.diff(at) / seg)).astype(int)

        def place(g, c):  # crowd the columns towards an outer soft ray, where the outline turns
            x = np.arange(1, c + 1) / c
            return (
                x**1.6
                if g == 0 and not rays[0]['spine']
                else 1 - (1 - x) ** 1.6
                if g == n - 2 and not rays[-1]['spine']
                else x
            )

        f.colour = col
        f.us = np.r_[0, np.concatenate([g + place(g, c) for g, c in enumerate(cnt)]) / (n - 1)]
        f.vs = 1 - np.linspace(1, 0, rows) ** 1.0
        f.vs = np.unique(np.r_[f.vs, 0.03])

    def to_outline(f, mid, k=4):
        """Distance from every texel to the free outline (tip and both outer rays), SL."""
        ok = f.p[:, 0] > 0.02
        ring = np.concatenate([mid[ok, 0][::-1][::4], mid[PAD][::4], mid[ok, -1][::4]])
        h, w = f.p.shape
        a, b = np.r_[0:h:k, h - 1], np.r_[0:w:k, w - 1]
        Q = mid[np.ix_(a, b)]
        A, B = ring[:-1], ring[1:] - ring[:-1]
        BB = np.maximum((B * B).sum(1), 1e-14)
        d = np.empty(Q.shape[:2])
        for i, row in enumerate(Q):
            r = row[:, None] - A
            t = np.clip((r * B).sum(-1) / BB, 0, 1)
            d[i] = np.sqrt(((r - t[..., None] * B) ** 2).sum(-1).min(1))
        d = np.stack([np.interp(np.arange(w), b, x) for x in d])
        i = np.clip(np.searchsorted(a, np.arange(h), 'right') - 1, 0, len(a) - 2)
        t = ((np.arange(h) - a[i]) / (a[i + 1] - a[i]))[:, None]
        return d[i] * (1 - t) + d[i + 1] * t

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


# ---------------------------------------------------------------- eye
class Eye:
    """Iris sloping up to the pupil and the lens standing out through it, which is what a
    fish eye shows under water. The clear cornea dome is a second, optional mesh."""

    def __init__(e, body, side):
        c = body.sp.EYE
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
        e.r = np.clip(V, 0, 1) * 1.06
        pr = c['pupil']
        b = c['bulge'] * c['dia']
        rr = [0, 0.5 * pr, 0.85 * pr, pr, pr * 1.05, pr * 1.18, 0.80, 0.93, 1.0, 1.06]
        hh = [b * 0.86, b * 0.78, b * 0.66, b * 0.52, b * 0.49, b * 0.44, b * 0.22, 0.0004, -0.0040, -0.0160]
        h = pchip(rr, hh, e.r)
        e.P = e.place(e.r, h)
        e.C = c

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
                [0, 0.3 * pr, 0.6 * pr, 0.85 * pr, pr, 1.05 * pr, 1.18 * pr, 0.80, 0.87, 0.93, 1.0, 1.06]
            )
            / 1.06
        )
        return Patch('eye', e.P, np.linspace(0, 1, 33), v, col, lambda V: np.broadcast_to(ref, V.shape))

    def cornea(e):
        b = e.C['bulge'] * e.C['dia'] * 1.12
        r = np.clip(e.r / 1.06, 0, 1)
        P = e.place(r * 0.97, -0.0010 + b * (1 - r**2.4))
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
