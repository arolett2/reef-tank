"""Stage 4. Colours the bake source, unwraps, bakes 4096 maps, writes rock-N.glb and rock-N-mid.glb.
Blender -b --factory-startup --python-exit-code 1 -P assets/rock/paint.py -- <1..5> [close|mid]   (both levels by default)"""

import sys, pathlib, json

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

CACHE = pathlib.Path(__file__).parent / 'cache'
PUB = ROOT / 'public/assets/rock'
ID = int(sys.argv[sys.argv.index('--') + 1])
QUICK = '--quick' in sys.argv
RES = 2048 if QUICK else 4096
rng = np.random.default_rng(300 + ID)
Z = np.load(CACHE / f'rock-{ID}.npz')
P0, F, own, h, fit, off, scale = (
    Z['P'],
    Z['F'],
    Z['own'],
    float(Z['h']),
    Z['fit'],
    Z['off'],
    float(Z['scale']),
)
fin = lambda p: ((p + off) * fit).astype(np.float32)
k_ = np.floor((P0 - P0.min(0)) / 6).astype(np.int64)
perm = np.lexsort(k_.T)
inv = np.empty(len(perm), np.int64)
inv[perm] = np.arange(len(perm))
P0 = P0[perm]
own = own[perm]
F = inv[F]  # neighbours in space are neighbours in memory
P = fin(P0)
N = normals(P, F)
n = len(P)
log('verts', n)
# cavity: how much rock lies within a few mm / cm of a point just outside the surface (0.5 = flat)
occ = Z['occ'].astype(np.float32) / 255
H = 2 * h
fineO = Vol(blur(occ, max(1, round(2.2 * scale**0.5 / H)), 2), Z['occ_lo'], H)
O2 = down(occ, 2)
wide = Vol(blur(O2, max(1, round(7 * scale**0.5 / (2 * H))), 2), Z['occ_lo'] / 2, 2 * H)
O4 = down(occ, 4)
far = Vol(blur(O4, max(1, round(22 * scale**0.5 / (4 * H))), 2), Z['occ_lo'] / 4, 4 * H)
cs, cw, cf = fineO.sample(P0 + N * 0.4), wide.sample(P0 + N * 1.5), far.sample(P0 + N * 5)
crev = np.clip(sstep(0.52, 0.74, cs) * 0.55 + sstep(0.52, 0.78, cw) * 0.6 + sstep(0.55, 0.85, cf) * 0.5, 0, 1)
peak = sstep(0.47, 0.3, cs)
smN = normals(P, F)
for _ in range(12):
    smN = np.stack(
        [
            sum(
                np.bincount(F[:, k], smN[F[:, (k + 1) % 3], i] + smN[F[:, (k + 2) % 3], i], n)
                for k in range(3)
            )
            for i in range(3)
        ],
        1,
    ).astype(np.float32)
    smN /= np.maximum(np.linalg.norm(smN, axis=1, keepdims=True), 1e-6)
light = sstep(-0.25, 0.8, smN[:, 2]) * (1 - sstep(0.5, 0.78, cf))
log('cavities')
# scan colour, looked up per brick
col = np.tile(np.float32([0.78, 0.75, 0.69]), (n, 1))
cache = {}
for i, nm in enumerate(Z['names']):
    s = np.flatnonzero(own == i + 1)
    if not len(s):
        continue
    if nm not in cache:
        b = np.load(CACHE / f'brick_{nm}.npz')
        C = b['C'].astype(np.float32) / 255
        m = C[b['W']].mean(0)
        C[~b['W']] = m
        cache[nm] = (Vol(C, b['lo'], float(b['h'])), b['R'], b['org'], m)
    V, R, org, m = cache[nm]
    g = (P0[s] - Z['t'][i]) @ np.linalg.inv(Z['M'][i]).T
    col[s] = np.clip(V.sample(((g + org) @ R).astype(np.float32)) / m, 0.3, 1.45) * np.float32(
        [0.78, 0.75, 0.69]
    )
log('scan colour')
mix = lambda a, b, t: a + (np.float32(b) - a) * np.clip(t, 0, 1)[:, None]
lum = col.mean(1, keepdims=True) / 0.74
chroma = col / np.maximum(col.mean(1, keepdims=True), 1e-3)
n40, n15, n5, n2 = fbm(P, 46 * scale, 3, 1), fbm(P, 15, 3, 2), fbm(P, 5, 3, 3), fbm(P, 1.9, 2, 4)
base = mix(np.tile(np.float32([0.535, 0.485, 0.405]), (n, 1)), [0.50, 0.485, 0.445], sstep(0.4, 0.62, n40))
base = mix(base, [0.63, 0.575, 0.48], sstep(0.5, 0.72, n15) * 0.7)
c = base * lum**0.75 * (1 + 0.45 * (chroma - 1))
c = c * (1 + 0.10 * (n2 - 0.5)[:, None] + 0.16 * (n5 - 0.5)[:, None])
film = np.clip(
    sstep(0.43, 0.62, fbm(P, 24 * scale**0.5, 4, 11))
    * (0.35 + 0.65 * light)
    * (0.55 + 0.6 * sstep(0.5, 0.62, cs)),
    0,
    1,
) * sstep(0.35, 0.55, n5 + 0.2 * (n2 - 0.5))
c = mix(c, [0.30, 0.285, 0.17], film * 0.72)
film2 = sstep(0.56, 0.68, fbm(P, 17 * scale**0.5, 4, 21)) * (1 - light * 0.5)
c = mix(c, [0.33, 0.235, 0.16], film2 * 0.6)
c = mix(c, [0.70, 0.645, 0.55], peak * (1 - film) * 0.4)  # worn high points
c = mix(c, c * np.float32([0.30, 0.25, 0.20]), crev * 0.92)
# --- coralline algae: colonies with lobed margins that meet in raised seams
cell = 11.0
q = np.floor((P - P.min(0)) / cell).astype(np.int64)
dimc = q.max(0) + 1
key = np.ravel_multi_index(q.T, dimc)
order = np.argsort(key, kind='stable')
ks = key[order]


