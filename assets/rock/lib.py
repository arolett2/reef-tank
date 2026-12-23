"""Shared helpers for rock and sand: SDF volumes (openvdb), noise, image IO, Cycles set-up. Units here are
mm, z up, front = -y."""

import bpy, numpy as np, openvdb as vdb, pathlib, time, mathutils

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets/src-cache'
CACHE = ROOT / 'assets/rock/cache'  # what one step leaves for the next; build.sh makes it all again
CACHE.mkdir(exist_ok=True)
np.seterr(all='ignore')
T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


# ---- images
def read_img(path, colorspace=None, size=None):
    i = bpy.data.images.load(str(path), check_existing=False)
    if colorspace:
        i.colorspace_settings.name = colorspace
    if size:
        i.scale(size, size)
    return img_np(i)


def img_np(i):
    w, h = i.size
    b = np.empty(w * h * 4, np.float32)
    i.pixels.foreach_get(b)
    return b.reshape(h, w, 4)  # row 0 = bottom, v up


def np_img(name, a, colorspace='sRGB', path=None, quality=90):
    h, w = a.shape[:2]
    b = np.ones((h, w, 4), np.float32)
    if a.ndim == 2:
        b[..., :3] = a[..., None]
    else:
        b[..., : a.shape[2]] = a
    i = bpy.data.images.new(name, w, h, alpha=False)
    i.colorspace_settings.name = colorspace
    i.pixels.foreach_set(b.ravel())
    i.update()
    if path:
        i.filepath_raw = str(path)
        i.file_format = 'PNG' if str(path).endswith('png') else 'JPEG'
        i.save(quality=quality) if i.file_format == 'JPEG' else i.save()
    return i


def sample_uv(img, uv, wrap=True):
    h, w = img.shape[:2]
    x = uv[:, 0] * w - 0.5
    y = uv[:, 1] * h - 0.5
    x0 = np.floor(x).astype(np.int64)
    y0 = np.floor(y).astype(np.int64)
    fx = (x - x0).astype(np.float32)
    fy = (y - y0).astype(np.float32)
    f = (lambda v, n: v % n) if wrap else (lambda v, n: np.clip(v, 0, n - 1))
    xa, xb, ya, yb = f(x0, w), f(x0 + 1, w), f(y0, h), f(y0 + 1, h)
    if img.ndim == 3:
        fx = fx[:, None]
        fy = fy[:, None]
    return (img[ya, xa] * (1 - fx) + img[ya, xb] * fx) * (1 - fy) + (
        img[yb, xa] * (1 - fx) + img[yb, xb] * fx
    ) * fy


# ---- noise
def _hash(i, j, k, seed):
    n = (
        i.astype(np.uint32) * np.uint32(374761393)
        + j.astype(np.uint32) * np.uint32(668265263)
        + k.astype(np.uint32) * np.uint32(2147483647)
        + np.uint32(seed * 1274126177 & 0xFFFFFFFF)
    )
    n = (n ^ (n >> np.uint32(13))) * np.uint32(1274126177)
    n = (n ^ (n >> np.uint32(16))) * np.uint32(2246822519)
    return (n ^ (n >> np.uint32(13))).astype(np.float32) / 4294967295.0


def vnoise(p, scale, seed=0):
    """value noise, 0-1, feature size `scale` mm"""
    q = p / scale
    f = np.floor(q)
    i = f.astype(np.int64)
    f = (q - f).astype(np.float32)
    f = f * f * f * (f * (f * 6 - 15) + 10)
    r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (
                    (f[:, 0] if a else 1 - f[:, 0])
                    * (f[:, 1] if b else 1 - f[:, 1])
                    * (f[:, 2] if c else 1 - f[:, 2])
                )
                r = r + w * _hash(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c, seed)
    return r


