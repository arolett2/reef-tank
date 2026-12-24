"""The builder behind assets/fish2/build_clownfish.py, which loads the species file first and then runs this.
Do not run it by itself: it has no species file of its own, and it writes to public/assets/fish."""

import sys, os, json, time, importlib, tempfile
import numpy as np, bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE]
sys.dont_write_bytecode = True
import fishlib as fl

name = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'clownfish'
if 'species.' + name not in sys.modules:
    sys.exit(
        'assets/fish/build.py does not run by itself. '
        'Clownfish: assets/fish2/build_clownfish.py. Tang and chromis: assets/fish2/build.py'
    )
sp = importlib.import_module('species.' + name)
t0 = time.time()
SL = sp.LENGTH / sp.TL_SL
span = [0.0, sp.TL_SL]


def out(P):
    return np.stack([(span[0] + span[1]) / 2 - P[..., 0], P[..., 1], P[..., 2]], -1) * SL


body = fl.Body(sp)
print('body', time.time() - t0)
fins = sp.fins(body)
x = np.concatenate([q[..., 0].ravel() for q in [body.Pm] + [f.mid for f in fins]])
span[:] = x.min(), x.max()
SL = sp.LENGTH / (span[1] - span[0])  # exact total length
eyes = {s: fl.Eye(body, s) for s in (1, -1)}
base, nmap, arm = np.zeros((fl.TEX, fl.TEX, 3)), np.zeros((fl.TEX, fl.TEX, 3)), np.zeros((fl.TEX, fl.TEX, 3))
base[:] = fl.rgb(sp.FILL)
nmap[:] = (0, 0, 1)
arm[:] = (1, 0.5, 0)


def put(A, n, v):
    x, y, w, h = fl.RECT[n]
    A[y : y + h, x : x + w] = v


patches = [body.patch().build(out)]
put(nmap, 'body', patches[0].bake(out))
c, r, ao = sp.paint_body(body)
put(base, 'body', c)
put(arm, 'body', np.stack([ao, r, 0 * r], -1))
for f in fins:
    c, r, ao = sp.paint_fin(f, body)
    ps = [p.build(out) for p in f.patches()]
    put(nmap, f.name, ps[0].bake(out))
    put(base, f.name, c)
    put(arm, f.name, np.stack([ao, r, f.clear], -1))
    patches += ps
    if f.name == 'pectoral':
        patches += [p.build(out) for p in f.patches(mirror=True, fid=4)]
    if f.name == 'pelvic':
        patches += [p.build(out) for p in f.patches(mirror=True)]
cornea = []
for s, e in eyes.items():
    p = e.patch().build(out)
    patches.append(p)
    cornea.append(e.cornea().build(out))
    if s == 1:
        put(nmap, 'eye', p.bake(out))
        c, r = sp.paint_eye(e)
        put(base, 'eye', c)
        put(arm, 'eye', np.stack([1 + 0 * r, r, 0 * r], -1))
print('painted', time.time() - t0)


def encode(A, fmt):
    img = bpy.data.images.new('x', fl.TEX, fl.TEX, alpha=False)
    px = np.ones((fl.TEX, fl.TEX, 4), np.float32)
    px[..., :3] = np.clip(A, 0, 1)[::-1]
    img.pixels.foreach_set(px.ravel())
    img.file_format = fmt
    p = os.path.join(tempfile.mkdtemp(), 'i')
    img.filepath_raw = p
    img.save(filepath=p, quality=94) if fmt == 'JPEG' else img.save(filepath=p)
    d = open(p, 'rb').read()
    os.remove(p)
    return d