def near(p, r):
    a = np.maximum(np.floor((p - r - P.min(0)) / cell).astype(int), 0)
    b = np.minimum(np.floor((p + r - P.min(0)) / cell).astype(int), dimc - 1)
    out = []
    for x in range(a[0], b[0] + 1):
        for y in range(a[1], b[1] + 1):
            k0 = (x * dimc[1] + y) * dimc[2]
            i, j = np.searchsorted(ks, [k0 + a[2], k0 + b[2] + 1])
            out.append(order[i:j])
    s = np.concatenate(out) if out else np.zeros(0, int)
    return s


lob = (fbm(P, 7, 2, 31) - 0.5) * 1.5 + (fbm(P, 2.6, 2, 32) - 0.5) * 0.7
area = float(np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1).sum() / 2)
clump = sstep(0.44, 0.60, fbm(P, 60 * scale**0.6, 3, 41))
prob = (0.012 + light**1.6) * (0.04 + clump) * (1 - 0.75 * sstep(0.55, 0.8, cw))
e1 = np.full(n, -9, np.float32)
e2 = e1.copy()
kind = np.zeros(n, np.int16)
prob = prob / prob.sum()
ns = int(area / 190)
seeds = rng.choice(n, ns, p=prob)
rr = np.clip(rng.lognormal(math.log(6.2), 0.5, ns), 2, 19) * scale**0.35
for i, (j, r) in enumerate(zip(seeds, rr)):
    s = near(P[j], r * 1.7)
    d = P[s] - P[j]
    e = r - np.sqrt(np.einsum('ij,ij->i', d, d)) + lob[s] * r * 0.55
    k = (e > e2[s]) & (smN[s] @ smN[j] > -0.1)
    s = s[k]
    e = e[k]
    w = e > e1[s]
    e2[s] = np.where(w, e1[s], e)
    kind[s[w]] = i
    e1[s[w]] = e[w]
PAL = np.float32(
    [
        [0.47, 0.285, 0.375],
        [0.53, 0.315, 0.40],
        [0.57, 0.36, 0.425],
        [0.60, 0.40, 0.445],
        [0.50, 0.33, 0.43],
        [0.42, 0.28, 0.39],
    ]
)
hue = np.clip((fbm(P[seeds], 90 * scale**0.5, 2, 45) - 0.28) / 0.44, 0, 1) * 4.99 + rng.normal(0, 0.55, ns)
hue = np.clip(hue, 0, 4.99)
hi0 = hue.astype(int)
ft = (hue - hi0)[:, None]
pal = (
    (PAL[hi0] * (1 - ft) + PAL[hi0 + 1] * ft) * rng.uniform(0.74, 1.2, (ns, 1)) * [1.03, 1.0, 0.93]
).astype(np.float32)
pal = pal * 0.82 + pal.mean(1, keepdims=True) * 0.18  # neighbours share a hue; it drifts over the rock
graze = sstep(0.60, 0.74, fbm(P, 7, 3, 51) + 0.2 * peak)
edge = np.clip(e1 - 3.2 * graze, -4, 6)
m = sstep(-0.1, 0.5, edge)
gap = np.where(e2 > -4, np.clip(e1 - np.maximum(e2, 0), 0, 6), 6).astype(np.float32)
rank = rng.random(ns)[kind].astype(np.float32)
age = np.clip(e1 / 7, 0, 1)
n9, n4b = fbm(P, 9 * scale**0.4, 3, 81), fbm(P, 4.2, 3, 83)
cc = pal[kind] * (1 + 0.35 * (n15 - 0.5) + 0.25 * (n5 - 0.5))[:, None]
cc = mix(cc, cc * np.float32([0.70, 0.56, 0.66]), sstep(0.50, 0.64, n9) * 0.85)  # deep magenta, old and thick
cc = mix(
    cc,
    cc * 0.45 + np.float32([0.40, 0.325, 0.345]),
    sstep(0.53, 0.66, n4b) * 0.75 * (1 - sstep(0.5, 0.6, n9)),
)  # chalky pink
cc = mix(
    cc, [0.78, 0.715, 0.665], sstep(0.665, 0.72, fbm(P, 5.5, 3, 85) + 0.10 * peak) * 0.5
)  # bleached spots
cc = mix(cc, cc * 0.88 + np.float32([0.045, 0.03, 0.035]), age * 0.5)
cc *= 0.85 + 0.15 * np.clip(lum, 0.5, 1.3)
cc = mix(cc, cc * np.float32([0.40, 0.31, 0.35]), crev * 0.8)
# thickness carried by the mesh itself: pits below are filled, the colony stands proud, one plate rides over its neighbour
S = P.copy()
for _ in range(max(3, round(1.1 / h) ** 2)):
    S = (
        np.stack(
            [
                sum(
                    np.bincount(F[:, k], S[F[:, (k + 1) % 3], i] + S[F[:, (k + 2) % 3], i], n)
                    for k in range(3)
                )
                for i in range(3)
            ],
            1,
        ).astype(np.float32)
        / np.maximum(2 * np.bincount(F.ravel(), minlength=n), 1)[:, None]
    )
