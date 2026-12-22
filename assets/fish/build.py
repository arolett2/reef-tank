"""blender -b --factory-startup --python-exit-code 1 -P assets/fish/build.py -- clownfish"""
import sys, os, json, time, importlib, tempfile
import numpy as np, bpy
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE]
sys.dont_write_bytecode = True
import fishlib as fl
name = sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'clownfish'
sp = importlib.import_module('species.'+name); t0 = time.time()
SL = sp.LENGTH/sp.TL_SL
def out(P): return np.stack([sp.TL_SL/2 - P[..., 0], P[..., 1], P[..., 2]], -1)*SL

body = fl.Body(sp); print('body', time.time()-t0)
fins = sp.fins(body)
eyes = {s: fl.Eye(body, s) for s in (1, -1)}
base, nmap, arm = np.zeros((fl.TEX, fl.TEX, 3)), np.zeros((fl.TEX, fl.TEX, 3)), np.zeros((fl.TEX, fl.TEX, 3))
base[:] = fl.rgb(sp.FILL); nmap[:] = (0, 0, 1); arm[:] = (1, .5, 0)
def put(A, n, v): x, y, w, h = fl.RECT[n]; A[y:y+h, x:x+w] = v

patches = [body.patch().build(out)]; put(nmap, 'body', patches[0].bake(out))
c, r, ao = sp.paint_body(body); put(base, 'body', c); put(arm, 'body', np.stack([ao, r, 0*r], -1))
for f in fins:
    ps = [p.build(out) for p in f.patches()]
    put(nmap, f.name, ps[0].bake(out)); c, r, ao = sp.paint_fin(f, body); put(base, f.name, c); put(arm, f.name, np.stack([ao, r, 0*r], -1)); patches += ps
    if f.name == 'pectoral': patches += [p.build(out) for p in f.patches(mirror=True, fid=4)]
    if f.name == 'pelvic': patches += [p.build(out) for p in f.patches(mirror=True)]
cornea = []
for s, e in eyes.items():
    p = e.patch().build(out); patches.append(p); cornea.append(e.cornea().build(out))
    if s == 1: put(nmap, 'eye', p.bake(out)); c, r = sp.paint_eye(e); put(base, 'eye', c); put(arm, 'eye', np.stack([1+0*r, r, 0*r], -1))
print('painted', time.time()-t0)

def encode(A, fmt):
    img = bpy.data.images.new('x', fl.TEX, fl.TEX, alpha=False); px = np.ones((fl.TEX, fl.TEX, 4), np.float32)
    px[..., :3] = np.clip(A, 0, 1)[::-1]; img.pixels.foreach_set(px.ravel()); img.file_format = fmt
    p = os.path.join(tempfile.mkdtemp(), 'i'); img.filepath_raw = p; img.save(filepath=p, quality=94) if fmt == 'JPEG' else img.save(filepath=p)
    d = open(p, 'rb').read(); os.remove(p); return d
imgs = [('base', 'image/jpeg', encode(base, 'JPEG')), ('normal', 'image/png', encode(nmap*.5+.5, 'PNG')), ('arm', 'image/jpeg', encode(arm, 'JPEG'))]
dst = os.path.join(ROOT, 'public/assets/fish'); os.makedirs(dst, exist_ok=True)
mat = dict(name=name, doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=2), metallicFactor=0, roughnessFactor=1),
           normalTexture=dict(index=1), occlusionTexture=dict(index=2))
tris, verts = fl.write_glb(f'{dst}/{name}.glb', name, patches, imgs, mat)
ct, _ = fl.write_glb(f'{dst}/{name}-cornea.glb', name+'-cornea', cornea, [], dict(name='cornea', alphaMode='BLEND', pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, .06], roughnessFactor=.05, metallicFactor=0)))
A = np.concatenate([p.V.reshape(-1, 3) for p in patches])
pec = next(f for f in fins if f.name == 'pectoral'); ro = np.array([r['root'] for r in pec.rays]); M = np.array([1, 1, -1.])
g = lambda v: [round(float(x), 6) for x in v]
def piv(m): a, b = out(ro[0]*m), out(ro[-1]*m); return g((a+b)/2), g(fl.unit(a-b))
pR, aR = piv(np.ones(3)); pL, aL = piv(M); E = {s: g(out(e.E)) for s, e in eyes.items()}
json.dump(dict(length=round(float(np.ptp(A[:, 0])), 6), height=round(float(np.ptp(A[:, 1])), 6), pivots=dict(pectoralL=pL, pectoralR=pR, axisL=aL, axisR=aR),
     eye=E[-1], eyeR=E[1], eyeRadius=round(sp.EYE['dia']/2*SL, 6), standardLength=round(SL, 6), triangles=tris, maleScale=sp.MALE_SCALE), open(f'{dst}/{name}.json', 'w'), indent=1)
print('tris', tris, 'verts', verts, 'cornea', ct, 'bounds', A.min(0), A.max(0), 'MB', os.path.getsize(f'{dst}/{name}.glb')/1e6, 'time', time.time()-t0)
