"""Stage 2. Builds one rock as a signed distance volume out of scan bricks, then its close, mid and bake-source meshes (cache/rock-N.npz).
  Blender -b --factory-startup --python-exit-code 1 -P assets/rock/shape.py -- <1..5> [preview.png]"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *
CACHE = pathlib.Path(__file__).parent/'cache'; ID = int(sys.argv[sys.argv.index('--')+1]); rng = np.random.default_rng(100+ID)
# Armature only: capsules (a, b, ra, rb, flatten z) in mm, z up, front -y. It fixes arches and ledges; what you see is the scan bricks laid over it.
# holes: polylines with radii. ledge: Montipora plates (position, outward yaw deg, tilt, scale).
ROCKS = {
 1: dict(dim=(380, 240, 220), h=.62, s=(1.05, 1.9), n=170,
    core=[((-128, 15, 25), (-118, 5, 120), 46, 34, 1), ((118, -5, 20), (128, 20, 105), 50, 36, 1), ((-118, 10, 142), (20, 5, 168), 30, 26, .8), ((20, 5, 168), (120, 15, 125), 26, 34, .8), ((-20, 72, 20), (40, 66, 95), 38, 26, 1), ((-100, -48, 118), (-60, -55, 112), 30, 24, .45), ((95, -62, 78), (130, -50, 82), 32, 28, .45), ((10, 50, 130), (-20, 40, 150), 26, 24, 1)],
    holes=[([(-30, -60, 150), (-36, 20, 142), (-20, 90, 158)], [13, 11, 15]), ([(120, -90, 52), (112, -20, 60), (150, 60, 48)], [13, 12, 15]), ([(-190, 0, 70), (-128, 10, 62), (-110, 80, 78)], [14, 13, 14])],
    ledge=[((-92, -62, 122), 250, 12, 1.0), ((118, -72, 84), 285, 8, .95), ((60, -34, 178), 270, 14, .8)]),
 2: dict(dim=(300, 200, 180), h=.5, s=(.95, 1.7), n=140,
    core=[((-85, 20, 15), (-88, 15, 95), 42, 36, 1), ((-88, 10, 118), (60, -10, 134), 32, 24, .6), ((60, -10, 134), (112, -20, 120), 24, 18, .7), ((-30, 45, 10), (70, 40, 20), 32, 34, .8), ((72, 42, 20), (84, 28, 110), 27, 20, 1)],
    holes=[([(-150, -10, 70), (-88, 10, 62), (-60, 90, 74)], [12, 11, 14]), ([(10, -30, 170), (6, -5, 130), (16, 10, 80)], [9, 11, 14])],
    ledge=[((20, -58, 138), 265, 6, 1.0), ((108, -34, 128), 320, 10, .75), ((-112, -32, 84), 230, 12, .8)]),
 3: dict(dim=(240, 180, 260), h=.5, s=(.95, 1.8), n=140,
    core=[((-20, 10, 18), (-52, 12, 110), 48, 28, 1), ((-52, 12, 110), (-14, 6, 200), 28, 34, 1), ((40, 0, 18), (62, 5, 100), 44, 26, 1), ((62, 5, 100), (16, 0, 204), 25, 32, 1), ((0, 0, 205), (2, 4, 222), 30, 22, 1), ((60, -38, 128), (78, -44, 130), 28, 24, .45), ((-60, -36, 66), (-72, -44, 66), 30, 24, .5)],
    holes=[([(-10, -80, 40), (4, 0, 36), (-6, 80, 50)], [13, 12, 15]), ([(-60, -70, 172), (-30, 0, 170), (-50, 70, 180)], [9, 8, 11])],
    ledge=[((72, -48, 136), 290, 8, .85), ((-66, -52, 72), 245, 10, .85), ((0, -34, 214), 270, 16, .65)]),
 4: dict(dim=(160, 130, 110), h=.36, s=(.7, 1.25), n=95,
    core=[((-36, 8, 20), (-34, 0, 60), 30, 26, 1), ((-30, 0, 72), (36, 4, 70), 22, 21, .9), ((40, 6, 20), (44, 4, 56), 28, 24, 1), ((-4, 32, 20), (8, 30, 40), 24, 20, 1)],
    holes=[([(-90, -6, 44), (-36, 2, 38), (-20, 60, 46)], [8, 7, 9])], ledge=[((8, -34, 78), 265, 8, .6), ((52, -28, 44), 310, 10, .5)]),
 5: dict(dim=(120, 100, 70), h=.3, s=(.6, 1.05), n=75,
    core=[((-28, 0, 16), (6, 8, 34), 22, 20, .9), ((6, 8, 30), (36, -8, 18), 22, 18, .9), ((8, 24, 14), (-6, 18, 20), 18, 16, 1)],
    holes=[([(-20, -50, 24), (-10, 0, 22), (-20, 50, 26)], [7, 6, 8])], ledge=[((14, -24, 38), 280, 10, .45)])}
R = ROCKS[ID]; h = R['h']; dim = np.array(R['dim'], float); pad = 30
lo = np.floor((np.array([-dim[0]/2, -dim[1]/2, 0])-pad)/h).astype(int); shp = np.ceil((dim+2*pad)/h).astype(int); log('rock', ID, 'grid', shp, f'{shp.prod()/1e6:.0f}M')
def capsule(p, a, b, ra, rb, fl):
    a, b = np.array(a, np.float32), np.array(b, np.float32); s = np.array([1, 1, 1/fl], np.float32); p, a, b = p*s, a*s, b*s; d = b-a; t = np.clip((p-a)@d/max(d@d, 1e-6), 0, 1); return (np.linalg.norm(p-a-t[:, None]*d, axis=1)-(ra+(rb-ra)*t))*(fl if fl < 1 else 1)
def smin(a, b, k): t = np.clip(.5+.5*(b-a)/k, 0, 1); return b+(a-b)*t-k*t*(1-t)
def box_pts(l, n): return np.stack(np.meshgrid(*[(np.arange(m)+o)*h for m, o in zip(n, l)], indexing='ij'), -1).reshape(-1, 3).astype(np.float32)
scale = float(np.clip(dim[0]/300, .45, 1))
# --- armature at 4 mm, then resampled
k = 4.; cl = np.floor(lo*h/k).astype(int)-1; cn = np.ceil(shp*h/k).astype(int)+3; X = np.stack(np.meshgrid(*[(np.arange(m)+o)*k for m, o in zip(cn, cl)], indexing='ij'), -1).reshape(-1, 3).astype(np.float32)
warp = np.stack([vnoise(X, 55, 10*ID+i)-.5 for i in range(3)], 1)*34+np.stack([vnoise(X, 24, 10*ID+5+i)-.5 for i in range(3)], 1)*14
inset = 9*np.mean(R['s']); core = None
for c in R['core']: d = capsule(X+warp, *c)+0; core = d if core is None else smin(core, d, 14)
core = Vol(core.reshape(cn).astype(np.float32), cl, k); CP, CF = polys(core, 1e3); CN = normals(CP, CF)
D = core.sample(box_pts(lo, shp)).reshape(shp); own = np.zeros(shp, np.uint8); log('armature')
# --- bricks
B = {f.stem[6:]: np.load(f) for f in sorted(CACHE.glob('brick_*.npz'))}; B = {n: dict(P=b['P'], F=b['F'][:, ::1]) for n, b in B.items()}
def add(name, T, idx, k=2.2):
    """union brick with 3x3+offset transform T into D"""
    b = B[name]; A, t = T; P = b['P']@A.T.astype(np.float32)+t.astype(np.float32); F = b['F'][:, ::-1] if np.linalg.det(A) < 0 else b['F']; v = mesh_sdf(P, F, h, 9)
    l = np.maximum(v.lo-lo, 0); u = np.minimum(v.lo-lo+v.a.shape, shp)
    if (u <= l).any(): return
    s = tuple(slice(a, c) for a, c in zip(l, u)); sv = tuple(slice(a-o, c-o) for a, c, o in zip(l, u, v.lo-lo)); d = v.a[sv]; e = D[s]; own[s] = np.where(d < e, idx, own[s]); D[s] = smin(d, e, k)
def frame(n, spin, mir=False):
    n = n/np.linalg.norm(n); a = np.cross((0, 0, 1) if abs(n[2]) < .9 else (0, 1, 0), n); a /= np.linalg.norm(a); b = np.cross(n, a); c, s = math.cos(spin), math.sin(spin); M = np.stack([a*c+b*s, -a*s+b*c, n], 1); M[:, 0] *= -1 if mir else 1; return M
names = ['gon_under']*11+['gon_back']*4+['gon_right']*3+['gon_left']*3+['hya_a']*2+['hya_b']*2+['hya_c']*1+['mus_side']*1
depth = -np.min([core.sample(CP-CN*t) for t in range(6, 70, 6)], 0)   # local half thickness of the armature
inst = []; pick = [int(rng.integers(len(CP)))]; dist = np.linalg.norm(CP-CP[pick[0]], axis=1)
while len(pick) < R['n']: j = int(np.argmax(dist*rng.uniform(.75, 1, len(CP)))); pick.append(j); dist = np.minimum(dist, np.linalg.norm(CP-CP[j], axis=1))
for j in pick:
    nm = names[rng.integers(len(names))]; s = float(np.clip((depth[j]+9*scale)/40, .42, R['s'][1]))*rng.uniform(.72, 1.2)*(.55 if nm.startswith(('mus', 'hya')) else 1); n = CN[j]+rng.normal(0, .16, 3); M = frame(n, rng.uniform(0, 6.28), rng.random() < .5)@np.diag(s*rng.uniform(.88, 1.14, 3)*(1, 1, .8)); inst.append((nm, M, CP[j]+CN[j]*(rng.uniform(.1, .5)*inset*min(1, s))))
for (p, yaw, tilt, s) in R['ledge']:   # plates lie nearly flat, bumpy or smooth side up, sunk into the body at the back
    y = math.radians(yaw); out = np.array([math.cos(y), math.sin(y), 0]); n = np.array([0, 0, 1])*math.cos(math.radians(tilt))-out*math.sin(math.radians(tilt))*rng.choice([-1, 1]); inst.append((('mon_bumpy', 'mon_smooth')[int(rng.integers(2))], frame(n, rng.uniform(0, 6.28))@np.diag([s*.8, s*.8, s*.62]), np.array(p, float)))
    for q in range(3): v = out*rng.uniform(-14, 26)*s+np.cross(out, (0, 0, 1))*rng.uniform(-45, 45)*s; inst.append(('gon_under', frame(np.array([0, 0, rng.choice([-1, 1])])+rng.normal(0, .25, 3)+out*.4, rng.uniform(0, 6.28))@np.diag(np.full(3, s*rng.uniform(.6, .95))), np.array(p, float)+v))
for i, (nm, M, t) in enumerate(inst): add(nm, (M, t), i+1)
log('bricks', len(inst))
# --- carving
def tube(pts, rad, warp_a=.35, seed=0, k=1.5, carve=True, idx=250):
    """smooth curve through pts, wandering radius; subtract (or add) it"""
    pts = np.array(pts, float); rad = np.array(rad, float); m = pad+4
    l = np.maximum(np.floor((pts.min(0)-rad.max()*1.8)/h).astype(int)-lo, 0); u = np.minimum(np.ceil((pts.max(0)+rad.max()*1.8)/h).astype(int)-lo, shp)
    if (u-l < 2).any(): return
    s = tuple(slice(a, b) for a, b in zip(l, u)); X = box_pts(l+lo, u-l); near = np.abs(D[s]).ravel() < 1e9; d = np.full(len(X), 1e3, np.float32)
    if warp_a: X = X+(np.stack([vnoise(X, rad.max()*1.6, seed+i)-.5 for i in range(3)], 1)*rad.max()*2*warp_a).astype(np.float32)
    for a, b, ra, rb in zip(pts[:-1], pts[1:], rad[:-1], rad[1:]): d = np.minimum(d, capsule(X, a, b, ra, rb, 1))
    d = d.reshape(u-l); e = D[s]
    if carve: own[s] = np.where(-d > e, idx, own[s]); D[s] = -smin(-e, d, k)
    else: own[s] = np.where(d < e, idx, own[s]); D[s] = smin(e, d, k)
def curve(p, r, n=8):
    p = np.array(p, float); t = np.linspace(0, len(p)-1, n); i = np.arange(len(p)); a = np.stack([np.interp(t, i, p[:, k]) for k in range(3)], 1); return a, np.interp(t, i, r)
for q, (p, r) in enumerate(R['holes']): tube(*curve(p, r), warp_a=.55, seed=700+q, k=4)
def surface(step=3):
    v = Vol(down(np.clip(D, -4, 4), step), lo/step, h*step); v = Vol(v.a, np.round(lo/step), h*step); P, F = polys(v, 4); return P, normals(P, F)
SP, SN = surface(); area = len(SP)*(3*h)**2; log('area m2', round(area/1e6, 3))
def burrow(j, r, L):
    p = SP[j]+SN[j]*r; d = -SN[j]+rng.normal(0, .35, 3); pts = [p]; rs = [r*1.25]
    for q in range(4): d = d/np.linalg.norm(d)+rng.normal(0, .3, 3); pts.append(pts[-1]+d*L/4); rs.append(r*rng.uniform(.75, 1.15))
    tube(pts, rs, .35, int(rng.integers(1e6)), k=min(1.6, r*.5))
for _ in range(int(area/2600)): r = rng.uniform(3.2, 9)*scale; burrow(int(rng.integers(len(SP))), r, r*rng.uniform(2.5, 6))      # caves and burrows
for _ in range(int(area/6500)):                                                                                            # clusters of bored holes
    j = int(rng.integers(len(SP))); near = np.flatnonzero(np.linalg.norm(SP-SP[j], axis=1) < 17*scale**.5)
    for q in rng.choice(near, min(len(near), int(rng.integers(5, 16))), replace=False): r = rng.uniform(.8, 2.3)*scale**.3; burrow(int(q), r, r*rng.uniform(3, 5))
log('carved')
# --- fine relief from the Goniastrea underside, laid on the bare armature and tunnel walls (scan detail, not noise)
b = np.load(CACHE/'brick_gon_under.npz'); P = b['P']; n = 512; ext = 46.; g = np.full((n, n), -30, np.float32); ij = np.clip(((P[:, :2]+[8, 0])/ext+.5)*n, 0, n-1).astype(int); np.maximum.at(g, (ij[:, 1], ij[:, 0]), P[:, 2])
for _ in range(6): q = g < -9; m = blur((~q)[None].astype(np.float32), 1, 1)[0]; w = blur(np.where(q, 0, g)[None], 1, 1)[0]; g[q] = np.where(m[q] > 1e-3, w[q]/np.maximum(m[q], 1e-3), -30)
g = np.maximum(g, -9); w = np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1])/90.); W = np.minimum(w[:, None], w[None]); g = g-g.mean(); T = sum(W2*np.roll(g, s, (0, 1)) for W2, s in ((W, (0, 0)), (1-W, (n//2, n//2)))); T -= blur(T[None], 80, 2)[0]; T = np.clip(T, -6, 5); T3 = np.repeat(T[..., None], 1, 2)
zone = blur((own == 0).astype(np.float32)+(own >= 250), 3, 1); sel = np.flatnonzero((np.abs(D) < 7).ravel() & (zone.ravel() > .02)); I = np.stack(np.unravel_index(sel, shp), 1); X = ((I+lo)*h).astype(np.float32)
sm = Vol(blur(down(np.clip(D, -6, 6), 2), 4, 2), np.round(lo/2), h*2); eps = 2*h; N = np.stack([sm.sample(X+np.eye(3, dtype=np.float32)[i]*eps)-sm.sample(X-np.eye(3, dtype=np.float32)[i]*eps) for i in range(3)], 1); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6); w = np.abs(N)**4; w /= w.sum(1, keepdims=True)
rel = sum(w[:, i]*sample_uv(T, X[:, [(i+1) % 3, (i+2) % 3]]/(ext*1.25)+.31*i) for i in range(3)); D.ravel()[sel] -= rel*.95*zone.ravel()[sel]*scale**.5; log('relief on', len(sel))
sel = np.flatnonzero((np.abs(D) < 2.4).ravel()); I = np.stack(np.unravel_index(sel, shp), 1); X = ((I+lo)*h).astype(np.float32)   # the same relief again, small, everywhere: old reef is porous at every scale
N = np.stack([sm.sample(X+np.eye(3, dtype=np.float32)[i]*eps)-sm.sample(X-np.eye(3, dtype=np.float32)[i]*eps) for i in range(3)], 1); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6); w = np.abs(N)**4; w /= w.sum(1, keepdims=True); amt = .35+.9*sstep(.35, .65, fbm(X, 22*scale, 2, 77))
rel = sum(w[:, i]*sample_uv(T, X[:, [(i+1) % 3, (i+2) % 3]]/(ext*.36)+.17*i) for i in range(3)); D.ravel()[sel] -= np.clip(rel, -3.5, 2)*.24*amt; log('fine relief on', len(sel))
# --- snap off paper-thin fins and spikes: anything mostly surrounded by water within ~2.4 mm goes
occ = blur(np.clip(.5-D/(2*h), 0, 1), max(2, round(2.4*scale**.5/h)), 2); D = np.maximum(D, np.clip((.30-occ)*9, -4, 1.5)); del occ; log('fins removed')
# --- worm tubes: calcareous tubes that crawl over the surface and lift at the mouth
SP, SN = surface(); fine = Vol(D, lo, h)
def grad(p, e=1.2): q = np.repeat(p[None], 6, 0); q[[0, 1, 2], [0, 1, 2]] += e; q[[3, 4, 5], [0, 1, 2]] -= e; v = fine.sample(q.astype(np.float32)); g = v[:3]-v[3:]; return g/max(np.linalg.norm(g), 1e-6)
for _ in range(int(area/7000)):
    j = int(rng.integers(len(SP))); r = rng.uniform(.8, 1.7)*max(scale, .6); p = SP[j].astype(float); n = SN[j]; d = np.cross(n, rng.normal(0, 1, 3)); turn = rng.normal(0, .12); pts = []
    for q in range(int(rng.integers(14, 42))):
        g = grad(p); v = float(fine.sample(p[None].astype(np.float32))[0]); p = p-g*np.clip(v-r*.35, -1.5, 1.5); turn = .85*turn+rng.normal(0, .12); d = d-g*(d@g); d /= max(np.linalg.norm(d), 1e-6); d = d*math.cos(turn)+np.cross(g, d)*math.sin(turn); pts.append(p.copy()); p = p+d*1.3
    for q in range(4): p = p+(d+g*.5*q)*.9; pts.append(p.copy())
    pts = np.array(pts); rs = r*np.linspace(.6, 1, len(pts))*(1+.08*np.sin(np.arange(len(pts))*2.1)); tube(pts, rs, 0, k=.7, carve=False, idx=251); tube(pts[-4:]+(pts[-1]-pts[-2])*.6, np.full(4, r*.62), 0, k=.2, idx=252)
log('worm tubes')
# --- meshes
D = np.clip(D, -3*h, 3*h); D[[0, -1]] = 3*h; D[:, [0, -1]] = 3*h; D[..., [0, -1]] = 3*h; D = blur(D, 1, 1)*.2+D*.8
P, F = largest(*polys(Vol(D, lo, h), 3*h)); P0, P1 = P.min(0), P.max(0); log('bake source tris', len(F), 'size', (P1-P0).round(1))
fit = dim/(P1-P0); fit = np.clip(fit, .7, 1.3); off = np.array([-(P0[0]+P1[0])/2, -(P0[1]+P1[1])/2, -P0[2]]); log('fit', fit.round(3))
step = 2; q = polys(Vol(down(D, step), np.round(lo/step), h*step), 3*h); CP, CF = largest(*q); CP = CP+(np.mod(lo, step) == 1)*0+h*.5*(step-1); log('coarse tris', len(CF))
wipe(); o = to_mesh('low', CP, CF); target = {1: 70000, 2: 70000, 3: 70000, 4: 68000, 5: 60000}[ID]; res = {}
for tag, t in (('close', target), ('mid', 13500)):
    o.modifiers.clear(); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = t/(len(CF)); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = bpy.data.meshes.new_from_object(e); x = bpy.data.objects.new(tag, me); res[tag] = from_mesh(x); log(tag, len(res[tag][1]))
nr = len(inst); np.savez(CACHE/f'rock-{ID}.npz', P=P, F=F.astype(np.int32), own=own.ravel()[np.ravel_multi_index(np.clip(np.round(P/h).astype(int)-lo, 0, shp-1).T, shp)], cP=res['close'][0], cF=res['close'][1], mP=res['mid'][0], mF=res['mid'][1], occ=(np.clip(.5-down(D, 2)/(6*h), 0, 1)*255).astype(np.uint8), occ_lo=np.round(lo/2), h=h, fit=fit, off=off,
    names=np.array([i[0] for i in inst]), M=np.array([i[1] for i in inst]), t=np.array([i[2] for i in inst]), scale=scale); log('saved')
if len(sys.argv) > sys.argv.index('--')+2:
    out = sys.argv[-1]; wipe(); cycles(32, 700); world(.3); tmp = []; c = mat_clay(); r = float(np.linalg.norm(dim))/2
    a = to_mesh('hi', (P+off)*fit, F); a.data.materials.append(c); b = to_mesh('lo', (res['close'][0]+off)*fit, res['close'][1]); b.data.materials.append(c); b.hide_render = True
    for q, (d, z, ob) in enumerate([((.25, -1, .3), 3.9, a), ((-1, -.5, .35), 3.9, a), ((.4, 1, .4), 3.9, a), ((.1, -.5, 1), 3.9, a), ((.35, -1, .4), 1.5, a), ((.25, -1, .3), 3.9, b)]):
        a.hide_render = ob is not a; b.hide_render = ob is not b; t = str(CACHE/f'prev_{ID}_{q}.png'); shot(t, (0, 0, dim[2]/2), d, r*z); tmp.append(t)
    montage(tmp, 3, out); log('done')
