"""Stage 1b. Fine relief for the bakes: flat windows of the scans, baked with their 4096 normal maps and integrated to height (.03 mm steps).
Blender -b --factory-startup --python-exit-code 1 -P assets/rock/tiles.py [-- preview.png]   -> cache/tiles.npz (seamless: height mm, colour ratio) and public rock-detail-*.jpg"""

import sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

OUT = pathlib.Path(__file__).parent / 'cache'
N = 1536
SC = dict(
    gon=('USNM_91201-150k-4096-high.glb', 1),
    hya=('USNM_251-150k-4096-high.glb', 1),
    mon=('Montipora_marshallensis-150k-4096-high.glb', 1000),
    mus=('Mussa_cactus-150k-4096-high.glb', 1000),
)
# name: brick frame, window centre x, y in that frame and width, mm. Chosen by eye: whole, unbroken surface of each kind
W = dict(
    porous=('gon_under', -9, -4, 27),
    ribs=('gon_back', 0, 6, 27),
    knobs=('mon_bumpy', 0, 0, 40),
    pits=('mon_smooth', -6, 4, 36),
)


def integrate(nx, ny, px):
    """least-squares height from slopes (periodic, mirrored to avoid wrap error)"""
    m = lambda a, sx, sy: np.block([[a, sx * a[:, ::-1]], [sy * a[::-1], sx * sy * a[::-1, ::-1]]])
    gx, gy = m(nx, -1, 1), m(ny, 1, -1)
    h, w = gx.shape
    fx = np.fft.fftfreq(w)[None] * 2j * np.pi / px
    fy = np.fft.fftfreq(h)[:, None] * 2j * np.pi / px
    d = fx * fx + fy * fy
    d[0, 0] = 1
    return (
        np.fft.ifft2((fx * np.fft.fft2(gx) + fy * np.fft.fft2(gy)) / d)
        .real[: h // 2, : w // 2]
        .astype(np.float32)
    )


TT = {}
for name, (br, cx, cy, wd) in W.items():
    f, unit = SC[br[:3]]
    wipe()
    sc = cycles(4, 512)
    sc.cycles.use_denoising = False
    bpy.ops.import_scene.gltf(filepath=str(SRC / f))
    o = next(o for o in bpy.data.objects if o.type == 'MESH')
    P, F = from_mesh(o)
    M = np.array(o.matrix_world)
    P = (P.astype(float) @ M[:3, :3].T + M[:3, 3]) * unit
    lo = P.min(0)
    b = np.load(OUT / f'brick_{br}.npz')
    R, org = b['R'], b['org']
    A = np.eye(4)
    A[:3, :3] = R @ (M[:3, :3] * unit)
    A[:3, 3] = R @ (M[:3, 3] * unit - lo) - org
    o.parent = None
    o.matrix_world = mathutils.Matrix(A.tolist())
    bpy.context.view_layer.update()
    w = wd / 2
    z = 25.0
    pl = to_mesh(
        'pl',
        np.float32([[cx - w, cy - w, z], [cx + w, cy - w, z], [cx + w, cy + w, z], [cx - w, cy + w, z]]),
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
    be = sc.render.bake
    be.use_selected_to_active = True
    be.cage_extrusion = 0.01
    be.margin = 0
    be.use_pass_direct = be.use_pass_indirect = False
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    pl.select_set(True)
    bpy.context.view_layer.objects.active = pl
    I = {}
    for k, cs in (('NORMAL', 'Non-Color'), ('DIFFUSE', 'sRGB')):
        i = bpy.data.images.new(k, N, N, float_buffer=k == 'NORMAL')
        i.colorspace_settings.name = cs
        tn.image = i
        bpy.ops.object.bake(type=k, normal_space='TANGENT')
        I[k] = img_np(i)[..., :3]
    n = I['NORMAL'] * 2 - 1
    bad = n[..., 2] < 0.12
    n[bad] = [0, 0, 1]
    s = np.clip(-n[..., :2] / np.maximum(n[..., 2:3], 0.25), -2.5, 2.5)
    H = integrate(s[..., 0], s[..., 1], wd / N)
    c = I['DIFFUSE']
    c = np.where(bad[..., None], np.median(c, (0, 1)), c)
    # seamless: the tile is blended with itself shifted by half, the seam following the relief so nothing ghosts
    hp = lambda a, mm: a - blur2(a, max(1, int(mm / wd * N / 2)))
    H = np.clip(hp(H, 4.5 if name != 'knobs' else 5), -1.4, 1.1)
    low = blur2(c, int(3.5 / wd * N))
    c = np.clip(c / np.maximum(low, 0.03), 0.25, 1.7)
    if name in ('pits', 'porous'):
        H = H + np.clip(c.mean(-1) - 1, -0.7, 0.12) * 0.55  # stain and shadow in the photo mark real pores
    for ax in (1, 0):  # one axis at a time, so no seam is left where the copies meet
        r = np.minimum(np.arange(N), np.arange(N)[::-1]) / (N / 2.0)
        r = r[None] if ax else r[:, None]
        Hs, cs_ = np.roll(H, N // 2, ax), np.roll(c, N // 2, ax)
        w = sstep(-0.045, 0.045, r - 0.27 + (H - Hs) * 0.07)
        w = np.where(r < 0.05, 0, np.where(r > 0.5, 1, w))
        H = H * w + Hs * (1 - w)
        c = c * w[..., None] + cs_ * (1 - w[..., None])
    TT[name] = (H.astype(np.float32), c.astype(np.float32), wd)
    log(
        name, 'holes', round(float(bad.mean()), 3), 'std mm', H.std().round(3), 'colour std', c.std().round(3)
    )
# borer and worm pinholes: irregular 0.3-1.3 mm shafts in loose clusters with a worn pale collar
rng = np.random.default_rng(12)
for name, cnt in (('porous', 46), ('pits', 60)):
    H, c, wd = TT[name]
    px = wd / N
    H = H.copy()
    c = c.copy()
    cl = rng.random((6, 2)) * N
    for _ in range(cnt):
        r = float(np.clip(rng.lognormal(-1.5, 0.42), 0.12, 0.55))
        q = (
            cl[rng.integers(6)] + rng.normal(0, 2.2 / px, 2) if rng.random() < 0.7 else rng.random(2) * N
        ).astype(int)
        m = int(r * 2.6 / px) + 2
        g = np.arange(-m, m + 1) * px
        X, Y = np.meshgrid(g, g)
        an = np.arctan2(Y, X)
        d = (
            np.hypot(X, Y * rng.uniform(1, 1.5))
            / r
            * (
                1
                + 0.13 * np.sin(an * 2 + rng.uniform(0, 6))
                + 0.09 * np.sin(an * 3 + rng.uniform(0, 6))
                + 0.05 * np.sin(an * 7 + rng.uniform(0, 6))
            )
        )
        ix = np.ix_((q[1] + np.arange(-m, m + 1)) % N, (q[0] + np.arange(-m, m + 1)) % N)
        hole = 1 - sstep(0.72, 1.05, d)
        rim = np.exp(-(((d - 1.3) / 0.24) ** 2))
        H[ix] = H[ix] * (1 - hole) + (-1.7 * hole) + rim * 0.10
        c[ix] = c[ix] * (1 - hole * rng.uniform(0.4, 0.72))[..., None] * (1 + 0.08 * rim)[..., None]
    TT[name] = (H, c, wd)
np.savez(OUT / 'tiles.npz', **{f'{k}_{q}': v for k, t in TT.items() for q, v in zip(('H', 'C', 'mm'), t)})
# runtime detail pair, 1024, 36 mm: blend over the rock maps when the camera is nearer than about 25 cm
H, c, wd = TT['pits']
Hp = TT['porous'][0]
Hd = H * 0.8 + 0.35 * np.minimum(Hp, 0.3)
n1 = N
d = wd / N
gx = (np.roll(Hd, -1, 1) - np.roll(Hd, 1, 1)) / (2 * d)
gy = (np.roll(Hd, -1, 0) - np.roll(Hd, 1, 0)) / (2 * d)
nn = np.stack([-gx, -gy, np.ones_like(gx)], -1)
nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
lum = c.mean(-1)
lum = lum / lum.mean() * 0.5
for nm, a, cs in (
    ('normal', nn * 0.5 + 0.5, 'Non-Color'),
    ('albedo', np.repeat(np.clip(lum, 0, 1)[..., None], 3, 2), 'Non-Color'),
):
    i = np_img('d', a, cs)
    i.scale(1024, 1024)
    np_img('d2', img_np(i)[..., :3], cs, ROOT / f'public/assets/rock/rock-detail-{nm}.jpg', 90)
if '--' in sys.argv:
    q = [
        np.concatenate(
            [
                np.clip(
                    np.concatenate([t[1] * 0.5, np.repeat((t[0] / 2.6 + 0.6)[..., None], 3, 2)], 0), 0, 1
                )[::2, ::2]
                for t in TT.values()
            ],
            1,
        )
    ]
    np_img('p', q[0], 'sRGB', sys.argv[-1])
