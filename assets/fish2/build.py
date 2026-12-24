"""blender -b --factory-startup --python-exit-code 1 -P assets/fish2/build.py -- tang|chromis [mid]"""

import sys, os, json, time, importlib, tempfile
import numpy as np, bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE]
sys.dont_write_bytecode = True
import fishlib as fl

name = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'tang'
mid = 'mid' in sys.argv[-1:]
if name == 'clownfish':
    sys.exit('The clownfish has a builder of its own: assets/fish2/build_clownfish.py')
sp = importlib.import_module('species.' + name)
t0 = time.time()
if mid:
    fl.LOD = sp.MID
if hasattr(sp, 'RECT'):
    fl.RECT.update(sp.RECT)
SL = sp.LENGTH / sp.TL_SL


def out(P):
    return np.stack([sp.TL_SL / 2 - P[..., 0], P[..., 1], P[..., 2]], -1) * SL


body = fl.Body(sp)
print('body', time.time() - t0)
fins = sp.fins(body)
eyes = {s: fl.Eye(body, s) for s in (1, -1)}
base, nmap, arm = np.zeros((fl.TEX, fl.TEX, 3)), np.zeros((fl.TEX, fl.TEX, 3)), np.zeros((fl.TEX, fl.TEX, 3))
base[:] = fl.rgb(sp.FILL)
nmap[:] = (0, 0, 1)
arm[:] = (1, 0.5, 0)


def put(A, n, v):
    x, y, w, h = fl.RECT[n]
    A[y : y + h, x : x + w] = v


patches = [body.patch().build(out)]
nb = patches[0].bake(out)
nb = fl.unit(nb + sp.tilt(body)) if hasattr(sp, 'tilt') else nb
put(nmap, 'body', nb)
fl.join_tail(patches[0], body, next(f for f in fins if f.name == 'caudal'))
if hasattr(sp, 'SAILS'):
    fl.join_sails(patches[0], body, [f for f in fins if f.name in sp.SAILS])
c, r, ao = sp.paint_body(body)
put(base, 'body', c)
put(arm, 'body', np.stack([ao, r, 0 * r], -1))
for f in fins:
    ps = [p.build(out) for p in f.patches()]
    put(nmap, f.name, ps[0].bake(out))
    c, r, ao = sp.paint_fin(f, body)
    put(base, f.name, c)
    put(arm, f.name, np.stack([ao, r, 0 * r], -1))
    patches += ps
    if f.name == 'pectoral':
        patches += [p.build(out) for p in f.patches(mirror=True, fid=4)]
    if f.name == 'pelvic':
        patches += [p.build(out) for p in f.patches(mirror=True)]
cornea = []
if hasattr(sp, 'extras'):  # small body parts with their own texture strip
    for P, us, vs, ref, c, r in sp.extras(body):
        for m in (np.ones(3), np.array([1, 1, -1.0])):
            col = np.zeros(P.shape[:2] + (4,))
            col[..., 3] = 0.05
            p = fl.Patch(
                'extra', P * m, us, vs, col, lambda V, m=m: np.broadcast_to(np.array(ref) * m, V.shape)
            ).build(out)
            patches.append(p)
            if m[2] > 0:
                put(nmap, 'extra', p.bake(out))
                put(base, 'extra', c)
                put(arm, 'extra', np.stack([1 + 0 * r, r, 0 * r], -1))
for s, e in eyes.items():
    p = e.patch().build(out)
    patches.append(p)
    cornea.append(e.cornea().build(out))
    if s == 1:
        put(nmap, 'eye', p.bake(out))
        c, r = sp.paint_eye(e)
        put(base, 'eye', c)
        put(arm, 'eye', np.stack([1 + 0 * r, r, 0 * r], -1))
rng = np.random.default_rng(5)
nmap += (
    (rng.random(nmap.shape) - rng.random(nmap.shape)) * [1, 1, 0] / 127
)  # dither: 8 bits show as contour lines on smooth skin
print('painted', time.time() - t0)


def encode(A, fmt):
    n = fl.TEX
    if mid:
        n //= 2
        A = A.reshape(n, 2, n, 2, 3).mean((1, 3))
    img = bpy.data.images.new('x', n, n, alpha=False)
    px = np.ones((n, n, 4), np.float32)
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
tris, verts = fl.write_glb(f'{dst}/{name}{"-mid" if mid else ""}.glb', name, patches, imgs, mat)
if mid:
    print('mid tris', tris, 'verts', verts)
    sys.exit()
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
pec = next(f for f in fins if f.name == 'pectoral')
ro = np.array([r['root'] for r in pec.rays])
M = np.array([1, 1, -1.0])
g = lambda v: [round(float(x), 6) for x in v]


def piv(m):
    a, b = out(ro[0] * m), out(ro[-1] * m)
    return g((a + b) / 2), g(fl.unit(a - b))


pR, aR = piv(np.ones(3))
pL, aL = piv(M)
E = {s: g(out(e.pivot)) for s, e in eyes.items()}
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