def fbm(p, scale, oct=4, seed=0, gain=0.5):
    r = 0
    a = 1
    t = 0
    for o in range(oct):
        r = r + a * vnoise(p + o * 17.3, scale / 2.07**o, seed + o)
        t += a
        a *= gain
    return r / t


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---- volumes
class Vol:
    """dense array on a regular grid; index (i,j,k) sits at (lo+ijk)*h"""

    def __init__(s, a, lo, h):
        s.a = a
        s.lo = np.asarray(lo, np.int64)
        s.h = h

    def grid(s, bg):
        g = vdb.FloatGrid(bg)
        g.copyFromArray(np.ascontiguousarray(s.a), ijk=tuple(int(v) for v in s.lo), tolerance=0)
        g.transform = vdb.createLinearTransform(voxelSize=s.h)
        g.gridClass = vdb.GridClass.LEVEL_SET
        return g

    def sample(s, p, chunk=2_000_000):
        out = []
        for c in range(0, len(p), chunk):
            q = p[c : c + chunk] / s.h - s.lo
            q = np.clip(q, 0, np.array(s.a.shape[:3]) - 1.001)
            i = q.astype(np.int64)
            f = (q - i).astype(np.float32)
            r = 0
            n1, n2 = s.a.shape[1:3]
            A = s.a.reshape(-1, *s.a.shape[3:])
            b0 = (i[:, 0] * n1 + i[:, 1]) * n2 + i[:, 2]
            for a in (0, 1):
                for b in (0, 1):
                    for d in (0, 1):
                        w = (
                            (f[:, 0] if a else 1 - f[:, 0])
                            * (f[:, 1] if b else 1 - f[:, 1])
                            * (f[:, 2] if d else 1 - f[:, 2])
                        )
                        v = A[b0 + (a * n1 + b) * n2 + d]
                        r = r + (w[:, None] * v if v.ndim > 1 else w * v)
            out.append(np.asarray(r, np.float32))
        return np.concatenate(out)


def mesh_sdf(P, F, h, half=6):
    """level set of a closed mesh as a dense Vol. F may be tris or quads"""
    P = np.asarray(P, np.float32)
    F = np.asarray(F, np.uint32)
    kw = dict(triangles=F) if F.shape[1] == 3 else dict(quads=F)
    g = vdb.FloatGrid.createLevelSetFromPolygons(
        P, transform=vdb.createLinearTransform(voxelSize=h), halfWidth=half, **kw
    )
    lo, hi = g.evalActiveVoxelBoundingBox()
    a = np.empty(np.array(hi) - lo + 1, np.float32)
    g.copyToArray(a, ijk=lo)
    return Vol(a, lo, h)


