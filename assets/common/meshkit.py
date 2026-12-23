"""Small numpy mesh and texture helpers shared by the coral scripts (Blender 4.5 Python, numpy only). A mesh
is V (n,3) metres y-up, F (m,3) welded indices, UV (m,3,2) per corner with v up (Blender sense)."""

import bpy, heapq, numpy as np, pathlib, time, mathutils

np.seterr(all='ignore')  # Accelerate raises spurious matmul warnings
ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets/src-cache'
STARTED = time.time()


def log(*a):
    print(f'{time.time() - STARTED:6.1f}s', *a, flush=True)


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-20)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def pixels(im):
    p = np.empty(im.size[0] * im.size[1] * 4, 'f4')
    im.pixels.foreach_get(p)
    return p.reshape(im.size[1], im.size[0], 4)


def load_scan(fname, scale):
    """-> V, F, UV, N (corner normals as authored), T (corner tangents xyz+sign), images {base, normal, orm}
    rows bottom-up"""
    clear()
    bpy.ops.import_scene.gltf(filepath=str(SRC / fname), merge_vertices=False)
    bpy.context.view_layer.update()
    o = max((o for o in bpy.context.scene.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
    me = o.data
    me.calc_tangents()
    M = np.array(o.matrix_world)
    R = M[:3, :3]
    R = R / np.linalg.norm(R[:, 0])

    def get(coll, attr, k, dt='f4'):
        a = np.empty(len(coll) * k, dt)
        coll.foreach_get(attr, a)
        return a.reshape(-1, k) if k > 1 else a

    v = get(me.vertices, 'co', 3).astype('f8') @ M[:3, :3].T + M[:3, 3]
    f = get(me.loops, 'vertex_index', 1, 'i4').reshape(-1, 3)
    uv = get(me.uv_layers[0].data, 'uv', 2).reshape(-1, 3, 2)
    N = get(me.loops, 'normal', 3) @ R.T
    T = get(me.loops, 'tangent', 3) @ R.T
    s = get(me.loops, 'bitangent_sign', 1)
    Y = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], 'f8')
    v = v @ Y.T * scale
    N = N @ Y.T
    T = T @ Y.T
    q = np.round((v - v.min(0)) / np.ptp(v, 0).max() * 2e6).astype('i8')
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    f = inv.reshape(-1)[f]
    V = v[first]
    ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    im = {}
    for nd in o.data.materials[0].node_tree.nodes:
        if nd.type != 'TEX_IMAGE' or not nd.image:
            continue
        to = {l.to_socket.name + l.to_node.type for ou in nd.outputs for l in ou.links}
        im[
            'base' if any('Base' in t for t in to) else 'normal' if any('NORMAL' in t for t in to) else 'orm'
        ] = pixels(nd.image)[..., :3]
    return (
        V,
        f[ok],
        uv[ok].astype('f8'),
        N.reshape(-1, 3, 3)[ok],
        np.concatenate([T.reshape(-1, 3, 3), s.reshape(-1, 3, 1)], 2)[ok],
        im,
    )


# ---- topology
def edges(F):
    e = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1)
    k = e[:, 0].astype('i8') * (1 << 32) + e[:, 1]
    u, inv, c = np.unique(k, return_inverse=True, return_counts=True)
    return np.stack([u >> 32, u & 0xFFFFFFFF], 1).astype('i8'), inv.reshape(-1), c


def components(n, F):
    lab = np.arange(n)
    while True:
        m = lab[F].min(1)
        l2 = lab.copy()
        [np.minimum.at(l2, F[:, k], m) for k in range(3)]
        l2 = l2[l2]
        if (l2 == lab).all():
            return lab
        lab = l2


def compact(V, F, *attrs):
    used = np.zeros(len(V), bool)
    used[F] = True
    idx = np.cumsum(used) - 1
    return (V[used], idx[F]) + tuple(a[used] for a in attrs)


def face_normals(V, F):
    c = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    return c  # length = 2 * area


def kdtree(P):
    """look-up of the points nearest to a point, or within a distance of it"""
    d = mathutils.kdtree.KDTree(len(P))
    [d.insert(p, i) for i, p in enumerate(P.tolist())]
    d.balance()
    return d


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


