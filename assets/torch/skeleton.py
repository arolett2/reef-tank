"""Step 2. The branching skeleton: 4 stems with 4 buds on one encrusting foot, with growth stops, ribs,
algae film and coralline plates. Needs donor.py first.

  Blender -b --factory-startup --python-exit-code 1 -P assets/torch/skeleton.py

Writes public/assets/torch/torch-skeleton.glb and assets/torch/build/skeleton.npz."""

import sys, pathlib, time

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from torchlib import *
import openvdb

np.seterr(all='ignore')
t0 = time.time()
log = lambda *a: print('SKEL', round(time.time() - t0, 1), *a, flush=True)
reset(4)
VOX, TRIS, SIZE = 0.0009, 30000, 2048
rng = np.random.default_rng(11)
donor = np.load(BUILD / 'donor.npz')

# --- 1. smooth body: soft union of the stalks on a grid ---
lo, hi = np.array([-0.085, -0.112, -0.085]), np.array([0.085, 0.085, 0.085])
dim = np.ceil((hi - lo) / VOX).astype(int)
field = np.full(dim, 0.02, np.float32)
K = 0.0013
for h in range(NH):
    P = PATHS[h]['P']
    a, b = [np.clip(((q - lo) / VOX).astype(int), 0, dim) for q in (P.min(0) - 0.03, P.max(0) + 0.03)]
    g = (
        np.stack(np.meshgrid(*[np.arange(a[i], b[i]) for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
        * VOX
        + lo
    )
    d, th, r = stalk_coords(g, h)
    f = np.maximum(r - stalk_radius(h, d, th, g[:, 1]), (0.0034 - d) + 0.0016 * smooth(0.013, 0.002, r))
    f = np.maximum(f, d - PATHS[h]['end']).clip(-0.02, 0.02)
    s = np.s_[a[0] : b[0], a[1] : b[1], a[2] : b[2]]
    old = field[s]
    f = f.reshape(old.shape).astype(np.float32)
    w = np.maximum(K - np.abs(old - f), 0) / K
    field[s] = np.minimum(old, f) - w * w * K * 0.25


def soft(f, w0, reach=0.02):
    global field
    s = tuple(
        np.s_[max(int(x), 0) : int(y)] for x, y in zip((w0 - reach - lo) / VOX, (w0 + reach - lo) / VOX)
    )
    g = (
        np.stack(
            np.meshgrid(*[np.arange(q.start, min(q.stop, n_)) for q, n_ in zip(s, dim)], indexing='ij'), -1
        )
        * VOX
        + lo
    )
    old = field[s]
    new = f(g).astype(np.float32)
    w = np.maximum(K - np.abs(old - new), 0) / K
    field[s] = np.minimum(old, new) - w * w * K * 0.25


def stub(h, at, side, L, r):  # old heads that broke off or died back
    S = PATHS[h]
    i = int(at / 2)
    o = S['P'][i]
    d = unit(unit(np.cos(side) * S['U'][i] + np.sin(side) * S['V'][i]) + np.array([0, 0.75, 0]))
    e = d * (14 + L) * MM

    def f(g):
        q = g - o
        t = q @ d
        rr = np.linalg.norm(q - t[..., None] * d, axis=-1)
        tilt = 0.35 * (q @ np.array([0.7, 0.2, 0.7]))
        return (
            np.maximum(
                np.maximum(
                    rr - (r + 0.10 * (t / MM) + 0.7 * noise(g, 0.006, 3)) * MM, t + tilt - (14 + L) * MM
                ),
                -t,
            )
            + np.maximum(0, 0.0045 - np.maximum(rr, np.abs(t + tilt - (14 + L) * MM) * 1.4)) * 0.55
        )

    soft(f, o + e * 0.6, 0.026)


stub(0, 100, 0.4, 5, 4.6)
stub(4, 108, 5.2, 6, 5.0)
G = np.stack(np.meshgrid(*[np.arange(n_) for n_ in dim], indexing='ij'), -1) * VOX + lo
low_ = smooth(0.015, -0.07, G[..., 1])
field = field - (
    low_ * (0.0014 * fbm(G, 0.018, 2, 61) + 0.0010 * np.abs(noise(G, 0.0075, 63)))
    + 0.0005 * noise(G, 0.011, 62)
).astype(np.float32)
# the foot: a crust a few mm thick that has crept over the rock, lobed, running out to nothing at its edge
XZ = np.stack([G[:, 0, :, 0], np.zeros(G[:, 0, :, 0].shape), G[:, 0, :, 2]], -1)
e = np.min(
    [np.hypot(XZ[..., 0] - S['P'][-1, 0], XZ[..., 2] - S['P'][-1, 2]) for S in PATHS if S['end'] > 1]
    + [np.hypot(XZ[..., 0], XZ[..., 2]) * 0.9],
    0,
)
E = 0.0215 + 0.0085 * fbm(XZ, 0.021, 2, 81) + 0.0035 * noise(XZ, 0.0065, 83)
H = 0.0075 * np.maximum(1 - (e / E).clip(0, 9) ** 1.7, -1) + 0.0013 * fbm(XZ, 0.009, 3, 85) * smooth(
    1.05, 0.75, e / E
)
f = np.maximum((G[..., 1] + 0.105 - H[:, None]) * 0.75, -0.02).astype(np.float32)
K = 0.003
w = np.maximum(K - np.abs(field - f), 0) / K
field = np.minimum(field, f) - w * w * K * 0.25
del G, f, w  # no leg is a clean pipe
Y = np.arange(dim[1]) * VOX + lo[1]
field = np.maximum(field, (-0.1045 - Y)[None, :, None].astype(np.float32))
grid = openvdb.FloatGrid(0.02)
grid.copyFromArray(field)
pts, quads = grid.convertToQuads(0.0)
body = mesh('body', pts * VOX + lo, quads)
m = body.modifiers.new('s', 'SMOOTH')
m.iterations = 3
m = body.modifiers.new('sub', 'SUBSURF')
m.levels = 2
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(body.evaluated_get(dg))
high = bpy.data.objects.new('high', me)
bpy.context.scene.collection.objects.link(high)
bpy.data.objects.remove(body)
n = len(me.vertices)
p = np.empty(n * 3, np.float32)
me.vertices.foreach_get('co', p)
p = p.reshape(-1, 3).astype(np.float64)
nr = np.empty(n * 3, np.float32)
me.vertices.foreach_get('normal', nr)
nr = nr.reshape(-1, 3).astype(np.float64)
log(
    'body verts',
    n,
    'faces',
    len(me.polygons),
    'outward',
    round(float((nr * (p - p.mean(0))).sum(1).mean()), 4),
)


# --- 2. relief, laid along each stalk and blended where stalks meet ---
def tile(a, x, y):
    H, W = a.shape
    x, y = (x / float(donor['step'])) % W, (y / float(donor['step'])) % H
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - i, y - j
    i1, j1 = (i + 1) % W, (j + 1) % H
    i, j = i % W, j % H
    return (a[j, i] * (1 - u) + a[j, i1] * u) * (1 - v) + (a[j1, i] * (1 - u) + a[j1, i1] * u) * v


W = np.zeros((n, NH))
Q = {}
for h in range(NH):
    d, th, r = stalk_coords(p, h)
    Q[h] = (d, th)
    W[:, h] = (
        np.exp(-np.maximum(r - stalk_radius(h, d, th, p[:, 1]), -0.002) / 0.0011)
        * (d > 0.002)
        * (d < PATHS[h]['end'])
    )
W /= W.sum(1, keepdims=True) + 1e-9
rib = z1 = g1 = z2 = g2 = depth = 0
for h in range(NH):
    d, th = Q[h]
    w = W[:, h]
    arc = th * 9.0
    dm = d / MM  # mm round and down
    rib = rib + w * ribs(h, d, th, p)
    # periodic round the stalk: the donor is wrapped a whole number of times
    Wd = donor['ribbed_z'].shape[1] * float(donor['step'])
    per = 2 * Wd / (2 * math.pi)
    x, y = th * per + h * 7.3, dm + h * 5.1
    z1 = z1 + w * tile(donor['ribbed_z'], x, y)
    g1 = g1 + w * tile(donor['ribbed_g'], x, y)
    Wd = donor['worn_z'].shape[1] * float(donor['step'])
    per = 2 * Wd / (2 * math.pi)
    x, y = th * per + h * 4.1 + 3 * noise(p, 0.02, 33), dm * 1.1 + h * 8.7
    z2 = z2 + w * tile(donor['worn_z'], x, y)
    g2 = g2 + w * tile(donor['worn_g'], x, y)
    depth = depth + w * dm
y = p[:, 1] / MM
low = smooth(5, -70, y + 9 * fbm(p, 0.022, 3, 3))
fresh = smooth(29, 17, depth + 4 * fbm(p, 0.008, 2, 4))  # old at the foot, clean just under the flesh
wear = smooth(0.12, 0.60, fbm(p, 0.013, 4, 21) + low * 0.55 - 0.10)
under = smooth(9, 14, depth)
outw = unit(np.c_[p[:, 0], np.zeros(n), p[:, 2]])
shade = smooth(0.35, -0.6, (nr * outw).sum(1) + 0.7 * nr[:, 1])  # faces that look down or into the colony
up = smooth(-0.1, 0.7, nr[:, 1])
ribamp = (
    smooth(-78, -48, y + 6 * fbm(p, 0.012, 2, 12))
    * (1 - 0.62 * wear)
    * (0.45 + 0.55 * smooth(-0.35, 0.25, fbm(p, 0.0075, 3, 13)))
)
fine_ = (
    (g1 - 1) * 0.30 * (1 - 0.5 * wear) * (0.5 + 0.5 * under)
    + z1 * 0.12 * under * (1 - 0.4 * fresh)
    + (z2 * 0.34 + (g2 - 1) * 0.25) * wear * under
    + fbm(p, 0.0032, 4, 8) * 0.13 * (0.35 + 0.65 * under)
)
broad = low * fbm(p, 0.014, 2, 9) * 0.8
relief = rib * 0.24 * ribamp + fine_
pit = smooth(0.52, 0.70, fbm(p, 0.0019, 2, 14)) * wear
relief = relief - pit * 0.42  # bore holes in the worn parts

# --- 3. what has grown on it, each layer where its cause is ---
# Coralline likes dim light and old surfaces: a few big plates low down and on faces that look down or inward.
# Each plate is a sheet with its own thickness.
wp = p + 0.0030 * np.stack([fbm(p, 0.008, 3, 100 + i) for i in range(3)], 1)
cf = (
    0.52 * noise(wp, 0.027, 71)
    + 0.55 * fbm(wp, 0.013, 3, 25)
    + 0.05 * noise(p, 0.0034, 77)
    + 0.022 * noise(p, 0.0014, 78)
    + 0.44 * low
    + 0.34 * shade * smooth(25, -25, y)
    - 0.60
    - 0.8 * fresh
)
crust = smooth(0.0, 0.035, cf)
margin = np.exp(-(((cf - 0.055) / 0.050) ** 2)) * smooth(
    -0.30, 0.35, fbm(p, 0.009, 3, 75)
)  # the growing edge is the youngest and palest part
knob = np.maximum(fbm(p, 0.0021, 2, 31), 0) ** 1.3 * smooth(0.10, 0.4, cf)
chalk = (
    smooth(0.62, 0.78, fbm(wp + 0.05, 0.012, 3, 27) + 0.35 * smooth(0.1, -0.5, relief) + 0.12 * shade)
    * low
    * (1 - crust)
)  # rare orange sponge film in crevices
film = np.clip(
    (1 - fresh) * (0.40 + 0.50 * smooth(35, -45, y) + 0.30 * up - 0.10 * shade + 0.30 * fbm(p, 0.020, 3, 41))
    + (1 - fresh) * 0.42 * smooth(0.10, -0.32, relief),
    0,
    1,
) * (1 - crust)  # a stain, no outline
turf = (
    smooth(0.15, 0.75, fbm(p, 0.012, 3, 29) + 0.55 * up + 0.25 * low - 0.10 - 0.5 * relief)
    * (1 - fresh)
    * (1 - crust)
)
h_ = (
    relief * (1 - 0.55 * crust)
    + crust * (0.42 + 0.30 * knob)
    + margin * crust * 0.16
    + turf * (0.05 + 0.25 * np.maximum(fbm(p, 0.0009, 2, 37), 0))
)
att = 0.35 + 0.65 * smooth(4, 13, depth)
q = p + nr * ((h_ + broad) * att * MM)[:, None]
q[:, 1] = np.maximum(q[:, 1], -0.105)
lowq = p + nr * ((broad + 0.42 * crust) * att * MM)[:, None]
lowq[:, 1] = np.maximum(lowq[:, 1], -0.105)
area = lambda m: round(float(m[y > -104].mean()), 3)
log(
    'relief',
    np.percentile(h_, [1, 50, 99]).round(2),
    'crust',
    area(crust),
    'film',
    area(film),
    'turf',
    area(turf),
    'orange',
    area(chalk),
)
mix = lambda a, b, t: a * (1 - t[:, None]) + np.array(b) * t[:, None]
tone = np.clip(0.55 * g1 + 0.45 * g2, 0.4, 1.5)  # colours are linear albedo
c = np.tile([0.60, 0.54, 0.43], (n, 1))
crest = smooth(-0.25, 0.25, relief)
c = mix(c, [0.40, 0.335, 0.225], (1 - fresh) * (0.55 + 0.2 * fbm(p, 0.015, 2, 42)).clip(0, 1))
c = mix(c, [0.165, 0.130, 0.072], film * (0.88 - 0.30 * crest))
c = mix(c, [0.090, 0.074, 0.040], turf * 0.62)
cor = mix(
    np.tile([0.215, 0.146, 0.155], (n, 1)), [0.180, 0.106, 0.108], smooth(-0.35, 0.45, fbm(p, 0.013, 3, 45))
)
cor = mix(cor, [0.27, 0.205, 0.200], smooth(-0.1, 0.7, fbm(p, 0.0042, 4, 46, 0.65) + 0.8 * knob) * 0.55)
cor = mix(cor, [0.145, 0.112, 0.082], smooth(0.0, 0.65, fbm(p, 0.017, 3, 73) + 0.5 * up) * 0.65)
cor = mix(cor, [0.40, 0.325, 0.315], margin * 0.75)  # algae dust the upper faces of old plates
c = c * (1 - crust[:, None]) + cor * crust[:, None]
c = mix(c, [0.30, 0.130, 0.060], chalk * 0.75)
c = mix(c, [0.03, 0.026, 0.02], pit * 0.7 * (1 - crust))
c = (
    c * (1 - 0.45 * np.exp(-(((cf + 0.012) / 0.022) ** 2)) * (1 - fresh))[:, None]
)  # grime where a plate meets the skeleton
c = c * (tone ** (1.05 - 0.5 * crust))[:, None] * (1 + 0.10 * fbm(p, 0.0012, 2, 47))[:, None]
c = np.clip(c, 0.012, 0.80)
h_ = relief
me.vertices.foreach_set('co', q.astype(np.float32).ravel())
me.update()


def set_col(o, name, c):
    o.data.color_attributes.new(name, 'FLOAT_COLOR', 'POINT').data.foreach_set(
        'color', np.c_[c, np.ones(len(c))].astype(np.float32).ravel()
    )


set_col(high, 'albedo', c)

# --- 4. low mesh: made from the surface without its ribs, with the triangles where the eye goes ---
bpy.context.view_layer.objects.active = high
lowo = high.copy()
lowo.data = high.data.copy()
lowo.name = 'low'
bpy.context.scene.collection.objects.link(lowo)
lowo.data.color_attributes.remove(lowo.data.color_attributes['albedo'])
lowo.data.vertices.foreach_set('co', lowq.astype(np.float32).ravel())
m = lowo.modifiers.new('d', 'DECIMATE')
m.ratio = 1.32 * TRIS / (2 * len(me.polygons))
m.use_collapse_triangulate = True
bpy.ops.object.select_all(action='DESELECT')
lowo.select_set(True)
bpy.context.view_layer.objects.active = lowo
bpy.ops.object.modifier_apply(modifier='d')
lv, lf = arrays(lowo)
fy = lv[lf].mean(1)[:, 1]
top_ = np.min(
    [
        (lambda x: np.where(x[2] < 0.025, x[0], 1))(stalk_coords(lv[lf].mean(1).astype(np.float64), h))
        for h in range(NH)
    ],
    0,
)
cheap = (fy < -0.055) | ((top_ < 0.0042) & (fy > 0))
lowo.data.polygons.foreach_set('select', cheap)
lowo.data.update()
bpy.ops.object.mode_set(mode='EDIT')
bpy.context.tool_settings.mesh_select_mode = (False, False, True)
bpy.ops.mesh.decimate(ratio=max(0.2, 1 - (len(lf) - TRIS) / cheap.sum()))
bpy.ops.mesh.quads_convert_to_tris()
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.shade_smooth()
lm = lowo.data
nf = len(lm.polygons)
fc, fn, fa = np.empty(nf * 3, np.float32), np.empty(nf * 3, np.float32), np.empty(nf, np.float32)
lm.polygons.foreach_get('center', fc)
lm.polygons.foreach_get('normal', fn)
lm.polygons.foreach_get('area', fa)
fc, fn = fc.reshape(-1, 3), fn.reshape(-1, 3)
lv, lf = arrays(lowo)
fo = unit(np.c_[fc[:, 0], np.zeros(nf), fc[:, 2]])
inward = ((fn * fo).sum(1) < -0.30) & (fc[:, 1] < 0.03)
# each stalk is unrolled round its own axis, so a stalk is one or two clean strips; what does not unroll
# (foot, stubs, tops) is projected
score, dF, tF, rF = np.empty((nf, NH)), np.empty((nf, NH)), np.empty((nf, NH)), np.empty((nf, NH))
for h in range(NH):
    dF[:, h], tF[:, h], rF[:, h] = stalk_coords(fc.astype(np.float64), h)
    score[:, h] = np.abs(rF[:, h] - stalk_radius(h, dF[:, h], tF[:, h], fc[:, 1])) + 1.0 * (
        dF[:, h] > PATHS[h]['end']
    )
own = score.argmin(1)
pick = lambda a: a[np.arange(nf), own]
dd, tt = pick(dF), pick(tF)
uvw = np.zeros((nf, 3, 2))
ok = np.zeros(nf, bool)
for h in range(NH):
    j = np.flatnonzero(own == h)
    d, th, _ = stalk_coords(lv[lf[j]].reshape(-1, 3).astype(np.float64), h)
    d, th = d.reshape(-1, 3), th.reshape(-1, 3)
    cut_ = math.atan2(
        -unit(PATHS[h]['V'][30:].mean(0)) @ [HEADS[h, 0], 0, HEADS[h, 2]],
        -unit(PATHS[h]['U'][30:].mean(0)) @ [HEADS[h, 0], 0, HEADS[h, 2]],
    )  # seam on the side that faces the middle
    mid = (tt[j] - cut_) % (2 * np.pi)
    th = mid[:, None] + (th - tt[j][:, None] + np.pi) % (2 * np.pi) - np.pi
    ring = np.linspace(0, 2 * np.pi, 33)[:-1]
    dq = np.linspace(0, 0.25, 126)
    rq = np.array([stalk_radius(h, x, ring).mean() for x in dq])
    uvw[j] = np.stack([(th - np.pi) * np.interp(d, dq, rq), -d], -1)
    x3 = lv[lf[j]]
    a3 = np.linalg.norm(np.cross(x3[:, 1] - x3[:, 0], x3[:, 2] - x3[:, 0]), axis=1)
    e1, e2 = uvw[j][:, 1] - uvw[j][:, 0], uvw[j][:, 2] - uvw[j][:, 0]
    sg = (e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / a3
    ok[j] = (np.sign(np.median(sg)) * sg > 0.42) & (d.min(1) > 0.0045)
    if np.median(sg) < 0:
        uvw[j, :, 0] *= -1
# single stray faces join their neighbours' side, or the strips fray
ed = np.sort(np.concatenate([lf[:, [0, 1]], lf[:, [1, 2]], lf[:, [2, 0]]]), 1)
_, inv = np.unique(ed, axis=0, return_inverse=True)
inv = inv.ravel()
order = np.argsort(inv, kind='stable')
fi = np.tile(np.arange(nf), 3)[order]
same = np.flatnonzero(inv[order][1:] == inv[order][:-1])
A_, B_ = fi[same], fi[same + 1]


def vote(x):
    s_ = np.zeros(nf)
    np.add.at(s_, A_, x[B_])
    np.add.at(s_, B_, x[A_])
    return s_


for _ in range(3):
    ok &= vote(ok.astype(float)) >= 2
hidden = (dd < 0.0048) & (fc[:, 1] > 0)
low_f = np.where(fc[:, 1] > -0.045, 0, 1)
inw = inward.astype(float)
for _ in range(12):
    inw = (inw + vote(inw) / 3) / 2
inw = inw > 0.5
cls = np.where(low_f == 1, 1, np.where(inw, 2, 0))
cls[hidden] = 3
cls[(fn[:, 1] < -0.9) & (fc[:, 1] < -0.1035)] = 4
ok &= cls < 3
# texels go where the camera goes: full rate on the upper outside, less low down and inside, almost none under
# the flesh and under the foot
RATE = (1.0, 0.47, 0.55, 0.10, 0.06)
sc = bpy.context.scene
sc.tool_settings.use_uv_select_sync = True
lm.uv_layers.new(name='UVMap')
grp = np.where(ok, own * 5 + cls + 10, cls)
ids = [int(g_) for g_ in np.unique(grp)]
for g_ in [g_ for g_ in ids if g_ < 5]:
    bpy.ops.object.mode_set(mode='OBJECT')
    lm.polygons.foreach_set('select', grp == g_)
    lm.update()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.3)
bpy.ops.object.mode_set(mode='OBJECT')
uv = np.empty(nf * 6, np.float32)
lm.uv_layers[0].data.foreach_get('uv', uv)
uv = uv.reshape(nf, 3, 2)


def uvarea():
    e1, e2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    return np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2


ua = uvarea()
for g_ in ids:
    j = grp == g_
    k = g_ if g_ < 5 else (g_ - 10) % 5
    scale = 4 if g_ >= 5 else 4 * math.sqrt(fa[j].sum() / ua[j].sum())
    uv[j] = (uvw[j] if g_ >= 5 else uv[j]) * RATE[k] * scale + [g_ * 3, 0]
lm.uv_layers[0].data.foreach_set('uv', uv.ravel())
lm.polygons.foreach_set('select', np.ones(nf, bool))
lm.update()
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='ADD', margin=0.0009, shape_method='CONCAVE')
bpy.ops.object.mode_set(mode='OBJECT')
uv = np.empty(nf * 6, np.float32)
lm.uv_layers[0].data.foreach_get('uv', uv)
uv = uv.reshape(nf, 3, 2)
ua = uvarea()
for k, nm in enumerate(('upper', 'lower', 'inner', 'hidden', 'under')):
    j = cls == k
    log(
        'low',
        nm,
        'tris',
        int(j.sum()),
        'mm2',
        round(float(fa[j].sum() * 1e6)),
        'texels/mm',
        round(float(np.sqrt(ua[j].sum() * SIZE**2 / (fa[j].sum() * 1e6))), 1),
    )
log('uv fill', round(float(ua.sum()), 2), 'range', uv.min().round(3), uv.max().round(3))
from mathutils.bvhtree import BVHTree
from mathutils import Vector

hv, hf = arrays(high)

# --- 6. bake. Fine grain below the mesh resolution comes from the Poly Haven ground photo, as grey only ---
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences
pr.compute_device_type = 'METAL'
pr.get_devices()
[setattr(x, 'use', True) for x in pr.devices]
sc.cycles.device = 'GPU'
m = bpy.data.materials.new('hi')
m.use_nodes = True
nt = m.node_tree
nt.nodes.clear()
N = nt.nodes.new
ln = nt.links.new
at = N('ShaderNodeVertexColor')
at.layer_name = 'albedo'
tc = N('ShaderNodeTexCoord')
mp = N('ShaderNodeMapping')
mp.inputs['Scale'].default_value = (28, 28, 28)
ln(tc.outputs['Object'], mp.inputs[0])


def tex(f):
    t = N('ShaderNodeTexImage')
    t.image = bpy.data.images.load(str(SRC / f))
    t.image.colorspace_settings.name = 'Non-Color'
    t.projection = 'BOX'
    t.projection_blend = 0.4
    ln(mp.outputs[0], t.inputs[0])
    return t


dif, dis = tex('coral_ground_02_diff_4k.jpg'), tex('coral_ground_02_disp_4k.jpg')
bw = N('ShaderNodeRGBToBW')
ln(dif.outputs[0], bw.inputs[0])
mr = N('ShaderNodeMapRange')
[setattr(mr.inputs[i], 'default_value', x) for i, x in ((1, 0.15), (2, 0.8), (3, 0.72), (4, 1.22))]
ln(bw.outputs[0], mr.inputs[0])
mu = N('ShaderNodeVectorMath')
mu.operation = 'SCALE'
ln(at.outputs[0], mu.inputs[0])
ln(mr.outputs[0], mu.inputs['Scale'])
em = N('ShaderNodeEmission')
ln(mu.outputs[0], em.inputs[0])
out = N('ShaderNodeOutputMaterial')
ln(em.outputs[0], out.inputs[0])
bp = N('ShaderNodeBump')
bp.inputs['Distance'].default_value = 0.00022
bp.inputs['Strength'].default_value = 0.7
ln(dis.outputs[0], bp.inputs['Height'])
bs = N('ShaderNodeBsdfDiffuse')
ln(bp.outputs[0], bs.inputs['Normal'])
high.data.materials.clear()
high.data.materials.append(m)
log('baking')
A = bake(high, lowo, 'EMIT', SIZE, SIZE, 0.0012, 0.003)
ln(bs.outputs[0], out.inputs[0])
NM = bake(high, lowo, 'NORMAL', SIZE, SIZE, 0.0012, 0.003, 8)


def fill(a, bad):
    """Texels the bake missed (thin feathered edge) or never touched take the mean of their good
    neighbours."""
    a = a.copy()
    a[bad] = 0
    g = (~bad).astype(np.float32)
    for _ in range(24):
        n4 = lambda x: np.roll(x, 1, 0) + np.roll(x, -1, 0) + np.roll(x, 1, 1) + np.roll(x, -1, 1)
        w = n4(g)
        j = (g == 0) & (w > 0)
        a[j] = n4(a)[j] / w[j][:, None]
        g[j] = 1
    return a, g == 0


A, rest = fill(A, A.max(-1) < 0.004)
A[rest] = 0.2
NM, rest = fill(NM, NM[..., 2] < 0.3)
NM[rest] = (0.5, 0.5, 1)
enc = lambda x: np.where(x < 0.0031308, x * 12.92, 1.055 * np.maximum(x, 0.0031308) ** (1 / 2.4) - 0.055)
write_png(BUILD / 'torch-skeleton-base.jpg', enc(A))
write_png(BUILD / 'torch-skeleton-normal.jpg', NM)
log('baked, albedo mean', A[~rest].mean(0).round(3))

# --- 7. vertex data and GLB ---
nn = np.empty(len(lv) * 3, np.float32)
lowo.data.vertices.foreach_get('normal', nn)
nn = nn.reshape(-1, 3)
TV, TF, k = [lv], [lf], len(lv)
for h in range(NH):
    d, f, _ = disc_mesh(h, 32, 1, False)
    TV.append(d['p'].reshape(-1, 3))
    f = f + k
    TF += [f[:, :3], f[:, [0, 2, 3]]]
    k += d['p'].shape[0] * d['p'].shape[1]
ao = occlusion(lv, nn, np.concatenate(TV), np.concatenate(TF), 0.06)
bv = BVHTree.FromPolygons(lv.tolist(), lf.tolist())
th = np.ones(len(lv))
dirs = unit(np.random.default_rng(2).normal(0, 1, (10, 3)) * 0.35 + np.array([0, 0, 1.0]))
for i in range(len(lv)):
    x = unit(np.cross(nn[i], [0.31, 0.77, 0.55]))
    y = np.cross(nn[i], x)
    hit = [
        bv.ray_cast(Vector(lv[i] - nn[i] * 2e-4), Vector(-(a * x + b_ * y + c_ * nn[i])))[3]
        for a, b_, c_ in dirs
    ]
    hit = [z for z in hit if z]
    th[i] = min(np.mean(hit) / MM / 10, 1) if hit else 1
dv = np.min([(lambda x: np.where(x[2] < 0.025, x[0], 1))(stalk_coords(lv, h)) for h in range(NH)], 0) / MM
kd = BVHTree.FromPolygons(p.astype(np.float32).tolist(), hf.tolist())
near = np.array([hf[kd.find_nearest(Vector(x))[2]][0] for x in lv])
col = np.c_[th, smooth(22, 12, dv), np.clip(smooth(0.02, -0.40, h_[near]), 0, 1), ao]
write_glb(
    OUT / 'torch-skeleton.glb',
    lowo,
    col,
    BUILD / 'torch-skeleton-base.jpg',
    BUILD / 'torch-skeleton-normal.jpg',
    0.9,
)
np.savez(BUILD / 'skeleton.npz', v=lv, f=lf)
log('done, ao', ao.mean().round(2), 'thickness', th.mean().round(2))
