"""Proof render: the pieces instanced on the real colony (public/assets/hyacinthus/hyacinthus.glb), living material left, clay right.
args: [out.png] [--px 1000] [--samples 160] [--only live|clay] [--low] [--view x,y,z,dx,dy,dz (glTF axes, m)] [--w mm] [--fstop f]  Also the reference implementation of the placement and foot-conform rules in corallite.json."""

import sys, json, struct, pathlib, time

H = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(H.parent / 'common'))
sys.path.insert(1, str(H))
from build import *
from mathutils import kdtree

a = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
opt = lambda k, d: a[a.index(k) + 1] if k in a else d
out = a[0] if a and a[0][0] != '-' else str(H / 'branch.png')
px = int(opt('--px', 1000))
OUT = ROOT / 'public/assets/corallite'
RULE = json.loads((OUT / 'corallite.json').read_text())
PL = RULE['placement']
CF = RULE['conform']
SK = RULE['skinY'] * 1e3
rg = np.random.default_rng(7)
clear()
sc = bpy.context.scene
t0 = time.time()


def piece(f):
    """our own GLB -> P (mm), N, uv (v up), colour, F"""
    b = pathlib.Path(f).read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    J = json.loads(b[20 : 20 + n])
    B = b[28 + n :]
    g = J['meshes'][0]['primitives'][0]

    def acc(i):
        x = J['accessors'][i]
        v = J['bufferViews'][x['bufferView']]
        dt = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}[x['componentType']]
        q = np.frombuffer(
            B, dt, x['count'] * dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)[x['type']], v['byteOffset']
        )
        return q.reshape(x['count'], -1).astype('f8')

    A = g['attributes']
    u = acc(A['TEXCOORD_0'])
    u[:, 1] = 1 - u[:, 1]
    return (
        acc(A['POSITION']) * 1e3,
        acc(A['NORMAL']),
        u,
        acc(A['COLOR_0']) / {5123: 65535, 5121: 255}[J['accessors'][A['COLOR_0']]['componentType']],
        acc(g['indices']).astype('i8').reshape(-1, 3),
    )


old = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(ROOT / 'public/assets/hyacinthus/hyacinthus.glb'))
col = [o for o in set(bpy.data.objects) - old if o.type == 'MESH'][0]
me = col.data
n = len(me.vertices)
V = np.empty(n * 3, 'f4')
me.vertices.foreach_get('co', V)
V = V.reshape(-1, 3).astype('f8') * 1e3
F = np.empty(len(me.loops), 'i4')
me.loops.foreach_get('vertex_index', F)
F = F.reshape(-1, 3)  # Blender z-up, mm
view = np.array([float(x) for x in opt('--view', '0.028,0.088,-0.004,0.25,0.75,0.9').split(',')])
toB = lambda q: np.array([q[0], -q[2], q[1]])
at = toB(view[:3]) * 1e3
vd = unit(toB(view[3:]))
W = float(opt('--w', 45))
RG = float(opt('--reach', 40))
near = np.linalg.norm(V - at, axis=1) < RG + 6
keep = near[F].all(1)
Vn, Fn = compact(V, F[keep])
q = np.round(Vn * 200).astype('i8')
_, fi, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
Vn = Vn[fi]
Fn = inv.reshape(-1)[Fn]
Fn = Fn[(Fn[:, 0] != Fn[:, 1]) & (Fn[:, 1] != Fn[:, 2]) & (Fn[:, 0] != Fn[:, 2])]
fn = face_normals(Vn, Fn)
ar = np.linalg.norm(fn, axis=1) / 2
k = rg.choice(len(Fn), 30000, p=ar / ar.sum())
b = rg.dirichlet((1, 1, 1), len(k))
P = np.einsum('nk,nkc->nc', b, Vn[Fn[k]])
N = unit(fn[k])
print('skin area mm2', round(ar.sum()))
kd = kdtree.KDTree(len(P))
[kd.insert(p, i) for i, p in enumerate(P)]
kd.balance()
# coarse field on 9000 of the points: branch axis = direction the surrounding normals avoid, signed towards their mean (that is the tip)
nc = 9000
NB = [np.array([i for _, i, _ in kd.find_range(P[c], 4.2)]) for c in range(nc)]
ax = np.zeros((nc, 3))
ns = ax.copy()
for c in range(nc):
    m = NB[c]
    d = np.linalg.norm(P[m] - P[c], axis=1)
    C = N[m].T @ N[m] / len(m)
    w, v = np.linalg.eigh(C)
    g = N[m].mean(0)
    e = v[:, 0]
    q = min(1, w[0] / max(w[1], 1e-6) * 1.3)
    ax[c] = unit(unit(g) * q + e * np.sign(e @ g + 1e-9) * (1 - q))
    s = m[d < 1.1]
    s = s[N[s] @ N[c] > 0.2]
    ns[c] = unit(N[s].sum(0))
