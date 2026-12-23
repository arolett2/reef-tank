"""assets/common/coral_prep.py plus feet that fit the rock (config keys `root`, `droop`, `tone`; without them it does what the common script does).
Museum scan -> living coral asset, as docs/ASSETS.md asks. One coral per run, two to four minutes:
  Blender -b --factory-startup --python-exit-code 1 -P assets/mussa/rooted/prep.py -- <name>        (needs assets/<name>/ground.npz from ground.py)
Settings live in assets/<name>/config.json. Lengths in configs are millimetres at final size.
The scan is cut free of its plinth, rebuilt as one smooth surface through a distance field (which removes folds, flakes and facets),
clothed in tissue, given a new texture atlas, and the scan's own fine detail is carried across by position.
Then render the evidence with assets/common/turntable.py."""

import os, sys, json, struct, time, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'common'))
from flesh import *
import root as RT
import bmesh

MM = 1e-3
T0 = time.time()


def log(*a):
    print(f'PREP {time.time() - T0:5.1f}s', *a, flush=True)


# ---------------------------------------------------------------- cutting and mending
def rot(axis, deg):
    return np.array(mathutils.Matrix.Rotation(np.radians(deg), 3, axis))


def plinth_plane(V, F, lum, hint):
    """top face of the black museum block: densest dark plane facing `hint`"""
    fn = face_normals(V, F)
    A = np.linalg.norm(fn, axis=1) / 2
    fn = unit(fn)
    u = unit(np.array(hint, 'f8'))
    c = V[F].mean(1)
    g = (lum < 0.2) & (fn @ u > 0.985)
    h, b = np.histogram(c[g] @ u, 400, weights=A[g])
    k = h.argmax()
    m = g & (np.abs(c @ u - b[k]) < 1.5 * MM)
    u = unit((fn[m] * A[m][:, None]).sum(0))
    return u, np.average(c[m] @ u, weights=A[m])


def clip_below(V, F, UV, y):
    """exact plane cut at height y, keeping what is above"""
    me = new_object('c', V, F, UV).data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.bisect_plane(
        bm,
        geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
        dist=1e-7,
        plane_co=(0, y, 0),
        plane_no=(0, 1, 0),
        clear_inner=True,
    )
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return from_object(me)


def drop_small(V, F, UV, frac=0.02):
    lab = components(len(V), F)[F[:, 0]]
    u, c = np.unique(lab, return_counts=True)
    keep = np.isin(lab, u[c > frac * len(F)])
    V, F2 = compact(V, F[keep])
    return V, F2, UV[keep]


def boundary_loops(F):
    d = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    k = d[:, 0] * (1 << 32) + d[:, 1]
    r = d[:, 1] * (1 << 32) + d[:, 0]
    b = d[~np.isin(k, r)]
    nxt = {}
    for a, c in b:
        nxt.setdefault(int(a), []).append(int(c))
    loops = []
    while nxt:
        s = next(iter(nxt))
        path = [s]
        seen = {s: 0}
        while path[-1] in nxt:
            c = nxt[path[-1]].pop()
            nxt[path[-1]] or nxt.pop(path[-1])
            if c in seen:
                i = seen[c]
                loops.append(path[i:])
                [seen.pop(q) for q in path[i + 1 :]]
                path = path[: i + 1]
            else:
                seen[c] = len(path)
                path.append(c)
            if len(path) == 1 and path[0] not in nxt:
                break
    return [l for l in loops if len(l) > 2]


def mend(V, F, UV, box, texel, step, bulge=0.0):
    """close every hole with rings of new surface, relaxed so it meets its rim without a crease; the new texture is laid into `box`, the atlas area the plinth used"""
    loops = sorted(boundary_loops(F), key=len, reverse=True)
    new = np.zeros(len(F), bool)
    info = []
    x0, y0, side = box
    cx, cy = x0 + side / 2, y0 + side / 2
    for l in loops:
        l = np.array(l)[::-1]
        n = len(l)
        P = V[l]
        c = P.mean(0)
        R = np.linalg.norm(P - c, axis=1)
        m = int(np.clip(np.ceil(R.mean() / step), 1, 60))
        base = len(V)
        s = 1 - np.arange(1, m + 1) / (m + 0.35)
        ring = c + (P - c)[None] * s[:, None, None]
        V = np.concatenate([V, ring.reshape(-1, 3), c[None]])
        idx = np.concatenate([l[None], base + np.arange(m * n).reshape(m, n)])
        i, j = idx[:-1], idx[1:]
        A = np.stack([i, np.roll(i, -1, 1), j], -1).reshape(-1, 3)
        B = np.stack([np.roll(i, -1, 1), np.roll(j, -1, 1), j], -1).reshape(-1, 3)
        C = np.stack([idx[-1], np.roll(idx[-1], -1), np.full(n, base + m * n)], -1)
        ang = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(P, -1, 0) - P, axis=1))])
        ang = 2 * np.pi * ang / ang[-1]
        rr = min(side * 0.47, R.mean() / texel)
        sr = np.concatenate([[1], s]) * rr

        def uvat(ri, k):
            return np.stack([cx + sr[ri] * np.cos(ang[k]), cy + sr[ri] * np.sin(ang[k])], -1)

        ri, k = [q.ravel() for q in np.meshgrid(np.arange(m), np.arange(n), indexing='ij')]
        uA = np.stack([uvat(ri, k), uvat(ri, k + 1), uvat(ri + 1, k)], 1)
        uB = np.stack([uvat(ri, k + 1), uvat(ri + 1, k + 1), uvat(ri + 1, k)], 1)
        k = np.arange(n)
        uC = np.stack([uvat(np.full(n, m), k), uvat(np.full(n, m), k + 1), np.tile([cx, cy], (n, 1))], 1)
        F = np.concatenate([F, A, B, C])
        UV = np.concatenate([UV, uA, uB, uC])
        new = np.concatenate([new, np.ones(2 * m * n + n, bool)])
        info.append((n, R.mean() / MM))
        free = np.arange(base, len(V))
        lp = Lap1(len(V), np.concatenate([A, B, C]))
        for _ in range(250):
            V[free] = lp.avg(V)[free]
        if bulge:  # carry the slope of the rim into the patch
            loc = Lap1(len(V), F[np.isin(F, np.concatenate([l, free])).any(1)])
            for _ in range(400):
                d = loc.avg(V) - V
                V[free] += 0.45 * bulge * (d - loc.avg(d))[free] * 1.0
    return V, F, UV, new, info


# ---------------------------------------------------------------- resolution
def split_edges(V, F, UV, flag, longer, N):
    """split every edge longer than `longer`; new points sit on the curved surface implied by the vertex normals, so facets round off"""
    E, inv, _ = edges(F)
    L = np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1)
    sp = L > longer
    m = len(F)
    fe = inv.reshape(3, m).T
    mid = np.full(len(E), -1)
    mid[sp] = len(V) + np.arange(sp.sum())
    a, b = E[sp].T
    pa, pb = V[a], V[b]
    na, nb = N[a], N[b]
    flat = (pa + pb) / 2
    bow = (((pa - flat) * na).sum(1)[:, None] * na + ((pb - flat) * nb).sum(1)[:, None] * nb) / 2
    lim = 0.18 * L[sp][:, None]
    bl = np.linalg.norm(bow, axis=1)[:, None]
    flat = flat + bow * 0.75 * np.minimum(1, lim / np.maximum(bl, 1e-12))
    V = np.concatenate([V, flat])
    M = mid[fe]
    s = M >= 0
    cnt = s.sum(1)
    oF, oU, of = [F[cnt == 0]], [UV[cnt == 0]], [flag[cnt == 0]]
    r = np.where(cnt == 1, s.argmax(1), np.where(cnt == 2, (~s).argmax(1), 0))
    g = cnt > 0
    k = (r[g][:, None] + np.arange(3)) % 3
    f = np.take_along_axis(F[g], k, 1)
    u = np.take_along_axis(UV[g], k[..., None], 1)
    mm = np.take_along_axis(M[g], k, 1)
    um = (u + np.roll(u, -1, 1)) / 2
    c = cnt[g]
    fl = flag[g]

    def add(sel, tri):  # corners 0-2, edge mids 3-5
        P = np.concatenate([f, mm], 1)[sel]
        Q = np.concatenate([u, um], 1)[sel]
        for t in tri:
            oF.append(P[:, t])
            oU.append(Q[:, t])
            of.append(fl[sel])

    add(c == 1, ([0, 3, 2], [3, 1, 2]))
    add(c == 2, ([0, 1, 4], [0, 4, 5], [4, 2, 5]))
    add(c == 3, ([0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]))
    return V, np.concatenate(oF), np.concatenate(oU), np.concatenate(of)


def decimate(V, F, UV, target):
    """quadric collapse, repeated until the count is met (seams make single passes stop short)"""
    for _ in range(4):
        if len(F) <= target * 1.01:
            break
        o = new_object('d', V, F, UV)
        m = o.modifiers.new('d', 'DECIMATE')
        m.ratio = target / len(F)
        V, F, UV = from_object(
            bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        )
        g = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
        F, UV = F[g], UV[g]
    return V, F, UV