P = P + (S - P) * (sstep(0.2, 1.8, edge) * 0.7)[:, None]
del S
thick = rng.uniform(0.30, 0.75, ns)[kind] * scale**0.3
lift = sstep(-0.1, 0.9, edge) * thick * (1 + 0.5 * (n2 - 0.5))
log('coralline', ns, 'cover', round(float(m.mean()), 3))


# --- small life: spirorbid worm rings, pink forams
def dabs(count, p, rlo, rhi, colour, up, ring):
    global c, lift
    for j in rng.choice(n, max(count, 1), p=p / p.sum()):
        r = rng.uniform(rlo, rhi)
        s = near(P[j], r * 1.3)
        d = np.linalg.norm(P[s] - P[j], axis=1) + (n2[s] - 0.5) * r * 0.5
        a = sstep(r, r * 0.72, d)
        if ring:
            a = a * (1 - 0.75 * sstep(r * 0.42, r * 0.15, d))
        c[s] = mix(c[s], colour, a * 0.8)
        cc[s] = mix(cc[s], colour, a * 0.8)
        lift[s] = np.maximum(lift[s], a * up * r)


cl2 = sstep(0.52, 0.66, fbm(P, 30, 2, 61))
dabs(
    int(area / 1500),
    cl2 * (1 - crev) + 0.02,
    max(0.6, h * 1.3),
    max(1.0, h * 2.0),
    [0.74, 0.71, 0.65],
    0.5,
    True,
)
dabs(int(area / 14000), 1 - crev, 0.6, 1.0, [0.48, 0.13, 0.16], 0.6, False)
dust = np.clip(
    sstep(0.35, 0.95, smN[:, 2])
    * (1 - sstep(0.62, 0.86, cf))
    * (0.45 + 0.55 * sstep(0.48, 0.6, cs))
    * (0.5 + fbm(P, 12, 3, 71)),
    0,
    1,
)
dd = dust * sstep(0.5, 0.62, cs) * 0.45
c = mix(c, [0.60, 0.56, 0.48], dd)
cc = mix(cc, [0.60, 0.56, 0.48], dd)
sel1 = sstep(0.44, 0.56, fbm(P, 30 * scale**0.5, 3, 101))
sel2 = sstep(0.60, 0.66, fbm(P, 26 * scale**0.5, 3, 105))
linear = lambda c: (lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))(
    np.clip(c, 0.02, 0.92)
)
lin = linear(c)
linc = linear(cc)
P = P + N * lift[:, None]
mask = np.stack([m, dust, crev], 1).astype(np.float32)
aux = np.stack([gap, rank, film], 1).astype(np.float32)
sel = np.stack([sel1, sel2, sstep(0.45, 0.6, n40)], 1).astype(np.float32)
log('painted')
# --- scene for baking, in mm
wipe()
sc = cycles(1, 512)
sc.cycles.use_denoising = False
hi = to_mesh('hi', P, F, dict(col=lin, colc=linc, edge=edge, mask=mask, aux=aux, sel=sel, smn=smN))


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    [nt.nodes.remove(x) for x in list(nt.nodes)]
    return m, nt


hm, nt = material('hi')
hi.data.materials.append(hm)
new = nt.nodes.new
lk = nt.links.new
out = new('ShaderNodeOutputMaterial')
em = new('ShaderNodeEmission')
pb = new('ShaderNodeBsdfPrincipled')
at = {a: new('ShaderNodeAttribute') for a in ('col', 'colc', 'edge', 'mask', 'aux', 'sel', 'smn')}
[setattr(v, 'attribute_name', k) for k, v in at.items()]


def mth(op, a, b=None, c=None, clamp=False):
    x = new('ShaderNodeMath')
    x.operation = op
    x.use_clamp = clamp
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            x.inputs[i].default_value = v
        else:
            lk(v, x.inputs[i])
    return x.outputs[0]


def ss(a, b, x, lo=0.0, hi=1.0):
    r = new('ShaderNodeMapRange')
    r.interpolation_type = 'SMOOTHSTEP'
    lk(x, r.inputs[0])
    for i, v in enumerate((a, b, lo, hi)):
        r.inputs[i + 1].default_value = v
    return r.outputs[0]


def mixf(a, b, t):
    return mth('ADD', mth('MULTIPLY', a, mth('SUBTRACT', 1.0, t)), mth('MULTIPLY', b, t))


def mixc(a, b, t):
    x = new('ShaderNodeMix')
    x.data_type = 'RGBA'
    lk(t, x.inputs['Factor']) if not isinstance(t, float) else setattr(x.inputs['Factor'], 'default_value', t)
    for i, v in ((6, a), (7, b)):
        if isinstance(v, tuple):
            x.inputs[i].default_value = (*v, 1)
        else:
            lk(v, x.inputs[i])
    return x.outputs[2]