NC = [m[m < nc] for m in NB]
for _ in range(2):
    ax = np.array(
        [unit((ax[m] * np.sign(ax[m] @ ax[c])[:, None]).sum(0)) for c, m in enumerate(NC)]
    )  # neighbours vote, so the axis runs smoothly along a finger
back = np.array([P[c] - P[NB[c]].mean(0) for c in range(nc)])
score = (
    np.linalg.norm(back, axis=1)
    * ((unit(back) * ns).sum(1) > 0.55)
    * (np.array([(N[NB[c]] @ ns[c]).mean() for c in range(nc)]) > 0.05)
)  # skin far in front of its own neighbourhood = end of a finger
B = bvh(Vn, Fn)
tips = []  # (point on the skin, finger axis), one per finger


def finger(p, d):
    """refine: axis through the centroids of two slices of the finger below its end"""
    m = np.array([i for _, i, _ in kd.find_range(p - d * 3, 5.5)])
    q = P[m] - p
    al = -(q @ d)
    la = np.linalg.norm(q + al[:, None] * d, axis=1)
    c = []
    for lo, hi in ((0.6, 2.8), (2.8, 5.2)):
        k = (al > lo) & (al < hi) & (la < 3.6) & (N[m] @ d > -0.5)
        if k.sum() < 12:
            return p, d
        c.append(P[m][k].mean(0))
    e = unit(c[0] - c[1])
    e = unit(e + 0.35 * d) if e @ d > 0.3 else d
    h = B.ray_cast(Vector(c[0] + e * 6), Vector(-e), 12)[0]
    return (np.array(h) if h is not None and np.linalg.norm(np.array(h) - p) < 3.2 else p), e


for c in np.argsort(-score):
    if score[c] < 1.62:
        break
    p, d = P[c], unit(back[c])
    if any(np.linalg.norm(p - t) < PL['minTipGap'] and d @ e > 0.2 for t, e in tips):
        continue
    for _ in range(3):
        p, d = finger(p, d)
    m = np.array([i for _, i, _ in kd.find_range(p, 5)])
    q = P[m] - p
    al = q @ d
    la = np.linalg.norm(q - al[:, None] * d, axis=1)
    ahead = ((al > 0.7) & (la < 4) & (N[m] @ d > -0.3)).sum()
    deep = (al < -3).sum()
    if d[2] < 0.5 or ahead > 0.09 * len(m) or deep < 0.08 * len(m):
        continue  # a real end: grows upward, nothing of the finger in front of it, a stem behind it
    if all(np.linalg.norm(p - t) > PL['minTipGap'] * (1 if d @ e > 0.5 else 0.8) for t, e in tips):
        tips.append((p, d))
TP, TD = np.array([t for t, _ in tips]), np.array([d for _, d in tips])
print(
    'tips',
    len(tips),
    'median gap',
    np.median([np.sort(np.linalg.norm(TP - t, axis=1))[1] for t in TP]),
    round(time.time() - t0),
    's',
)
if '--aim' in a:
    at = TP[np.linalg.norm(TP - at, axis=1).argmin()]