def lp_near(kd, N, p, r):
    return N[[x[1] for x in kd.find_range(p.tolist(), r)]].mean(0)


def thin_out(P, score, r):
    """greedy: best first, nothing closer than r"""
    o = np.argsort(-score)
    kd = kdtree(P)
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


def split_edges(V, F, UV, flag, longer, N):
    """split every edge longer than `longer`; new points sit on the curved surface implied by the vertex
    normals, so facets round off"""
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


def scatter(n, idx, val):
    val = np.asarray(val, 'f8')
    if val.ndim == 1:
        return np.bincount(idx, val, n)
    return np.stack([np.bincount(idx, val[:, k], n) for k in range(val.shape[1])], 1)


def vertex_normals(V, F):
    p = V[F]
    fn = unit(face_normals(V, F))
    out = np.zeros_like(V)
    for k in range(3):
        a = unit(p[:, (k + 1) % 3] - p[:, k])
        b = unit(p[:, (k + 2) % 3] - p[:, k])
        w = np.arccos(np.clip((a * b).sum(1), -1, 1))
        out += scatter(len(V), F[:, k], fn * w[:, None])
    bad = np.linalg.norm(out, axis=1) < 1e-6  # folded slivers cancel out: borrow the largest face's direction
    if bad.any():
        A = np.linalg.norm(face_normals(V, F), axis=1)
        o = np.argsort(A)
        for k in range(3):
            m = bad[F[o, k]]
            out[F[o[m], k]] = fn[o[m]]
        out[np.linalg.norm(out, axis=1) < 1e-6] = (0, 1, 0)
    return unit(out)


class Lap:
    """Repeated umbrella smoothing of any per-vertex signal, edge weights 1/length."""

    def __init__(s, V, F):
        s.n = len(V)
        s.e = edges(F)[0]
        s.L = np.linalg.norm(V[s.e[:, 0]] - V[s.e[:, 1]], axis=1)
        w = 1 / np.maximum(s.L, np.median(s.L) * 0.2)
        s.w = w
        s.i = np.concatenate([s.e[:, 0], s.e[:, 1]])
        s.j = np.concatenate([s.e[:, 1], s.e[:, 0]])
        s.ww = np.concatenate([w, w])
        s.d = np.bincount(s.i, s.ww, s.n)
        s.mean = s.L.mean()

    def avg(s, x):
        x = np.asarray(x, 'f8')
        W = s.ww if x.ndim == 1 else s.ww[:, None]
        r = scatter(s.n, s.i, x[s.j] * W)
        return r / (np.maximum(s.d, 1e-12) if x.ndim == 1 else np.maximum(s.d, 1e-12)[:, None])

    def smooth(s, x, it, k=0.6):
        for _ in range(int(it)):
            x = x + k * (s.avg(x) - x)
        return x

    def radius(s, x, r, k=0.6):
        return s.smooth(x, max(1, round((r / s.mean) ** 2 / k)), k)  # diffuse over about r metres

    def spread_max(s, x, it):
        for _ in range(int(it)):
            y = x.copy()
            np.maximum.at(y, s.i, x[s.j])
            x = y
        return x


def sample(im, uv):
    """nearest texel, rows bottom-up"""
    h, w = im.shape[:2]
    return im[
        np.clip((uv[..., 1] * h).astype(int), 0, h - 1), np.clip((uv[..., 0] * w).astype(int), 0, w - 1)
    ]


def face_colour(im, UV):
    b = np.array(
        [
            [1 / 3, 1 / 3, 1 / 3],
            [0.6, 0.2, 0.2],
            [0.2, 0.6, 0.2],
            [0.2, 0.2, 0.6],
            [0.45, 0.45, 0.1],
            [0.1, 0.45, 0.45],
            [0.45, 0.1, 0.45],
        ]
    )
    return np.mean([sample(im, np.einsum('k,mkc->mc', w, UV)) for w in b], 0)