def polys(vol, bg, iso=0.0, adapt=0.0):
    g = vol.grid(bg)
    P, T, Q = g.convertToPolygons(isovalue=iso, adaptivity=adapt)
    T = np.asarray(T, np.int64).reshape(-1, 3)
    Q = np.asarray(Q, np.int64).reshape(-1, 4)
    F = np.concatenate([T, Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    return np.asarray(P, np.float32), F[:, ::-1] if orient(P, F) < 0 else F


def orient(P, F):
    a, b, c = P[F[:, 0]].astype(np.float64), P[F[:, 1]], P[F[:, 2]]
    return np.einsum('ij,ij->i', a, np.cross(b, c)).sum()


def blur(a, r, passes=2):
    """separable box blur of radius r voxels, edge clamped"""
    if r < 1:
        return a
    for _ in range(passes):
        for ax in range(3):
            b = np.moveaxis(a, ax, 0)
            n = b.shape[0]
            c = np.cumsum(
                np.concatenate([np.repeat(b[:1], r + 1, 0), b, np.repeat(b[-1:], r, 0)]),
                0,
                dtype=np.float32 if n < 900 else np.float64,
            )
            a = np.moveaxis(((c[2 * r + 1 :] - c[: -2 * r - 1]) / (2 * r + 1)).astype(np.float32), 0, ax)
    return a


def blur2(a, r, passes=2):
    """the same for one image, h x w or h x w x c, tiling"""
    if r < 1:
        return a
    for _ in range(passes):
        for ax in (0, 1):
            b = np.moveaxis(a, ax, 0)
            c = np.cumsum(np.concatenate([b[-(r + 1) :], b, b[:r]]), 0, dtype=np.float64)
            a = np.moveaxis(((c[2 * r + 1 :] - c[: -2 * r - 1]) / (2 * r + 1)).astype(np.float32), 0, ax)
    return a


def down(a, k):
    s = [n // k * k for n in a.shape]
    b = a[: s[0], : s[1], : s[2]]
    return b.reshape(s[0] // k, k, s[1] // k, k, s[2] // k, k).mean((1, 3, 5))


def components(P, F):
    """label per vertex: hook roots to smaller roots, then compress"""
    L = np.arange(len(P))
    u = np.concatenate([F[:, 0], F[:, 1]])
    v = np.concatenate([F[:, 1], F[:, 2]])
    while True:
        a, b = L[u], L[v]
        k = a != b
        if not k.any():
            return L
        u, v, a, b = u[k], v[k], a[k], b[k]
        np.minimum.at(L, np.maximum(a, b), np.minimum(a, b))
        while True:
            N = L[L]
            if (N == L).all():
                break
            L = N


def largest(P, F):
    L = components(P, F)
    u, n = np.unique(L, return_counts=True)
    k = L == u[n.argmax()]
    m = np.cumsum(k) - 1
    return P[k], m[F[k[F[:, 0]]]]


def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    N = np.stack([sum(np.bincount(F[:, k], n[:, i], len(P)) for k in range(3)) for i in range(3)], 1)
    return (N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)).astype(np.float32)


def visible(P, F, D, lo, h, scale):
    """0-1: how much a viewer at the front glass sees of each vertex. Front, top and open rims high;
    underside, back and tunnels low"""
    k = 4
    o = blur(down(np.clip(0.5 - D / (4 * h), 0, 1), k), max(1, round(9 * scale**0.5 / (k * h))), 2)
    N = normals(P, F)
    S = N.copy()
    for _ in range(4):
        S = np.stack(
            [
                sum(
                    np.bincount(F[:, a], S[F[:, (a + 1) % 3], i] + S[F[:, (a + 2) % 3], i], len(P))
                    for a in range(3)
                )
                for i in range(3)
            ],
            1,
        ).astype(np.float32)
        S /= np.maximum(np.linalg.norm(S, axis=1, keepdims=True), 1e-6)
    f = Vol(o, np.asarray(lo) / k, h * k).sample((P + N * 4).astype(np.float32))
    face = np.clip(
        np.maximum.reduce([-S[:, 1] * 1.25 + 0.35, S[:, 2] * 1.1 + 0.3, np.abs(S[:, 0]) * 0.75]), 0, 1
    )
    return np.clip(face * (1 - sstep(0.62, 0.88, f)), 0.04, 1)


# ---- blender
def to_mesh(name, P, F, attrs={}, smooth=True):
    me = bpy.data.meshes.new(name)
    n = len(F)
    k = F.shape[1]
    me.vertices.add(len(P))
    me.vertices.foreach_set('co', np.asarray(P, np.float32).ravel())
    me.loops.add(n * k)
    me.loops.foreach_set('vertex_index', np.asarray(F, np.int32).ravel())
    me.polygons.add(n)
    me.polygons.foreach_set('loop_start', np.arange(0, n * k, k, dtype=np.int32))
    me.polygons.foreach_set('loop_total', np.full(n, k, np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.full(n, smooth))
    for a, v in attrs.items():
        t = me.attributes.new(a, 'FLOAT' if v.ndim == 1 else 'FLOAT_COLOR', 'POINT')
        if v.ndim == 1:
            t.data.foreach_set('value', v.astype(np.float32))
        else:
            t.data.foreach_set(
                'color',
                np.concatenate([v[:, :3], v[:, 3:4] if v.shape[1] > 3 else np.ones((len(v), 1))], 1)
                .astype(np.float32)
                .ravel(),
            )
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def from_mesh(o):
    me = o.data
    me.calc_loop_triangles()
    P = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', P)
    F = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', F)
    return P.reshape(-1, 3), F.reshape(-1, 3)


def cycles(samples=32, res=640):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'METAL'
    p.get_devices()
    [setattr(d, 'use', True) for d in p.devices]
    sc.cycles.device = 'GPU'
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.view_settings.view_transform = 'AgX'
    return sc


def wipe():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat_clay(col=0.55):
    m = bpy.data.materials.new('clay')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (col, col, col * 0.98, 1)
    b.inputs['Roughness'].default_value = 0.8
    return m


def world(v=0.35):
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (v, v * 1.03, v * 1.08, 1)
    bpy.context.scene.world = w


def shot(path, centre, d, dist, lens=60, light=(0.5, -0.6, 1.1), energy=3.2, up='Y', size=None):
    """camera at centre + unit(d)*dist looking at centre, sun from `light`"""
    sc = bpy.context.scene
    v = mathutils.Vector(d).normalized()
    c = mathutils.Vector(centre)
    for n in ('cam', 'sun'):
        if n in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[n])
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = lens
    cam.data.clip_start = dist / 200
    cam.data.clip_end = dist * 50
    cam.location = c + v * dist
    cam.rotation_euler = (-v).to_track_quat('-Z', up).to_euler()
    sc.collection.objects.link(cam)
    sc.camera = cam
    s = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    s.data.energy = energy
    s.data.angle = 0.06
    s.rotation_euler = mathutils.Vector(light).to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(s)
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def montage(paths, cols, out):
    I = [read_img(p, 'Non-Color') for p in paths]
    h, w = I[0].shape[:2]
    r = -(-len(I) // cols)
    O = np.ones((r * h, cols * w, 4), np.float32)
    for k, b in enumerate(I):
        y = r - 1 - k // cols
        x = k % cols
        O[y * h : y * h + h, x * w : x * w + w] = b
    np_img('mont', O, 'Non-Color', out)


# ---- mesh and glb hygiene
def tidy(P, F, eps=1e-3):
    """collapse near-zero-area triangles (keeps the surface closed)"""
    import bmesh

    o = to_mesh('tidy', P, F)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.dissolve_degenerate(bm, dist=0.02, edges=bm.edges[:])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(o.data)
    bad = sum(not e.is_manifold for e in bm.edges)
    bm.free()
    r = from_mesh(o)
    bpy.data.objects.remove(o)
    log('tidy', len(F), '->', len(r[1]), 'open edges', bad)
    return r


def fix_glb(path):
    """unit normals and tangents, no zero vectors; fails the build otherwise"""
    import struct, json

    b = bytearray(pathlib.Path(path).read_bytes())
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20 : 20 + n])
    base = 28 + n
    fixed = 0

    def view(i):
        a = j['accessors'][i]
        v = j['bufferViews'][a['bufferView']]
        k = {'VEC3': 3, 'VEC4': 4}[a['type']]
        assert a['componentType'] == 5126 and v.get('byteStride', 4 * k) == 4 * k
        return np.frombuffer(
            b, np.float32, a['count'] * k, base + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        ).reshape(-1, k)

    for m in j['meshes']:
        for p in m['primitives']:
            A = p['attributes']
            N = view(A['NORMAL'])
            l = np.linalg.norm(N, axis=1)
            q = ~(np.abs(l - 1) < 0.01)
            N[q] = np.where(l[q, None] > 1e-6, N[q] / np.maximum(l[q, None], 1e-6), [0, 1, 0])
            fixed += int(q.sum())
            if 'TANGENT' not in A:
                continue
            T = view(A['TANGENT'])
            t = T[:, :3]
            l = np.linalg.norm(t, axis=1)
            q = ~(l > 0.5) | ~np.isfinite(T).all(1)
            ref = np.where(np.abs(N[:, :1]) < 0.8, [[1.0, 0, 0]], [[0, 0, 1.0]])
            alt = np.cross(N, ref)
            alt /= np.linalg.norm(alt, axis=1, keepdims=True)
            t[q] = alt[q]
            t /= np.linalg.norm(t, axis=1, keepdims=True)
            T[:, 3] = np.where(T[:, 3] < 0, -1, 1)
            fixed += int(q.sum())
            for V in (N, T[:, :3]):
                l = np.linalg.norm(V, axis=1)
                assert np.isfinite(V).all() and l.min() > 0.99 and l.max() < 1.01, 'bad vectors'
    pathlib.Path(path).write_bytes(b)
    log('glb vectors checked, repaired', fixed)
