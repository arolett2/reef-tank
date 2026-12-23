"""Sand: 12 instancing grains with a shared atlas, a tiling 2k grain texture, the same sand pressed against glass, and the bed.
Blender -b --factory-startup --python-exit-code 1 -P assets/sand/build.py -- <grains|tile|face|bed|view> ..."""

import sys, pathlib, json, struct

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'rock'))
from lib import *

HERE = pathlib.Path(__file__).parent
CACHE = HERE / 'cache'
PUB = ROOT / 'public/assets/sand'
steps = sys.argv[sys.argv.index('--') + 1 :]
TILE = 120.0  # mm
LIN = lambda c: np.where(
    np.asarray(c) <= 0.04045, np.asarray(c) / 12.92, ((np.asarray(c) + 0.055) / 1.055) ** 2.4
)


def scan(f, unit):
    wipe()
    bpy.ops.import_scene.gltf(filepath=str(SRC / f))
    o = next(o for o in bpy.data.objects if o.type == 'MESH')
    P, F = from_mesh(o)
    M = np.array(o.matrix_world)
    P = (P.astype(float) @ M[:3, :3].T + M[:3, 3]) * unit
    return P - P.min(0), F


def poly(X, r, rng, n=11, sharp=0.4):
    """rounded random convex chunk"""
    d = rng.normal(size=(n, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    off = r * rng.uniform(0.62, 1.05, n)
    v = X @ d.T - off
    k = r * (1 - sharp) * 0.35 + 1e-3
    m = v.max(1, keepdims=True)
    return m[:, 0] + k * np.log(np.exp((v - m) / k).sum(1))


def grid(r, n):
    a = np.linspace(-r, r, n).astype(np.float32)
    return np.stack(np.meshgrid(a, a, a, indexing='ij'), -1).reshape(-1, 3), 2 * r / (n - 1)


def solid(d, r, n):
    d = d.reshape(n, n, n).astype(np.float32).copy()
    h = 2 * r / (n - 1)
    d[[0, -1]] = h
    d[:, [0, -1]] = h
    d[..., [0, -1]] = h
    P, F = polys(Vol(d, (0, 0, 0), 1.0), 9.0)
    P, F = largest(P, F)
    P = P - (P.max(0) + P.min(0)) / 2
    c = P @ np.linalg.svd(P - P.mean(0), full_matrices=False)[2].T
    c -= (c.max(0) + c.min(0)) / 2
    c = c[:, [0, 1, 2]] * (
        1 if np.linalg.det(np.linalg.svd(P - P.mean(0), full_matrices=False)[2]) > 0 else np.array([1, 1, -1])
    )
    return c / np.ptp(c, 0).max(), F


def grains(seed, count, tris, n0=56, hs=(0.3, 0.4), hi=False):
    """list of (name, unit-length verts with flattest axis z, faces)"""
    rng = np.random.default_rng(seed)
    G = []
    b = np.load(HERE.parent / 'rock/cache/brick_gon_under.npz')
    gv = mesh_sdf(b['P'], b['F'], hs[0], 8)
    gn = normals(b['P'], b['F'])
    P2, F2 = scan('p0-Part-100k-4096.glb', 1)
    sv = mesh_sdf(P2, F2, hs[1], 8)
    P2n = normals(P2, F2)
    ctr = P2.mean(0)
    far = np.argsort(-np.linalg.norm(P2 - ctr, axis=1))[:4000]
    kinds = [
        'chip',
        'chip',
        'shard',
        'chip',
        'branch',
        'worn',
        'chip',
        'flake',
        'shard',
        'worn',
        'snail',
        'branch',
    ]
    for i in range(count):
        k = (
            kinds[i % 12]
            if count == 12
            else rng.choice(['chip', 'worn', 'shard', 'branch', 'flake'], p=[0.46, 0.24, 0.17, 0.08, 0.05])
        )
        n = n0
        r = 1.0
        X, _ = grid(1.25, n)
        if k in ('chip', 'worn'):
            j = rng.integers(len(b['P']))
            s = rng.uniform(2.6, 5) if k == 'chip' else rng.uniform(5, 8)
            q = b['P'][j] - gn[j] * s * 0.5 + X * s
            d = np.maximum(
                gv.sample(q.astype(np.float32)) / s,
                poly(X, 0.95, rng, 12 if k == 'chip' else 9, 0.75 if k == 'chip' else 0.25),
            )
            d = d + (vnoise(X, 0.3, i) - 0.5) * (0.06 if k == 'chip' else 0.03)
            if (d < 0).mean() < 0.06:
                d = poly(X, 0.95, rng, 12, 0.6) + (fbm(X, 0.35, 3, i) - 0.5) * 0.16
        elif k == 'branch':  # snapped, not sawn: each end breaks on its own rough slope
            best = 0
            for _ in range(70 if hi else 12):
                j = far[rng.integers(len(far))]
                sc_ = rng.uniform(4.6, 7.0)
                Xs = X[::7]
                c = P2[j]
                e = sv.sample((c - P2n[j] * 1.2 + Xs * sc_).astype(np.float32))
                q = Xs[(e < 0) & (np.linalg.norm(Xs, axis=1) < 1)]
                if len(q) < 60:
                    continue
                w_ = np.sqrt(np.linalg.eigvalsh(np.cov(q.T)))
                el = w_[2] / w_[1]
                if el > best and w_[1] > 0.17:
                    best = el
                    sel_ = (c - P2n[j] * 1.2, sc_)
            c, sc_ = sel_
            d = sv.sample((c + X * sc_).astype(np.float32)) / sc_
            core = X[(d < 0) & (np.linalg.norm(X, axis=1) < 1)]
            ax = np.linalg.svd((core - core.mean(0))[::97], full_matrices=False)[2][0]
            X_c = X - core.mean(0)
            for sg in (-1, 1):
                e = ax * sg + rng.normal(0, 0.38, 3)
                e /= np.linalg.norm(e)
                d = np.maximum(
                    d, X_c @ e - rng.uniform(0.62, 0.95) - (fbm(X, 0.42, 3, i * 3 + sg) - 0.5) * 0.42
                )
        elif k == 'shard':  # a chip of a ribbed bivalve, thin at the lip
            R = rng.uniform(0.95, 1.5)
            C = np.array([0, 0, -R])
            v = X - C
            rad = np.linalg.norm(v, axis=1)
            ang = np.arctan2(v[:, 0], v[:, 1] + 2.2)
            gl = np.hypot(X[:, 0], X[:, 1] + 1.6)
            th = (0.052 if hi else 0.06) * (1 - 0.35 * np.clip(np.hypot(X[:, 0], X[:, 1]), 0, 1))
            d = (
                np.abs(
                    rad
                    - R
                    - 0.020 * np.sin(ang * rng.uniform(30, 44))
                    - 0.010 * np.sin(gl * 38 + 4 * vnoise(X, 0.5, i))
                )
                - th
            )
            Y = X * [1, rng.uniform(1.05, 1.45), 0.4]
            d = np.maximum(d, poly(Y, 0.98, rng, 7, 0.95) + (fbm(X, 0.3, 3, i) - 0.5) * 0.22)
        elif k == 'flake':
            a = np.arctan2(X[:, 1], X[:, 0])
            rr = np.linalg.norm(X[:, :2] * [1, 1.2], axis=1)
            d = np.maximum(
                rr - 0.95 * (1 - 0.10 * np.cos(a * 3 + 1) - 0.05 * np.cos(a * 5)),
                np.abs(X[:, 2] - 0.12 * rr**2 + 0.05 * np.sin(X[:, 0] * 3)) - 0.10 - 0.05 * (1 - rr),
            )
            d = d + (vnoise(X, 0.2, i) - 0.5) * 0.05
        else:  # snail: a tapering coil
            d = np.full(len(X), 9.0, np.float32)
            for t in np.linspace(0, 1, 60):
                a = t * 4.2 * 2 * math.pi
                q = 0.43 * (1 - t) ** 0.9 + 0.02
                d = np.minimum(
                    d,
                    np.linalg.norm(X - np.array([q * math.cos(a), q * math.sin(a), -0.72 + 1.75 * t]), axis=1)
                    - (0.40 * (1 - t) ** 0.95 + 0.045) * (1 + 0.035 * math.cos(a * 9)),
                )
        X_, F_ = solid(d, 1.25, n)
        wipe_o = to_mesh('g', X_, F_)
        wipe_o.data.materials.clear()
        m = wipe_o.modifiers.new('d', 'DECIMATE')
        t = tris if isinstance(tris, int) else tris[i % 12]
        m.ratio = min(1, t / len(F_))
        me = bpy.data.meshes.new_from_object(wipe_o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o = bpy.data.objects.new('t', me)
        g = from_mesh(o)
        bpy.data.objects.remove(wipe_o)
        bpy.data.objects.remove(o)
        G.append((k, *g, X_, F_) if hi else (k, *g))
    return G


if 'grains' in steps:
    G = grains(5, 12, [130, 150, 150, 120, 150, 110, 130, 120, 150, 90, 150, 150], 104, (0.2, 0.2), True)
    log('shapes')
    wipe()
    sc = cycles(8, 512)
    sc.cycles.use_denoising = False
    rng = np.random.default_rng(3)
    size = [2.6, 1.8, 3.6, 1.3, 3.8, 1.6, 2.2, 3.2, 2.4, 1.1, 2.8, 2.9]
    col = [
        (0.86, 0.83, 0.76),
        (0.80, 0.74, 0.63),
        (0.90, 0.86, 0.81),
        (0.88, 0.86, 0.82),
        (0.89, 0.87, 0.82),
        (0.78, 0.71, 0.60),
        (0.72, 0.66, 0.57),
        (0.90, 0.89, 0.84),
        (0.83, 0.68, 0.64),
        (0.55, 0.50, 0.44),
        (0.84, 0.76, 0.66),
        (0.87, 0.84, 0.78),
    ]
    info = []
    AT = 1024
    TL = np.load(HERE.parent / 'rock/cache/tiles.npz')
    fim = {}
    for nm in ('porous', 'knobs', 'pits'):
        for q in 'HC':
            v = TL[f'{nm}_{q}']
            w4 = np.ones((*v.shape[:2], 4), np.float32)
            w4[..., :3] = v[..., None] if v.ndim == 2 else v
            i = bpy.data.images.new(nm + q, v.shape[1], v.shape[0], float_buffer=True, is_data=True)
            i.pixels.foreach_set(w4.ravel())
            i.update()
            i.pack()
            fim[nm + q] = i
    img = {k: bpy.data.images.new(k, AT, AT, float_buffer=True, is_data=True) for k in ('colour', 'normal')}
    for v in img.values():
        v.pixels.foreach_set(
            np.tile(np.float32([0.5, 0.5, 1, 1] if v.name == 'normal' else [0.8, 0.8, 0.8, 1]), AT * AT)
        )
    lows = []
    lm = bpy.data.materials.new('grain')
    lm.use_nodes = True
    tn = lm.node_tree.nodes.new('ShaderNodeTexImage')
    lm.node_tree.nodes.active = tn
    for i, ((k, P, F, HP, HF), s, c) in enumerate(zip(G, size, col)):
        lo_ = to_mesh(f'grain-{i + 1:02d}-{k}', P * s, F)
        lo_.data.materials.append(lm)
        hi = to_mesh('hi', HP * s, HF)
        hm = bpy.data.materials.new('h')
        hm.use_nodes = True
        nt = hm.node_tree
        lk = nt.links.new
        new = nt.nodes.new
        hi.data.materials.append(hm)
        out = nt.nodes['Material Output']
        pb = nt.nodes['Principled BSDF']
        em = new('ShaderNodeEmission')
        # skin from the scans: porous rock for chips, corallites for branch bits, stained pits for worn grains; shells stay nearly smooth
        nm, tile, amp = dict(
            chip=('porous', 11, 0.20),
            worn=('pits', 13, 0.10),
            branch=('knobs', 14, 0.26),
            flake=('pits', 11, 0.10),
            shard=('pits', 26, 0.03),
            snail=('pits', 22, 0.04),
        )[k]
        tc = new('ShaderNodeTexCoord')
        mp = new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (1 / tile,) * 3
        mp.inputs['Location'].default_value = tuple(rng.random(3))
        lk(tc.outputs['Object'], mp.inputs[0])
        t = {}
        for q in 'HC':
            x = new('ShaderNodeTexImage')
            x.projection = 'BOX'
            x.projection_blend = 0.3
            x.image = fim[nm + q]
            lk(mp.outputs[0], x.inputs[0])
            t[q] = x.outputs[0]
        bp = new('ShaderNodeBump')
        bp.inputs['Strength'].default_value = 1
        bp.inputs['Distance'].default_value = amp
        lk(t['H'], bp.inputs['Height'])
        lk(bp.outputs[0], pb.inputs['Normal'])
        ao = new('ShaderNodeAmbientOcclusion')
        ao.inputs['Distance'].default_value = 0.5
        ao.samples = 12
        mr = new('ShaderNodeMapRange')
        mr.inputs[3].default_value = 0.42
        lk(ao.outputs['AO'], mr.inputs[0])
        vm = new('ShaderNodeVectorMath')
        vm.operation = 'SCALE'
        lk(t['C'], vm.inputs[0])
        lk(mr.outputs[0], vm.inputs['Scale'])
        v2 = new('ShaderNodeVectorMath')
        v2.operation = 'SCALE'
        lk(vm.outputs[0], v2.inputs[0])
        v2.inputs['Scale'].default_value = 0.72
        last = v2.outputs[0]
        if k in ('shard', 'snail'):  # growth bands
            wv = new('ShaderNodeTexWave')
            wv.wave_type = 'RINGS'
            wv.inputs['Scale'].default_value = 0.9
            wv.inputs['Distortion'].default_value = 2.5
            lk(tc.outputs['Object'], wv.inputs[0])
            m2 = new('ShaderNodeMapRange')
            m2.inputs[3].default_value = 0.82
            m2.inputs[4].default_value = 1.12
            lk(wv.outputs['Fac'], m2.inputs[0])
            v3 = new('ShaderNodeVectorMath')
            v3.operation = 'SCALE'
            lk(last, v3.inputs[0])
            lk(m2.outputs[0], v3.inputs['Scale'])
            last = v3.outputs[0]
        lk(last, em.inputs[0])
        bpy.ops.object.select_all(action='DESELECT')
        lo_.select_set(True)
        bpy.context.view_layer.objects.active = lo_
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=1.2, island_margin=0.03)
        bpy.ops.object.mode_set(mode='OBJECT')
        uv = np.empty(len(lo_.data.loops) * 2, np.float32)
        L = lo_.data.uv_layers[0].data
        L.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        uv = (uv - uv.min(0)) / np.ptp(uv, 0).max()
        uv = (uv * 0.93 + 0.035 + [i % 4, i // 4]) / 4
        L.foreach_set('uv', uv.astype(np.float32).ravel())
        be = sc.render.bake
        be.use_selected_to_active = True
        be.use_clear = False
        be.cage_extrusion = 0.09 * s
        be.margin = 4
        hi.select_set(True)
        for q, typ, sk in (('normal', 'NORMAL', pb), ('colour', 'EMIT', em)):
            [nt.links.remove(l) for l in list(out.inputs[0].links)]
            lk(sk.outputs[0], out.inputs[0])
            tn.image = img[q]
            bpy.ops.object.bake(type=typ, normal_space='TANGENT', use_clear=False)
        bpy.data.objects.remove(hi)
        lo_.data.transform(mathutils.Matrix.Scale(0.001, 4))
        v = np.clip(
            LIN(np.clip(np.array(c) * (0.9 + 0.2 * fbm(P * s, 0.8, 2, i))[:, None], 0, 1)) * 1.22, 0, 1
        )
        ca = lo_.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        ca.data.foreach_set('color', np.c_[v, np.ones(len(v))].astype(np.float32).ravel())
        lo_.data.color_attributes.active_color = ca
        lows.append(lo_)
        info.append(dict(name=lo_.name, kind=k, mm=s, triangles=len(F)))
    A = np.clip(img_np(img['colour'])[..., :3], 0, 1)
    A = np.where(A <= 0.0031308, A * 12.92, 1.055 * A ** (1 / 2.4) - 0.055)
    ai = np_img('grain-atlas', A, 'sRGB')
    ai.pack()
    ni = np_img('grain-normal', np.clip(img_np(img['normal'])[..., :3], 0, 1), 'Non-Color')
    ni.pack()
    nt = lm.node_tree
    bs = nt.nodes['Principled BSDF']
    bs.inputs['Roughness'].default_value = 0.78
    tn.image = ai
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color'
    mx = nt.nodes.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    mx.blend_type = 'MULTIPLY'
    mx.inputs['Factor'].default_value = 1
    nt.links.new(tn.outputs[0], mx.inputs[6])
    nt.links.new(vc.outputs[0], mx.inputs[7])
    nt.links.new(mx.outputs[2], bs.inputs[0])
    t2 = nt.nodes.new('ShaderNodeTexImage')
    t2.image = ni
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(t2.outputs[0], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], bs.inputs['Normal'])
    bpy.ops.object.select_all(action='DESELECT')
    [o.select_set(True) for o in lows]
    bpy.ops.export_scene.gltf(
        filepath=str(PUB / 'sand-grains.glb'),
        export_format='GLB',
        use_selection=True,
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_yup=True,
        export_animations=False,
        export_tangents=True,
        export_image_format='JPEG',
        export_jpeg_quality=90,
    )
    fix_glb(PUB / 'sand-grains.glb')
    json.dump(info, open(CACHE / 'grains.json', 'w'))
    log('grains', [(d['kind'], d['triangles']) for d in info])
if 'tile' in steps:
    G = grains(11, 46, 260)
    rng = np.random.default_rng(8)
    log('tile grains ready')
    # drop grains one at a time onto a periodic height map; each settles on what is under it
    n = 1200
    px = TILE / n
    H = np.zeros((n, n), np.float32)
    N = 78000
    sz = np.clip(rng.lognormal(math.log(0.70), 0.46, N), 0.34, 2.6)
    sz[rng.random(N) < 0.0035] *= 1.7
    order = np.argsort(-sz + rng.normal(0, 0.8, N))
    sz = sz[order]
    pos = np.empty((N, 3))
    pick = rng.integers(len(G), size=N)
    xy = rng.random((N, 2)) * TILE
    bl = None
    for i in range(N):
        r = sz[i] * 0.42
        best = None
        for t in range(3):  # roll to the lowest of a few nearby spots
            p = xy[i] + (rng.normal(0, sz[i] * 0.7, 2) if t else 0)
            c = (p / px).astype(int)
            w = max(1, int(r / px))
            ix = np.arange(c[0] - w, c[0] + w + 1) % n
            iy = np.arange(c[1] - w, c[1] + w + 1) % n
            z = float(H[iy][:, ix].mean())
            if best is None or z < best[0]:
                best = (z, p, ix, iy, w)
        z, p, ix, iy, w = best
        g = np.arange(-w, w + 1) * px
        dome = np.sqrt(np.maximum(r * r - g[:, None] ** 2 - g[None] ** 2, 0)) * 0.75
        pos[i] = (p[0] % TILE, p[1] % TILE, z + sz[i] * 0.18)
        sub = H[np.ix_(iy, ix)]
        H[np.ix_(iy, ix)] = np.where(dome > 0, np.maximum(sub, z + sz[i] * 0.12 + dome), sub)
    log('dropped', N, 'depth', H.mean().round(2), H.std().round(2))
    vis = pos[:, 2] > np.percentile(H, 1) - 3.2
    diff = read_img(SRC / 'coral_gravel_diff_4k.jpg')
    lum = diff[..., :3].mean(-1)
    g01 = lum[rng.integers(0, 4096, N), rng.integers(0, 4096, N)]
    g01 = np.argsort(np.argsort(g01)) / N  # each grain takes its tone rank from a random gravel pixel
    ramp = np.float32(
        [
            [0.66, 0.59, 0.49],
            [0.77, 0.71, 0.61],
            [0.84, 0.795, 0.71],
            [0.88, 0.85, 0.78],
            [0.91, 0.89, 0.84],
            [0.94, 0.93, 0.89],
        ]
    )
    t = np.clip(g01 * 0.86 + 0.12 + rng.normal(0, 0.05, N), 0, 0.999) * 5
    i0 = t.astype(int)
    gc = ramp[i0] * (1 - (t - i0))[:, None] + ramp[i0 + 1] * (t - i0)[:, None]
    u = rng.random(N)
    gc[(u < 0.010) & (sz < 0.8)] = [0.24, 0.21, 0.19]
    gc[(u > 0.010) & (u < 0.02) & (sz < 1.2)] = [0.66, 0.47, 0.42]
    gc[(u > 0.02) & (u < 0.06)] = [0.70, 0.69, 0.66]
    PP, FF, CC, UU = [], [], [], []
    base = 0
    for i in np.flatnonzero(vis):
        k, P, F = G[pick[i]]
        a = rng.normal(size=4) * [1, 0.55, 0.55, 1]
        a /= np.linalg.norm(a)
        w, x, y, z = a
        R = np.array(
            [
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
            ]
        )
        Q = (P * sz[i] * 1.12) @ R.T + pos[i]
        for dx in (-TILE, 0, TILE):
            if not -4 < pos[i, 0] + dx < TILE + 4:
                continue
            for dy in (-TILE, 0, TILE):
                if not -4 < pos[i, 1] + dy < TILE + 4:
                    continue
                PP.append(Q + [dx, dy, 0])
                FF.append(F + base)
                base += len(Q)
                CC.append(np.repeat(gc[i : i + 1], len(Q), 0))
                UU.append(
                    (P @ R.T)[:, :2] * sz[i] * 0.012 + rng.random(2)
                    if False
                    else np.repeat(rng.random((1, 2)), len(Q), 0)
                )
    PP.append(np.array([[-9, -9, 0.0], [TILE + 9, -9, 0.0], [TILE + 9, TILE + 9, 0.0], [-9, TILE + 9, 0.0]]))
    FF.append(np.array([[0, 1, 2], [0, 2, 3]]) + base)
    CC.append(np.tile([0.60, 0.54, 0.45], (4, 1)))
    UU.append(np.zeros((4, 2)))  # silt floor under the pile
    P = np.concatenate(PP).astype(np.float32)
    F = np.concatenate(FF)
    C = np.concatenate(CC)
    log('pile tris', len(F))
    wipe()
    sc = cycles(8, 512)
    sc.cycles.use_denoising = False
    z0 = float(np.median(P[:, 2][P[:, 2] > H.mean() - 1]))
    hi = to_mesh(
        'hi',
        P,
        F,
        dict(
            col=LIN(C).astype(np.float32),
            off=np.c_[np.concatenate(UU), np.zeros(len(P))].astype(np.float32),
            hgt=P[:, 2],
        ),
    )
    m = bpy.data.materials.new('hi')
    m.use_nodes = True
    nt = m.node_tree
    [nt.nodes.remove(x) for x in list(nt.nodes)]
    new = nt.nodes.new
    lk = nt.links.new
    out = new('ShaderNodeOutputMaterial')
    em = new('ShaderNodeEmission')
    pb = new('ShaderNodeBsdfPrincipled')
    hi.data.materials.append(m)
    at = {k: new('ShaderNodeAttribute') for k in ('col', 'off', 'hgt')}
    [setattr(v, 'attribute_name', k) for k, v in at.items()]
    # surface of each grain: gravel photo detail, magnified, shifted per grain
    l2 = read_img(SRC / 'coral_gravel_diff_4k.jpg', None, 2048)[..., :3].mean(-1)
    hp = l2 - blur(l2[None], 10, 2)[0]
    hp = np.clip(hp / (hp.std() * 6) + 0.5, 0, 1)
    im = np_img('hp', hp, 'Non-Color')
    im.pack()
    tc = new('ShaderNodeTexCoord')
    mp = new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / 60.0,) * 3
    lk(tc.outputs['Object'], mp.inputs[0])
    lk(at['off'].outputs['Vector'], mp.inputs['Location'])
    tx = new('ShaderNodeTexImage')
    tx.projection = 'BOX'
    tx.projection_blend = 0.2
    tx.image = im
    lk(mp.outputs[0], tx.inputs[0])
    mr = new('ShaderNodeMapRange')
    lk(tx.outputs[0], mr.inputs[0])
    mr.inputs[3].default_value = 0.8
    mr.inputs[4].default_value = 1.24
    vm = new('ShaderNodeVectorMath')
    vm.operation = 'SCALE'
    lk(at['col'].outputs[0], vm.inputs[0])
    lk(mr.outputs[0], vm.inputs['Scale'])
    bp = new('ShaderNodeBump')
    bp.inputs['Distance'].default_value = 0.09
    lk(tx.outputs[0], bp.inputs['Height'])
    lk(bp.outputs[0], pb.inputs['Normal'])
    hr = new('ShaderNodeMapRange')
    lk(at['hgt'].outputs['Fac'], hr.inputs[0])
    hr.inputs[1].default_value = z0 - 2
    hr.inputs[2].default_value = z0 + 2
    top = float(P[:, 2].max()) + 1
    pl = to_mesh(
        'pl',
        np.float32([[0, 0, top], [TILE, 0, top], [TILE, TILE, top], [0, TILE, top]]),
        np.array([[0, 1, 2, 3]]),
        smooth=False,
    )
    uv = pl.data.uv_layers.new(name='UVMap')
    uv.data.foreach_set('uv', np.float32([0, 0, 1, 0, 1, 1, 0, 1]))
    pm = bpy.data.materials.new('pl')
    pm.use_nodes = True
    tn = pm.node_tree.nodes.new('ShaderNodeTexImage')
    pm.node_tree.nodes.active = tn
    pl.data.materials.append(pm)
    sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 3.0
    b = sc.render.bake
    b.use_selected_to_active = True
    b.cage_extrusion = 0.01
    b.margin = 0
    bpy.ops.object.select_all(action='DESELECT')
    hi.select_set(True)
    pl.select_set(True)
    bpy.context.view_layer.objects.active = pl
    I = {}
    for k, typ, spp, cs in (
        ('col', 'EMIT', 8, 'sRGB'),
        ('hgt', 'EMIT', 8, 'Non-Color'),
        ('nor', 'NORMAL', 8, 'Non-Color'),
        ('ao', 'AO', 64, 'Non-Color'),
    ):
        i = bpy.data.images.new(k, 2048, 2048, float_buffer=(k == 'hgt'))
        i.colorspace_settings.name = cs
        tn.image = i
        [nt.links.remove(l) for l in list(out.inputs[0].links)]
        if typ == 'EMIT':
            [nt.links.remove(l) for l in list(em.inputs[0].links)]
            lk({'col': vm, 'hgt': hr}[k].outputs[0], em.inputs[0])
            lk(em.outputs[0], out.inputs[0])
        else:
            lk(pb.outputs[0], out.inputs[0])
        sc.cycles.samples = spp
        bpy.ops.object.bake(type=typ, normal_space='TANGENT')
        I[k] = img_np(i)[..., :3]
        log('baked', k, I[k].mean((0, 1)).round(3), I[k].min((0, 1)).round(2))
    ao = I['ao'][..., 0]
    c = I['col']
    c = c * (1 - 0.15 * (1 - ao)[..., None] * [0.8, 1, 1.2])
    hole = I['nor'][..., 2] < 0.02
    nor = np.where(hole[..., None], [0.5, 0.5, 1], I['nor'])
    np_img('a', c, 'sRGB', PUB / 'sand-basecolor.jpg', 92)
    np_img('n', nor, 'Non-Color', PUB / 'sand-normal.jpg', 93)
    hg = I['hgt'][..., 0]
    np_img(
        'o',
        np.stack([ao, np.clip(0.72 + 0.2 * (1 - ao), 0, 1), 0 * ao], -1),
        'Non-Color',
        PUB / 'sand-orm.jpg',
        90,
    )
    np_img('h', hg, 'Non-Color', PUB / 'sand-height.jpg', 92)
    json.dump(dict(tile=TILE / 1000, heightRange=0.004), open(CACHE / 'tile.json', 'w'))
    log('tile done, holes', float(hole.mean()))
if 'face' in steps:
    # the same sand seen through the glass: grains flattened where they touch, gaps packed with fines, sorted layers, an algae line
    W, Hh, FW, FH = 4096, 1024, 280.0, 70.0
    px = FW / W
    rd = lambda n, c: read_img(PUB / f'sand-{n}.jpg', c)[..., :3]
    col = rd('basecolor', None)
    hg = rd('height', 'Non-Color')[..., 0]
    rng = np.random.default_rng(21)
    u = (np.arange(W) + 0.5) * px
    v = (np.arange(Hh) + 0.5) * px
    U, V = np.meshgrid(u, v)
    depth = FH - V
    th = 2 * math.pi * U / FW
    Rr = FW / (2 * math.pi)
    cyl = np.stack([Rr * np.cos(th).ravel(), Rr * np.sin(th).ravel(), V.ravel()], 1).astype(np.float32)
    nz = lambda sc_, o, sd, vz=1.0: fbm(cyl * [1, 1, vz], sc_, o, sd).reshape(Hh, W)
    # three shifted, turned copies of the tile, meeting along grain-scale seams, so 120 mm never shows
    pick = np.argmax(np.stack([nz(26, 4, 30 + i) + 0.05 * nz(1.2, 1, 40 + i) for i in range(3)]), 0)

    def lay(U, V, pick):
        C = np.zeros((*U.shape, 3), np.float32)
        H = np.zeros(U.shape, np.float32)
        for i, (ox, oy, sx, sy, sw) in enumerate([(13, 7, 1, 1, 0), (71, 40, -1, 1, 0), (29, 90, 1, -1, 1)]):
            a, b = (U * sx, V * sy) if not sw else (V * sy, U * sx)
            q = np.stack([(a + ox) / TILE, (b + oy) / TILE], -1).reshape(-1, 2)
            m = (pick == i).ravel()
            C.reshape(-1, 3)[m] = sample_uv(col, q[m])
            H.ravel()[m] = sample_uv(hg, q[m])
        return C, H

    C, H = lay(U, V, pick)
    f = int(20 / px)
    C2, H2 = lay(U[:, :f] + FW, V[:, :f], pick[:, :f])
    w = np.linspace(0, 1, f)[None] + (nz(3, 2, 77)[:, :f] - 0.5) * 0.5 > 0.5
    C[:, :f] = np.where(w[..., None], C[:, :f], C2)
    H[:, :f] = np.where(w, H[:, :f], H2)  # u = 0 continues from u = 280 mm
    H = (H - H.min()) / np.ptp(H) * 4
    rank = (np.argsort(np.argsort(H[::4, ::4].ravel())) / H[::4, ::4].size).reshape(Hh // 4, W // 4)
    srt = np.sort(H[::4, ::4].ravel())
    lev = lambda t: np.interp(t, np.linspace(0, 1, len(srt)), srt)
    band = nz(150, 4, 50, 14.0)
    band = sstep(0.36, 0.64, band)  # nearly level sorting layers, thin and broken
    fill = lev(
        np.clip(0.22 + 0.38 * band + 0.10 * (nz(9, 3, 52) - 0.5) * 2 + 0.08 * sstep(35, 60, depth), 0.1, 0.75)
    )
    top = lev(np.clip(0.80 + 0.10 * (1 - band), 0, 0.95))
    fines = fill + (nz(0.32, 2, 60) - 0.5) * 0.16 + (nz(0.9, 2, 61) - 0.5) * 0.10
    soft = sstep(-0.10, 0.16, H - fines)
    hh = fines * (1 - soft) + np.maximum(H, fines) * soft
    hh = np.where(hh > top, top + (hh - top) * 0.12, hh)
    mean = col.mean((0, 1))
    lin = LIN(C)
    lm = LIN(mean)
    fcol = (
        LIN(np.float32([0.83, 0.785, 0.70]))
        * (0.80 + 0.40 * nz(0.30, 2, 62))[..., None]
        * (0.94 + 0.12 * nz(2.5, 2, 63))[..., None]
    )
    c = fcol * (1 - soft[..., None]) + lin * soft[..., None]
    touch = sstep(0, 0.25, hh - top + 0.1)
    c = c * (1 + 0.05 * touch[..., None])  # wet contact spots
    c *= (LIN(mean) / c.mean((0, 1))) * 1.0
    c *= (1 - 0.13 * sstep(28, 58, depth + 8 * (nz(40, 2, 64) - 0.5) * 2))[..., None]
    c = c * (1 - 0.07 * band[..., None] * [0.6, 1.0, 1.6])
    # algae line: strongest some way down, broken along its length, in the fines more than on the grains
    d2 = depth + 7 * (nz(30, 3, 70) - 0.5) * 2
    al = (
        sstep(2.5, 7, d2)
        * (1 - sstep(9, 17, d2))
        * sstep(0.32, 0.52, nz(34, 4, 71))
        * (0.35 + 0.65 * sstep(0.35, 0.6, nz(2.4, 3, 72)))
        * (1 - 0.45 * soft)
    )
    br = sstep(0.45, 0.7, nz(18, 3, 73))[..., None]
    tint = LIN(np.float32([0.42, 0.45, 0.24])) * (1 - br) + LIN(np.float32([0.46, 0.36, 0.23])) * br
    c = c * (1 - 0.8 * al[..., None]) + tint * 0.8 * al[..., None]
    speck = (nz(0.55, 1, 80) > 0.93) & (nz(12, 2, 81) > 0.52)
    c = np.where(speck[..., None], c * [0.42, 0.36, 0.30], c)
    hs = hh * 0.3
    gx = (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) / (2 * px)
    gy = np.gradient(hs, px, axis=0)
    nn = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    bl = blur2(hh, 6)
    ao = np.clip(1 - 0.38 * np.clip(bl - hh, 0, 1.2), 0.5, 1)
    ro = np.clip(0.62 + 0.2 * (1 - soft) - 0.12 * touch, 0, 1)
    s_ = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)
    s_ *= (0.90 + 0.10 * ao)[..., None]
    s_ *= col.mean() / s_.mean()
    np_img('fc', np.clip(s_, 0, 1), 'sRGB', PUB / 'sand-face-basecolor.jpg', 92)
    np_img('fn', nn * 0.5 + 0.5, 'Non-Color', PUB / 'sand-face-normal.jpg', 92)
    np_img('fo', np.stack([ao, ro, 0 * ao], -1), 'Non-Color', PUB / 'sand-face-orm.jpg', 90)
    log('face mean', s_.mean((0, 1)).round(3), 'top mean', mean.round(3))
if 'bed' in steps:
    wipe()
    nx, ny = 217, 91
    x = np.linspace(-600, 600, nx)
    y = np.r_[0, 0.9, 2.2, 4.2, np.linspace(8, 500, ny - 4)]
    X, Y = np.meshgrid(x, y)
    p = np.stack([X.ravel(), Y.ravel(), 0 * X.ravel()], 1).astype(np.float32)
    f = lambda s, o, k: fbm(p, s, o, k).reshape(ny, nx) - 0.5
    # flow from the left: long low dunes with a steep lee side, ripples in the open, scour hollows, a few pits dug by animals
    warp = f(260, 3, 1) * 240
    ph = (X + 0.45 * Y + warp) / 330
    s = ph - np.floor(ph)
    saw = np.where(s < 0.72, s / 0.72, (1 - s) / 0.28)
    z = (
        11 * (saw**1.3 - 0.45) * (0.55 + 1.1 * (f(420, 2, 3) + 0.5))
        + 26 * f(380, 3, 5)
        + 7 * f(110, 3, 7)
        + 9 * sstep(120, 500, Y)
    )
    rp = (X + 0.2 * Y + 70 * f(150, 3, 9)) / 38
    z += 0.75 * np.sin(2 * math.pi * rp + 0.6 * np.sin(2 * math.pi * rp)) * sstep(0.0, 0.16, f(230, 2, 11))
    rng = np.random.default_rng(4)
    for _ in range(11):  # scour bowl with a spill mound on the lee side
        cx, cy, r, d = (
            rng.uniform(-560, 560),
            rng.uniform(25, 470),
            rng.uniform(16, 60),
            rng.uniform(0.12, 0.22),
        )
        q = np.hypot(X - cx, (Y - cy) * 1.15) / r
        z += (
            d
            * r
            * (
                -np.exp(-(q**2) * 1.6)
                + 0.45 * np.exp(-(((q - 1.15) / 0.35) ** 2)) * (1 + 0.8 * (X - cx) / r / 1.2).clip(0, 2)
            )
        )
    z += 2.2 * f(26, 2, 13)
    dx, dy = x[1] - x[0], np.diff(y)[:, None]
    for _ in range(120):  # nothing stands steeper than sand can
        for ax, d in ((1, dx), (0, dy)):
            g = np.diff(z, axis=ax)
            e = np.sign(g) * np.maximum(np.abs(g) - 0.56 * d, 0) * 0.24
            pad = [(0, 0), (0, 0)]
            pad[ax] = (0, 1)
            z += np.pad(e, pad)
            pad[ax] = (1, 0)
            z -= np.pad(e, pad)
    z = np.maximum(z - z.mean() + 45, 14)
    z += 45 - z.mean()
    lipy = np.clip(1 - y / 3.4, 0, 1)
    z -= (2.6 + 1.1 * (fbm(np.c_[x, 0 * x, 0 * x].astype(np.float32), 14, 2, 15) - 0.5) * 2)[None] * (
        1 - np.sqrt(1 - (0.97 * lipy) ** 2)
    )[:, None]
    log('height', z.min().round(1), z.max().round(1), z.mean().round(2))
    I = np.arange(nx * ny).reshape(ny, nx)
    quad = lambda a, b, c, d: np.stack([a, b, c, a, c, d], -1).reshape(-1, 3)
    PP = [np.stack([X, Y, z], -1).reshape(-1, 3)]
    FF = [quad(I[:-1, :-1], I[:-1, 1:], I[1:, 1:], I[1:, :-1]).reshape(-1, 3)]
    arc = np.zeros_like(z)
    st = np.hypot(np.diff(y)[:, None], np.diff(z, axis=0))
    arc[8] = y[8]
    arc[9:] = y[9:, None]
    for r_ in range(7, -1, -1):
        arc[r_] = arc[r_ + 1] - st[r_]  # texture runs along the rounded lip, not through it
    arc = np.minimum(arc, y[:, None] + 0)
    top_uv = np.stack([X, arc], -1).reshape(-1, 2) / TILE
    U = [top_uv]
    U2 = [top_uv]

    def skirt(line, u):  # vertical face down to the glass floor, own vertices for a clean edge
        n = len(line)
        k = sum(map(len, PP))
        t = np.linspace(1, 0, 3)
        Q = np.concatenate([line * [1, 1, a] for a in t])
        PP.append(Q)
        U.append(np.stack([np.tile(u, 3), Q[:, 2]], 1) / TILE)
        U2.append(np.stack([np.tile(u, 3) / 280, 1 - (np.tile(line[:, 2], 3) - Q[:, 2]) / 70], 1))
        J = np.arange(3 * n).reshape(3, n) + k
        FF.append(quad(J[1:, :-1], J[1:, 1:], J[:-1, 1:], J[:-1, :-1]).reshape(-1, 3))

    top = PP[0].reshape(ny, nx, 3)
    skirt(top[0], x)
    skirt(top[::-1, 0], -y[::-1])
    skirt(top[:, -1], y)
    P = np.concatenate(PP)
    F = np.concatenate(FF)
    o = to_mesh('sand', P / 1000, F)
    uvs = np.concatenate(U)[F.ravel()].astype(np.float32)
    uv = o.data.uv_layers.new(name='UVMap')
    uv.data.foreach_set('uv', uvs.ravel())
    uv2 = o.data.uv_layers.new(name='Face')
    uv2.data.foreach_set('uv', np.concatenate(U2)[F.ravel()].astype(np.float32).ravel())
    o.data.uv_layers.active_index = 0
    o.data.uv_layers[0].active_render = True
    o.data.materials.append(bpy.data.materials.new('sand'))
    o.data.materials.append(bpy.data.materials.new('sand-face'))
    o.data.polygons.foreach_set('material_index', (np.arange(len(F)) >= len(FF[0])).astype(np.int32))
    bpy.ops.object.select_all(action='SELECT')
    path = PUB / 'sand.glb'
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_tangents=True,
        export_animations=False,
    )
    # point the material at the shared texture files instead of embedding copies
    b = path.read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20 : 20 + n])
    rest = b[20 + n :]
    j['samplers'] = [dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)]
    j['images'] = [
        dict(uri=f'sand-{u}.jpg', mimeType='image/jpeg')
        for u in ('basecolor', 'normal', 'orm', 'face-basecolor', 'face-normal', 'face-orm')
    ]
    j['textures'] = [dict(source=i, sampler=0) for i in range(6)]
    mt = lambda nm, k, tc: dict(
        name=nm,
        pbrMetallicRoughness=dict(
            baseColorTexture=dict(index=k, texCoord=tc),
            metallicRoughnessTexture=dict(index=k + 2, texCoord=tc),
            metallicFactor=0,
        ),
        normalTexture=dict(index=k + 1, texCoord=tc),
        occlusionTexture=dict(index=k + 2, texCoord=tc),
    )
    j['materials'] = [
        mt(m['name'], 3 if m['name'] == 'sand-face' else 0, 1 if m['name'] == 'sand-face' else 0)
        for m in j['materials']
    ]
    s = json.dumps(j, separators=(',', ':')).encode()
    s += b' ' * (-len(s) % 4)
    path.write_bytes(
        struct.pack('<4sIIII', b'glTF', 2, 20 + len(s) + len(rest), len(s), 0x4E4F534A) + s + rest
    )
    fix_glb(path)
    # loose grains that hide the seam along the front glass: [x, y, z, yaw, tilt, roll, scale, grain index]
    rng = np.random.default_rng(31)
    lipg = []
    for _ in range(1500):
        gx_ = rng.uniform(-597, 597)
        gy_ = abs(rng.normal(0, 2.2)) + 0.45
        k_ = int(rng.choice(12, p=np.float64([3, 5, 1, 7, 1, 7, 4, 1, 1, 6, 0.15, 1]) / 37.15))
        sc_g = float(np.clip(rng.lognormal(-0.45, 0.3), 0.35, 1.1))
        zz = (
            float(np.interp(gy_, y, [np.interp(gx_, x, z[r_]) for r_ in range(8)] + [0] * (ny - 8)))
            if gy_ < 20
            else 0.0
        )
        lipg.append(
            [
                round(gx_ / 1000, 5),
                round((zz + 0.25 * sc_g) / 1000, 5),
                round(-gy_ / 1000, 5),
                round(rng.uniform(0, 6.28), 2),
                round(rng.normal(0, 0.5), 2),
                round(rng.normal(0, 0.5), 2),
                round(sc_g, 2),
                k_,
            ]
        )
    # small height grid so the runtime can seat rocks and grains
    json.dump(
        dict(
            size=[1.2, 0.5],
            meanHeight=round(float(z.mean()) / 1000, 5),
            triangles=len(F),
            tile=TILE / 1000,
            heightTextureRange=0.004,
            height=dict(
                nx=61,
                nz=26,
                x=[-0.6, 0.6],
                z=[0, -0.5],
                rows='front to back, x ascending',
                values=[
                    round(float(v) / 1000, 4)
                    for v in z[np.round(np.linspace(0, ny - 1, 26)).astype(int)][
                        :, np.round(np.linspace(0, nx - 1, 61)).astype(int)
                    ].ravel()
                ],
            ),
            grains=json.load(open(CACHE / 'grains.json')),
            face=dict(
                material='sand-face',
                texCoord=1,
                uMetres=0.28,
                vMetres=0.07,
                note='v = 1 at the sand surface, falling with depth',
            ),
            lipGrains=dict(columns=['x', 'y', 'z', 'yaw', 'tilt', 'roll', 'scale', 'grain'], rows=lipg),
        ),
        open(PUB / 'sand.json', 'w'),
    )
    log('bed tris', len(F))
