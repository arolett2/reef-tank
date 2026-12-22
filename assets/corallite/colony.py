"""Bakes every cup of a colony to public/assets/<name>/cups.bin, with the placement and foot rules proved in branch.py (its code is run as is, up to the point where it starts making meshes).
  Blender -b --factory-startup --python-exit-code 1 -P assets/corallite/colony.py -- [hyacinthus]
cups.bin, little-endian float32, 20 per cup, glTF axes, metres where a length:
  0-2 skin point  3 size  |  4-6 y axis (out)  7 piece 0-5 (radial a-d, axial a-b)  |  8-10 z axis (to the tip)  11 mm below the tip  |  12-17 foot quadric a..f (piece mm)  18 random  19 width
polyps: rows of position, radius, normal, seed, one per cup that shows its polyp, seated on the cup floor."""
import sys, json, pathlib, time
H = pathlib.Path(__file__).resolve().parent; name = sys.argv[sys.argv.index('--')+1] if '--' in sys.argv and len(sys.argv) > sys.argv.index('--')+1 else 'hyacinthus'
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
R, P = np.array(rows, '<f4'), np.array(pol, '<f4'); assert np.isfinite(R).all() and np.isfinite(P).all()
out = ROOT/f'public/assets/{name}'; (out/'cups.bin').write_bytes(R.tobytes()+P.tobytes()); (out/'cups.json').write_text(json.dumps(dict(layout=dict(cups=dict(offset=0, shape=list(R.shape)), polyps=dict(offset=R.nbytes, shape=list(P.shape))), skinY=RULE['skinY'], conform={k: RULE['conform'][k] for k in ('radialRadius', 'axialRadius')})))
print('CUPS', len(R), 'left off dead rock', dead, 'axial', int((R[:, 7] > 3.5).sum()), 'polyps', len(P), 'size', np.percentile(R[:, 3], [5, 50, 95]).round(2), 'seconds', round(time.time()-t0))