def mulc(a, b):
    x = new('ShaderNodeVectorMath')
    x.operation = 'MULTIPLY'
    lk(a, x.inputs[0])
    lk(b, x.inputs[1])
    return x.outputs[0]


def scl(a, f):
    x = new('ShaderNodeVectorMath')
    x.operation = 'SCALE'
    lk(a, x.inputs[0])
    lk(f, x.inputs['Scale']) if not isinstance(f, float) else setattr(x.inputs['Scale'], 'default_value', f)
    return x.outputs[0]


def sepc(v):
    x = new('ShaderNodeSeparateColor')
    lk(v, x.inputs[0])
    return x.outputs


# scan windows (tiles.py), laid on from three sides, each turned and shifted so no two rocks and no two tiles line up
TL = np.load(CACHE / 'tiles.npz')
tc = new('ShaderNodeTexCoord').outputs['Object']
TS = 0.88 * scale**0.3


def box(name, k, rot):
    H, C, mm = TL[f'{name}_H'], TL[f'{name}_C'], float(TL[f'{name}_mm']) * k
    out = []
    ims = []
    for q, a in (('H', H), ('C', C)):
        i = bpy.data.images.new(name + q, a.shape[1], a.shape[0], float_buffer=True, is_data=True)
        i.colorspace_settings.name = 'Non-Color'
        b = np.ones((*a.shape[:2], 4), np.float32)
        b[..., :3] = a[..., None] if a.ndim == 2 else a
        i.pixels.foreach_set(b.ravel())
        i.update()
        i.pack()
        ims.append(i)
    mp = new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / mm,) * 3
    mp.inputs['Rotation'].default_value = rot
    mp.inputs['Location'].default_value = tuple(rng.random(3))
    lk(tc, mp.inputs[0])
    # own three-way projection: the side is chosen in the turned frame, from the smoothed normal, so nothing smears
    mn = new('ShaderNodeMapping')
    mn.vector_type = 'VECTOR'
    mn.inputs['Rotation'].default_value = rot
    lk(at['smn'].outputs['Vector'], mn.inputs[0])
    sn = new('ShaderNodeSeparateXYZ')
    lk(mn.outputs[0], sn.inputs[0])
    sp = new('ShaderNodeSeparateXYZ')
    lk(mp.outputs[0], sp.inputs[0])
    w = [mth('POWER', mth('ABSOLUTE', sn.outputs[q]), 7.0) for q in range(3)]
    tot = mth('ADD', mth('ADD', w[0], w[1]), mth('ADD', w[2], 1e-6))
    w = [mth('DIVIDE', x, tot) for x in w]
    uvs = []
    for q in range(3):
        cx = new('ShaderNodeCombineXYZ')
        lk(sp.outputs[(q + 1) % 3], cx.inputs[0])
        lk(sp.outputs[(q + 2) % 3], cx.inputs[1])
        uvs.append(cx.outputs[0])
    for i in ims:
        acc = None
        for q in range(3):
            t = new('ShaderNodeTexImage')
            t.image = i
            lk(uvs[q], t.inputs[0])
            y = scl(t.outputs[0], w[q])
            if acc is None:
                acc = y
            else:
                ad = new('ShaderNodeVectorMath')
                ad.operation = 'ADD'
                lk(acc, ad.inputs[0])
                lk(y, ad.inputs[1])
                acc = ad.outputs[0]
        out.append(acc)
    x = new('ShaderNodeSeparateXYZ')
    lk(out[0], x.inputs[0])
    out[0] = x.outputs[0]
    return mth('MULTIPLY', out[0], k), out[1]


def nz(size, detail=3.0, off=0.0):
    x = new('ShaderNodeTexNoise')
    x.inputs['Scale'].default_value = 1 / size
    x.inputs['Detail'].default_value = detail
    mp = new('ShaderNodeMapping')
    mp.inputs['Location'].default_value = (off, off * 1.7, -off)
    lk(tc, mp.inputs[0])
    lk(mp.outputs[0], x.inputs[0])
    return x.outputs[0]