# ---------------------------------------------------------------- masks
def thickness(V, N, tree, cone=40, rays=14, cap=10 * MM, seed=1):
    rng = np.random.default_rng(seed)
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


def geodesic(n, E, L, src, cap=1e9):
    adj = [[] for _ in range(n)]
    for (a, b), l in zip(E.tolist(), L.tolist()):
        adj[a].append((b, l))
        adj[b].append((a, l))
    d = np.full(n, np.inf).tolist()
    hp = []
    for s in src:
        d[s] = 0.0
        hp.append((0.0, int(s)))
    heapq.heapify(hp)
    while hp:
        x, i = heapq.heappop(hp)
        if x > d[i] or x > cap:
            continue
        for j, l in adj[i]:
            y = x + l
            if y < d[j]:
                d[j] = y
                heapq.heappush(hp, (y, j))
    return np.array(d)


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


# ---------------------------------------------------------------- surface samples on a sparse grid, seamless across the shattered scan atlas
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


def thin_out(P, score, r):
    """greedy: best first, nothing closer than r"""
    o = np.argsort(-score)
    kd = mathutils.kdtree.KDTree(len(P))
    [kd.insert(p, i) for i, p in enumerate(P.tolist())]
    kd.balance()
    dead = np.zeros(len(P), bool)
    keep = []
    rr = np.broadcast_to(r, len(P))
    for i in o:
        if dead[i]:
            continue
        keep.append(i)
        for _, j, _ in kd.find_range(P[i].tolist(), float(rr[i])):
            dead[j] = True
    return np.array(keep, int)


# ---------------------------------------------------------------- output
def corner_tangents(V, F, UV, N):
    o = new_object('t', V, F, UV, N)
    me = o.data
    me.calc_tangents()
    n = F.size
    t = np.empty(n * 3, 'f4')
    s = np.empty(n, 'f4')
    me.loops.foreach_get('tangent', t)
    me.loops.foreach_get('bitangent_sign', s)
    return t.reshape(-1, 3, 3), s.reshape(-1, 3)


def write_glb(path, name, V, F, UV, N, T, S, C, images):
    vi = F.reshape(-1)
    uv = UV.reshape(-1, 2)
    s = S.reshape(-1)
    assert uv.min() >= 0 and uv.max() <= 1
    key = np.column_stack([vi, np.round(uv * 65536 * 4).astype('i8'), s > 0])
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    n = len(first)
    vi = vi[first]
    nn = N[vi]
    t = scatter(n, inv, T.reshape(-1, 3))
    t = unit(t - (t * nn).sum(1)[:, None] * nn)
    bad = ~np.isfinite(t).all(1) | (np.linalg.norm(t, axis=1) < 0.5)
    t[bad] = frame(nn[bad])[0]
    uvo = uv[first].copy()
    uvo[:, 1] = 1 - uvo[:, 1]
    arr = [
        ('POSITION', V[vi].astype('<f4'), 5126, 'VEC3'),
        ('NORMAL', nn.astype('<f4'), 5126, 'VEC3'),
        ('TANGENT', np.column_stack([t, s[first]]).astype('<f4'), 5126, 'VEC4'),
        ('TEXCOORD_0', uvo.astype('<f4'), 5126, 'VEC2'),
        ('COLOR_0', np.round(np.clip(C[vi], 0, 1) * 255).astype('u1'), 5121, 'VEC4'),
    ]
    # vertex order that follows the index order, for the GPU's cache
    idx = inv.reshape(-1, 3)
    cen = V[F].mean(1)
    q = ((cen - cen.min(0)) / np.ptp(cen, 0).max() * 255).astype('i8')
    mort = sum(((q[:, a] >> b) & 1) << (3 * b + a) for a in range(3) for b in range(8))
    idx = idx[np.argsort(mort, kind='stable')]
    u, fi = np.unique(idx.reshape(-1), return_index=True)
    order = u[np.argsort(fi)]
    re = np.empty(n, 'i8')
    re[order] = np.arange(len(order))
    idx = re[idx].astype('<u4')
    blob = b''
    views = []
    acc = []

    def view(b, target=None):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4)
        views.append(
            dict(buffer=0, byteOffset=len(blob), byteLength=len(b), **({'target': target} if target else {}))
        )
        blob += b
        return len(views) - 1

    at = {}
    for a, x, ct, ty in arr:
        x = x[order]
        acc.append(
            dict(
                bufferView=view(x.tobytes(), 34962),
                componentType=ct,
                count=len(x),
                type=ty,
                **({'normalized': True} if ct == 5121 else {}),
                **({'min': x.min(0).tolist(), 'max': x.max(0).tolist()} if a == 'POSITION' else {}),
            )
        )
        at[a] = len(acc) - 1
    acc.append(dict(bufferView=view(idx.tobytes(), 34963), componentType=5125, count=idx.size, type='SCALAR'))
    im = [
        dict(name=k, mimeType='image/jpeg', bufferView=view(pathlib.Path(p).read_bytes()))
        for k, p in images.items()
    ]
    tex = {k: i for i, k in enumerate(images)}
    g = dict(
        asset=dict(version='2.0', generator='reef-tank coral_prep'),
        scene=0,
        scenes=[dict(nodes=[0])],
        nodes=[dict(mesh=0, name=name)],
        meshes=[dict(name=name, primitives=[dict(attributes=at, indices=len(acc) - 1, material=0)])],
        materials=[
            dict(
                name=name,
                pbrMetallicRoughness=dict(
                    baseColorTexture=dict(index=tex['detail']), metallicFactor=0, roughnessFactor=0.6
                ),
                normalTexture=dict(index=tex['normal']),
            )
        ],
        textures=[dict(source=i, sampler=0) for i in range(len(im))],
        samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)],
        images=im,
        accessors=acc,
        bufferViews=views,
    )
    blob += b'\0' * (-len(blob) % 4)
    g['buffers'] = [dict(byteLength=len(blob))]
    j = json.dumps(g, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    pathlib.Path(path).write_bytes(
        struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob))
        + struct.pack('<II', len(j), 0x4E4F534A)
        + j
        + struct.pack('<II', len(blob), 0x004E4942)
        + blob
    )
    return len(order)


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
        kd = mathutils.kdtree.KDTree(len(P))
        [kd.insert(q, i) for i, q in enumerate(P.tolist())]
        kd.balance()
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
    """periodic volume of band-limited noise: value and slope at any point, for skin where the scan has nothing to say"""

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


def kdtree(P):
    d = mathutils.kdtree.KDTree(len(P))
    [d.insert(p, i) for i, p in enumerate(P.tolist())]
    d.balance()
    return d


