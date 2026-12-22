"""Bakes every cup of a colony to public/assets/<name>/cups.bin, with the placement and foot rules proved in branch.py (its code is run as is, up to the point where it starts making meshes).
  Blender -b --factory-startup --python-exit-code 1 -P assets/corallite/colony.py -- [hyacinthus] [--tint]     --tint: only refresh the skin values in an existing cups.bin
cups.bin, little-endian float32, 20 per cup, glTF axes, metres where a length:
  0-2 skin point  3 size  |  4-6 y axis (out)  7 piece 0-5 (radial a-d, axial a-b)  |  8-10 z axis (to the tip)  11 mm below the tip  |  12-17 foot quadric a..f (piece mm)  18 skin tip value (COLOR_0.g x 255, whole part) + random  19 skin occlusion (COLOR_0.a x 255, whole part) + width/2
polyps: rows of position, radius, normal, seed, one per cup that shows its polyp, seated on the cup floor."""
import sys, json, pathlib, time
H = pathlib.Path(__file__).resolve().parent; name = sys.argv[sys.argv.index('--')+1] if '--' in sys.argv and len(sys.argv) > sys.argv.index('--')+1 else 'hyacinthus'
def tint(R, gp, gc, kd):
    # every cup carries the tip colour and shade of the very skin it stands on, so the two can never disagree
    for r in R:
        m = np.mean([gc[i] for _, i, _ in kd.find_n(r[:3]*1e3, 4)], 0); r[18] = np.floor(m[1]*255)+min(r[18] % 1, .996); r[19] = np.floor(m[3]*255)+((r[19]*2 % 2) if r[19] > 2 else r[19])/2
    return R
if '--tint' in sys.argv:
    import numpy as np, struct; from mathutils import kdtree
    A = H.parents[1]/f'public/assets/{name}'; b = (A/f'{name}.glb').read_bytes(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20+n]); B = b[28+n:]; g = J['meshes'][0]['primitives'][0]['attributes']
    def acc(i): x = J['accessors'][i]; v = J['bufferViews'][x['bufferView']]; dt = {5126: '<f4', 5123: '<u2', 5121: 'u1'}[x['componentType']]; q = np.frombuffer(B, dt, x['count']*dict(VEC3=3, VEC4=4)[x['type']], v.get('byteOffset', 0)).reshape(x['count'], -1).astype('f8'); return q if dt == '<f4' else q/np.iinfo(dt).max
    gp, gc = acc(g['POSITION'])*1e3, acc(g['COLOR_0']); kd = kdtree.KDTree(len(gp)); [kd.insert(q, i) for i, q in enumerate(gp)]; kd.balance()
    m = json.loads((A/'cups.json').read_text())['layout']['cups']['shape']; raw = (A/'cups.bin').read_bytes(); R = np.frombuffer(raw, '<f4', m[0]*m[1]).reshape(m).copy(); T = tint(R.astype('f8'), gp, gc, kd).astype('<f4'); (A/'cups.bin').write_bytes(T.tobytes()+raw[m[0]*m[1]*4:]); print('TINT', len(T), 'tip', np.percentile(T[:, 18]//1, [5, 50, 95]), 'shade', np.percentile(T[:, 19]//1, [5, 50, 95]), 'width', T[:, 19].min() % 1); sys.exit(0)
src = (H/'branch.py').read_text(); src = src[:src.index('# ---- instances baked with exactly')]
def swap(a, b):
    global src
    assert src.count(a) == 1, (src.count(a), a); src = src.replace(a, b)
swap("public/assets/hyacinthus/hyacinthus.glb')); col", f"public/assets/{name}/{name}.glb')); col")
# whole colony instead of one patch: sample counts grow with the area so the density stays what the rules were tuned at
swap("at = toB(view[:3])*1e3", "at = (V.min(0)+V.max(0))/2"); swap("RG = float(opt('--reach', 40))", "RG = 400.")
swap("fn = face_normals(Vn, Fn); ar = np.linalg.norm(fn, axis=1)/2; k = rg.choice(len(Fn), 30000,", "fn = face_normals(Vn, Fn); ar = np.linalg.norm(fn, axis=1)/2; NP = int(max(30000, ar.sum()*DENS)); k = rg.choice(len(Fn), NP,")
swap("nc = 9000;", "nc = int(NP*.3);"); swap("nd = int(min(130000, ar.sum()*5))", "nd = int(ar.sum()*5)")
src = src.replace("__file__", repr(str(H/'branch.py'))); sys.argv = sys.argv[:sys.argv.index('--')] if '--' in sys.argv else sys.argv
g = dict(__name__='branch', DENS=1.6); t0 = time.time(); exec(compile(src, 'branch.py', 'exec'), g)
np, RULE, ROOT, SK, names, rg = (g[k] for k in ('np', 'RULE', 'ROOT', 'SK', 'names', 'rg')); kinds = names+['axial-a', 'axial-b']; share = sum(RULE['placement']['polypShare'])
toG = lambda v: np.array([v[0], v[2], -v[1]]); rows, pol = [], []
# No cups on dead rock (COLOR_0.r = 0), and half of them along its feathered edge.
gp, _, _, gc, _ = g['piece'](ROOT/f'public/assets/{name}/{name}.glb'); gk = g['kdtree'].KDTree(len(gp)); [gk.insert(q, i) for i, q in enumerate(gp)]; gk.balance()
flesh = lambda p: np.mean([gc[i, 0] for _, i, _ in gk.find_n(toG(p), 4)]); dead = 0
for nm, p, X, y, Z, s, t, c, sd in g['inst']:
    if flesh(p) < .015+.03*sd: dead += 1; continue
    y = y/np.linalg.norm(y); sq = np.linalg.norm(X); rows.append([*toG(p)*1e-3, s, *toG(y), kinds.index(nm), *toG(Z), t, *c, sd, sq])
    if rg.random() < share or nm[0] == 'a':
        cal = RULE['pieces'][nm]['calice']; ya = np.array(cal['axis']); fl = np.array(cal['floor'])+ya*.03; w = 1-g['smoothstep'](0, .5, fl[1]-SK); M = np.stack([X, y, Z], 1); q = p+M@((fl+[0, w*c[5]-SK, 0])*s); n = M@ya; pol.append([*toG(q)*1e-3, cal['radius']*s*1e-3, *toG(n/np.linalg.norm(n)), rg.random()])
R, P = tint(np.array(rows, 'f8'), gp, gc, gk).astype('<f4'), np.array(pol, '<f4'); assert np.isfinite(R).all() and np.isfinite(P).all()
out = ROOT/f'public/assets/{name}'; (out/'cups.bin').write_bytes(R.tobytes()+P.tobytes()); (out/'cups.json').write_text(json.dumps(dict(layout=dict(cups=dict(offset=0, shape=list(R.shape)), polyps=dict(offset=R.nbytes, shape=list(P.shape))), skinY=RULE['skinY'], conform={k: RULE['conform'][k] for k in ('radialRadius', 'axialRadius')})))
print('CUPS', len(R), 'left off dead rock', dead, 'axial', int((R[:, 7] > 3.5).sum()), 'polyps', len(P), 'size', np.percentile(R[:, 3], [5, 50, 95]).round(2), 'seconds', round(time.time()-t0))