dT = np.full(nc, 40.0)
own = np.zeros(nc, int)
for i in range(len(TP)):
    d = P[:nc] - TP[i]
    al = -(d @ TD[i])
    la = np.linalg.norm(d + al[:, None] * TD[i], axis=1)
    L = np.where((la < 4.6 + 0.15 * al) & (al > -1.0), np.hypot(np.maximum(al, 0), 0.5 * la), 40)
    m = L < dT
    dT[m] = L[m]
    own[m] = i
for _ in range(4):
    dT = np.array([dT[m].mean() for m in NC]) * 0.5 + dT * 0.5
kc = kdtree.KDTree(nc)
[kc.insert(P[c], c) for c in range(nc)]
kc.balance()
LIB = {f'{nm}{t}': piece(OUT / f'{nm}{t}.glb') for nm in RULE['pieces'] for t in ('', '-low')}
names = [f'radial-{x}' for x in 'abcd']
inst = []
lost = dict(miss=0, drop=0, gap=0)


def conform(p, X, y, Z, s, foot, axial):
    c, why = fit_quadric(B, p, X, y, Z, s, foot, axial, 1.6 if axial else 0.9)
    if c is None and why:
        lost[why] += 1
    return c


def add(nm, p, y, z, s, t, c, sq=1.0):
    z = unit(z - (z @ y) * y)
    inst.append((nm, p, np.cross(y, z) * sq, y, z, s, t, c, rg.random()))


taken, tk, grid_ = [], [], {}
g0 = lambda p: tuple(np.floor(p / 2.6).astype(int))


def seat(p, y, own_=1.0):
    grid_.setdefault(g0(p), []).append(len(taken))
    taken.append(p)
    tk.append((y, own_))


for i, (p, d) in enumerate(tips):
    nm = 'axial-a' if rg.random() < 0.55 else 'axial-b'
    s = rg.uniform(*PL['axialScale'])
    y = unit(d + rg.normal(0, 0.05, 3))
    z = unit(np.cross(y, rg.normal(size=3)))
    x = np.cross(y, z)
    c = conform(p, x, y, z, s, 1.05, True)
    c = np.zeros(6) + [0, 0, -1 / 2.6, 0, -1 / 2.6, 0] if c is None else c
    sink = PL['axialSink']
    add(nm, p - y * sink, y, z, s, 0.0, c + [0, 0, 0, 0, 0, sink / s])
    M = np.stack([x, y, z], 1)
    W_ = RULE['pieces'][nm]['whorls']
    for q in W_[
        rg.integers(len(W_))
    ]:  # ready-made buds on the lower third of the axial itself, in its piece frame
        pw = p - y * sink + M @ (np.array(q['at']) - [0, SK, 0]) * s
        add(
            q['piece'],
            pw,
            M @ np.array(q['y']),
            M @ np.array(q['z']),
            q['scale'] * s,
            0.8,
            np.array(q['skin']),
        )
        seat(pw, M @ np.array(q['y']), 0.8)
