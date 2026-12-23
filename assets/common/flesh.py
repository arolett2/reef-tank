"""Surface tools for the coral pipeline: distance-field remeshing, chart unwrapping, cup finding, hashed
look-ups. Lengths in metres."""

from meshkit import *
import openvdb as vdb

MM = 1e-3


# ---------------------------------------------------------------- distance fields
def tri(p, q):
    f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype('i8')
    return p.astype('f8') * MM, f[:, ::-1]


def level(V, F, vx, half):
    """signed distance (mm) of a possibly self-crossing closed surface; folds and inner walls vanish"""
    return vdb.FloatGrid.createLevelSetFromPolygons(
        (V / MM).astype('f4'),
        triangles=F.astype('u4'),
        transform=vdb.createLinearTransform(vx),
        halfWidth=half / vx,
    )


def shifted(V, F, vx, d):
    """surface moved out by d mm (in, if negative) as a true offset"""
    return tri(*level(V, F, vx, abs(d) + 3 * vx).convertToQuads(isovalue=d))


def close_open(V, F, vx, close=0, open_=0):
    """closing bridges grooves narrower than 2*close; opening removes flakes thinner than 2*open"""
    if close:
        V, F = shifted(*shifted(V, F, vx, close), vx, -close)
    if open_:
        V, F = shifted(*shifted(V, F, vx, -open_), vx, open_)
    return V, F


def gauss(a, s):
    r = max(1, int(np.ceil(2.5 * s)))
    k = np.exp(-0.5 * (np.arange(r + 1) / s) ** 2)
    k /= k[0] + 2 * k[1:].sum()
    k = k.astype('f4')
    for ax in range(3):
        n = a.shape[ax]
        o = a * k[0]
        for i in range(1, r + 1):
            hi = np.minimum(np.arange(n) + i, n - 1)
            lo = np.maximum(np.arange(n) - i, 0)
            o += k[i] * (np.take(a, hi, ax) + np.take(a, lo, ax))
        a = o
    return a


class Field:
    """dense copy of a distance field, for blending with other solids"""

    def __init__(s, V, F, vx, half=None, pad=None):
        s.vx = vx
        s.half = half or 6 * vx
        g = level(V, F, vx, s.half)
        s.lo, hi = g.evalActiveVoxelBoundingBox()
        s.lo = np.array(s.lo) - 4
        hi = np.array(hi) + 4
        if pad is not None:
            s.lo = np.minimum(s.lo, np.floor(np.array(pad[0]) / vx).astype(int))
            hi = np.maximum(hi, np.ceil(np.array(pad[1]) / vx).astype(int))
        s.a = np.full(hi - s.lo + 1, s.half, 'f4')
        g.copyToArray(s.a, ijk=tuple(int(x) for x in s.lo))

    def grid(s):
        return [
            ((np.arange(n) + l) * s.vx).astype('f4').reshape([-1 if i == k else 1 for k in range(3)])
            for i, (n, l) in enumerate(zip(s.a.shape, s.lo))
        ]

    def smooth(s, mm):
        s.a = gauss(s.a, mm / s.vx)
        return s

    def union(s, b, k):
        """smooth union, fillet about k mm"""
        b = np.minimum(b, s.half)
        h = np.maximum(k - np.abs(s.a - b), 0) / k
        s.a = np.minimum(s.a, b) - h * h * k / 4

    def carve(s, b, k):
        b = -np.maximum(b, -s.half)
        h = np.maximum(k - np.abs(s.a - b), 0) / k
        s.a = np.maximum(s.a, b) + h * h * k / 4

    def mesh(s):
        g = vdb.FloatGrid(s.half)
        g.gridClass = vdb.GridClass.LEVEL_SET
        g.transform = vdb.createLinearTransform(s.vx)
        g.copyFromArray(s.a, ijk=tuple(int(x) for x in s.lo))
        return tri(*g.convertToQuads())


def waves(P, wave, seed, n=40):
    """smooth 3D noise, unit variance; P in mm"""
    r = np.random.default_rng(seed)
    k = unit(r.normal(size=(n, 3))) * (2 * np.pi / wave) * r.uniform(0.6, 1.6, (n, 1))
    ph = r.uniform(0, 6.283, n)
    out = np.zeros(np.broadcast_shapes(*[np.shape(p) for p in P]), 'f4')
    for a, b in zip(k.astype('f4'), ph):
        out += np.cos(P[0] * a[0] + P[1] * a[1] + P[2] * a[2] + np.float32(b))
    return out * np.float32((2 / n) ** 0.5)


