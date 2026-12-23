"""Mesh generators for the tank hardware. Everything is (V, F) in MILLIMETRES, y up, front +z."""

import numpy as np, mathutils
from mathutils.geometry import delaunay_2d_cdt

np.seterr(all='ignore')
TAU = 2 * np.pi


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def weld(V, F, eps=1e-4):
    q = np.round(V / eps).astype('i8')
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    F = inv.reshape(-1)[F]
    ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
    F = F[ok]
    used = np.zeros(len(first), bool)
    used[F] = True
    idx = np.cumsum(used) - 1
    return V[first][used], idx[F]


def outward(V, F):
    p = V[F] - V.mean(0)
    vol = np.einsum('ij,ij->i', p[:, 0], np.cross(p[:, 1], p[:, 2])).sum()
    return F if vol > 0 else F[:, ::-1]


def grid(P, close_u=False, close_v=False):
    """P (nu, nv, 3) -> welded V, F"""
    nu, nv = P.shape[:2]
    I = np.arange(nu * nv).reshape(nu, nv)
    if close_u:
        I = np.vstack([I, I[:1]])
    if close_v:
        I = np.hstack([I, I[:, :1]])
    a, b, c, d = I[:-1, :-1].ravel(), I[1:, :-1].ravel(), I[1:, 1:].ravel(), I[:-1, 1:].ravel()
    F = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    return weld(P.reshape(-1, 3), F)


def merge(parts):
    V, F, n = [], [], 0
    for v, f in parts:
        V.append(v)
        F.append(f + n)
        n += len(v)
    return np.concatenate(V), np.concatenate(F)


def fillet(pts, rad, closed=True, seg=3, maxlen=2.5):
    """2D polyline with rounded corners (rad per point), long runs subdivided."""
    P = np.array(pts, 'f8')
    n = len(P)
    rad = np.broadcast_to(rad, n)
    out = []
    for i in range(n):
        if not closed and (i == 0 or i == n - 1):
            out.append(P[i])
            continue
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        u, v = unit(a - b), unit(c - b)
        th = np.arccos(np.clip(u @ v, -1, 1))
        r = rad[i]
        if r <= 0 or th > np.pi - 0.05 or th < 0.05:
            out.append(b)
            continue
        d = min(r / np.tan(th / 2), np.linalg.norm(a - b) * 0.499, np.linalg.norm(c - b) * 0.499)
        r = d * np.tan(th / 2)
        o = b + unit(u + v) * r / np.sin(th / 2)
        s, e = b + u * d, b + v * d
        a0 = np.arctan2(*(s - o)[::-1])
        a1 = np.arctan2(*(e - o)[::-1])
        da = (a1 - a0 + np.pi) % TAU - np.pi
        out += [
            o + r * np.array([np.cos(a0 + da * t), np.sin(a0 + da * t)]) for t in np.linspace(0, 1, seg + 1)
        ]
    res = []
    m = len(out)
    for i in range(m if closed else m - 1):
        a, b = out[i], out[(i + 1) % m]
        L = np.linalg.norm(b - a)
        if L < 1e-5:
            continue
        k = max(1, int(np.ceil(L / maxlen)))
        res += [a + (b - a) * t / k for t in range(k)]
    if not closed:
        res.append(out[-1])
    return np.array(res)


def revolve(profile, n, closed=False, origin=(0, 0, 0), axis=(0, 0, 1), rfun=None):
    """profile [(r, a)] revolved about axis. rfun(theta, r, a)->r for lobes / mould lines / knurls."""
    p = np.asarray(profile, 'f8')
    th = np.linspace(0, TAU, n, endpoint=False)
    w = unit(np.array(axis, 'f8'))
    e1 = unit(np.cross([0, 1, 0] if abs(w[1]) < 0.9 else [1, 0, 0], w))
    e2 = np.cross(w, e1)
    r = np.repeat(p[:, :1], n, 1)
    a = np.repeat(p[:, 1:2], n, 1)
    T = np.broadcast_to(th, r.shape)
    if rfun is not None:
        r = np.where(r > 1e-6, rfun(T, r, a), 0)
    P = (
        np.array(origin)
        + r[..., None] * (np.cos(T)[..., None] * e1 + np.sin(T)[..., None] * e2)
        + a[..., None] * w
    )
    V, F = grid(P, close_u=closed, close_v=True)
    return V, outward(V, F)


def parting(height=0.18, at=(0.0, np.pi), width=0.05):
    return lambda T, r, a: (
        r + height * sum(np.exp(-(((np.angle(np.exp(1j * (T - t)))) / width) ** 2)) for t in at)
    )


def resample(path, step):
    path = np.asarray(path, 'f8')
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    n = max(2, int(np.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, path[:, k]) for k in range(3)], 1)


def spline(ctrl, step=1.0):
    P = np.asarray(ctrl, 'f8')
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1 : i + 3]
        t = np.linspace(0, 1, 40, endpoint=False)[:, None]
        out.append(
            0.5
            * (
                2 * p1
                + (p2 - p0) * t
                + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                + (3 * p1 - p0 - 3 * p2 + p3) * t**3
            )
        )
    out.append(P[-2:-1])
    return resample(np.vstack(out), step)