# radials: dart throwing in a stretched metric, whorl by whorl from the tip down
nd = int(min(130000, ar.sum() * 5))
k = rg.choice(len(Fn), nd, p=ar / ar.sum())
b = rg.dirichlet((1, 1, 1), nd)
D = np.einsum('nk,nkc->nc', b, Vn[Fn[k]])
D = D[np.linalg.norm(D - at, axis=1) < RG]
look = [kc.find_n(p, 4) for p in D]
tD = np.array([np.mean([dT[j] for _, j, _ in l]) for l in look])
order = np.lexsort((rg.random(len(D)), np.floor(tD / 1.1)))
for c in order:
    p = D[c]
    js = [j for _, j, _ in look[c]]
    t = tD[c]
    y = unit(ns[js].sum(0))
    z = ax[js[0]]
    i = own[js[0]]
    if t < 39:
        z = unit(z + 0.6 * TD[i])
        q = p - TP[i]
        if q @ TD[i] > -1.2 and np.linalg.norm(q - (q @ TD[i]) * TD[i]) < PL['axialClear']:
            continue
    y = unit(y - max(0, y @ z - 0.45) * z * 0.8)
    young = 1 - np.exp(-t / PL['youngMm'])
    old = smoothstep(6, 16, t)
    far = smoothstep(PL['youngWithin'], 2 * PL['youngWithin'], t)
    s = (
        lerp(PL['scaleTip'], 1, young)
        * lerp(1, PL['scaleOld'], old)
        * np.exp(rg.normal(0, PL['scaleJitter']))
    )
    al, ar_ = lerp(*PL['along'], far) * s, lerp(*PL['around'], far) * s
    g = g0(p)
    bad = False
    for q in np.ndindex(3, 3, 3):
        for j in grid_.get((g[0] + q[0] - 1, g[1] + q[1] - 1, g[2] + q[2] - 1), ()):
            d = taken[j] - p
            if d @ d < 6 and tk[j][0] @ y > -0.2:
                u = d @ z
                w2 = d @ d - u * u
                bad |= (u / al) ** 2 + w2 / ar_**2 < 1 or d @ d < (PL['minGap'] * s) ** 2
        if bad:
            break
    if bad or B.ray_cast(Vector(p + y * 0.4), Vector(unit(y + 0.5 * z)), 1.2)[0] is not None:
        continue  # taken, or no room to open
    w = np.array(PL['mix']['young']) * (1 - old) + np.array(PL['mix']['old']) * old
    nm = names[rg.choice(4, p=w / w.sum())]
    tw = np.radians(rg.normal(0, PL['twistDeg']))
    z = unit(z - (z @ y) * y)
    z = z * np.cos(tw) + np.cross(y, z) * np.sin(tw)
    y = unit(y + rg.normal(0, 0.06, 3))
    z = unit(z - (z @ y) * y)
    x = np.cross(y, z)
    cf = conform(p, x, y, z, s, 0.66, False)
    if cf is None:
        s *= 0.68
        nm = names[3 if rg.random() < 0.6 else 1]
        cf = conform(p, x, y, z, s, 0.56, False)  # rough spot: a small bud may still sit
    if cf is None:
        continue
    seat(p, y)
    add(nm, p, y, z, s, t, cf, rg.uniform(0.92, 1.1))
print('radials', len(inst) - len(tips), 'refused', lost, round(time.time() - t0), 's')


# ---- instances baked with exactly the vertex rule of corallite.json, merged into two meshes
def bake(nm, p, X, y, Z, s, c):
    Q, n_, u, C, f = LIB[nm]
    ax_ = nm[0] == 'a'
    x, h, z = Q.T
    k = 1 / (2 * CF['axialRadius' if ax_ else 'radialRadius'])
    h0 = -k * (x * x + z * z * ax_)
    q = h - SK - h0
    w = 1 - smoothstep(0, 0.5, q)
    dw = np.where((q > 0) & (q < 0.5), -6 * (q / 0.5) * (1 - q / 0.5) / 0.5, 0)
    hs = c[0] * x + c[1] * z + c[2] * x * x + c[3] * x * z + c[4] * z * z + c[5]
    gx = c[0] + 2 * c[2] * x + c[3] * z
    gz = c[1] + c[3] * x + 2 * c[4] * z
    e = hs - h0
    hy = h + w * e
    m = np.stack(
        [
            n_[:, 0] - n_[:, 1] * w * (gx + 2 * k * x),
            n_[:, 1],
            n_[:, 2] - n_[:, 1] * w * (gz + 2 * k * z * ax_),
        ],
        1,
    )
    m = unit(m)
    sk = unit(np.stack([-gx, 0 * gx + 1, -gz], 1))
    b = (1 - smoothstep(0, 0.20, q))[:, None]
    m = unit(lerp(m, sk, b))
    M = np.stack([X, y, Z], 1)
    return (
        p + (np.stack([x, hy - SK, z], 1) * s) @ M.T,
        unit(m @ M.T),
        u,
        C,
        f,
        (1 - smoothstep(0.05, 0.45, q)),
    )