def ellipsoid(G, c, r):
    x, y, z = G
    k0 = np.sqrt(((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2)
    return ((k0 - 1) * min(r)).astype('f4')


def volume(V, F):
    return (V[F[:, 0]] * face_normals(V, F)).sum() / 6


def biggest(V, F, frac=0.01):
    lab = components(len(V), F)[F[:, 0]]
    u, c = np.unique(lab, return_counts=True)
    return compact(V, F[np.isin(lab, u[c > frac * len(F)])])


# ---------------------------------------------------------------- collapse
def collapse(V, F, target, want=None, k=2e-4):
    """quadric collapse without seams. `want` 0-1 per vertex: where detail matters. k sets how hard it is
    protected"""
    o = new_object('d', V / MM, F)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = target / len(F)
    if want is not None:
        vg = o.vertex_groups.new(name='k')
        q = np.round((1 - np.clip(want, 0, 1)) * 24).astype(int)
        for i in np.unique(q):
            vg.add(np.where(q == i)[0].tolist(), i / 24, 'REPLACE')
        m.vertex_group = 'k'
        m.vertex_group_factor = k
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    V2 = np.empty(len(me.vertices) * 3, 'f4')
    me.vertices.foreach_get('co', V2)
    F2 = np.empty(len(me.loops), 'i4')
    me.loops.foreach_get('vertex_index', F2)
    F2 = F2.reshape(-1, 3).astype('i8')
    bpy.data.objects.remove(o)
    ok = (F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])
    return compact(V2.reshape(-1, 3).astype('f8') * MM, F2[ok])


def even_out(V, F, tree, it=4, k=0.35):
    """slide vertices along the surface towards their neighbours' centre, then drop them back on the fine
    surface"""
    l = Lap1(len(V), F)
    for _ in range(it):
        N = vertex_normals(V, F)
        d = l.avg(V) - V
        d -= (d * N).sum(1)[:, None] * N
        V = V + k * d
    return np.array([tree.find_nearest(p)[0] for p in V.tolist()])


class Lap1(Lap):
    def __init__(s, n, F):
        s.n = n
        e = edges(F)[0]
        s.i = np.concatenate([e[:, 0], e[:, 1]])
        s.j = np.concatenate([e[:, 1], e[:, 0]])
        s.ww = np.ones(len(s.i))
        s.d = np.bincount(s.i, s.ww, n)


# ---------------------------------------------------------------- unwrapping
def charts(V, F, cone=62, reach=14 * MM, small=40, rounds=2):
    """grow patches whose faces stay within `cone` degrees of the patch axis; crumbs join a neighbour"""
    m = len(F)
    lp = Lap1(len(V), F)
    fn = unit(face_normals(lp.smooth(V, 3), F))
    cen = V[F].mean(1)
    _, inv, cnt = edges(F)
    o = np.argsort(inv, kind='stable')
    st = np.concatenate([[0], np.cumsum(cnt)])
    fo = o % m
    two = cnt == 2
    a = fo[st[:-1][two]]
    b = fo[st[:-1][two] + 1]
    nb = [[] for _ in range(m)]
    for x, y in zip(a.tolist(), b.tolist()):
        nb[x].append(y)
        nb[y].append(x)
    cosl = np.cos(np.radians(cone))
    fl = fn.tolist()
    cl = cen.tolist()
    lab = np.full(m, -1).tolist()
    order = np.random.default_rng(1).permutation(m).tolist()
    ax = []
    org = []

    def grow(seeds, lab):
        hp = [(0.0, s, i) for i, s in seeds]
        heapq.heapify(hp)
        while hp:
            c, f, i = heapq.heappop(hp)
            if lab[f] >= 0:
                continue
            lab[f] = i
            A = ax[i]
            O = org[i]
            for g in nb[f]:
                if lab[g] >= 0:
                    continue
                n = fl[g]
                d = n[0] * A[0] + n[1] * A[1] + n[2] * A[2]
                if d < cosl:
                    continue
                p = cl[g]
                r = ((p[0] - O[0]) ** 2 + (p[1] - O[1]) ** 2 + (p[2] - O[2]) ** 2) ** 0.5
                if r < reach:
                    heapq.heappush(hp, (1 - d + 0.5 * r / reach, g, i))
        return lab

    for s in order:
        if lab[s] < 0:
            ax.append(fl[s])
            org.append(cl[s])
            grow([(len(ax) - 1, s)], lab)
    lab = np.array(lab)
    for _ in range(rounds):  # recentre, drop crumbs, regrow together
        n = lab.max() + 1
        c = np.bincount(lab, minlength=n)
        A = unit(scatter(n, lab, fn))
        O = scatter(n, lab, cen) / np.maximum(c, 1)[:, None]
        score = (fn * A[lab]).sum(1) - np.linalg.norm(cen - O[lab], axis=1) / reach
        q = np.lexsort((-score, lab))
        first = q[np.concatenate([[True], lab[q][1:] != lab[q][:-1]])]
        keep = c[lab[first]] >= small
        first = first[keep]
        ax = A[lab[first]].tolist()
        org = O[lab[first]].tolist()
        lab = grow(list(enumerate(first.tolist())), np.full(m, -1).tolist())
        for s in order:
            if lab[s] < 0:
                ax.append(fl[s])
                org.append(cl[s])
                grow([(len(ax) - 1, s)], lab)
        lab = np.array(lab)
    for _ in range(12):  # crumbs: hand over to the neighbour with the closest axis
        n = lab.max() + 1
        c = np.bincount(lab, minlength=n)
        tiny = c[lab] < small
        A = unit(scatter(n, lab, fn))
        best = np.full(m, -2.0)
        to = lab.copy()
        for x, y in ((a, b), (b, a)):
            g = tiny[x] & (lab[x] != lab[y]) & (c[lab[y]] > c[lab[x]])
            d = (fn[x] * A[lab[y]]).sum(1)
            d = np.where(g, d, -3)
            q = np.argsort(d)
            better = d[q] > best[x[q]]
            q = q[better]
            best[x[q]] = d[q]
            to[x[q]] = lab[y[q]]
        if not (to != lab).any():
            break
        lab = to
    lone = components(m, np.stack([a, b, b], 1)[lab[a] == lab[b]]) if m else lab
    return np.unique(lone, return_inverse=True)[1].reshape(-1)


def unwrap(V, F, margin=0.0008):
    lab = charts(V, F)
    o = new_object('u', V / MM, F)
    me = o.data
    e, inv, cnt = edges(F)
    l3 = np.tile(lab, 3)
    mn = np.full(len(e), 1 << 40)
    mx = np.full(len(e), -1)
    np.minimum.at(mn, inv, l3)
    np.maximum.at(mx, inv, l3)
    seam = mn != mx
    ev = np.empty(len(me.edges) * 2, 'i4')
    me.edges.foreach_get('vertices', ev)
    ev = np.sort(ev.reshape(-1, 2), 1).astype('i8')
    k = ev[:, 0] * (1 << 32) + ev[:, 1]
    me.edges.foreach_set('use_seam', np.isin(k, (e[:, 0] * (1 << 32) + e[:, 1])[seam]))
    me.uv_layers.new(name='UVMap')
    for x in bpy.context.scene.objects:
        x.select_set(x == o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=False, margin=0)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(
        rotate=True,
        rotate_method='ANY',
        scale=True,
        margin_method='ADD',
        margin=margin,
        shape_method='CONCAVE',
    )
    bpy.ops.object.mode_set(mode='OBJECT')
    u = np.empty(len(me.loops) * 2, 'f4')
    me.uv_layers[0].data.foreach_get('uv', u)
    u = u.reshape(-1, 3, 2).astype('f8')
    bpy.data.objects.remove(o)
    a = u[:, 1] - u[:, 0]
    b = u[:, 2] - u[:, 0]
    return u, lab.max() + 1, float(np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() / 2)


# ---------------------------------------------------------------- hashed look-up of values attached to points
class Hash:
    def __init__(s, P, h, X):
        s.h = h
        s.lo = P.min(0) - 3 * h
        q = np.floor((P - s.lo) / h).astype('i8')
        s.dim = q.max(0) + 4
        k = (q[:, 0] * s.dim[1] + q[:, 1]) * s.dim[2] + q[:, 2]
        o = np.argsort(k)
        k = k[o]
        first = np.concatenate([[0], np.where(k[1:] != k[:-1])[0] + 1])
        s.k = k[first]
        X = np.column_stack([np.ones(len(P), 'f4'), X]).astype('f4')[o]
        s.X = np.add.reduceat(X, first, 0)
        s.X = s.X / s.X[:, :1] ** 0.5  # crowded cells count more, but only by their square root

    def get(s, P):
        """-> values, total weight (0 = nothing near)"""
        P = np.clip(P, s.lo + s.h, s.lo + (s.dim - 3) * s.h)
        o = np.argsort(
            (
                (lambda q: (q[:, 0] * s.dim[1] + q[:, 1]) * s.dim[2] + q[:, 2])(
                    np.floor((P - s.lo) / s.h).astype('i8')
                )
            )
        )
        g = (P[o] - s.lo) / s.h - 0.5
        i = np.floor(g).astype('i8')
        f = (g - i).astype('f4')
        acc = np.zeros((len(P), s.X.shape[1]), 'f4')
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    k = ((i[:, 0] + a) * s.dim[1] + i[:, 1] + b) * s.dim[2] + i[:, 2] + c
                    j = np.minimum(np.searchsorted(s.k, k), len(s.k) - 1)
                    w = (
                        np.abs(1 - a - f[:, 0])
                        * np.abs(1 - b - f[:, 1])
                        * np.abs(1 - c - f[:, 2])
                        * (s.k[j] == k)
                    )
                    acc += w[:, None] * s.X[j]
        out = np.empty_like(acc)
        out[o] = acc
        return out[:, 1:] / np.maximum(out[:, :1], 1e-6), out[:, 0]


# ---------------------------------------------------------------- cups
def find_cups(V, F, reach, persist, area, ao=None, open_=0.0, long_=1.9):
    """Watershed on height above the local mean surface. V, F: a coarse, closed-up surface where gaps between
    cups are already filled.
    A cup is a basin whose lowest way out lies at least `persist` mm above its floor, so a basin without a
    closed rim never counts.
    -> list of dicts: verts, centre points, axis, semi-axes, long direction, spill height"""
    lp = Lap(V, F)
    N = vertex_normals(V, F)
    S = lp.radius(V, reach * MM)
    NS = unit(lp.radius(N, reach * 0.7 * MM))
    h = lp.smooth(((V - S) * NS).sum(1), 3) / MM
    n = len(V)
    A = scatter(n, F.ravel(), np.repeat(np.linalg.norm(face_normals(V, F), axis=1) / 6, 3)) / MM**2
    nb = [[] for _ in range(n)]
    for a, b in lp.e.tolist():
        nb[a].append(b)
        nb[b].append(a)
    par = [-1] * n
    low = {}
    done = {}
    hl = h.tolist()
    mem = {}

    def root(i):
        while par[i] != i:
            par[i] = par[par[i]]
            i = par[i]
        return i

    for i in np.argsort(h).tolist():
        rs = {root(j) for j in nb[i] if par[j] >= 0}
        if not rs:
            par[i] = i
            low[i] = hl[i]
            mem[i] = [i]
            continue
        r = min(rs, key=lambda x: low[x])
        par[i] = r
        mem[r].append(i)
        for q in rs:
            if q == r:
                continue
            for x in (q, r):  # both basins are full to this pass: record them if deep enough
                if hl[i] - low[x] >= persist and x not in done:
                    done[x] = (hl[i], list(mem[x]))
            par[q] = r
            mem[r] += mem.pop(q)
    out = []
    for r, (sp, vs) in done.items():
        vs = np.array(vs)
        vs = vs[h[vs] < sp]
        ar = A[vs].sum()
        if not area[0] < ar < area[1]:
            continue
        w = A[vs]
        c = np.average(V[vs], axis=0, weights=w)
        ax = unit((NS[vs] * w[:, None]).sum(0) + (N[vs] * w[:, None]).sum(0))
        d = V[vs] - c
        d -= (d @ ax)[:, None] * ax
        val, vec = np.linalg.eigh((d * w[:, None]).T @ d / w.sum())
        semi = 2 * np.sqrt(np.maximum(val[1:], 1e-12))
        long_dir = unit(vec[:, 2] - (vec[:, 2] @ ax) * ax)
        if ao is not None and np.average(ao[vs], weights=w) < open_:
            continue
        k = max(1, int(round(semi[1] / semi[0] / long_ * 1.35))) if semi[1] / semi[0] > long_ else 1
        t = d @ long_dir
        pts = []
        for j in range(k):
            lo, hi = np.quantile(t, [j / k, (j + 1) / k])
            g = (t >= lo) & (t <= hi)
            m = np.average(V[vs][g], axis=0, weights=w[g])
            q = vs[g]
            pts.append(V[q[np.argmin(np.linalg.norm(V[q] - m, axis=1) / MM * 0.5 + h[q])]])
        out.append(
            dict(
                verts=vs,
                centres=pts,
                axis=ax,
                semi=(float(semi[1]) / k, float(semi[0])),
                dir=long_dir,
                depth=sp - low[r],
                area=ar,
            )
        )
    return out, h
