"""What shape.py and wear.py both do to a rock held as a signed distance volume: D (mm, negative inside) with
cells of h mm, the first one at grid position lo. own = which brick each cell came from, 250 and up for
tunnels and tubes."""

from lib import *

RELIEF_MM = 46.0  # width of the relief tile as it was scanned


def smin(a, b, k):
    """the smaller of two distances, rounded over k mm where they meet"""
    t = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * t - k * t * (1 - t)


def capsule(p, a, b, ra, rb, flat):
    """distance to a rod from a to b with end radii ra and rb, pressed to `flat` of its height"""
    a, b = np.array(a, np.float32), np.array(b, np.float32)
    s = np.array([1, 1, 1 / flat], np.float32)
    p, a, b = p * s, a * s, b * s
    d = b - a
    t = np.clip((p - a) @ d / max(d @ d, 1e-6), 0, 1)
    return (np.linalg.norm(p - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)) * min(flat, 1)


def box_points(lo, size, h):
    """the middle of every cell of a box, in mm"""
    axes = [(np.arange(n) + o) * h for n, o in zip(size, lo)]
    return np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3).astype(np.float32)


def curve(p, r, n=8):
    """a polyline and its radii, resampled to n points"""
    p = np.array(p, float)
    t = np.linspace(0, len(p) - 1, n)
    i = np.arange(len(p))
    return np.stack([np.interp(t, i, p[:, k]) for k in range(3)], 1), np.interp(t, i, r)


def tube(D, own, lo, h, points, radii, wander=0.35, seed=0, k=1.5, carve=True, idx=250):
    """cut a tube of wandering radius along the points out of D (or add it), in place"""
    points = np.array(points, float)
    radii = np.array(radii, float)
    widest = radii.max()
    l = np.maximum(np.floor((points.min(0) - widest * 1.8) / h).astype(int) - lo, 0)
    u = np.minimum(np.ceil((points.max(0) + widest * 1.8) / h).astype(int) - lo, D.shape)
    if (u - l < 2).any():
        return
    X = box_points(l + lo, u - l, h)
    if wander:
        shift = np.stack([vnoise(X, widest * 1.6, seed + i) - 0.5 for i in range(3)], 1)
        X = X + (shift * widest * 2 * wander).astype(np.float32)
    d = np.full(len(X), 1e3, np.float32)
    for a, b, ra, rb in zip(points[:-1], points[1:], radii[:-1], radii[1:]):
        d = np.minimum(d, capsule(X, a, b, ra, rb, 1))
    d = d.reshape(u - l)
    s = tuple(slice(a, b) for a, b in zip(l, u))
    e = D[s]
    if carve:
        own[s] = np.where(-d > e, idx, own[s])
        D[s] = -smin(-e, d, k)
    else:
        own[s] = np.where(d < e, idx, own[s])
        D[s] = smin(e, d, k)


def surface(D, lo, h, step=3):
    """points on the skin, one per (step * h) mm square, and their normals"""
    v = Vol(down(np.clip(D, -4, 4), step), np.round(lo / step), h * step)
    P, F = polys(v, 4)
    return P, normals(P, F)


def relief_tile():
    """height map of the Goniastrea underside, tiling, in mm: real scan detail for every bare face"""
    P = np.load(CACHE / 'brick_gon_under.npz')['P']
    n = 512
    g = np.full((n, n), -30, np.float32)
    ij = np.clip(((P[:, :2] + [8, 0]) / RELIEF_MM + 0.5) * n, 0, n - 1).astype(int)
    np.maximum.at(g, (ij[:, 1], ij[:, 0]), P[:, 2])
    for _ in range(6):  # fill the holes from their edges
        q = g < -9
        m = blur((~q)[None].astype(np.float32), 1, 1)[0]
        w = blur(np.where(q, 0, g)[None], 1, 1)[0]
        g[q] = np.where(m[q] > 1e-3, w[q] / np.maximum(m[q], 1e-3), -30)
    g = np.maximum(g, -9)
    w = np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1]) / 90.0)
    W = np.minimum(w[:, None], w[None])
    g = g - g.mean()
    T = W * g + (1 - W) * np.roll(g, (n // 2, n // 2), (0, 1))
    T -= blur(T[None], 80, 2)[0]
    return np.clip(T, -6, 5)


def relief_at(sel, D, lo, h, size, shift):
    """relief in mm at the cells `sel`, laid on from three sides by the smoothed normal; one tile is size *
    RELIEF_MM wide"""
    X = ((np.stack(np.unravel_index(sel, D.shape), 1) + lo) * h).astype(np.float32)
    smooth = Vol(blur(down(np.clip(D, -6, 6), 2), 4, 2), np.round(lo / 2), h * 2)
    step = np.eye(3, dtype=np.float32) * (2 * h)
    N = np.stack([smooth.sample(X + e) - smooth.sample(X - e) for e in step], 1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    w = np.abs(N) ** 4
    w /= w.sum(1, keepdims=True)
    T = relief_tile()
    sides = [X[:, [(i + 1) % 3, (i + 2) % 3]] / (RELIEF_MM * size) + shift * i for i in range(3)]
    return X, sum(w[:, i] * sample_uv(T, uv) for i, uv in enumerate(sides))