def ellipsoid(G, c, r):
    x, y, z = G
    k0 = np.sqrt(((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2)
    return ((k0 - 1) * min(r)).astype('f4')


# ---------------------------------------------------------------- stages
def free_the_coral(cfg, rep):
    """scan -> closed raw surface at final size and pose, plus every texel of the scan as a point with normal and brightness"""
    V, F, UV, Nc, Tc, im = load_scan(cfg['scan'], cfg['unit'])
    base = im['base']
    size = base.shape[0]
    log('scan', len(F), 'triangles', size, 'px')
    col = face_colour(base, UV)
    V -= (V.min(0) + V.max(0)) / 2
    R = np.eye(3)
    if 'plinth' in cfg:
        u, h = plinth_plane(V, F, col.mean(1), cfg['plinth'])
        R = np.array(mathutils.Vector(u).rotation_difference(mathutils.Vector((0, 1, 0))).to_matrix())
    for ax, deg in cfg.get('turn', []):
        R = rot(ax, deg) @ R
    V = V @ R.T
    cut = h + cfg.get('cut', 1.0) * MM if 'plinth' in cfg else V[:, 1].min() + cfg['cut'] * MM
    gone = V[F].mean(1)[:, 1] < cut
    F0 = F
    organ = None
    if 'red' in cfg:  # the organ-pipe coral on secale, found by its colour
        r = cfg['red']
        lp = Lap(V, F)
        fr = ((col[:, 0] - (col[:, 1] + col[:, 2]) / 2) / np.maximum(col.mean(1), 0.02) > r['ratio']).astype(
            'f8'
        )
        red = np.bincount(F.ravel(), np.repeat(fr, 3), len(V)) / np.bincount(F.ravel(), minlength=len(V))
        hot = lp.radius(red, r['blur'] * MM) > r['level']
        lab = components(len(V), F[hot[F].all(1)])
        u, c = np.unique(lab[hot], return_counts=True)
        hot = lab == u[c.argmax()]
        d = lp.smooth(
            np.minimum(
                geodesic(len(V), lp.e, lp.L, np.where(hot)[0], r['margin'] * 1.5 * MM), r['margin'] * 1.5 * MM
            ),
            6,
        )
        hot = d < r['margin'] * MM
        k = hot[F].any(1)
        organ = V[hot].mean(0)
        gone |= k
        F0 = F[~k]
        UV0 = UV[~k]
        log('organ-pipe faces', k.sum())
    else:
        UV0 = UV
    Vc, Fc, Uc = clip_below(*compact(V, F0), UV0, cut)
    Vc, Fc, Uc = drop_small(Vc, Fc, Uc)
    s = cfg['width'] * MM / np.ptp(Vc[:, 0])
    foot = Vc[Vc[:, 1] < cut + 4 * MM / s]
    mid = (foot.min(0) + foot.max(0)) / 2
    org = (
        np.array([mid[0], cut + cfg.get('sink', 2.0) * MM / s, mid[2]])
        + np.array(cfg.get('shift', [0, 0, 0])) * MM / s
    )
    V = (V - org) * s
    Vc = (Vc - org) * s
    rep['scale'] = round(float(s), 4)
    Vm, Fm, _, _, info = mend(
        Vc, Fc, Uc, (0, 0, 1), 0.1 * MM, cfg.get('patch_step', 1.2) * MM, cfg.get('bulge', 0)
    )
    rep['holes'] = len(info)
    graft = None
    if (
        'graft' in cfg
    ):  # branches from an intact side, turned about the stem, stand where the organ-pipe coral was
        g = cfg['graft']
        w = (organ - org) * s
        ga = np.degrees(np.arctan2(w[0], w[2]))
        an = np.degrees(np.arctan2(Vm[:, 0], Vm[:, 2]))
        off = (an - g['from'] + 180) % 360 - 180
        sel = (
            (np.abs(off) < g['half'])
            & (np.hypot(Vm[:, 0], Vm[:, 2]) > g['rmin'] * MM)
            & (Vm[:, 1] > g['ymin'] * MM)
        ).astype('f8')
        sel = Lap(Vm, Fm).radius(sel, 5 * MM) > 0.5
        Rg = rot('Y', ga - g['from'])
        sh = np.array([np.sin(np.radians(ga)), 0, np.cos(np.radians(ga))]) * g['inward'] * MM
        Vg, Fg = compact(Vm, Fm[sel[Fm].all(1)])
        Vg, Fg, _ = drop_small(Vg, Fg, np.zeros((len(Fg), 3, 2)), 0.05)
        Vg, Fg, *_ = mend(Vg, Fg, np.zeros((len(Fg), 3, 2)), (0, 0, 1), 0.1 * MM, 1.2 * MM)
        Fm = np.concatenate([Fm, Fg + len(Vm)])
        Vm = np.concatenate([Vm, Vg @ Rg.T - sh])
        graft = (Rg, sh)
        log('graft', len(Fg), 'faces to', round(float(ga)), 'deg')
    tx, tf, tb = raster(UV, size)
    ok = ~gone[tf]
    tx, tf, tb = tx[ok], tf[ok], tb[ok]
    Rf = R.astype('f4')
    nm = im['normal'].reshape(-1, 3)[tx] * 2 - 1
    n = np.einsum('ij,ijk->ik', tb, Nc[tf].astype('f4'))
    t = np.einsum('ij,ijk->ik', tb, Tc[tf][..., :3].astype('f4'))
    b = np.cross(n, t) * Tc[tf][:, 0, 3:].astype('f4')
    objspace = (
        float((unit(nm[::50]) * n[::50]).sum(1).mean()) > 0.8
    )  # one Smithsonian file stores object-space normals in a tangent-space slot
    Nt = unit((nm if objspace else nm[:, :1] * t + nm[:, 1:2] * b + nm[:, 2:] * n) @ Rf.T).astype('f4')
    rep['scan_normals'] = 'object space' if objspace else 'tangent space'
    Pt = np.einsum('ij,ijk->ik', tb, V[F[tf]].astype('f4'))
    c = base.reshape(-1, 3)[tx]
    log(
        'raw surface',
        len(Fm),
        'triangles, size mm',
        (np.ptp(Vm, 0) / MM).round(1),
        'holes',
        len(info),
        'scan texels',
        len(tx),
    )
    return Vm, Fm, Pt, Nt, c.mean(1), (c[:, 0] - c[:, 2]) / np.maximum(c.max(1), 0.02), graft


def high_pass(cfg, Pt, Lt):
    """scan brightness against its own surroundings, so lamps, stains and dust go and pores stay; zero mean, unit spread"""
    gh = cfg.get('detail_reach', 1.6) * MM
    lo = Pt.min(0) - 2 * gh
    q = (Pt - lo) / gh
    dim = np.ceil(q.max(0)).astype(int) + 3
    i0 = np.floor(q).astype('i8')
    fr = q - i0
    W = np.zeros(dim.prod())
    G = np.zeros(dim.prod())
    c8 = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]

    def corner(a, b, c):
        return ((i0[:, 0] + a) * dim[1] + i0[:, 1] + b) * dim[2] + i0[:, 2] + c, np.abs(
            1 - a - fr[:, 0]
        ) * np.abs(1 - b - fr[:, 1]) * np.abs(1 - c - fr[:, 2])

    for a in c8:
        j, w = corner(*a)
        W += np.bincount(j, w, len(W))
        G += np.bincount(j, w * Lt, len(W))
    low = np.zeros(len(Pt))
    ws = np.zeros(len(Pt))
    for a in c8:
        j, w = corner(*a)
        low += w * G[j]
        ws += w * W[j]
    hp = Lt / np.maximum(low / np.maximum(ws, 1e-9), 0.04) - 1
    hp = np.clip(hp / max(np.std(np.clip(hp, -1, 1)), 1e-3), -3, 3)
    return (hp - hp.mean()).astype('f4')


def pads(cups, w):
    """Mussa: one smooth sheet per cup, a shallow dish hung from the cup's own rim; the cushion is everything within R of it"""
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
    """grow every cushion until it meets its neighbours; where two meet, a tight rounded crease stays between them"""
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
    """place of points round a cup: phase 0-1 along its outline, distance out (1 = rim), direction round, millimetres of outline per phase"""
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
    """ribs that run on from the folds down the outer wall, with small teeth along them: height -1..1 and slope per mm"""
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
    """Goniastrea: where the skeleton was chipped or worn flat, cut the missing cups into the flesh, spaced and walled like the sound ones"""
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


def lp_near(kd, N, p, r):
    return N[[x[1] for x in kd.find_range(p.tolist(), r)]].mean(0)


def clothe(cfg, Vm, Fm, rep, cups=None):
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
    rt = cfg.get('root')
    pad = (
        [np.array(ft['c']) - np.array(ft['r']) * 1.3, np.array(ft['c']) + np.array(ft['r']) * 1.3]
        if ft
        else None
    )
    if rt:
        m = rt.get('w', 0) * 1.5 + 4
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
    if ft and rt:  # scraps of leaf that would only just break through the foot go before it is put in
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
    if rt:
        put_down(cfg, S, G, V, F, rock() if ft else None, rep)
    V, F = biggest(*S.mesh())
    log('rebuilt surface', len(F), 'triangles, grid', S.a.shape)
    work = cfg.get('work', 1000000)
    if len(F) > work:
        V, F = collapse(V, F, work)
        V, F = biggest(V, F)
    log('working surface', len(F))
    return V, F


def put_down(cfg, S, G, V, F, foot, rep):
    """join the colony to the rock or sand it stands on. Keeps the field from before in ROOT_, to tell later what is colony and what is foot"""
    r = cfg['root']
    gr = RT.Ground(cfg['name'])
    lo = S.lo * S.vx
    hi = lo + (np.array(S.a.shape) - 1) * S.vx
    pre = S.a.copy()
    ax = [x.ravel() for x in G]
    top = min(hi[1], r.get('top', 45))
    hc = np.array([hi[0], top, hi[2]])
    gd = gr.grid(lo, hc, 1.0)
    up = lambda A, o: RT.upsample(A, o, 1.0, ax)
    if r['kind'] == 'sand':  # flesh hangs down behind the outer lobes, all the way into the sand
        e = (
            gauss(np.minimum.accumulate(S.a[:, ::-1], 1)[:, ::-1], r['blur'] / S.vx)
            + np.float32(r['inset'])
            + 0.7 * waves(G, 16, 65, 20)
        )
        g = up(gd[0], gd[1])
        S.union(np.maximum(e, -(g + 6)), r['k'])
        [S.union(ellipsoid(G, b['c'], b['r']), b['k']) for b in r.get('fill', [])]
    else:
        P, _ = S.mesh()
        P = P[::7] / MM
        body = None
        if 'slab' in r:  # the scan's own dead base: what stays after opening
            b = r['slab']
            T = bvh(*close_open(V, F, 0.8, 0, b['core']))
            A = RT.lattice(lo, hc, 1.0)
            Q = np.stack(np.meshgrid(*A, indexing='ij'), -1).reshape(-1, 3).astype('f8')
            near = np.linalg.norm((Q - b['c']) / b['r'], axis=1) < 1.35
            sd = np.full(len(Q), 20, 'f4')
            h = [T.find_nearest(p) for p in (Q[near] * MM).tolist()]
            q = np.array([x[0] for x in h]) / MM
            n = np.array([x[1] for x in h])
            d = Q[near] - q
            sd[near] = np.linalg.norm(d, axis=1) * np.where((d * n).sum(1) >= 0, 1, -1)
            body = up(sd.reshape([len(a) for a in A]), lo)
            body = np.maximum(body, ellipsoid(G, b['c'], b['r']))
            body = gauss(body, 0.8 / S.vx)
        if foot is not None:
            body = foot
        if body is not None:
            P = np.argwhere(np.abs(body[::3, ::3, ::3]) < 1.5 * S.vx) * 3 * S.vx + lo
        g = RT.tril(gd[0], gd[1], 1.0, P)
        touch = P[np.abs(g) < r.get('touch', 1.2)]
        assert len(touch) > 50, 'the colony does not touch the rock'
        lip, o, _ = RT.creep(gr, lo, hc, touch, r, 1.0, gd)
        lip = up(lip, o)
        lip = np.where(G[1] > top - 1, 20, lip)
        log('lip from', len(touch), 'points of contact')
        if body is not None:
            lip = RT.smin(body, lip, r['flare'])
            pre = np.maximum(pre, -body) if foot is None else pre
        S.union(lip, r['k'])
        near = 1 - smoothstep(1.5, 6, lip)
        S.a = np.where(near > 0, gauss(S.a, r.get('round', 0.35) / S.vx), S.a) * near + S.a * (1 - near)
        ROOT_['B'] = (lip, lo, S.vx)
    ROOT_.update(pre=(pre, lo, S.vx), g=(gd[0], gd[1], 1.0), gr=gr)


ROOT_ = {}


def at_(k, V):
    A, lo, st = ROOT_[k]
    return RT.tril(A, lo, st, V / MM)


class Droop:
    """let the outer lobes sink until they lie on the sand: each azimuth gets its own drop, growing from the middle to the rim"""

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
    """1 = rock or bare skeleton, 0 = living tissue, feathered. Rules come from the config: height, balls, colour, thickness, distance from a cup"""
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


# ---------------------------------------------------------------- the pipeline
def build(name):
    cfg = json.loads((ROOT / f'assets/{name}/config.json').read_text())
    cfg['name'] = name
    out = ROOT / f'public/assets/{name}'
    out.mkdir(parents=True, exist_ok=True)
    rep = {}
    sk = cfg['skin']
    pc = cfg['polyps']
    f = cfg['form']
    Vm, Fm, Pt, Nt, Lt, St, graft = free_the_coral(cfg, rep)
    fall = None
    if cfg.get('root', {}).get('dead'):
        ROOT_['tiles'] = RT.Tiles()
    if 'droop' in cfg:
        fall = Droop(Vm, cfg['droop'], RT.Ground(name))
        Vm = fall(Vm)
        for i in range(0, len(Pt), 2000000):
            Pt[i : i + 2000000] = fall(Pt[i : i + 2000000])
        q = cfg['cups']
        q['not_in'] = [[*fall([b[:3]], 1)[0], *b[3:]] for b in q.get('not_in', [])]
        q['add'] = [[fall([b[0]], 1)[0].tolist(), *b[1:]] for b in q.get('add', [])]
        [c.update(c=fall([c['c']], 1)[0].tolist()) for c in cfg.get('carve', [])]
    raw = bvh(Vm, Fm)
    hp = high_pass(cfg, Pt, Lt)
    # scan normals: keep only what they add below `relief` mm; the larger form comes from the mesh, which is smooth where the scan was faceted
    sub = np.random.default_rng(3).random(len(Pt)) < min(1, 5e6 / len(Pt))
    Hv = pc.get('voxel', 0.2) * MM
    cl = Cloud(Pt[sub].astype('f8'), Hv, N=Nt[sub], L=Lt[sub], S=St[sub])
    cl.N = unit(cl.N)
    key = np.floor((Pt - cl.org) / Hv).astype('i8') + 4
    key = (key[:, 0] * cl.dim[1] + key[:, 1]) * cl.dim[2] + key[:, 2]
    j = np.minimum(np.searchsorted(cl.k, key), cl.n - 1)
    D = (
        Nt
        - unit(cl.blur(cl.N, max(1, round(2 * (sk['relief'] / pc.get('voxel', 0.2)) ** 2)))).astype('f4')[j]
    )
    D *= np.minimum(1, sk.get('steepest', 0.9) / np.maximum(np.linalg.norm(D, axis=1)[:, None], 1e-6))
    del key, j
    log('scan detail split off,', cl.n, 'cells')
    fine = Hash(Pt, sk.get('cell', 0.15) * MM, np.column_stack([D, hp]))
    rough = Hash(cl.P, 0.5 * MM, np.column_stack([cl.S, cl.L]))
    del Pt, Nt, Lt, St, D, hp
    log('look-up tables')
    V, F = clothe(cfg, Vm, Fm, rep)
    near = [raw.find_nearest(p) for p in V.tolist()]
    onraw = np.array([x[0] for x in near])
    sat, w = rough.get(onraw)
    sat = np.where(w > 0, sat[:, 0], 0)
    cups = None
    mouth = np.zeros(len(V))
    if 'cups' in cfg:
        q = cfg['cups']
        Vq, Fq = close_open(Vm, Fm, q['voxel'], q['close'], 0)
        S = Field(Vq, Fq, q['voxel'], 3 * q['voxel'] + 2 * q['round'])
        S.smooth(q['round'])
        Vq, Fq = biggest(*S.mesh())
        aq = occlusion(Vq, vertex_normals(Vq, Fq), bvh(Vq, Fq), 30 * MM, 16)
        cups, _ = find_cups(
            Vq, Fq, q['reach'], q['persist'], q['area'], aq, q.get('open', 0), q.get('long', 1.9)
        )
        taken = np.zeros(len(Vq), bool)
        taken[np.concatenate([c['verts'] for c in cups])] = True
        if 'shallow' in q:
            cups += [
                c
                for c in find_cups(
                    Vq, Fq, q['reach'], q['shallow'], q['area'], aq, q.get('open', 0), q.get('long', 1.9)
                )[0]
                if not taken[c['verts']].any()
            ]  # second look for shallow cups, only where the first found none
        T = bvh(V, F)
        kq = kdtree(Vq)
        rim = np.full(len(V), np.inf)
        for c in cups:
            c['rim'] = 2.0 + max(0, ((Vq[c['verts']] - c['centres'][0]) @ c['axis']).max() / MM)
        if 'sat_min' in q:
            kv = kdtree(V[::4])
            s4 = Lap(V, F).radius(sat, 3.0 * MM)[::4]
            cups = [c for c in cups if s4[kv.find(c['centres'][0].tolist())[1]] > q['sat_min']]
        if (
            'drop' in q
        ):  # below a real cup the raw skeleton is right there; below a closed-over gap between cups it is far down

            def drop(c):
                i = c['verts'][:: max(1, len(c['verts']) // 40)]
                return np.median(
                    [
                        (lambda h: 99 if h[0] is None else h[3] / MM)(
                            raw.ray_cast((p + c['axis'] * MM * 0.5).tolist(), (-c['axis']).tolist())
                        )
                        for p in Vq[i]
                    ]
                )

            cups = [c for c in cups if drop(c) < q['drop']]
        if cfg.get('root', {}).get('kind') == 'rock':
            cups = [
                c
                for c in cups
                if min(at_('g', p[None])[0] for p in c['centres']) > cfg['root'].get('cups', 2.5)
            ]  # cups the lip has grown over
        for b in q.get('not_in', []):
            cups = [c for c in cups if (((c['centres'][0] / MM - b[:3]) / np.array(b[3:])) ** 2).sum() > 1]
        if 'down' in q:
            cups = [c for c in cups if c['axis'][1] > q['down']]  # hollows on the underside of a stalk
        if 'above' in q:
            cups = [
                c
                for c in cups
                if c['centres'][0][1] + (fall.drop(c['centres'][0][None] / MM)[0] * MM if fall else 0)
                > q['above'] * MM
            ]
        Tq = bvh(Vq, Fq)
        for p, ax, long_dir, semi in q.get(
            'add', []
        ):  # cups with a broken rim, picked by hand: centre, axis, long direction (mm)
            ax = unit(np.array(ax, 'f8'))
            h = Tq.ray_cast((np.array(p) * MM + ax * 15 * MM).tolist(), (-ax).tolist())
            assert h[0] is not None
            p = np.array(h[0])
            u = np.array(long_dir, 'f8')
            u = unit(u - (u @ ax) * ax)
            vs = np.array([x[1] for x in kq.find_range(p.tolist(), semi[0] * MM)])
            cups.append(
                dict(
                    verts=vs,
                    centres=[p],
                    axis=ax,
                    semi=(semi[0] * MM, semi[1] * MM),
                    dir=u,
                    rim=2.0 + max(0, ((Vq[vs] - p) @ ax).max() / MM),
                )
            )
        if 'swell' in cfg:  # now that the cups are known, build the surface again with a cushion on each
            for c in cups:
                c['pts'] = Vq[c['verts']]
            V, F = clothe(cfg, Vm, Fm, rep, cups)
            T = bvh(V, F)
            near = [raw.find_nearest(p) for p in V.tolist()]
            onraw = np.array([x[0] for x in near])
            sat, w = rough.get(onraw)
            sat = np.where(w > 0, sat[:, 0], 0)
            for c in cups:
                h = [
                    T.ray_cast((p + c['axis'] * 9 * MM).tolist(), (-c['axis']).tolist()) for p in c['centres']
                ]
                c['centres'] = [p if x[0] is None else np.array(x[0]) for p, x in zip(c['centres'], h)]
                c['rim'] = cfg['swell']['dish'] + 3
            rep['cushion_mm'] = np.percentile([c['R'] / MM for c in cups], [0, 50, 100]).round(1).tolist()
            log('cushions', rep['cushion_mm'])
        cv = np.concatenate([c['pad'] if 'pad' in c else Vq[c['verts']] for c in cups])
        kc = kdtree(cv)
        tocup = np.array([kc.find(p)[2] for p in V.tolist()]) / MM
        rep['cups'] = len(cups)
        log('cups', len(cups), 'surface', len(Fq))
    dead = dead_field(cfg, V, F, sat)
    dc = cfg.get('dead', {})
    if cups is not None and 'far' in dc:
        l = Lap(V, F)
        bare = smoothstep(dc['far'] - 1.5, dc['far'] + 1.5, tocup + 1.5 * waves((V / MM).T, 9, 31, 20))
        if 'share' in dc:
            bare = smoothstep(
                dc['share'] - 0.08,
                dc['share'] + 0.08,
                l.radius((tocup > dc['far']).astype('f8'), dc['over'] * MM)
                + 0.06 * waves((V / MM).T, 9, 31, 20),
            )  # mostly cupless country, not the odd gap
        for b in dc.get('alive', []):
            bare = np.minimum(bare, smoothstep(b[3] - 2, b[3] + 2, np.linalg.norm(V / MM - b[:3], axis=1)))
        dead = np.maximum(dead, l.radius(bare, MM))
    if 'root' in cfg:
        q = cfg['root']
        w = waves((V / MM).T, 6, 66, 20)
        if q['kind'] == 'sand':
            dead = 1 - smoothstep(-4, -1.5, at_('g', V))
        elif q.get('dead'):  # flesh creeps a little way down on to the foot and stops in an uneven line
            o = at_('pre', V)
            dead = np.maximum(dead * ('slab' in q), smoothstep(q['skin'], q['skin'] + 1.6, o + 0.7 * w))
            l = Lap(V, F)
            dead = np.clip(l.radius(dead, 0.5 * MM), 0, 1)
            fa = np.linalg.norm(face_normals(V, F), axis=1) / 2 / MM**2
            lv = (dead < 0.5)[F].all(1)
            lab = components(len(V), F[lv])
            ar = np.bincount(lab[F[lv][:, 0]], fa[lv], len(V))
            isle = (ar[lab] < q['isle']) & (dead < 0.5)
            dead[isle] = 1
            dead = np.clip(l.radius(dead, 0.4 * MM), 0, 1)
            log('crumbs of flesh turned to rock', int(isle.sum()), 'points')
    if cups is not None and 'keep' in dc and cfg.get('root', {}).get('kind') != 'sand':
        dead = dead * smoothstep(*dc['keep'], tocup)  # a polyp is alive however low it sits
    lp = Lap(V, F)
    N = vertex_normals(V, F)
    live = 1 - dead
    back = onraw - V
    bl = np.linalg.norm(back, axis=1)[:, None]
    back *= np.minimum(1, 1.2 * MM / np.maximum(bl, 1e-9))
    V = V + back * (dead * dc.get('sharp', 0.7))[:, None] + N * (live * cfg['push'] * MM)[:, None]
    X = (V / MM).T
    V = (
        V
        + N
        * ((waves(X, 5, 41) * 0.55 + waves(X, 2.2, 42) * 0.25) * dead * dc.get('rough', 0.4) * MM)[:, None]
    )
    V = lp.smooth(V, 1, 0.3)
    if cfg.get('root', {}).get('dead'):
        N = vertex_normals(V, F)
        V = (
            V
            + N
            * (
                ROOT_['tiles'].at(V / MM * ROOT_['gr'].scale, unit(lp.radius(N, 2 * MM)))[0]
                / ROOT_['gr'].scale
                * cfg['root'].get('relief', 1.0)
                * dead
                * MM
            )[:, None]
        )
    rep['dead_share'] = round(float(np.average(dead)), 3)
    edge = (
        smoothstep(*cfg['root']['calm'], at_('g', V)) if 'calm' in cfg.get('root', {}) else 1
    )  # no cups are cut into the lip itself
    if 'valleys' in cfg:
        V = cut_valleys(V, F, cups, live * edge, cfg['valleys'], rep)
    if 'swell' in cfg:  # each cushion is gathered into soft lobes
        cid = np.concatenate([np.full(len(c['pad']), i) for i, c in enumerate(cups)])
        kc = kdtree(cv)
        own = np.array([cid[kc.find(p)[1]] for p in V.tolist()])
        N = vertex_normals(V, F)
        w = cfg['swell']
        for i, c in enumerate(cups):
            g = np.where(own == i)[0]
            V[g] += (
                N[g]
                * (
                    (
                        folds(c, V[g], w['lobe'][0], i)[0] * w['lobe'][1]
                        + folds(c, V[g], w['pleat'][0], i + 50)[0] * w['pleat'][1]
                    )
                    * live[g]
                    * MM
                )[:, None]
            )
        V = lp.smooth(V, 1, 0.3)
    if 'mouths' in cfg:
        V, mouth = mouth_discs(V, F, cups, cfg['mouths'], rep)
    if 'taper' in cfg:
        V = taper_tips(V, F, cfg['taper'], rep)
    N = vertex_normals(V, F)
    lp = Lap(V, F)
    log('clothed')
    # triangles go where a viewer looks: open to the front, curved, alive
    im = cfg.get('importance', {})
    vis = seen(V, F)
    bump = smoothstep(
        *im.get('curve', [0.1, 0.5]), lp.smooth(((V - lp.radius(V, 2 * MM)) * N).sum(1), 2) / MM
    )
    want = np.clip(
        0.03 + np.clip(vis * 1.3, 0, 1) * (0.22 + 0.75 * np.maximum(bump, im.get('mouth', 0.8) * mouth)), 0, 1
    ) * (1 - 0.6 * dead)
    want = np.maximum(want, dc.get('trim', 0) * 4 * dead * (1 - dead) * np.clip(vis * 2 + 0.3, 0, 1))
    rep['seen_share'] = round(float(np.mean(vis > 0.3)), 3)
    if os.environ.get('CORAL_DUMP'):
        np.savez(os.environ['CORAL_DUMP'], V=V, F=F, want=want, vis=vis)
    Vh, Fh = collapse(V, F, cfg['close'], want, im.get('k', 2))
    Vh, Fh = biggest(Vh, Fh)
    tree0 = bvh(V, F)
    Vh = even_out(Vh, Fh, tree0, im.get('even', 3))
    assert (edges(Fh)[2] == 2).all(), 'open or shared edges'
    assert volume(Vh, Fh) > 0, 'inside out'
    rep['close'] = len(Fh)
    log('close level', len(Fh))
    lh = Lap(Vh, Fh)
    tree = bvh(Vh, Fh)
    kv = kdtree(V)
    kvh = kdtree(Vh)
    nv = np.array([kv.find(p)[1] for p in Vh.tolist()])
    Nh = unit(vertex_normals(Vh, Fh) + N[nv])
    dh = dead[nv]
    mh = mouth[nv]
    vh = vis[nv]
    e = lh.L / MM
    a = vh[lh.e].mean(1)
    rep['edge_mm'] = dict(
        front=round(float(np.median(e[a > 0.5])), 2), hidden=round(float(np.median(e[a < 0.1])), 2)
    )
    log('median edge mm', rep['edge_mm'])
    th = thickness(Vh, Nh, tree)
    ao = ao_raw = occlusion(Vh, Nh, tree, cfg.get('ao_reach', 30) * MM)
    log('rays done')
    r = f['scale'] * MM
    bigw = ((V - lp.radius(V, r)) * unit(lp.radius(N, r * 0.5))).sum(1) / r
    big = bigw[nv]
    tips = np.zeros(0, int)
    along = None  # shape is measured on the working mesh, whose triangles are even
    if 'tip' in f:
        tw, aw = branch_tips(V, F, lp, N, f['tip_gap'] * MM, 4 * MM)
        along = aw[nv]
        tips = np.unique([kvh.find(p)[1] for p in V[tw[dead[tw] < 0.3]].tolist()])
        d = np.minimum(geodesic(len(Vh), lh.e, lh.L, tips, f['tip'] * 2 * MM), f['tip'] * 2 * MM)
        g = 1 - smoothstep(0, f['tip'] * MM, d)
        rep['tips'] = len(tips)
    else:
        g = lp.radius(smoothstep(*f['edge'], bigw), 0.5 * MM)[nv]
    g = lh.smooth(g, f.get('soft', 2)) * (1 - dh)
    pit = lp.radius(smoothstep(*f['pit'], -bigw), 0.5 * MM)[nv] * (1 - dh)
    rep['shape_pct'] = np.percentile(bigw, [1, 5, 25, 50, 75, 95, 99]).round(3).tolist()
    if cups is not None and 'cup_pit' in f:  # inside a cup only: gaps between cups are not mouths
        pit = pit * 0
        kd = kdtree(Vh)
        for c in cups:
            A, B = c['semi']
            for p in c['centres']:
                q = np.array([x[1] for x in kd.find_range(p.tolist(), max(A, B) * 1.2)], int)
                d = Vh[q] - p
                e = np.sqrt((d @ c['dir'] / A) ** 2 + (d @ np.cross(c['axis'], c['dir']) / B) ** 2)
                pit[q] = np.maximum(
                    pit[q],
                    (1 - smoothstep(*f['cup_pit'], e)) * (Nh[q] @ c['axis'] > 0) * f.get('cup_deep', 0.75),
                )
        pit = np.maximum(lh.smooth(pit, 2), mh) * (1 - dh)
    if f.get('pit_top'):
        pit = f['pit_top'] * pit ** f.get(
            'pit_pow', 1.0
        )  # so that the green fades over the whole wall instead of filling the floor evenly
    if 'vary' in sk:
        g = np.clip(g * np.random.default_rng(31).uniform(*sk['vary'], len(cups))[own[nv]], 0, 1)
        g = lh.smooth(g, 3)
    # polyps
    rng = np.random.default_rng(5)
    fa = np.linalg.norm(face_normals(Vh, Fh), axis=1)

    def scatter_on(n):
        fi = rng.choice(len(Fh), n, p=fa / fa.sum())
        w = rng.dirichlet((1, 1, 1), n)
        return np.einsum('ij,ijk->ik', w, Vh[Fh[fi]]), fi, w

    nn = None
    it = lambda mm: max(1, round(2 * (mm / pc['voxel']) ** 2))
    if pc['find'] == 'mouth':  # dark, hollow, lipped spots of the scan
        Dn = cl.N - unit(cl.blur(cl.N, it(pc['wide'])))
        Ls = cl.blur(cl.L, it(pc['small']))
        Lw = cl.blur(cl.L, it(pc['wide']))
        z = lambda x: x / np.sqrt(np.mean(x * x))
        sc = cl.blur(
            pc['dark'] * z((Lw - Ls) / np.maximum(Lw, 0.03))
            + pc['hole'] * z(-cl.relief(Dn, it(pc['small'])))
            + pc['lip'] * z(cl.relief(Dn, it(pc['wide'] * 0.6))),
            1,
        )
        pk = np.where(cl.peaks(sc, 2) & (sc > pc['level']) & (cl.c > 1))[0]
        P = cl.P[pk[thin_out(cl.P[pk], sc[pk], pc['gap'] * MM)]]
        if graft:
            Q = P @ graft[0].T - graft[1]
            P = np.concatenate([P, Q[[x[3] < 0.6 * MM for x in (tree.find_nearest(p) for p in Q.tolist())]]])
            P = P[thin_out(P, rng.random(len(P)), pc['gap'] * MM)]
        rad = np.full(len(P), pc['r'] * MM)
    elif (
        pc['find'] == 'cup'
    ):  # one per cup, two or more in a long one: look down the cup's axis and take the first surface met
        P, rad, nn = [], [], []
        for c in cups:
            A, B = c['semi']
            s = pc['share'] * np.sqrt(A * B)
            for p in c['centres']:
                found = None
                for up in (
                    c['rim'] + 6,
                    6,
                    4,
                    2.5,
                    1.5,
                    3,
                    5,
                    8,
                ):  # a neighbour may overhang: then start lower
                    h = tree.ray_cast((p + c['axis'] * up * MM).tolist(), (-c['axis']).tolist())
                    if (
                        h[0] is None
                        or h[1].dot(c['axis'].tolist()) <= 0
                        or np.linalg.norm(np.array(h[0]) - p) > pc.get('drop', 6) * MM
                    ):
                        continue
                    n = c['axis']
                    q = tree.ray_cast((np.array(h[0]) + n * 0.4 * MM).tolist(), n.tolist())
                    if q[0] is None or q[1].dot(n.tolist()) <= 0:
                        found = h
                        break
                if not found:
                    rep['cups_covered'] = rep.get('cups_covered', 0) + 1
                    continue
                P.append(np.array(found[0]))
                rad.append(np.clip(s, pc['r'][0] * MM, pc['r'][1] * MM))
                nn.append(c['axis'])
        order = np.argsort(-np.array(rad))
        keep = []  # neighbours that share one floor: the larger stays, and the rest shrink until discs only touch
        for i in order.tolist():
            if all(np.linalg.norm(P[i] - P[j]) > pc.get('apart', 0.72) * (rad[i] + rad[j]) for j in keep):
                keep.append(i)
        rep['crowded_dropped'] = len(P) - len(keep)
        P, rad, nn = [P[i] for i in keep], [rad[i] for i in keep], [nn[i] for i in keep]
        rad = [
            min(
                r,
                max(
                    0.55 * r,
                    r * min([np.linalg.norm(P[i] - P[j]) / (r + rad[j]) for j in range(len(P)) if j != i]),
                ),
            )
            for i, r in enumerate(rad)
        ]
        P, rad, nn = np.array(P), np.array(rad), np.array(nn)
        assert rep.get('cups_covered', 0) <= 0.06 * len(P), (
            f"{rep.get('cups_covered')} of {len(P)} cups without a point"
        )
    elif pc['find'] == 'margin':  # Pavona: rows parallel to the leaf margin
        margin = np.where((g > 0.55) & (dh < 0.3))[0]
        along = geodesic(len(Vh), lh.e, lh.L, margin)
        along[~np.isfinite(along)] = 0
        along = lh.smooth(along, 4)
        P, fi, w = scatter_on(260000)
        a = (along[Fh[fi]] * w).sum(1) / MM / pc['rows']
        ph = np.abs((a % 1) - 0.5)
        k = (ph < 0.12) & (a > 0.3)
        P, ph = P[k], ph[k]
        k = thin_out(P, -ph + rng.random(len(P)) * 0.02, pc['gap'] * MM)
        P = P[k]
        rad = rng.uniform(*pc['r'], len(P)) * MM
    rep['found'] = len(P)
    if 'fill_gap' in pc:  # worn or shaded skin where the scan shows no cup: continue the pattern
        Q, fi, w = scatter_on(120000)
        kd = kdtree(P)
        far = np.array([kd.find(p)[2] for p in Q.tolist()]) > pc['fill_gap'] * MM
        far &= face_normals(Vh, Fh)[fi, 1] / fa[fi] > pc.get('fill_up', -0.35)
        Q = Q[far]
        Q = Q[thin_out(Q, rng.random(len(Q)), pc['fill_gap'] * MM)]
        rep['inferred'] = len(Q)
        P = np.concatenate([P, Q])
        rad = np.concatenate([rad, np.full(len(Q), pc['r'] * MM)])
    if 'rows' in pc and pc['find'] == 'mouth':
        P = into_rows(P, Vh, Fh, along, tree, pc['rows'] * MM)
    na = 0
    if pc.get('axial'):  # Acropora: one larger polyp on the end of every branch
        A = Vh[tips]
        kd = kdtree(A)
        far = np.array([kd.find(p)[2] for p in P.tolist()]) > pc['axial'] * 1.7 * MM
        P = np.concatenate([A, P[far]])
        rad = np.concatenate([np.full(len(A), pc['axial'] * MM), rad[far]])
        na = len(A)
    h = [tree.find_nearest(p) for p in P.tolist()]
    hit = np.array([x[2] for x in h])
    moved = np.array([x[3] for x in h])
    P = np.array([x[0] for x in h])
    Nf = lh.smooth(Nh, 2)
    if nn is None:
        nn = unit(Nf[Fh[hit]].mean(1))
    if na:
        nn[:na] = unit(
            unit(Vh - lh.radius(Vh, 3 * MM))[tips] + 0.25 * nn[:na]
        )  # tips face along their branch

    def buried(P, nn):  # a ray from just above the point must not meet the inside of the skin
        bad = np.zeros(len(P), bool)
        for i in range(len(P)):
            h = tree.ray_cast((P[i] + nn[i] * 0.4 * MM).tolist(), nn[i].tolist())
            bad[i] = h[0] is not None and h[1].dot(nn[i].tolist()) > 0
        return bad

    bad = buried(P, nn)
    rep['buried_dropped'] = int(bad.sum())
    if cups is not None:
        assert not bad.any(), f'{bad.sum()} cup points start inside the mesh'
    ok = ~bad & (dh[Fh[hit]].mean(1) < 0.35)
    if cups is None:
        ok &= (
            (ao[Fh[hit]].mean(1) > pc.get('open', 0.12))
            & (P[:, 1] > pc.get('above', 2) * MM)
            & (moved < 2 * MM)
            & (lh.radius(th, 2 * MM)[Fh[hit]].mean(1) < pc.get('max_thick', 99) * MM)
        )
    if 'root' in cfg and cups is None:
        y1 = Vh[:, 1].max()
        ok &= (1 - smoothstep(0.10 * y1, 0.30 * y1, P[:, 1])) * (
            1 - smoothstep(0.45, 0.75, ao[Fh[hit]].mean(1))
        ) < 0.4  # where the app paints old crust no polyp stands
    first = np.arange(len(P)) < na
    rep['axial'] = int((ok & first).sum())
    P, rad, nn, first = P[ok], rad[ok], nn[ok], first[ok]
    o = np.random.default_rng(11).permutation(len(P))
    o = np.concatenate([o[first[o]], o[~first[o]]])
    P, rad, nn = P[o], rad[o], nn[o]
    poly = np.column_stack([P, rad, nn, rng.random(len(P))]).astype('<f4')
    rep['polyps'] = len(poly)
    d = kdtree(P)
    rep['polyp_gap_mm'] = round(float(np.median([d.find_n(p, 2)[1][2] for p in P[:3000].tolist()])) / MM, 2)
    log('polyps', len(poly), 'median gap mm', rep['polyp_gap_mm'])
    if 'low_ao' in f:
        y0, y1, a0 = f['low_ao']
        ao = np.maximum(
            ao, a0 * (1 - smoothstep(y0, y1, Vh[:, 1] / MM)) * (1 - dh)
        )  # the app reads dark and low as old crust; low living cups are not
    if 'low_ao_root' in f:
        k0, k1, a0 = f['low_ao_root']
        ao = np.maximum(ao, a0 * (1 - smoothstep(k0, k1, at_('g', Vh))) * (1 - dh))
    if 'tone' in cfg:
        q = cfg['tone']
        dark = np.random.default_rng(q.get('seed', 4)).permutation(np.linspace(0, 1, len(cups))) ** q.get(
            'pow', 1.2
        )
        dv = lh.smooth(dark[own[nv]], 10)
        hi = smoothstep(20, 31, Vh[:, 1] / MM)
        ao = ao * (1 - q['shade'] * dv * hi)
    red = np.maximum(th / (10 * MM), 0.06) * (1 - smoothstep(0.25, 0.75, dh))
    if 'fade' in dc:
        l1 = 1 - dh
        red = np.where(
            l1 < 0.04,
            0,
            np.minimum(
                np.maximum(th / (10 * MM), 0.06),
                np.where(l1 < 0.7, dc['fade'] * l1 / 0.7, dc['fade'] + (l1 - 0.7) * 3),
            ),
        )  # thin skin over a wide strip, then bare
    C = np.column_stack([red, g, pit, ao])  # red 0 = dead: living tissue never goes below .06
    # atlas and textures
    size = 4096
    Uh, nc, use = unwrap(Vh, Fh)
    Uh = np.clip(Uh, 0, 1)
    texel = np.sqrt(fa.sum() / 2 / use) / size
    rep.update(charts=int(nc), atlas_use=round(use, 3), texel_mm=round(texel / MM, 4))
    log('atlas', nc, 'charts', round(use, 3), 'used, texel mm', rep['texel_mm'])
    tx, tf, tb = raster(Uh, size)
    _, u1 = np.unique(tx, return_index=True)
    tx, tf, tb = tx[u1], tf[u1], tb[u1]
    near = np.array([(lambda x: (*x[0], x[3]))(raw.find_nearest(p)) for p in Vh.tolist()])
    G = lambda A: np.einsum('ij,ijk->ik', tb, A[Fh[tf]].astype('f4'))
    g1 = lambda a: (tb * a[Fh[tf]].astype('f4')).sum(1)
    Px = G(Vh)
    Nx = unit(G(Nh))
    Qx = G(near[:, :3])
    far = g1(near[:, 3]) / MM
    dx = g1(dh)
    mx = g1(mh)
    smooth_n = Hash(V, 0.45 * MM, N)
    nf, w = smooth_n.get(Px)
    nf = unit(nf)
    bad = (w < 0.05) | ((nf * Nx).sum(1) < 0.5)
    nf[bad] = Nx[bad]
    del smooth_n
    log('texels', len(tx))
    val, w = fine.get(Qx)
    fade = np.clip(w / 0.15, 0, 1) * (1 - smoothstep(sk.get('trust', 1.2), sk.get('trust', 1.2) * 2, far))
    if graft:
        m = np.where(w < 0.02)[0]
        v2, w2 = fine.get(((Qx[m] + graft[1]) @ graft[0]).astype('f4'))
        v2[:, :3] = v2[:, :3] @ graft[0].T
        val[m] = v2
        fade[m] = np.clip(w2 / 0.15, 0, 1)
    gain = sk['gain'] * (1 - dx) + sk.get('dead_gain', 1.0) * dx
    dn = val[:, :3] * (gain * fade)[:, None]
    dt = np.float32(sk.get('detail', 0.11)) * val[:, 3] * fade * (sk.get('detail_live', 1.0) * (1 - dx) + dx)
    del val, Qx
    for wave, h, tone in sk.get('grain', []):
        v, s = Grain(wave, int(wave * 100)).at(Px / MM)
        dn -= s * (h * (1 - 0.5 * dx))[:, None]
        dt += tone * v
    for wave, h, tone in sk.get('blister', []):
        v, s = Grain(wave, int(wave * 100) + 7).at(Px / MM)
        v = np.maximum(v, 0)
        dn -= s * (h * 2 * v * (1 - dx))[:, None]
        dt += tone * (v * v - 0.5) * (1 - dx)
    if 'swell' in cfg:  # fine radial folds from the disc over the rim
        ot = own[nv][Fh[tf, tb.argmax(1)]]
        for wave, h, tone in sk['folds']:
            for i, c in enumerate(cups):
                g = np.where(ot == i)[0]
                v, s, _ = folds(c, Px[g].astype('f8'), wave, i + wave)
                k = 1 - dx[g]
                dn[g] -= (s * (h * k)[:, None]).astype('f4')
                dt[g] += (tone * v * k).astype('f4')
        rt = np.random.default_rng(32).uniform(-1, 1, len(cups)) * sk.get('each', 0)
        wall = smoothstep(-0.45, 0.1, -(Nh * np.array([c['axis'] for c in cups])[own[nv]]).sum(1)) * 0.8
        skirt = smoothstep(0.5, 2.5, tocup[nv] - np.array([c['R'] for c in cups])[own[nv]] / MM)
        wx = g1(lh.smooth(wall * (1 - skirt), 2))
        sx = g1(lh.smooth(skirt * (1 - smoothstep(0.5, 0.85, np.abs(Nh[:, 1]))), 2))
        wave, h, tone = sk.get('costae', (2, 0, 0))
        for i, c in enumerate(cups):
            g = np.where(ot == i)[0]
            v, s = costae(c, Px[g].astype('f8'), wave, i)
            k = (1 - dx[g]) * wx[g]
            dn[g] -= (s * (h * k)[:, None]).astype('f4')
            dt[g] += (tone * v * k + rt[i] * (1 - dx[g])).astype('f4')
        if h:  # below the cushions the ribs run straight down the wall
            Q = Px / MM
            c0 = Vh[Vh[:, 1] < 35 * MM].mean(0) / MM
            x, z = Q[:, 0] - c0[0], Q[:, 2] - c0[2]
            r = np.maximum(np.hypot(x, z), 8)
            m = round(2 * np.pi * 48 / wave)
            ph = m * np.arctan2(z, x) + 1.3 * Grain(9, 77).at(Q)[0]
            tz = 2 * np.pi * Q[:, 1] / 1.7 + np.floor(ph / (2 * np.pi) + 0.5) * 2.4
            k = sx * (1 - dx) * (1 - smoothstep(0.5, 1.2, 25 / r - 0.5))
            a = h * k
            sl = -a * np.sin(ph) * (1 + 0.35 * np.cos(tz)) * m / r
            dn -= np.stack(
                [
                    -z / r * sl,
                    -a * np.maximum(np.cos(ph), 0) * 0.35 * np.sin(tz) * 2 * np.pi / 1.7,
                    x / r * sl,
                ],
                1,
            ).astype('f4')
            dt += (tone * np.cos(ph) * (1 + 0.35 * np.cos(tz)) * k).astype('f4')
    for wave, tone in sk.get('mottle', []):
        dt += (tone * Grain(wave, int(wave * 100) + 3).at(Px / MM)[0] * (1 - dx)).astype('f4')
    if 'septa' in sk:  # Goniastrea: blades climb from every mouth over the crest to meet the neighbour's
        q = sk['septa']
        cc = np.concatenate([c['centres'] for c in cups]).astype('f8')
        ax = np.array([c['axis'] for c in cups for _ in c['centres']])
        kc = kdtree(cc)
        vo = np.array([kc.find(p)[1] for p in Vh.tolist()])
        o3 = vo[Fh[tf]]
        best = np.full(len(tx), 1e9, 'f4')
        bo = o3[:, 0].copy()
        for k in range(3):
            r2 = np.linalg.norm(Px - cc[o3[:, k]], axis=1)
            m = r2 < best
            best[m] = r2[m]
            bo[m] = o3[m, k]
        for s0 in range(0, len(tx), 4000000):
            z = slice(s0, s0 + 4000000)
            o = bo[z]
            a = ax[o]
            u1, u2 = frame(a)
            v = Px[z] - cc[o]
            v = v - (v * a).sum(1)[:, None] * a
            d = np.maximum(np.linalg.norm(v, axis=1), 1e-9) / MM
            ph = np.arctan2((v * u2).sum(1), (v * u1).sum(1)) * q['n'] + o % 7
            e = smoothstep(0.35, 0.9, d) * (1 - smoothstep(*q.get('reach', [3.2, 4.5]), d)) * (1 - dx[z])
            cr = np.cross(a, v / MM) / d[:, None]
            dn[z] -= (cr * (-e * q['h'] * q['n'] * np.sin(ph) / d)[:, None]).astype('f4')
            dt[z] += (q['tone'] * np.cos(ph) * e).astype('f4')
    v, s = Grain(1.4, 9).at(Px / MM)
    q = dx * (1 - fade) + 0.35 * dx
    dn -= s * (0.12 * q)[:, None]
    dt += 0.07 * v * q  # bare rock the scan did not see
    if 'stamp' in cfg:  # the scan blurs each corallite; restore cup, lip and septa where one was found
        ti, d1, d2 = stamp(Px, Nx, np.arange(len(tx)), P, nn, rad, np.random.default_rng(12), cfg['stamp'])
        k = 1 - dx[ti]
        dn[ti] -= d1 * k[:, None]
        dt[ti] += d2 * k
        log('stamped texels', len(ti))
    if 'ridges' in cfg:  # Pavona: low ridges between the corallite rows, following the leaf margin
        q = cfg['ridges']
        p3 = Vh[Fh]
        fnn = face_normals(Vh, Fh)
        gr = (
            sum(
                along[Fh[:, k]][:, None] * np.cross(fnn, p3[:, (k + 2) % 3] - p3[:, (k + 1) % 3])
                for k in range(3)
            )
            / np.maximum((fnn * fnn).sum(1), 1e-20)[:, None]
        )
        gv = (
            sum(scatter(len(Vh), Fh[:, k], np.clip(gr, -1.5, 1.5)) for k in range(3))
            / np.maximum(np.bincount(Fh.ravel(), minlength=len(Vh)), 1)[:, None]
        )
        a = g1(along) / MM
        w = (1 - dx) * (1 - 0.6 * smoothstep(18, 40, a)) * smoothstep(0.5, 2, a)
        ph = 2 * np.pi * a / pc['rows']
        dn -= G(gv) * (-q['h'] * 2 * np.pi / pc['rows'] * np.sin(ph) * w)[:, None]
        dt += q['tone'] * np.cos(ph) * w
    if 'tone' in cfg:  # every polyp its own red, gaps and undersides deeper
        q = cfg['tone']
        low = smoothstep(q['under'][0], q['under'][1], -Nh[:, 1]) * q['under'][2]
        gap = smoothstep(0.5, 3.5, tocup[nv] - np.array([c['R'] for c in cups])[own[nv]] / MM) * q['gap']
        shade = (1 - smoothstep(*q['ao'][:2], ao_raw)) * q['ao'][2]
        dt += g1(
            -(q['each'] + q.get('low', 0) * (1 - hi)) * dv
            - q.get('foot', 0) * (1 - smoothstep(1, 16, at_('g', Vh)))
            - lh.smooth(np.maximum(np.maximum(low, gap), shade), 4)
        ) * (1 - dx)
    dt -= 0.16 * mx
    if cfg.get('root', {}).get('dead'):  # the foot wears the rock's own colour and pores
        k = np.where(dx > 0.02)[0]
        c, sl = RT.crust(ROOT_['gr'], ROOT_['tiles'], (Px[k] / MM).astype('f8'), Nx[k])
        a = smoothstep(0.15, 0.6, dx[k])
        al = dx < 0.3
        dt -= dt[al].mean()
        dn[k] = dn[k] * (1 - a)[:, None] - sl * (a * cfg['root'].get('gain', 1.0))[:, None]
        dt[k] = dt[k] * (1 - a) + c * a
        log('rock on', len(k), 'texels, mean', round(float(c.mean()), 3))
        dt[al] -= dt.mean() * len(dt) / al.sum()
    else:
        dt -= dt.mean()
    W = unit(nf + dn - (dn * nf).sum(1)[:, None] * nf)
    mask = np.zeros(size * size, bool)
    mask[tx] = True
    mask = mask.reshape(size, size)
    det = np.full((size, size), 0.5, 'f4')
    det.reshape(-1)[tx] = np.clip(0.5 + dt, 0.04, 0.96)
    world = np.zeros((size, size, 3), 'f4')
    world.reshape(-1, 3)[tx] = W
    del W, dn, nf

    def halve(a, m, k):
        s = size // k
        w = m.reshape(s, k, s, k).sum((1, 3)).astype('f4')
        b = (a * (m if a.ndim == 2 else m[..., None])).reshape(s, k, s, k, *a.shape[2:]).sum((1, 3))
        return b / np.maximum(w if a.ndim == 2 else w[..., None], 1), w > 0

    def tangent_map(V, F, UV, N, wn, wm):
        """world-space normals re-expressed in this mesh's own tangent frames; every unused texel is flat"""
        S = len(wn)
        T, sg = corner_tangents(V, F, UV, N)
        x, fi, b = raster(UV, S)
        n = unit(np.einsum('ij,ijk->ik', b, N[F[fi]].astype('f4')))
        t = np.einsum('ij,ijk->ik', b, T[fi])
        bt = np.cross(n, t) * sg[fi][:, :1]
        w = wn.reshape(-1, 3)[x]
        e = np.stack([(w * t).sum(1), (w * bt).sum(1), (w * n).sum(1)], 1)
        e[:, 2] = np.maximum(e[:, 2], 0.15)
        I = np.zeros((S, S, 3), 'f4')
        I[..., 2] = 1
        I.reshape(-1, 3)[x] = unit(e)
        m = np.zeros((S, S), bool)
        m.reshape(-1)[x] = True
        m &= wm
        I, _ = dilate(I, m, 6 if S > 2000 else 3)
        return unit(I), T, sg

    tmp = pathlib.Path(bpy.app.tempdir)

    def put(path, V, F, UV, N, C, S, dS, tag):
        wn, wm = (world, mask) if S == size else halve(world, mask, size // S)
        I, T, sg = tangent_map(V, F, UV, N, unit(wn), wm)
        d, m = (det, mask) if dS == size else halve(det, mask, size // dS)
        d, _ = dilate(d, m, 6 if dS > 2000 else 3)
        d = np.where(m | (d != 0), d, 0.5)
        save_image(tmp / 'n.jpg', I * 0.5 + 0.5, 92)
        save_image(tmp / 'd.jpg', d, 90)
        n = write_glb(path, tag, V, F, UV, N, T, sg, C, dict(normal=tmp / 'n.jpg', detail=tmp / 'd.jpg'))
        log('wrote', tag, len(F), 'triangles', n, 'vertices', path.stat().st_size >> 10, 'KB')
        rep['detail_mean_unused'] = [round(float(d[m].mean()), 3), round(float(d[~m].mean()), 3)]
        return n

    rep['close_vertices'] = put(
        out / f'{name}.glb', Vh, Fh, Uh, Nh, C, cfg.get('normal_px', size), cfg.get('detail_px', 2048), name
    )
    Vl, Fl, Ul = decimate(Vh, Fh, Uh, cfg['mid'])
    Ul = np.clip(Ul, 0, 1)
    near = np.array([kvh.find(p)[1] for p in Vl.tolist()])
    Nl = unit(vertex_normals(Vl, Fl) + Nh[near])
    rep['mid'] = len(Fl)
    put(out / f'{name}-mid.glb', Vl, Fl, Ul, Nl, C[near], 1024, 1024, name + '-mid')
    # collision: a few dozen balls that hold the colony
    rng = np.random.default_rng(2)
    Q, *_ = scatter_on(12000)
    K = cfg.get('spheres', 40)
    c = Q[thin_out(Q[:3000], rng.random(3000), np.ptp(Vh, 0).max() / 12)][:K]
    for _ in range(25):
        a = ((Q[:, None] - c[None]) ** 2).sum(2).argmin(1)
        c = np.array([Q[a == i].mean(0) if (a == i).any() else c[i] for i in range(len(c))])
    sp = [
        [*c[i], np.percentile(np.linalg.norm(Q[a == i] - c[i], axis=1), 90)]
        for i in range(len(c))
        if (a == i).sum() > 5
    ]
    (out / f'{name}.bin').write_bytes(poly.tobytes())
    lo, hi = Vh.min(0), Vh.max(0)
    (out / f'{name}.json').write_text(
        json.dumps(
            dict(
                layout=dict(polyps=dict(offset=0, shape=[len(poly), 8])),
                spheres=[[round(float(x), 5) for x in s] for s in sp],
                size=[round(float(x), 5) for x in hi - lo],
                source=cfg['source'],
            )
        )
    )
    rep.update(
        size_mm=((hi - lo) / MM).round(1).tolist(),
        low_mm=round(float(lo[1]) / MM, 1),
        masks=dict(zip('rgba', [np.percentile(C[:, i], [5, 50, 95]).round(2).tolist() for i in range(4)])),
        spheres=len(sp),
        seconds=round(time.time() - T0),
    )
    (ROOT / f'assets/{name}/report.json').write_text(json.dumps(rep, indent=1))
    log('report', json.dumps(rep))


if __name__ == '__main__':
    build(sys.argv[sys.argv.index('--') + 1])