imgs = [
    ('base', 'image/jpeg', encode(base, 'JPEG')),
    ('normal', 'image/png', encode(nmap * 0.5 + 0.5, 'PNG')),
    ('arm', 'image/jpeg', encode(arm, 'JPEG')),
]
dst = os.path.join(ROOT, 'public/assets/fish')
os.makedirs(dst, exist_ok=True)
mat = dict(
    name=name,
    doubleSided=True,
    pbrMetallicRoughness=dict(
        baseColorTexture=dict(index=0),
        metallicRoughnessTexture=dict(index=2),
        metallicFactor=0,
        roughnessFactor=1,
    ),
    normalTexture=dict(index=1),
    occlusionTexture=dict(index=2),
)
tris, verts = fl.write_glb(f'{dst}/{name}.glb', name, patches, imgs, mat)
ct, _ = fl.write_glb(
    f'{dst}/{name}-cornea.glb',
    name + '-cornea',
    cornea,
    [],
    dict(
        name='cornea',
        alphaMode='BLEND',
        pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, 0.06], roughnessFactor=0.05, metallicFactor=0),
    ),
)
A = np.concatenate([p.V.reshape(-1, 3) for p in patches])


def audit(ps, label):
    V = np.concatenate([p.V.reshape(-1, 3) for p in ps])
    N = np.concatenate([p.N.reshape(-1, 3) for p in ps])
    C = np.concatenate([p.C.reshape(-1, 4) for p in ps])
    k, F = 0, []
    for p in ps:
        F.append(p.F + k)
        k += p.V.shape[0] * p.V.shape[1]
    F = np.concatenate(F)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    inv = int((np.sum(fn * N[F].sum(1), 1) < 0).sum())
    _, w = np.unique(np.round(V * 1e7).astype(np.int64), axis=0, return_inverse=True)
    w = w.ravel()
    G = w[F]
    e = np.sort(np.concatenate([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]]), 1)
    e = e[e[:, 0] != e[:, 1]]
    u, c = np.unique(e, axis=0, return_counts=True)
    o = u[c == 1]
    first = np.unique(w, return_index=True)[1]
    free = int((C[first[o]][..., 1].max(1) > 0.001).sum()) if len(o) else 0
    if inv:
        print(
            '   inverted at (s, v, w):',
            np.round(
                (V[F[np.sum(fn * N[F].sum(1), 1) < 0]].mean(1) * [-1, 1, 1] + [sp.LENGTH / 2, 0, 0]) / SL, 4
            ).tolist()[:8],
        )
    print(f'  {label}: tris {len(F)}, inverted {inv}, open edges {len(o)}, of them off the root {free}')


audit(patches[:1], 'body')
i = 1
for f in fins:
    audit(patches[i : i + 2], f.name)
    i += 4 if f.name in ('pectoral', 'pelvic') else 2
pec = next(f for f in fins if f.name == 'pectoral')
ro = np.array([r['root'] for r in pec.rays])
M = np.array([1, 1, -1.0])
g = lambda v: [round(float(x), 6) for x in v]


def piv(m):
    a, b = out(ro[0] * m), out(ro[-1] * m)
    return g((a + b) / 2), g(fl.unit(a - b))


pR, aR = piv(np.ones(3))
pL, aL = piv(M)
E = {s: g(out(e.E)) for s, e in eyes.items()}
lips = out(body.Pm[:, np.argmin(np.abs(body.t[0] - 0.035))])  # the ring where skin turns into the mouth
corner = lips[np.argmin(lips[:, 2])]
front = lips[np.abs(lips[:, 2]) < 0.1 * np.abs(corner[2])]
json.dump(
    dict(
        length=round(float(np.ptp(A[:, 0])), 6),
        height=round(float(np.ptp(A[:, 1])), 6),
        pivots=dict(pectoralL=pL, pectoralR=pR, axisL=aL, axisR=aR),
        eye=E[-1],
        eyeR=E[1],
        mouth=dict(middle=g((front.min(0) + front.max(0)) / 2), corner=g(corner)),
        eyeRadius=round(sp.EYE['dia'] / 2 * SL, 6),
        standardLength=round(SL, 6),
        triangles=tris,
        maleScale=sp.MALE_SCALE,
    ),
    open(f'{dst}/{name}.json', 'w'),
    indent=1,
)
print(
    'tris',
    tris,
    'verts',
    verts,
    'cornea',
    ct,
    'bounds',
    A.min(0),
    A.max(0),
    'MB',
    os.path.getsize(f'{dst}/{name}.glb') / 1e6,
    'time',
    time.time() - t0,
)