hA, cA = box('porous', TS, (0.35, 0.2, 0.5))
hB, cB = box('pits', TS * 1.05, (-0.3, 0.4, 1.1))
hR, cR = box('ribs', TS * 0.95, (0.5, -0.35, 2.0))
hK, cK = box('knobs', 0.62 * scale**0.2, (0.2, 0.5, 0.8))
hA2, _ = box('porous', TS * 0.43, (1.0, 0.7, 0.2))
gd = blur2(read_img(SRC / 'coral_ground_02_disp_4k.jpg', 'Non-Color', 1536)[..., 0], 1)
gd = gd - blur2(gd, 12)
TL = dict(TL)
TL.update(
    grit_H=np.clip(gd / gd.std() * 0.13, -0.45, 0.4), grit_C=np.ones((4, 4, 3), np.float32), grit_mm=58.0
)
hG, _ = box('grit', 1.0, (0.3, 0.3, 0.3))
sR = sepc(at['sel'].outputs[0])
ax = sepc(at['aux'].outputs[0])
E = at['edge'].outputs['Fac']
hb = mixf(mixf(hA, hB, sR[0]), hR, sR[1])
cb = mixc(mixc(cA, cB, sR[0]), cR, sR[1])
hb = mth('ADD', mth('ADD', mth('MULTIPLY', hb, 1.6), mth('MULTIPLY', hA2, 1.5)), hG)  # bare rock relief, mm
n03, n07, n2_, n8 = nz(0.35, 2.0, 3.0), nz(0.9, 3.0, 7.0), nz(2.2, 3.0, 11.0), nz(7.0, 3.0, 17.0)
# crust margin: follows the vertex field, broken by the relief it grows over and by its own small lobes
jit = mth('ADD', mth('MULTIPLY', hb, -0.45), mth('MULTIPLY_ADD', n07, 2.2, -1.1))
EE = mth('ADD', E, jit)
M = ss(0.0, 0.32, EE)
inside = mth('MAXIMUM', EE, 0.0)
dome = mth(
    'SQRT',
    mth(
        'SUBTRACT',
        1.0,
        mth('POWER', mth('SUBTRACT', 1.0, mth('MINIMUM', mth('DIVIDE', inside, 0.9), 1.0)), 2.0),
    ),
)
lip = mth(
    'EXPONENT', mth('MULTIPLY', mth('POWER', mth('DIVIDE', mth('SUBTRACT', inside, 0.75), 0.5), 2.0), -1.0)
)
gp = mth('ADD', ax[0], mth('MULTIPLY_ADD', n07, 1.2, -0.6))
seam = mth('MULTIPLY', ss(1.0, 0.1, gp), M)
rk = ax[1]
upper = ss(0.4, 0.6, rk)
ridge = mth(
    'MULTIPLY',
    mth('EXPONENT', mth('MULTIPLY', mth('POWER', mth('DIVIDE', mth('SUBTRACT', gp, 0.8), 0.45), 2.0), -1.0)),
    M,
)
knob = mth('MULTIPLY', hK, ss(0.40, 0.66, n8, 0.30, 1.15))
hc = mth(
    'ADD',
    mth('ADD', mth('MULTIPLY', dome, 0.42), mth('MULTIPLY', lip, 0.16)),
    mth(
        'ADD',
        mth('MULTIPLY', knob, 0.55),
        mth(
            'ADD',
            mth('MULTIPLY', ridge, mth('MULTIPLY_ADD', upper, 0.30, 0.05)),
            mth('MULTIPLY', seam, -0.30),
        ),
    ),
)
hc = mth('ADD', hc, mth('ADD', mth('MULTIPLY', hG, 0.55), mth('MULTIPLY_ADD', n03, 0.16, -0.08)))
HT = mth('ADD', mth('MULTIPLY', hb, mth('MULTIPLY_ADD', M, -0.72, 1.0)), mth('MULTIPLY', hc, M))
bp = new('ShaderNodeBump')
bp.inputs['Strength'].default_value = 1
bp.inputs['Distance'].default_value = 1.0
lk(HT, bp.inputs['Height'])
lk(bp.outputs[0], pb.inputs['Normal'])
# cavity from the same height: pits dark and brown, their rims pale; a dark contact line under the lip
pit = ss(-0.25, -1.0, hb)
contact = mth('MULTIPLY', ss(-0.75, -0.05, EE), mth('SUBTRACT', 1.0, M))
low = ss(-0.05, -0.5, knob)
high = ss(0.12, 0.55, knob)
rimb = ss(0.25, 0.8, hb)
bare = mulc(at['col'].outputs[0], cb)
bare = scl(bare, mth('ADD', mth('MULTIPLY_ADD', n03, 0.7, 0.65), mth('MULTIPLY', hG, 0.55)))
bare = mixc(bare, mulc(bare, mixc((0.30, 0.22, 0.15), (0.30, 0.22, 0.15), 0.0)), pit)
bare = mixc(bare, (0.60, 0.53, 0.42), mth('MULTIPLY', rimb, 0.28))
bare = mixc(bare, (0.070, 0.050, 0.035), mth('MULTIPLY', contact, 0.55))
cr = scl(
    scl(at['colc'].outputs[0], mth('MULTIPLY_ADD', n07, 0.55, 0.725)), mth('MULTIPLY_ADD', n03, 0.7, 0.65)
)
cr = mixc(cr, mulc(cr, mixc((0.52, 0.34, 0.42), (0.52, 0.34, 0.42), 0.0)), mth('MULTIPLY', low, 0.7))
cr = mixc(cr, (0.60, 0.42, 0.45), mth('MULTIPLY', high, 0.38))
cr = mulc(cr, mixc((1.0, 1.0, 1.0), cK, 0.6))
marg = mth('MULTIPLY', ss(1.15, 0.35, EE), ss(0.0, 0.25, EE))
cr = mixc(cr, (0.60, 0.43, 0.47), mth('MULTIPLY', marg, ss(0.35, 0.7, n2_, 0.12, 0.62)))
cr = mixc(cr, mulc(cr, mixc((0.40, 0.26, 0.30), (0.40, 0.26, 0.30), 0.0)), mth('MULTIPLY', seam, 0.75))
cr = mixc(cr, (0.58, 0.42, 0.46), mth('MULTIPLY', ridge, mth('MULTIPLY', upper, 0.3)))
wv = new('ShaderNodeTexWave')
wv.inputs['Scale'].default_value = 0.55
wv.inputs['Distortion'].default_value = 14.0
wv.inputs['Detail'].default_value = 2.0
mw = new('ShaderNodeMapping')
mw.inputs['Rotation'].default_value = (0.7, 0.5, 0.3)
lk(tc, mw.inputs[0])
lk(mw.outputs[0], wv.inputs[0])
scr = mth(
    'MULTIPLY',
    mth('MULTIPLY', ss(0.80, 0.97, wv.outputs['Fac']), ss(0.42, 0.60, nz(1.1, 3.0, 23.0))),
    ss(0.63, 0.74, nz(4.5, 3.0, 31.0)),
)
cr = mixc(cr, (0.70, 0.58, 0.55), mth('MULTIPLY', scr, 0.45))  # urchin and snail scrapes
colr = mixc(bare, cr, M)
cav = mth(
    'MULTIPLY',
    mixf(
        mth('MULTIPLY_ADD', pit, -0.62, 1.0),
        mth('MULTIPLY_ADD', mth('MAXIMUM', seam, mth('MULTIPLY', low, 0.5)), -0.45, 1.0),
        M,
    ),
    mth('MULTIPLY_ADD', contact, -0.4, 1.0),
)
rgh = mixf(
    mth('ADD', mth('MULTIPLY_ADD', n07, 0.10, 0.85), mth('MULTIPLY', ax[2], -0.10)),
    mth('ADD', mth('MULTIPLY_ADD', n07, 0.22, 0.50), mth('MULTIPLY', high, -0.06)),
    M,
)
cmb = new('ShaderNodeCombineColor')
lk(cav, cmb.inputs[0])
lk(rgh, cmb.inputs[1])
lk(M, cmb.inputs[2])


