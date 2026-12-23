"""Step 1. Lifts real dead-coral surface (relief and tone) off the side of the Goniastrea scan, for use on
the torch stalks. About 20 s.

  Blender -b --factory-startup --python-exit-code 1 -P assets/torch/donor.py

Writes assets/torch/build/donor.npz and donor.png."""

import sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from torchlib import *
from mathutils import Vector
from mathutils.bvhtree import BVHTree

STEP = 0.1  # mm per sample; the scan's units are mm
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SRC / 'USNM_91201-150k-4096-high.glb'))
o = max((o for o in bpy.context.scene.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
v, f = arrays(o)
M = np.array(o.matrix_world)
v = v @ M[:3, :3].T + M[:3, 3]
me = o.data
tl = np.empty(len(f) * 3, np.int32)
me.loop_triangles.foreach_get('loops', tl)
uv = np.empty(len(me.loops) * 2, np.float32)
me.uv_layers[0].data.foreach_get('uv', uv)
tuv = uv.reshape(-1, 2)[tl].reshape(-1, 3, 2)
img = next(
    n.image
    for m in me.materials
    for n in m.node_tree.nodes
    if n.type == 'TEX_IMAGE' and any(l.to_socket.name == 'Base Color' for l in n.outputs[0].links)
)
W, H = img.size
px = np.empty(W * H * 4, np.float32)
img.pixels.foreach_get(px)
px = px.reshape(H, W, 4)
b = BVHTree.FromPolygons(v.tolist(), f.tolist())
c = (v.min(0) + v.max(0)) / 2
r = np.linalg.norm(v.max(0) - v.min(0)) / 2
mmpx = r * 4 * 36 / 110 / 900


def blur(a, s):
    k = np.exp(-0.5 * (np.arange(-int(3 * s), int(3 * s) + 1) / s) ** 2)
    k /= k.sum()
    n = len(k) // 2
    for ax in (0, 1):
        a = np.apply_along_axis(lambda x: np.convolve(np.pad(x, n, 'reflect'), k, 'valid'), ax, a)
    return a


def seamless(a, m):
    """Cross-fade the margins so the patch tiles without mirroring."""
    for ax in (0, 1):
        a = np.moveaxis(a, ax, 0)
        w = np.linspace(0, 1, m)[:, None]
        w = w * w * (3 - 2 * w)
        a = np.concatenate([a[:m] * w + a[-m:] * (1 - w), a[m:-m]])
        a = np.moveaxis(a, 0, ax)
    return a


out, show = {}, []
for name, d, (x0, x1, y0, y1) in (
    ('ribbed', (0.5, -1, -0.1), (250, 620, 180, 480)),
    ('worn', (1, 0.4, -0.2), (290, 640, 200, 470)),
):
    d = Vector(d).normalized()
    q = (-d).to_track_quat('-Z', 'Y')
    X, Y = np.array(q @ Vector((1, 0, 0))), np.array(q @ Vector((0, 1, 0)))
    n = np.array(d)
    xs = np.arange((x0 - 450) * mmpx, (x1 - 450) * mmpx, STEP)
    ys = np.arange((350 - y0) * mmpx, (350 - y1) * mmpx, -STEP)
    z = np.full((len(ys), len(xs)), np.nan)
    g = np.full_like(z, np.nan)
    for i, yy in enumerate(ys):
        for j, xx in enumerate(xs):
            loc, _, k, dist = b.ray_cast(Vector(c + X * xx + Y * yy + n * r * 2), -d)
            if loc is None:
                continue
            p = np.array(loc)
            A, B, C = v[f[k]]
            e0, e1, e2 = B - A, C - A, p - A
            a00, a01, a11, b0, b1 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1
            den = a00 * a11 - a01 * a01 + 1e-12
            s = (a11 * b0 - a01 * b1) / den
            t = (a00 * b1 - a01 * b0) / den
            u = tuv[k, 0] * (1 - s - t) + tuv[k, 1] * s + tuv[k, 2] * t
            z[i, j] = r * 2 - dist
            g[i, j] = px[int(u[1] * H) % H, int(u[0] * W) % W, :3] @ np.array([0.3, 0.6, 0.1])
    miss = np.isnan(z).mean()
    z = np.where(np.isnan(z), np.nanmedian(z), z)
    g = np.where(np.isnan(g), np.nanmedian(g), g)
    z = z - blur(z, 45)
    z = np.where(z < 0, -2.0 * np.tanh(-z / 2.0), 1.3 * np.tanh(z / 1.3))
    g = g / np.maximum(
        blur(g, 45), 1e-3
    )  # keep relief under ~9 mm across, drop the scan's own shape and shading
    z, g = seamless(z, 60), seamless(g, 60)
    out[name + '_z'], out[name + '_g'] = z.astype(np.float32), g.astype(np.float32)
    print(
        'DONOR',
        name,
        z.shape,
        'missed',
        round(miss, 3),
        'relief mm',
        np.percentile(z, [2, 50, 98]).round(2),
        'tone',
        np.percentile(g, [2, 98]).round(2),
    )
    show += [z / 4 + 0.5, g / 2]
np.savez(BUILD / 'donor.npz', step=STEP, **out)
hh = min(s.shape[0] for s in show)
write_png(BUILD / 'donor.png', np.repeat(np.concatenate([s[:hh] for s in show], 1)[..., None], 3, 2))