acc = {'cup': [], 'polyp': []}
low = '-low' if '--low' in a else ''
for nm, p, X, y, Z, s, t, c, sd in inst:
    if np.linalg.norm(p - at) > RG:
        continue
    r = bake(nm + low, p, X, y, Z, s, c)
    acc['cup'].append((*r, t, sd))
    u = rg.random()
    cal = RULE['pieces'][nm]['calice']
    share = PL['polypShare']
    if u < sum(share):
        b_ = u < share[1]
        Q, n_, uv, C, f = LIB[('polyp-b' if b_ else 'polyp-a') + low]
        ya = np.array(cal['axis'])
        xa = unit(np.cross(ya, [0, 0, 1.0]))
        ph = rg.random() * 6.28
        R = np.stack([xa, ya, np.cross(xa, ya)], 1) @ np.array(
            [[np.cos(ph), 0, np.sin(ph)], [0, 1, 0], [-np.sin(ph), 0, np.cos(ph)]]
        )
        ps = cal['radius'] / 0.24 * rg.uniform(0.9, 1.1)
        M = np.stack([X, y, Z], 1)
        fl = np.array(cal['floor']) + ya * (0.05 if b_ else 0.02)
        wq = 1 - smoothstep(0, 0.5, fl[1] - SK)
        q = (Q * [1, rg.uniform(0.75, 1.15), 1] * ps) @ R.T + fl - [0, SK, 0] + [0, wq * c[5], 0]
        acc['polyp'].append((p + (q * s) @ M.T, unit(n_ @ R.T @ M.T), uv, C, f, np.zeros(len(Q)), t, sd))
objs = {}
for kind, L in acc.items():
    off = np.cumsum([0] + [len(r[0]) for r in L])
    f = np.concatenate([r[4] + o for r, o in zip(L, off)])
    uv = np.concatenate([r[2] for r in L])
    o = new_object(kind, np.concatenate([r[0] for r in L]), f, uv[f], np.concatenate([r[1] for r in L]))
    objs[kind] = o
    m = o.data
    for nm, v in (
        ('foot', np.concatenate([r[5] for r in L])),
        ('tipd', np.repeat([r[6] for r in L], np.diff(off))),
        ('seed', np.repeat([r[7] for r in L], np.diff(off))),
    ):
        m.attributes.new(nm, 'FLOAT', 'POINT').data.foreach_set('value', v.astype('f4'))
    m.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set(
        'color', np.concatenate([r[3] for r in L]).astype('f4').ravel()
    )
    m.materials.append(None)
    print(kind, len(L), 'pieces', len(f), 'triangles', round(time.time() - t0), 's')
col.scale = (1e3,) * 3
nim = bpy.data.images.load(str(OUT / 'corallite-normal.png'))
nim.colorspace_settings.name = 'Non-Color'
gim = bpy.data.images.load(str(OUT / RULE['skinGrain']['file']))
gim.colorspace_settings.name = 'Non-Color'


def sock(nt, op, *x):
    m = nt.nodes.new('ShaderNodeMath')
    m.operation = op
    for i, q in enumerate(x):
        nt.links.new(q, m.inputs[i]) if hasattr(q, 'links') else setattr(m.inputs[i], 'default_value', q)
    return m.outputs[0]


def mix(nt, f, p, q):
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'RGBA'
    for i, x in ((0, f), (6, p), (7, q)):
        nt.links.new(x, m.inputs[i]) if hasattr(x, 'links') else setattr(
            m.inputs[i], 'default_value', (*x, 1) if isinstance(x, tuple) else x
        )
    return m.outputs[2]


BODY, DEEP, TIP, PALE = (0.38, 0.43, 0.17), (0.20, 0.25, 0.08), (0.33, 0.20, 0.58), (0.58, 0.45, 0.78)