def src(which):
    for l in list(out.inputs[0].links):
        nt.links.remove(l)
    for l in list(em.inputs[0].links):
        nt.links.remove(l)
    if which in ('col', 'mask', 'rough'):
        lk({'col': colr, 'mask': at['mask'].outputs[0], 'rough': cmb.outputs[0]}[which], em.inputs[0])
        lk(em.outputs[0], out.inputs[0])
    else:
        lk(pb.outputs[0], out.inputs[0])


sc.world = bpy.data.worlds.new('w')
sc.world.light_settings.distance = 42 * scale**0.5
stats = {}


def charts(o, res, vis):
    """few, large planar charts: faces pick one of 26 directions, neighbours vote, slivers join a neighbour"""
    P, F = from_mesh(o)
    nf = len(F)
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9)
    ed = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1)
    k = ed[:, 0] * len(P) + ed[:, 1]
    fi = np.tile(np.arange(nf), 3)
    od = np.argsort(k, kind='stable')
    k = k[od]
    fi = fi[od]
    e = np.flatnonzero(k[1:] == k[:-1])
    A, B = fi[e], fi[e + 1]
    dirs = np.array(
        [(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z], float
    )
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    sc0 = fn @ dirs.T
    ok = sc0 > 0.34
    soft = fn.copy()
    for _ in range(4):
        t = soft.copy()
        np.add.at(t, A, soft[B])
        np.add.at(t, B, soft[A])
        soft = t / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    base = np.where(ok, 0.5 * sc0 + 0.5 * (soft @ dirs.T), -9)
    lab = base.argmax(1)
    for it in range(40):
        v = np.zeros((nf, 26))
        np.add.at(v, (A, lab[B]), 1.0)
        np.add.at(v, (B, lab[A]), 1.0)
        new = (base + 0.55 * v).argmax(1)
        upd = rng.random(nf) < 0.6
        lab = np.where(upd, new, lab)

    def comp():
        s = lab[A] == lab[B]
        L = np.arange(nf)
        u, w = A[s], B[s]
        while True:
            a, b = L[u], L[w]
            d = a != b
            if not d.any():
                return L
            u, w, a, b = u[d], w[d], a[d], b[d]
            np.minimum.at(L, np.maximum(a, b), np.minimum(a, b))
            while (L[L] != L).any():
                L = L[L]

    for it in range(
        30
    ):  # slivers join a larger neighbour; the limit grows so they gather instead of trading places
        C = comp()
        size = np.bincount(C, minlength=nf)
        lim = np.linspace(8, max(14, nf // 1800), 30)[it]
        sa, sb = size[C[A]], size[C[B]]
        v = np.zeros((nf, 26))
        np.add.at(v, (A, lab[B]), sb * (sb > sa) * 1.0)
        np.add.at(v, (B, lab[A]), sa * (sa > sb) * 1.0)
        v[sc0 < 0.08] = 0
        v[np.arange(nf), lab] = 0
        m = (size[C] < lim) & (v.max(1) > 0)
        lab = np.where(m, v.argmax(1), lab)
    C = comp()
    D = dirs[lab]
    a = np.cross(np.where(np.abs(D[:, 2:3]) < 0.9, [[0, 0, 1.0]], [[0, 1.0, 0]]), D)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(D, a)
    T = P[F]
    U = np.stack([np.einsum('ijk,ik->ij', T, a), np.einsum('ijk,ik->ij', T, b)], -1)
    # give each chart its own space on a wide grid so the packer sees separate islands
    u, ci = np.unique(C, return_inverse=True)
    g = int(np.ceil(np.sqrt(len(u))))
    span = 1.2 * (P.max(0) - P.min(0)).max()
    U = U - U.reshape(-1, 2).min(0)
    U += np.stack([ci % g, ci // g], 1)[:, None] * span
    U /= g * span
    me = o.data
    lay = me.uv_layers.new(name='UVMap')
    lay.data.foreach_set('uv', U.astype(np.float32).ravel())
    me.update()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.seams_from_islands(mark_seams=True)
    bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, margin=0)
    bpy.ops.object.mode_set(mode='OBJECT')
    # keep the unwrap only where it beats the plain projection; then give every chart the same texel density
    W = np.empty(nf * 6, np.float32)
    me.uv_layers[0].data.foreach_get('uv', W)
    W = W.reshape(nf, 3, 2).astype(float)
    ar3 = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1)

    def quality(U):
        d1, d2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
        e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
        l = np.maximum(np.linalg.norm(e1, axis=1), 1e-9)
        x = e1 / l[:, None]
        a = (e2 * x).sum(1)
        h = np.maximum(np.linalg.norm(e2 - a[:, None] * x, axis=1), 1e-9)
        J = np.stack([d1 / l[:, None], (d2 - d1 * (a / l)[:, None]) / h[:, None]], -1)
        s = np.linalg.svd(J, compute_uv=False)
        auv = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
        k = np.sqrt(np.bincount(ci, np.abs(auv), len(u)) / np.maximum(np.bincount(ci, ar3, len(u)), 1e-12))
        q = np.minimum(
            s[:, 1] / np.maximum(k[ci], 1e-12), np.maximum(k[ci], 1e-12) / np.maximum(s[:, 0], 1e-12)
        )
        flip = np.abs(np.bincount(ci, np.sign(auv) * ar3, len(u))) / np.maximum(
            np.bincount(ci, ar3, len(u)), 1e-12
        )
        return k, np.bincount(ci, ar3 * np.clip(q, 0, 1), len(u)) / np.maximum(
            np.bincount(ci, ar3, len(u)), 1e-12
        ) * (flip > 0.98)

    kw, qw = quality(W)
    kp, qp = quality(U)
    kp = np.maximum(kp, 0.3 / (g * span))
    qw = np.where(kw > 1e-9, qw, 0)
    use_w = qw > qp
    cen = lambda U: np.stack(
        [np.bincount(ci, U[..., i].mean(1), len(u)) / np.bincount(ci, minlength=len(u)) for i in range(2)], 1
    )
    out = np.where(
        use_w[ci][:, None, None],
        (W - cen(W)[ci][:, None]) / np.maximum(kw, 1e-12)[ci][:, None, None],
        (U - cen(U)[ci][:, None]) / np.maximum(kp, 1e-12)[ci][:, None, None],
    )
    ext = np.zeros(len(u))
    np.maximum.at(ext, ci, np.abs(out).max((1, 2)))
    c3 = np.stack(
        [np.bincount(ci, T[..., i].mean(1), len(u)) / np.bincount(ci, minlength=len(u)) for i in range(3)], 1
    )
    dia = np.zeros(len(u))
    np.maximum.at(dia, ci, np.linalg.norm(T - c3[ci][:, None], axis=2).max(1))
    lim = np.minimum(1, 1.5 * dia / np.maximum(ext, 1e-9))
    out *= lim[ci][:, None, None]  # no chart may be larger than the rock it covers
    fv = vis[F].mean(1)
    dens = np.sqrt(np.bincount(ci, fv * ar3, len(u)) / np.maximum(np.bincount(ci, ar3, len(u)), 1e-12))
    out *= (0.68 + 0.42 * dens)[ci][
        :, None, None
    ]  # front and top get about twice the texels of the underside
    out += np.stack([ci % g, ci // g], 1)[:, None] * span
    out /= g * span
    me.uv_layers[0].data.foreach_set('uv', out.astype(np.float32).ravel())
    me.update()
    log(
        'projection kept for',
        int((~use_w).sum()),
        'charts, mean quality',
        round(float(np.maximum(qw, qp)[ci].mean()), 3),
    )
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(
        margin=2.2 / res, margin_method='FRACTION', shape_method='CONCAVE', rotate=True, rotate_method='ANY'
    )
    bpy.ops.object.mode_set(mode='OBJECT')
    log('charts', len(u))


def make(tag, lP, lF, res, path):
    lP, lF = tidy(lP, lF)
    o = to_mesh(tag, fin(lP), lF)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    charts(o, res, visible(lP, lF, (0.5 - occ) * 6 * H / 2, Z['occ_lo'], H, scale))
    me = o.data
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    U = uv.reshape(-1, 3, 2)
    d1 = U[:, 1] - U[:, 0]
    d2 = U[:, 2] - U[:, 0]
    use = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]).sum() / 2
    T3 = fin(lP)[lF]
    e1_, e2_ = T3[:, 1] - T3[:, 0], T3[:, 2] - T3[:, 0]
    l1 = np.linalg.norm(e1_, axis=1)
    xx = e1_ / np.maximum(l1, 1e-6)[:, None]
    e2x = (e2_ * xx).sum(1)
    e2y = np.linalg.norm(e2_ - e2x[:, None] * xx, axis=1)
    J = np.stack(
        [
            d1 / np.maximum(l1, 1e-6)[:, None],
            (d2 - d1 * (e2x / np.maximum(l1, 1e-6))[:, None]) / np.maximum(e2y, 1e-6)[:, None],
        ],
        -1,
    )
    sv = np.linalg.svd(J, compute_uv=False)
    med = np.median(sv[:, 0])
    log(
        tag,
        'uv use',
        round(float(use), 3),
        'texel mm',
        round(1 / med / res, 3),
        'smallest-axis scale p1/p5/p50',
        (np.percentile(sv[:, 1], [1, 5, 50]) / med).round(2),
    )
    m2, n2t = material(f'rock-{ID}')
    me.materials.append(m2)
    tn = n2t.nodes.new('ShaderNodeTexImage')
    n2t.nodes.active = tn
    b = sc.render.bake
    b.use_selected_to_active = True
    b.cage_extrusion = 2.6 * (1 if tag == 'close' else 2) * scale**0.5
    b.max_ray_distance = 0
    b.margin = 10
    b.margin_type = 'EXTEND'
    hi.select_set(True)
    im = {}
    for k, typ, spp, cs in (
        ('col', 'EMIT', 8, 'sRGB'),
        ('mask', 'EMIT', 1, 'Non-Color'),
        ('rough', 'EMIT', 4, 'Non-Color'),
        ('nor', 'NORMAL', 8, 'Non-Color'),
        ('ao', 'AO', 36, 'Non-Color'),
    ):
        r = min(1024, res) if k == 'mask' else res
        i = bpy.data.images.new(f'{tag}_{k}', r, r)
        i.colorspace_settings.name = cs
        tn.image = i
        src(k)
        sc.cycles.samples = spp
        bpy.ops.object.bake(type=typ, normal_space='TANGENT')
        im[k] = i
        log('  baked', k)
    ao = img_np(im['ao'])[..., 0]
    rg = img_np(im['rough'])
    ao0 = blur2(ao, 3, 1)
    ao = blur2(ao, 1, 1) * rg[..., 0]
    ro = rg[..., 1]
    orm = np_img(f'{tag}_orm', np.stack([ao, ro, np.zeros_like(ao)], -1), 'Non-Color')
    ms = img_np(im['mask']).copy()
    k_ = rg.shape[0] // ms.shape[0]
    ms[..., 0] = rg[..., 2].reshape(ms.shape[0], k_, ms.shape[1], k_).mean((1, 3))
    vi = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', vi)
    L = np.c_[sample_uv(ms, uv)[:, :3], sample_uv(ao0, uv)]
    cnt = np.bincount(vi, minlength=len(lP))
    V = np.stack([np.bincount(vi, L[:, k], len(lP)) / np.maximum(cnt, 1) for k in range(4)], 1)
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', V.astype(np.float32).ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    # export material
    p = n2t.nodes.new('ShaderNodeBsdfPrincipled')
    ou = n2t.nodes.new('ShaderNodeOutputMaterial')
    n2t.links.new(p.outputs[0], ou.inputs[0])
    tn.image = im['col']
    n2t.links.new(tn.outputs[0], p.inputs['Base Color'])
    p.inputs['Metallic'].default_value = 0
    t2 = n2t.nodes.new('ShaderNodeTexImage')
    t2.image = im['nor']
    nm = n2t.nodes.new('ShaderNodeNormalMap')
    n2t.links.new(t2.outputs[0], nm.inputs['Color'])
    n2t.links.new(nm.outputs[0], p.inputs['Normal'])
    t3 = n2t.nodes.new('ShaderNodeTexImage')
    t3.image = orm
    sp = n2t.nodes.new('ShaderNodeSeparateColor')
    n2t.links.new(t3.outputs[0], sp.inputs[0])
    n2t.links.new(sp.outputs[1], p.inputs['Roughness'])
    g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new(
        'glTF Material Output', 'ShaderNodeTree'
    )
    if not len(g.interface.items_tree):
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = n2t.nodes.new('ShaderNodeGroup')
    gn.node_tree = g
    n2t.links.new(sp.outputs[0], gn.inputs[0])
    for i in (im['col'], im['nor'], orm):
        i.pack()
    me.transform(mathutils.Matrix.Scale(0.001, 4))
    hi.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    o.name = me.name = path.stem
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format='GLB',
        use_selection=True,
        export_tangents=True,
        export_normals=True,
        export_texcoords=True,
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_image_format='JPEG',
        export_jpeg_quality=88,
        export_yup=True,
        export_animations=False,
        export_apply=False,
    )
    fix_glb(path)
    stats[tag] = len(lF)
    log('wrote', path.name, round(path.stat().st_size / 1e6, 1), 'MB')
    return o


cP, cF = Z['cP'], Z['cF']
if 'mid' not in sys.argv:
    make('close', cP, cF, RES, PUB / f'rock-{ID}.glb')
if 'close' in sys.argv:
    log('done')
    sys.exit(0)
# mid level: small pores closed in the volume first, so the few triangles go to the form and the maps carry the pits
b = blur(occ, max(1, round(1.7 * scale**0.5 / H)), 2)
mP, mF = largest(*polys(Vol((0.40 - b).astype(np.float32), Z['occ_lo'].astype(int), H), 0.40))
mP = mP + h * 0.5
t = to_mesh('t', mP, mF)
d = t.modifiers.new('d', 'DECIMATE')
d.ratio = 14500 / len(mF)
x = bpy.data.objects.new(
    'x', bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get()))
)
mP, mF = from_mesh(x)
bpy.data.objects.remove(t)
bpy.data.objects.remove(x)
make('mid', mP, mF, 1024, PUB / f'rock-{ID}-mid.glb')
