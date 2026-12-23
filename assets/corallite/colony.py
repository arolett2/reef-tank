"""Bakes every cup of a colony to public/assets/<name>/cups.bin, with the placement and foot rules proved in branch.py (its code is run as is, up to the point where it starts making meshes).
  Blender -b --factory-startup --python-exit-code 1 -P assets/corallite/colony.py -- [hyacinthus] [--tint]     --tint: only refresh the skin values in an existing cups.bin
cups.bin, little-endian float32, 20 per cup, glTF axes, metres where a length:
  0-2 skin point  3 size  |  4-6 y axis (out)  7 piece 0-5 (radial a-d, axial a-b)  |  8-10 z axis (to the tip)  11 mm below the tip  |  12-17 foot quadric a..f (piece mm)  18 skin tip value (COLOR_0.g x 255, whole part) + random  19 skin occlusion (COLOR_0.a x 255, whole part) + width/2
polyps: rows of position, radius, normal, seed, one per cup that shows its polyp, seated on the cup floor."""

import sys, json, pathlib, time

H = pathlib.Path(__file__).resolve().parent
name = (
    sys.argv[sys.argv.index('--') + 1]
    if '--' in sys.argv and len(sys.argv) > sys.argv.index('--') + 1
    else 'hyacinthus'
)


def tint(R, gp, gc, kd):
    # every cup carries the tip colour and shade of the very skin it stands on, so the two can never disagree
    for r in R:
        m = np.mean([gc[i] for _, i, _ in kd.find_n(r[:3] * 1e3, 4)], 0)
        r[18] = np.floor(m[1] * 255) + min(r[18] % 1, 0.996)
        r[19] = np.floor(m[3] * 255) + ((r[19] * 2 % 2) if r[19] > 2 else r[19]) / 2
    return R