def material(kind, clay):
    m = bpy.data.materials.new(kind)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    L = nt.links
    att = lambda nm: (lambda q: (setattr(q, 'attribute_name', nm), q.outputs['Fac'])[1])(
        nt.nodes.new('ShaderNodeAttribute')
    )
    if (
        kind != 'polyp'
    ):  # one grain pattern: box-projected tile on the skin, and on a cup's foot where its own normal map has faded
        im = (
            nim
            if kind == 'cup'
            else [
                x.image
                for x in me.materials[0].node_tree.nodes
                if x.type == 'TEX_IMAGE' and any(l.to_node.type == 'NORMAL_MAP' for l in x.outputs[0].links)
            ][0]
        )
        i = nt.nodes.new('ShaderNodeTexImage')
        i.image = im
        k = nt.nodes.new('ShaderNodeNormalMap')
        L.new(i.outputs[0], k.inputs[1])
        ge = nt.nodes.new('ShaderNodeNewGeometry')
        mp_ = nt.nodes.new('ShaderNodeVectorMath')
        mp_.operation = 'SCALE'
        mp_.inputs[3].default_value = 1 / RULE['skinGrain']['tile']
        L.new(ge.outputs['Position'], mp_.inputs[0])
        gi = nt.nodes.new('ShaderNodeTexImage')
        gi.image = gim
        gi.projection = 'BOX'
        gi.projection_blend = 0.35
        L.new(mp_.outputs[0], gi.inputs[0])
        sp = nt.nodes.new('ShaderNodeSeparateColor')
        L.new(gi.outputs[0], sp.inputs[0])
        bp = nt.nodes.new('ShaderNodeBump')
        bp.inputs['Distance'].default_value = RULE['skinGrain']['height'][1] - RULE['skinGrain']['height'][0]
        L.new(sp.outputs[2], bp.inputs['Height'])
        L.new(k.outputs[0], bp.inputs['Normal'])
        L.new(bp.outputs[0], b.inputs['Normal'])
        if kind == 'cup':
            f = att('foot')
            L.new(f, bp.inputs['Strength'])
            L.new(sock(nt, 'SUBTRACT', 1.0, f), k.inputs[0])
        else:
            bp.inputs['Strength'].default_value = 1.0
    if clay:
        b.inputs['Base Color'].default_value = (0.55, 0.55, 0.55, 1)
        b.inputs['Roughness'].default_value = 0.7
        return m
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color' if kind != 'skin' else me.color_attributes[0].name
    sp = nt.nodes.new('ShaderNodeSeparateColor')
    L.new(vc.outputs[0], sp.inputs[0])
    r_, g_, b_ = sp.outputs[:3]
    b.inputs['Roughness'].default_value = 0.38
    b.inputs['IOR'].default_value = 1.37
    b.inputs['Coat Weight'].default_value = 0.22
    b.inputs['Coat Roughness'].default_value = 0.2
    # tip colour is a function of distance to the branch tip, the same field on skin and cups
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.interpolation_type = 'SMOOTHSTEP'
    L.new(att('tipd'), mr.inputs[0])
    mr.inputs[1].default_value = 0.0
    mr.inputs[2].default_value = 7.5
    mr.inputs[3].default_value = 1
    mr.inputs[4].default_value = 0
    tipm = mr.outputs[0]
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    L.new(tipm, ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].color = (*BODY, 1)
    e[0].position = 0.08
    e[1].color = (*TIP, 1)
    e[1].position = 0.9
    k = e.new(0.45)
    k.color = (0.36, 0.33, 0.37, 1)
    base = ramp.outputs[0]
    if kind == 'polyp':
        c = mix(nt, sock(nt, 'MULTIPLY', g_, 0.55), base, (0.80, 0.80, 0.78))
        b.inputs['Transmission Weight'].default_value = 0.45
        b.inputs['Alpha'].default_value = 0.8
    else:
        c = mix(nt, sock(nt, 'MULTIPLY', b_, 0.30), base, mix(nt, tipm, DEEP, (0.26, 0.17, 0.50)))
    if kind == 'cup':
        c = mix(
            nt,
            sock(
                nt,
                'MULTIPLY',
                sock(nt, 'MULTIPLY', g_, tipm),
                sock(nt, 'ADD', 0.12, sock(nt, 'MULTIPLY', att('seed'), 0.22)),
            ),
            c,
            PALE,
        )
    if kind != 'skin':
        hs = nt.nodes.new('ShaderNodeHueSaturation')
        L.new(c, hs.inputs['Color'])
        L.new(sock(nt, 'ADD', sock(nt, 'MULTIPLY', att('seed'), 0.22), 0.89), hs.inputs['Value'])
        c = hs.outputs[0]
    L.new(c, b.inputs['Base Color'])
    b.inputs['Subsurface Weight'].default_value = 0.8 if kind != 'polyp' else 0.5
    b.inputs['Subsurface Radius'].default_value = (1.0, 0.8, 0.7)
    b.inputs['Subsurface Scale'].default_value = 0.35
    return m