if 'view' in steps:
    wipe()
    sc = cycles(64, 800)
    world(0.4)
    T = str(CACHE)
    bpy.ops.import_scene.gltf(filepath=str(PUB / 'sand.glb'))
    bed = bpy.context.selected_objects[0]
    clay = mat_clay(0.5)
    tex = list(bed.data.materials)
    tmp = []
    print(
        '[chk',
        len(bed.data.polygons),
        [round(v, 3) for v in bed.dimensions],
        [round(v, 3) for v in bed.matrix_world @ mathutils.Vector(bed.bound_box[0])],
    )
    bpy.ops.import_scene.gltf(filepath=str(PUB / 'sand-grains.glb'))
    gr = sorted(bpy.context.selected_objects, key=lambda o: o.name)
    print('[chk grains', [(o.name, len(o.data.polygons), round(max(o.dimensions) * 1000, 2)) for o in gr])
    J = json.load(open(PUB / 'sand.json'))['lipGrains']['rows']
    for r_ in J:  # instanced exactly as the runtime can
        if abs(r_[0]) > 0.16:
            continue
        g = bpy.data.objects.new('lip', gr[r_[7]].data)
        g.location = (r_[0], -r_[2], r_[1])
        g.scale = (r_[6],) * 3
        g.rotation_euler = (r_[4], r_[5], r_[3])
        bpy.context.scene.collection.objects.link(g)
    for i, o in enumerate(gr):
        o.location = ((i % 4) * 0.0045 - 0.00675, 1.0 + (1 - i // 4) * 0.0045, 0)
        o.rotation_euler = (0.35, 0.2, i)
    V = [
        ((0, 0.25, 0.04), (0.1, -1, 0.75), 1.35),
        ((0.2, 0.2, 0.045), (-0.5, -1, 0.28), 0.5),
        ((-0.1, 0.1, 0.045), (0.2, -1, 0.8), 0.16),
        ((0, 0, 0.035), (0.15, -1, 0.25), 0.13),
    ]
    for mt in (clay, tex):
        for q_ in (0, 1):
            bed.data.materials[q_] = clay if mt is clay else tex[q_]
        for c, d, r in V:
            t = f'{T}/v{len(tmp)}.png'
            shot(t, c, d, r, light=(-0.7, -0.3, 0.8), lens=50)
            tmp.append(t)
    t = f'{T}/v8.png'
    shot(t, (0, 1.0, 0), (0.1, -0.5, 1), 0.034, light=(-0.7, -0.3, 0.8), lens=50)
    tmp = tmp[:4] + [t] + tmp[4:] + [t]
    montage(tmp, 5, steps[-1])
