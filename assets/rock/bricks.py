"""Stage 1. Cuts rock-like 'bricks' out of the museum scans (undersides, broken bases), in mm, outer face towards +z, each with a colour volume.
Blender -b --factory-startup --python-exit-code 1 -P assets/rock/bricks.py [-- preview.png]"""

import sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

OUT = pathlib.Path(__file__).parent / 'cache'
# scan: file, mm per unit. bricks: (name, outward axis in scan, keep(P-lo in mm) as box lo/hi, depth kept behind the outermost face)
SCANS = dict(
    gon=('USNM_91201-150k-4096-high.glb', 1, 0.3),
    hya=('USNM_251-150k-4096-high.glb', 1, 0.5),
    mon=('Montipora_marshallensis-150k-4096-high.glb', 1000, 0.5),
    mus=('Mussa_cactus-150k-4096-high.glb', 1000, 0.7),
)
I = 1e4
BRICKS = [
    ('gon_under', 'gon', (0, 0, -1), (-I,) * 3, (I,) * 3),
    ('gon_back', 'gon', (0, -1, -0.25), (-I,) * 3, (I,) * 3),
    ('gon_right', 'gon', (1, 0, -0.35), (-I,) * 3, (I,) * 3),
    ('gon_left', 'gon', (-1, -0.4, -0.5), (-I,) * 3, (I,) * 3),
    ('hya_a', 'hya', (0, 1, 0.15), (25, 105, 62), (170, 190, 94)),
    ('hya_b', 'hya', (0, -1, 0.15), (25, 70, 62), (170, 140, 94)),
    ('hya_c', 'hya', (1, 0, 0.1), (85, 70, 62), (170, 190, 94)),
    ('mon_smooth', 'mon', (0, 1, 0), (-I,) * 3, (I,) * 3),
    ('mon_bumpy', 'mon', (0, -1, 0), (-I,) * 3, (I,) * 3),
    ('mus_side', 'mus', (0, -1, -0.3), (-I, -I, 58), (I, 100, I)),
]
out = {}
for scan, (f, unit, H) in SCANS.items():
    wipe()
    bpy.ops.import_scene.gltf(filepath=str(SRC / f))
    o = next(o for o in bpy.data.objects if o.type == 'MESH')
    P, F = from_mesh(o)
    M = np.array(o.matrix_world)
    P = (P.astype(np.float64) @ M[:3, :3].T + M[:3, 3]) * unit
    P -= P.min(0)
    size = P.max(0)
    F = F.astype(np.int64)
    me = o.data
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    L = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('loops', L)
    L = L.reshape(-1, 3)
    bsdf = next(n for n in me.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    img = img_np(bsdf.inputs['Base Color'].links[0].from_node.image)[..., :3]
    if scan == 'hya':  # drop everything far from the base before the level set, to save memory
        k = P[F].mean(1)[:, 2] < 99
    else:
        k = np.ones(len(F), bool)
    V = mesh_sdf(P, F, H, 5)
    if scan == 'hya':
        V = Vol(V.a[:, :, : int(100 / H)].copy(), V.lo, H)  # only the base is rock
    a = V.a
    log(scan, 'size', size.round(1), 'vol', a.shape, 'inside', float((a < 0).mean()))
    # colour volume: dense random points on the surface, splatted
    rng = np.random.default_rng(1)
    A = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1) * k
    n = 9_000_000
    t = rng.choice(len(F), n, p=A / A.sum())
    w = rng.random((n, 2))
    s = w.sum(1) > 1
    w[s] = 1 - w[s]
    w = np.c_[1 - w.sum(1), w]
    q = (P[F[t]] * w[..., None]).sum(1)
    c = sample_uv(img, (uv[L[t]] * w[..., None]).sum(1))
    ij = np.round(q / H - V.lo).astype(np.int64)
    ij = np.clip(ij, 0, np.array(a.shape) - 1)
    idx = np.ravel_multi_index(ij.T, a.shape)
    W = np.bincount(idx, minlength=a.size).astype(np.float32).reshape(a.shape)
    C = np.stack(
        [np.bincount(idx, c[:, i], a.size).astype(np.float32).reshape(a.shape) for i in range(3)], -1
    )
    for r in (1, 1, 2, 3):  # grow colour outwards so later smoothing still finds it
        w2 = blur(W, r, 1)
        e = W < 0.5
        for i in range(3):
            c2 = blur(C[..., i], r, 1)
            C[..., i][e] = c2[e] / np.maximum(w2[e], 1e-6)
        W = np.where(e, (w2 > 1e-4).astype(np.float32), W)
        C[e] *= (W[e] > 0)[:, None]
        C = np.where((W > 1)[..., None], C / np.maximum(W, 1)[..., None], C)
        W = np.minimum(W, 1)
    lum = C.mean(-1)
    X = np.stack(
        np.meshgrid(*[(np.arange(n) + l) * H for n, l in zip(a.shape, V.lo)], indexing='ij'), 0
    ).astype(np.float32)
    for name, src, ax, lo, hi in BRICKS:
        if src != scan:
            continue
        lo = np.array(lo, np.float32)
        hi = np.array(hi, np.float32)
        box = np.full(a.shape, -99, np.float32)
        for i in range(3):
            np.maximum(box, np.maximum(lo[i] - X[i], X[i] - hi[i]), out=box)
        cut = box.max() > -90
        if cut:  # broken, not sawn: the cut is warped and rounded over
            q = np.moveaxis(X, 0, -1).reshape(-1, 3)
            wv = np.zeros(a.shape, np.float32)
            nb = np.abs(box) < 14
            qn = q[nb.ravel()]
            wv[nb] = (fbm(qn, 26, 3, 5) - 0.5) * 22 + (fbm(qn, 7, 2, 9) - 0.5) * 5
            box = box + wv
            t = np.clip(0.5 - 0.5 * (box - a) / 6, 0, 1)
            d = box + (a - box) * t + 6 * t * (1 - t)
        else:
            d = a
        d = d.astype(np.float32)
        p, f = polys(Vol(d, V.lo, H), 5 * H)
        p, f = largest(p, f)
        z = np.array(ax, float)
        z /= np.linalg.norm(z)
        x = np.cross((0, 1, 0) if abs(z[1]) < 0.7 else (0, 0, 1), z)
        x /= np.linalg.norm(x)
        R = np.stack([x, np.cross(z, x), z])
        g = p @ R.T
        org = np.array(
            [
                (g[:, 0].min() + g[:, 0].max()) / 2,
                (g[:, 1].min() + g[:, 1].max()) / 2,
                np.percentile(g[:, 2], 90),
            ]
        )
        g -= org
        # thin the mesh; full detail returns when the rock is voxelised at .5 mm
        i0 = np.maximum(np.floor(p.min(0) / H).astype(int) - V.lo - 3, 0)
        i1 = np.ceil(p.max(0) / H).astype(int) - V.lo + 4
        sl = tuple(slice(u, v) for u, v in zip(i0, i1))
        np.savez(
            OUT / f'brick_{name}.npz',
            P=g.astype(np.float32),
            F=f.astype(np.int32),
            R=R,
            org=org,
            C=(np.clip(C[sl], 0, 1) * 255).astype(np.uint8),
            W=(W[sl] > 0),
            lo=V.lo + i0,
            h=H,
        )
        out[name] = (g, f, sample_uv(np.zeros((1, 1)), np.zeros((1, 2))))
        log(
            '  brick',
            name,
            'size',
            (g.max(0) - g.min(0)).round(1),
            'tris',
            len(f),
            'colour cover',
            float((lum[sl] > 0).mean()),
        )
if '--' in sys.argv:
    wipe()
    sc = cycles(24, 420)
    world()
    clay = mat_clay()
    tmp = []
    m = bpy.data.materials.new('v')
    m.use_nodes = True
    at = m.node_tree.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'col'
    m.node_tree.links.new(at.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs[0])
    for mm in (clay, m):
        for name in out:
            b = np.load(OUT / f'brick_{name}.npz')
            g = b['P']
            q = (g + b['org']) @ b['R']
            col = Vol(b['C'].astype(np.float32) / 255, b['lo'], float(b['h'])).sample(q)
            o = to_mesh(name, g, b['F'], dict(col=col))
            o.data.materials.append(mm)
            t = str(OUT / f'prev_{len(tmp)}.png')
            r = np.abs(g[:, :2]).max()
            shot(t, (0, 0, -5), (0.25, -0.35, 1), r * 4.2, light=(-0.8, 0.5, 0.8))
            tmp.append(t)
            bpy.data.objects.remove(o)
    montage(tmp, len(out), sys.argv[-1])
    log('done')