def frames(path, up=None):
    t = unit(np.gradient(path, axis=0))
    if up is not None:
        n = unit(up - t * (up * t).sum(1)[:, None])
        return t, n, np.cross(t, n)
    n = np.zeros_like(path)
    n[0] = unit(np.cross(t[0], [1, 0, 0] if abs(t[0, 0]) < 0.9 else [0, 1, 0]))
    for i in range(1, len(path)):
        n[i] = unit(n[i - 1] - t[i] * (n[i - 1] @ t[i]))
    return t, n, np.cross(t, n)


def loft(loops):
    """list of closed loops (k,3), capped with centre points."""
    L = np.array(loops)
    c0 = np.repeat(L[0].mean(0)[None, None], L.shape[1], 1)
    c1 = np.repeat(L[-1].mean(0)[None, None], L.shape[1], 1)
    V, F = grid(np.concatenate([c0, L, c1]), close_v=True)
    return V, outward(V, F)


def tube(path, radius, n=10, round_ends=True):
    path = np.asarray(path, 'f8')
    r = np.broadcast_to(radius, len(path)).astype('f8')
    t, a, b = frames(path)
    th = np.linspace(0, TAU, n, endpoint=False)
    ring = lambda i, c, rr: c + rr * (np.cos(th)[:, None] * a[i] + np.sin(th)[:, None] * b[i])
    loops = [ring(i, path[i], r[i]) for i in range(len(path))]
    if round_ends:
        cap = lambda i, s: [
            ring(i, path[i] + s * t[i] * r[i] * np.sin(q), r[i] * np.cos(q)) for q in (np.pi / 6, np.pi / 3)
        ]
        loops = cap(0, -1)[::-1] + loops + cap(-1, 1)
    return loft(loops)


def sweep(path, section, up):
    """2D section (k,2) as (side, up) swept along path, capped."""
    t, n, b = frames(path, up)
    return loft([p + section[:, :1] * b[i] + section[:, 1:] * n[i] for i, p in enumerate(path)])


def rect(w, h, r, seg=2, maxlen=2.0):
    return fillet(
        [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], r, seg=seg, maxlen=maxlen
    )


def slab(outline, thick, bev, spacing=2.4, seg=3, zfun=None):
    """Extrude a CCW 2D loop from z=0 to thick with quarter-round edges both sides."""
    P = np.asarray(outline, 'f8')
    n = len(P)
    en = unit(
        np.stack([(np.roll(P, -1, 0) - P)[:, 1], -(np.roll(P, -1, 0) - P)[:, 0]], 1)
    )  # outward edge normals
    m = en + np.roll(en, 1, 0)
    m /= np.maximum((m * en).sum(1), 0.5)[:, None]  # miter
    rings = []
    for k in range(seg + 1):
        a = k / seg * np.pi / 2
        rings.append((bev * (1 - np.sin(a)), thick - bev * (1 - np.cos(a))))
    prof = rings[::1]
    prof = prof[::-1]  # side top .. face top
    low = [(o, thick - z) for o, z in prof]  # mirrored
    side = [(0, z) for z in np.linspace(bev, thick - bev, max(2, int((thick - 2 * bev) / spacing) + 2))[1:-1]]
    prof = low[::-1] + side + prof
    loops = [np.c_[P - m * o, np.full(n, z)] for o, z in prof]
    V, F = grid(np.array(loops), close_v=True)
    inner = P - m * bev
    x0, y0 = inner.min(0)
    x1, y1 = inner.max(0)
    g = []
    for j, y in enumerate(np.arange(y0, y1, spacing * 0.87)):
        for x in np.arange(x0 + (j % 2) * spacing / 2, x1, spacing):
            g.append((x, y))
    g = np.array(g)
    A, B = inner, np.roll(inner, -1, 0)
    d = B - A
    u = np.clip(((g[:, None] - A) * d).sum(2) / np.maximum((d * d).sum(1), 1e-12), 0, 1)
    dist = np.linalg.norm(g[:, None] - A - u[..., None] * d, axis=2).min(1)
    cond = (A[:, 1] > g[:, None, 1]) != (B[:, 1] > g[:, None, 1])
    xi = A[:, 0] + (g[:, None, 1] - A[:, 1]) * d[:, 0] / np.where(d[:, 1] == 0, 1e-12, d[:, 1])
    ins = (cond & (g[:, None, 0] < xi)).sum(1) % 2 == 1
    g = g[ins & (dist > spacing * 0.55)]
    pts = [mathutils.Vector(p) for p in np.vstack([inner, g])]
    r = delaunay_2d_cdt(pts, [], [list(range(n))], 1, 1e-6)
    Q = np.array([v[:] for v in r[0]])
    T = np.array(r[2])
    cr = (lambda a, b: a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0])(
        Q[T[:, 1]] - Q[T[:, 0]], Q[T[:, 2]] - Q[T[:, 0]]
    )
    T = np.where((cr > 0)[:, None], T, T[:, ::-1])
    front = (np.c_[Q, np.full(len(Q), float(thick))], T)
    back = (np.c_[Q, np.zeros(len(Q))], T[:, ::-1])
    V, F = weld(*merge([(V, F), front, back]), eps=1e-3)
    return V, outward(V, F)


# ---- value noise
def _hash(i, seed):
    h = (
        i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 1274126177 + seed * 982451653
    ) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1103515245) & 0xFFFFFFFF
    return (h ^ (h >> 16)) / 2**32


def noise(P, seed):
    i = np.floor(P).astype('i8')
    f = P - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in np.ndindex(2, 2, 2):
        w = np.prod(np.where(np.array(c), f, 1 - f), axis=1)
        out = out + w * _hash(i + np.array(c), seed)
    return out