if '--tint' in sys.argv:
    import numpy as np, struct
    from mathutils import kdtree

    A = H.parents[1] / f'public/assets/{name}'
    b = (A / f'{name}.glb').read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    J = json.loads(b[20 : 20 + n])
    B = b[28 + n :]
    g = J['meshes'][0]['primitives'][0]['attributes']

    def acc(i):
        x = J['accessors'][i]
        v = J['bufferViews'][x['bufferView']]
        dt = {5126: '<f4', 5123: '<u2', 5121: 'u1'}[x['componentType']]
        q = (
            np.frombuffer(B, dt, x['count'] * dict(VEC3=3, VEC4=4)[x['type']], v.get('byteOffset', 0))
            .reshape(x['count'], -1)
            .astype('f8')
        )
        return q if dt == '<f4' else q / np.iinfo(dt).max

    gp, gc = acc(g['POSITION']) * 1e3, acc(g['COLOR_0'])
    kd = kdtree.KDTree(len(gp))
    [kd.insert(q, i) for i, q in enumerate(gp)]
    kd.balance()
    m = json.loads((A / 'cups.json').read_text())['layout']['cups']['shape']
    raw = (A / 'cups.bin').read_bytes()
    R = np.frombuffer(raw, '<f4', m[0] * m[1]).reshape(m).copy()
    T = tint(R.astype('f8'), gp, gc, kd).astype('<f4')
    (A / 'cups.bin').write_bytes(T.tobytes() + raw[m[0] * m[1] * 4 :])
    print(
        'TINT',
        len(T),
        'tip',
        np.percentile(T[:, 18] // 1, [5, 50, 95]),
        'shade',
        np.percentile(T[:, 19] // 1, [5, 50, 95]),
        'width',
        T[:, 19].min() % 1,
    )
    sys.exit(0)
ROOT_ = H.parents[1]
sys.path.insert(0, str(H.parent / 'common'))
sys.path.insert(1, str(H))
import tips as TIPS

TIPS.restore(ROOT_, name)
full = (H / 'branch.py').read_text()
full = full[: full.index('# ---- instances baked with exactly')]


def swap(a, b, n=1):
    global src
    assert src.count(a) == n, (src.count(a), a)
    src = src.replace(a, b)


def run(cut=None, given=None):
    """branch.py as it stands, on the whole colony instead of one patch: sample counts grow with the area so the density stays what the rules were tuned at"""
    global src
    src = full
    if cut:
        src = src[: src.index(cut)]
    swap("public/assets/hyacinthus/hyacinthus.glb')); col", f"public/assets/{name}/{name}.glb')); col")
    swap("OUT = ROOT/'public/assets/corallite'", "OUT = pathlib.Path(__file__).resolve().parent/'pieces'")
    swap("at = toB(view[:3])*1e3", "at = (V.min(0)+V.max(0))/2")
    swap("RG = float(opt('--reach', 40))", "RG = 400.")
    swap(
        "fn = face_normals(Vn, Fn); ar = np.linalg.norm(fn, axis=1)/2; k = rg.choice(len(Fn), 30000,",
        "fn = face_normals(Vn, Fn); ar = np.linalg.norm(fn, axis=1)/2; NP = int(max(30000, ar.sum()*DENS)); k = rg.choice(len(Fn), NP,",
    )
    swap("nc = 9000;", "nc = int(NP*.3);")
    if given:
        swap("nd = int(min(130000, ar.sum()*5))", "nd = int(ar.sum()*5)")
        swap("for c in np.argsort(-score):", "tips = list(GIVEN)\nfor c in []:")
        # the axial grows straight out of the shaped end: on its axis, short, foot on the end's own paraboloid; every fifth or so is a little taller
        i = src.index("    nm = 'axial-a' if")
        j = src.index("add(nm, p-y*sink", i)
        src = (
            src[:i]
            + """    nm = 'axial-a' if rg.random() < .3 else 'axial-b'; s = AXS[i]; y = d; z = unit(np.cross(y, rg.normal(size=3))); x = np.cross(y, z); p = settle(B, p, x, y, z, s, AXA[i]); c = seat_axial(B, p, x, y, z, s, AXA[i]); sink = .12; """
            + src[j:]
        )
        swap("c+[0, 0, 0, 0, 0, sink/s])", "c+np.array([0, 0, 0, 0, 0, sink/s]))")
        # side cups close in on the axial, smaller and more upright towards it
        swap("< PL['axialClear']: continue", "< (.98*AXS[i] if q@TD[i] < .1 else 1.6): continue")
        swap(
            "y = unit(y-max(0, y@z-.45)*z*.8);",
            "lift = np.exp(-t/2.2) if t < 39 else 0.; y = unit(y-max(0, y@z-.45)*z*.8+.30*lift*z);",
        )
        swap(
            "w = np.array(PL['mix']['young'])*(1-old)+np.array(PL['mix']['old'])*old;",
            "w = np.array(PL['mix']['young'])*(1-old)+np.array(PL['mix']['old'])*old; w = lerp(w, np.array([.28, .06, .06, .60]), 1-smoothstep(2., 5.5, t));",
        )
        # rough or narrow spot: stand on the true local normal and try two smaller buds
        i = src.index("    if cf is None: s *= .68")
        j = src.index("    if cf is None: continue", i)
        src = (
            src[:i]
            + """    for f_ in (.72, .52):
        if cf is not None: break
        y = unit(np.array(B.find_nearest(Vector(p))[1])+.35*unit(ns[js].sum(0))); z = unit(z-(z@y)*y); x = np.cross(y, z); s *= f_ if f_ > .6 else .74; nm = names[3 if rg.random() < .6 else 1]; cf = conform(p, x, y, z, s, .56, False)
    if cf is not None and t < 5.5 and nm != 'radial-d' and (np.hypot(cf[0], cf[1]) > .40 or np.abs(cf[2:5]).max() > .60): nm = 'radial-d'; cf = conform(p, x, y, z, s, .56, False)          # a stretched foot closes the mouth of a tall cup: a round low one instead
"""
            + src[j:]
        )
        swap("s = lerp(PL['scaleTip'], 1, young)", "s = lerp(.62, 1, 1-np.exp(-t/2.4))")
    env = dict(__name__='branch', DENS=1.6, **(given or {}))
    exec(compile(src.replace("__file__", repr(str(H / 'branch.py'))), 'branch.py', 'exec'), env)
    return env


sys.argv = sys.argv[: sys.argv.index('--')] if '--' in sys.argv else sys.argv
t0 = time.time()
# 1. find the ends on the scan, fit a branch to each, reject what is not one
full = full.replace("if score[c] < 1.62: break", "if score[c] < 1.25: break")
g = run(cut='TP, TD = np.array(')
np, unit, Vector = g['np'], g['unit'], g['Vector']
ray = lambda o, d: (lambda h: None if h is None else np.array(h))(
    g['B'].ray_cast(Vector(o), Vector(d), 14)[0]
)
ends = []
why = {}
blunt = []
gap = 2.8 if name == 'hyacinthus' else 3.6
J_ = json.loads((ROOT_ / f'public/assets/{name}/{name}.json').read_text())['layout']['polyps']
pr = (
    np.frombuffer(
        (ROOT_ / f'public/assets/{name}/{name}.bin').read_bytes(), '<f4', J_['shape'][0] * 8, J_['offset']
    )
    .reshape(-1, 8)
    .astype('f8')
)
pr = pr[
    : np.argmax(pr[:, 3] < pr[0, 3] * 0.999)
]  # coral_prep's own branch ends come first, all with the axial radius
more = [(np.array([q[0], -q[2], q[1]]) * 1e3, unit(np.array([q[4], -q[6], q[5]]))) for q in pr]
print('SEEDS', len(g['tips']), '+', len(more))
for p, d in g['tips'] + [q for q in more if q[1][2] > 0.15]:
    e, w = TIPS.branch_fit(p, d, g['P'], g['N'], g['kd'], ray)
    if e is None:
        why[w] = why.get(w, 0) + 1
        blunt += [p] * (w in ('thin', 'axis'))
        continue
    if any(np.linalg.norm(e[0] - f[0]) < gap for f in ends):
        why['close'] = why.get('close', 0) + 1
        continue
    ends.append(e)
rs = np.random.default_rng(23)
print(
    'ENDS',
    name,
    'found',
    len(g['tips']) + len(more),
    'kept',
    len(ends),
    'refused',
    why,
    'branch radius',
    np.percentile([e[3] for e in ends], [5, 50, 95]).round(2),
)
G = lambda v: np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)
T_, D_, A_ = np.array([e[0] for e in ends]), np.array([e[1] for e in ends]), np.array([e[2] for e in ends])
AXS = np.clip(0.62 + 0.26 * A_, 0.74, 0.95) * rs.uniform(0.9, 1.1, len(ends))
reach = rs.uniform(2.6, 5.6, len(ends)) * np.clip(np.array([e[3] for e in ends]) / 1.7, 0.7, 1.15)
# 2. shape the skin, 3. place every cup on it
TIPS.shape(
    ROOT_, name, G(T_), G(D_), A_, np.array([e[3] for e in ends]), reach, G(np.array(blunt).reshape(-1, 3))
)


def settle(B, p, x, y, z, s, A):
    """the end as it really came out: where the skin stops short of the apex the axial comes down to it instead of growing a long bare foot"""
    d = []
    for u in [(0, 0)] + [(0.4 * np.cos(a), 0.4 * np.sin(a)) for a in np.arange(8) * np.pi / 4]:
        h = B.ray_cast(Vector(p + (x * u[0] + z * u[1]) * s + y * 1.5), Vector(-y), 7)[3]
        if h is not None:
            d.append(h - 1.5 - (u[0] ** 2 + u[1] ** 2) * s * s / (2 * A))
    return p - y * np.clip(np.median(d), -0.6, 4.0) if d else p


def seat_axial(B, p, x, y, z, s, A):
    """foot = the shaped end's own paraboloid, turned and bent as far as the skin really asks for: it must neither float nor show an edge, so it is fitted to three rings of ray hits and then let down to the lowest side"""
    k = -s / (2 * A)
    q_, h_ = [], []
    for r in (0.55, 0.9, 1.22):
        for a in np.arange(16) * np.pi / 8:
            u = np.array([np.cos(a), np.sin(a)]) * r
            h = B.ray_cast(Vector(p + (x * u[0] + z * u[1]) * s + y * 1.5), Vector(-y), 5.5)[3]
            if h is not None:
                q_.append(u)
                h_.append((1.5 - h) / s)
    if len(h_) < 24:
        return np.array([0, 0, k, 0, k, -0.15])
    u, h = np.array(q_), np.array(h_)
    w = np.exp(-np.maximum(np.abs(h - k * (u * u).sum(1)) - 0.35, 0) * 1.5)
    X = np.stack([u[:, 0], u[:, 1], u[:, 0] ** 2, u[:, 0] * u[:, 1], u[:, 1] ** 2, 0 * w + 1], 1)
    R = np.diag([1.0, 1.0, 4, 4, 4, 0.01])
    c0 = np.array([0, 0, k, 0, k, 0])
    c = c0 + np.linalg.solve((X * w[:, None]).T @ X + R, (X * w[:, None]).T @ (h - X @ c0))
    c[:2] = np.clip(c[:2], -0.45, 0.45)
    rim = np.hypot(*u.T) > 0.8
    c[5] += np.clip(np.percentile((h - X @ c)[rim], 12) + 0.03, -0.40, 0.10)
    return c


g = run(given=dict(GIVEN=list(zip(T_, D_)), AXS=AXS, AXA=A_, seat_axial=seat_axial, settle=settle))
np, RULE, ROOT, SK, names, rg = (g[k] for k in ('np', 'RULE', 'ROOT', 'SK', 'names', 'rg'))
kinds = names + ['axial-a', 'axial-b']
share = sum(RULE['placement']['polypShare'])
toG = lambda v: np.array([v[0], v[2], -v[1]])
rows, pol = [], []
# No cups on dead rock (COLOR_0.r = 0), and half of them along its feathered edge.
gp, _, _, gc, _ = g['piece'](ROOT / f'public/assets/{name}/{name}.glb')
gk = g['kdtree'].KDTree(len(gp))
[gk.insert(q, i) for i, q in enumerate(gp)]
gk.balance()
flesh = lambda p: np.mean([gc[i, 0] for _, i, _ in gk.find_n(toG(p), 4)])
dead = 0
for nm, p, X, y, Z, s, t, c, sd in g['inst']:
    if flesh(p) < 0.015 + 0.03 * sd:
        dead += 1
        continue
    y = y / np.linalg.norm(y)
    sq = np.linalg.norm(X)
    rows.append([*toG(p) * 1e-3, s, *toG(y), kinds.index(nm), *toG(Z), t, *c, sd, sq])
    if rg.random() < share or nm[0] == 'a':
        cal = RULE['pieces'][nm]['calice']
        ya = np.array(cal['axis'])
        fl = np.array(cal['floor']) + ya * 0.03
        w = 1 - g['smoothstep'](0, 0.5, fl[1] - SK)
        M = np.stack([X, y, Z], 1)
        q = p + M @ ((fl + [0, w * c[5] - SK, 0]) * s)
        n = M @ ya
        pol.append([*toG(q) * 1e-3, cal['radius'] * s * 1e-3, *toG(n / np.linalg.norm(n)), rg.random()])
R, P = tint(np.array(rows, 'f8'), gp, gc, gk).astype('<f4'), np.array(pol, '<f4')
assert np.isfinite(R).all() and np.isfinite(P).all()
out = ROOT / f'public/assets/{name}'
(out / 'cups.bin').write_bytes(R.tobytes() + P.tobytes())
(out / 'cups.json').write_text(
    json.dumps(
        dict(
            layout=dict(
                cups=dict(offset=0, shape=list(R.shape)), polyps=dict(offset=R.nbytes, shape=list(P.shape))
            ),
            skinY=RULE['skinY'],
            conform={k: RULE['conform'][k] for k in ('radialRadius', 'axialRadius')},
        )
    )
)
print(
    'CUPS',
    len(R),
    'left off dead rock',
    dead,
    'axial',
    int((R[:, 7] > 3.5).sum()),
    'polyps',
    len(P),
    'size',
    np.percentile(R[:, 3], [5, 50, 95]).round(2),
    'seconds',
    round(time.time() - t0),
)