def raster(UV, size):
    """-> flat texel index, face, barycentrics for every texel centre inside a UV triangle"""
    p = UV * size - 0.5
    lo = np.ceil(p.min(1) - 1e-6).astype(int)
    hi = np.floor(p.max(1) + 1e-6).astype(int)
    lo = np.clip(lo, 0, size - 1)
    hi = np.clip(hi, 0, size - 1)
    wh = hi - lo + 1
    ok = (wh > 0).all(1)
    a, b, c = p[:, 0], p[:, 1], p[:, 2]
    det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    ok &= np.abs(det) > 1e-9
    ids = np.where(ok)[0]
    cnt = wh[ids, 0] * wh[ids, 1]
    order = np.argsort(cnt)
    ids = ids[order]
    cnt = cnt[order]
    out = []
    s = 0
    cum = np.concatenate([[0], np.cumsum(cnt)])
    while s < len(ids):
        e = max(s + 1, np.searchsorted(cum, cum[s] + 8_000_000))
        f = ids[s:e]
        k = cnt[s:e]
        fr = np.repeat(f, k)
        off = np.arange(k.sum()) - np.repeat(np.cumsum(k) - k, k)
        w = wh[fr, 0]
        x = lo[fr, 0] + off % w
        y = lo[fr, 1] + off // w
        dx = x - a[fr, 0]
        dy = y - a[fr, 1]
        D = det[fr]
        v = (dx * (c[fr, 1] - a[fr, 1]) - (c[fr, 0] - a[fr, 0]) * dy) / D
        t = ((b[fr, 0] - a[fr, 0]) * dy - dx * (b[fr, 1] - a[fr, 1])) / D
        u = 1 - v - t
        g = (u > -1e-4) & (v > -1e-4) & (t > -1e-4)
        out.append((y[g] * size + x[g], fr[g], np.stack([u[g], v[g], t[g]], 1).astype('f4')))
        s = e
    return tuple(np.concatenate([o[i] for o in out]) for i in range(3))


def dilate(im, mask, it):
    im = im.copy()
    mask = mask.copy()
    for _ in range(it):
        todo = ~mask
        acc = np.zeros_like(im)
        n = np.zeros(mask.shape, 'f4')
        for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
            m = np.roll(mask, s, ax) & todo
            r = np.roll(im, s, ax)
            acc[m] += r[m]
            n[m] += 1
        g = n > 0
        im[g] = acc[g] / (n[g][:, None] if im.ndim == 3 else n[g])
        mask |= g
    return im, mask


# ---- rays
def bvh(V, F):
    return mathutils.bvhtree.BVHTree.FromPolygons(V.tolist(), F.tolist(), all_triangles=True)


def frame(n):
    a = np.where(np.abs(n[:, :1]) < 0.7, [[1.0, 0, 0]], [[0.0, 1, 0]])
    t = unit(np.cross(a, n))
    return t, np.cross(n, t)


def new_object(name, V, F, UV=None, N=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', np.asarray(V, 'f4').ravel())
    me.loops.add(F.size)
    me.loops.foreach_set('vertex_index', F.astype('i4').ravel())
    me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', np.arange(0, F.size, 3, dtype='i4'))
    if UV is not None:
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(UV, 'f4').ravel())
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    if N is not None:
        me.normals_split_custom_set_from_vertices(np.asarray(N, 'f4').tolist())
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def from_object(me):
    V = np.empty(len(me.vertices) * 3, 'f4')
    me.vertices.foreach_get('co', V)
    F = np.empty(len(me.loops), 'i4')
    me.loops.foreach_get('vertex_index', F)
    u = np.empty(len(me.loops) * 2, 'f4')
    me.uv_layers[0].data.foreach_get('uv', u)
    return V.reshape(-1, 3).astype('f8'), F.reshape(-1, 3).astype('i8'), u.reshape(-1, 3, 2).astype('f8')


def save_image(path, a, quality=92):
    """a: (h,w) or (h,w,3) 0-1, rows bottom-up; written byte for byte, no colour transform"""
    a = np.asarray(a, 'f4')
    h, w = a.shape[:2]
    p = np.ones((h, w, 4), 'f4')
    p[..., :3] = a if a.ndim == 3 else a[..., None]
    im = bpy.data.images.new('tmp', w, h, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(p.ravel())
    im.filepath_raw = str(path)
    im.file_format = 'PNG' if str(path).endswith('png') else 'JPEG'
    im.save(quality=quality)
    bpy.data.images.remove(im)