at_ = me.attributes.new('tipd', 'FLOAT', 'POINT')
dv = np.full(n, 20.0)
for i in np.where(np.linalg.norm(V - at, axis=1) < RG + 6)[0]:
    dv[i] = np.mean([min(dT[c], 20) for _, c, _ in kc.find_n(V[i], 6)])
at_.data.foreach_set('value', dv.astype('f4'))
sc.render.engine = 'CYCLES'
sc.cycles.samples = int(opt('--samples', 160))
sc.cycles.use_denoising = True
sc.render.threads_mode = 'FIXED'
sc.render.threads = 6
sc.view_layers[0].use_pass_normal = False
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'METAL'
p.get_devices()
[setattr(d, 'use', True) for d in p.devices]
sc.cycles.device = 'GPU'
sc.render.resolution_x = px
sc.render.resolution_y = px * 2 // 3
cd = bpy.data.cameras.new('c')
cd.lens = 90
cd.clip_start = 1
cd.clip_end = 2000
cam = bpy.data.objects.new('c', cd)
sc.collection.objects.link(cam)
sc.camera = cam
dist = W * 90 / 36
cam.location = at + vd * dist
cq = Vector(vd).to_track_quat('Z', 'Y')
cam.rotation_euler = cq.to_euler()
cd.dof.use_dof = True
cd.dof.focus_distance = dist - float(opt('--focus', 2))
cd.dof.aperture_fstop = float(opt('--fstop', 40)) / 1000
sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
bg = sc.world.node_tree.nodes['Background']


def area(d, size, e, c):
    l = bpy.data.lights.new('a', 'AREA')
    l.size = size
    l.energy = e
    l.color = c
    o = bpy.data.objects.new('a', l)
    o.location = at + unit(np.array(d)) * 400
    o.rotation_euler = Vector(o.location - Vector(at)).to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(o)
    return l


key = area((-0.35, 0.1, 1), 45, 1, (1, 1, 1))
fill = area((0.9, -0.6, 0.5), 200, 1, (1, 1, 1))
sheet = []
for mode in ['live', 'clay'] if not opt('--only', None) else [opt('--only', None)]:
    clay = mode == 'clay'
    mk, ms, mp = (material(x, clay) for x in ('cup', 'skin', 'polyp'))
    me.materials[0] = ms
    objs['cup'].data.materials[0] = mk
    objs['polyp'].data.materials[0] = mp
    bg.inputs[0].default_value = (0.35, 0.35, 0.35, 1) if clay else (0.02, 0.05, 0.12, 1)
    bg.inputs[1].default_value = 0.6
    key.color = (1, 1, 1) if clay else (0.72, 0.84, 1)
    fill.color = (1, 1, 1) if clay else (0.35, 0.5, 1)
    key.energy = 1.7e6 if clay else 6e6
    fill.energy = 5e5 if clay else 1.1e6
    sc.view_settings.view_transform = 'Standard' if clay else 'AgX'
    if not clay:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    else:
        sc.view_settings.look = 'None'
    sc.render.filepath = bpy.app.tempdir + 't.png'
    bpy.ops.render.render(write_still=True)
    i = bpy.data.images.load(sc.render.filepath)
    sheet.append(pixels(i))
    bpy.data.images.remove(i)
S = np.concatenate(sheet, 1)
i = bpy.data.images.new('s', S.shape[1], S.shape[0])
i.pixels.foreach_set(S.ravel())
i.filepath_raw = out
i.file_format = 'PNG'
i.save()
