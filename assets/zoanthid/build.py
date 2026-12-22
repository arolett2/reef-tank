"""Zoanthid mat, built from nothing. Lengths in mm until export, y up.
  Blender -b --factory-startup --python-exit-code 1 -P assets/zoanthid/build.py
Each open polyp is one coarse quad cage: mouth, disc, rim, column, and every lash pulled out of a cell of the rim. Catmull-Clark
subdivision turns it into one smooth skin, so lash roots are round fillets. That skin is then reduced to the budget; normals and
attributes are read back from the smooth skin, and texture coordinates are a function of the attributes, so no seam at a root."""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from softlib import *
rng = np.random.default_rng(20261221); clear(); OUT = ROOT/'public/assets/zoanthid'; HERE = ROOT/'assets/zoanthid'; TW = 2*np.pi
# ---------------------------------------------------------------- rock patch and packing
PATCH = 48.
def outline(th): return PATCH*(1+.07*rnoise(th, 2, 4, 5)+.035*rnoise(th, 5, 11, 6))
def rock(X, Z):
    P = np.stack([X, Z], -1); q = np.hypot(X, Z)/PATCH; return 8*(1-q**2)+2.6*noise(P, 58, 1)+1.4*noise(P, 27, 2)-1.5
def rock_n(X, Z, e=1.5): return unit(np.stack([-(rock(X+e, Z)-rock(X-e, Z))/(2*e), np.ones_like(X), -(rock(X, Z+e)-rock(X, Z-e))/(2*e)], -1))
NP = 58; th0 = rng.uniform(0, TW, NP); rr = PATCH*np.sqrt(rng.uniform(0, 1, NP))*.86; XZ = np.stack([rr*np.cos(th0), rr*np.sin(th0)], 1)
r = np.clip(rng.normal(6.35, .75, NP), 4.4, 7.); edge0 = rr/PATCH; r = np.where((edge0 > .70)&(rng.random(NP) < .35), rng.uniform(2.7, 4.3, NP), r)       # young ones at the margin
phi = np.radians(rng.normal(15, 14, NP)); half = rng.permutation(NP)[:6]; phi[half] = np.radians(rng.uniform(56, 80, 6)); shut = rng.permutation(np.setdiff1d(np.arange(NP), half))[:3]; reach = r*.97; reach[half] *= .70; reach[shut] *= .55
for it in range(1500):       # packed until the discs overlap a little: contact then shapes the rims
    d = XZ[:, None]-XZ[None]; L = np.linalg.norm(d, axis=2)+np.eye(NP)*1e3; w = reach[:, None]+reach[None]; push = np.maximum(w-L, 0)*.2; XZ = XZ+(d/L[..., None]*push[..., None]).sum(1)
    a = np.arctan2(XZ[:, 1], XZ[:, 0]); q = np.hypot(*XZ.T); lim = outline(a)+2-r*.35; k = np.where(q > lim, lim/q, 1); XZ = XZ*k[:, None]
q = np.hypot(*XZ.T)/PATCH; out2 = XZ/np.maximum(np.hypot(*XZ.T), 1)[:, None]; gap = np.sort(np.linalg.norm(XZ[:, None]-XZ[None], axis=2)-(r[:, None]+r[None])+np.eye(NP)*99, 1)[:, :3]
hc = rng.uniform(4.6, 10, NP)*(.55+.45*r/5.5); tilt = rng.normal(0, .15, (NP, 2))+out2*(.62*smoothstep(.45, 1.02, q))[:, None]; n0 = rock_n(*XZ.T); A = unit(n0*.45+np.stack([tilt[:, 0], np.full(NP, .8), tilt[:, 1]], 1)); C = np.stack([XZ[:, 0], rock(*XZ.T)+hc, XZ[:, 1]], 1)
foot = XZ-A[:, [0, 2]]*(hc*.75)[:, None]; B = np.stack([foot[:, 0], rock(*foot.T)-1.5, foot[:, 1]], 1); Bn = rock_n(*foot.T); hub = rng.uniform(0, TW, NP)
E1 = unit(np.cross(A, np.stack([np.cos(hub), np.zeros(NP), np.sin(hub)], 1)+.01)); E2 = np.cross(A, E1); SEED = (np.arange(NP)*.61803398+.137) % 1; warp = rng.normal(0, 1, (NP, 4)); NT = 10; TILE = rng.permutation(np.arange(NP) % NT); TURN = rng.uniform(0, TW, NP); FLIP = rng.choice([-1., 1.], NP)
print('LAYOUT polyps', NP, 'disc dia', np.percentile(2*r, [0, 25, 50, 75, 100]).round(1), 'rim to rim, 1st 2nd 3rd neighbour', np.median(gap, 0).round(2), flush=True)
NB = []          # neighbours in each polyp's own plane
for i in range(NP):
    d = C-C[i]; u = d@E1[i]; v = d@E2[i]; w = d@A[i]; L = np.hypot(u, v); j = np.where((L < 22)&(np.arange(NP) != i)&(~np.isin(np.arange(NP), shut)))[0]; NB.append([(np.arctan2(v[k], u[k]), L[k]*r[i]/(r[i]+r[k]), w[k]) for k in j])
def press(i, th):
    """rim distance by angle: own wavy outline, flattened where a neighbour stands in the way; discs at different heights slide over each other"""
    R = r[i]*(1+.04*rnoise(th, 2, 3, 100+i)+.025*rnoise(th, 4, 8, 300+i)); p = R**-11.
    wv = 1+.045*rnoise(th, 4, 11, 1100+i)
    for a, d, w in NB[i]: c = np.cos(th-a); lim = wv*(d*1.0+min(.55*max(abs(w)-1.0, 0), 1.6))/np.maximum(c, .05); p = p+np.where(c > .05, lim, 1e3)**-11.
    return p**(-1/11.)
def disc(i, rho, th, R=None):
    """-> local x, y, height of the oral disc without its mouth"""
    R = press(i, th) if R is None else R; f = phi[i]; m = 1.75; s = np.linspace(0, 1, 33); an = f*s**m-.10*np.exp(-((s-.36)/.16)**2)*(1 if f < 1 else .3); cq = np.concatenate([[0], np.cumsum((np.cos(an[1:])+np.cos(an[:-1]))/2)])/32; cz = np.concatenate([[0], np.cumsum((np.sin(an[1:])+np.sin(an[:-1]))/2)])/32
    q = np.interp(rho, s, cq); z = np.interp(rho, s, cz); Re = lerp(r[i], R, smoothstep(.15, 1, rho)); W = warp[i]
    up = rho**2*r[i]*(.06*W[0]*np.cos(2*th+3*W[1])+.04*W[2]*np.cos(3*th+3*W[3]))+.75*rho**3*np.maximum(r[i]-R, 0)+rho**2*r[i]*.022*rnoise(th, 5, 9, 500+i)
    return q*Re*np.cos(th), q*Re*np.sin(th), z*r[i]+up+r[i]*.05*np.exp(-(rho/.2)**2)
def to_world(i, x, y, z): return C[i]+x[..., None]*E1[i]+y[..., None]*E2[i]+z[..., None]*A[i]
def inside_neighbour(i, P):
    """how far points sit in the flesh of other polyps' discs, mm (0 = free)"""
    bad = np.zeros(len(P))
    for j in np.where((np.linalg.norm(C-C[i], axis=1) < 24)&(np.arange(NP) != i))[0]:
        d = P-C[j]; u, v, w = d@E1[j], d@E2[j], d@A[j]; L = np.hypot(u, v)
        if j in shut: bad = np.maximum(bad, np.where((w < 1.5)&(w > -hc[j]), np.maximum(r[j]*.62-L, 0), 0)); continue
        th = np.arctan2(v, u); R = PR[j][np.round(th/TW*360).astype(int) % 360]; cosf = np.cos(phi[j]*.55); rho = np.clip(L/(R*cosf), 0, 1.3); z = disc(j, np.minimum(rho, 1), th, R)[2]; bad = np.maximum(bad, np.where((rho < 1.03)&(w < z+.3)&(w > z-2.2), z+.3-w, 0))
    return bad
PR = [press(i, np.arange(360)*TW/360) for i in range(NP)]
# ---------------------------------------------------------------- charts in the 4096 atlas, 4 x 4 cells of 1024
S = 4096; cell = lambda cx, cy, k=1: (cx*1024+4, cy*1024+4, k*1024-8); DT = [cell(k % 4, k//4) for k in range(8)]+[cell(0, 2), cell(1, 2)]; COL = [cell(0, 3), cell(1, 3)]; MATC = cell(2, 2, 2); SP = 1.5        # a disc square reaches out to rho 1.5: lashes lie in it as rays
def chart(c, u, v): return np.stack([(c[0]+.5+np.clip(u, 0, 1)*(c[2]-1))/S, (c[1]+.5+np.clip(v, 0, 1)*(c[2]-1))/S], -1)
def tri(x): x = np.mod(x, 2); return np.where(x > 1, 2-x, x)
def spin(i, x, y): c, s = np.cos(TURN[i]), np.sin(TURN[i]); y = y*FLIP[i]; return c*x-s*y, s*x+c*y
class Mesh:
    def __init__(s): s.V, s.F, s.U, s.N, s.c0, s.c1, s.n = [], [], [], [], [], [], 0
    def add(s, V, F, U, c0, c1, N=None): s.V.append(V); s.F.append(F+s.n); s.U.append(U); s.N.append(vertex_normals(V, F) if N is None else N); s.c0.append(c0); s.c1.append(c1); s.n += len(V)
    def done(s): return [np.concatenate(x) for x in (s.V, s.F, s.U, s.N, s.c0, s.c1)]
PLACED = [[] for _ in range(NP)]
def near_lashes(i):
    js = [j for j in range(NP) if PLACED[j] and np.linalg.norm(C[j]-C[i]) < 21]; return np.concatenate([q for j in js for q in PLACED[j]]) if js else np.zeros((0, 3))
# ---------------------------------------------------------------- one polyp as a cage. Attributes per point: px py (disc chart, or direction on the column), column 0-1, lash 0-1, thickness mm, mouth, radius code, sway
def cage(i):
    g = np.random.default_rng(4000+i); f = phi[i]; ri = r[i]; n = int(g.choice([22, 22, 24, 24, 26])) if ri >= 4.6 else 2*int(round(np.clip(4+1.6*ri, 7, 11))); K = 2*n; V, At, F, tag = [], [], [], []; cnt = 0
    def add(P, a): nonlocal cnt; V.append(P.reshape(-1, 3)); At.append(np.broadcast_to(a, (len(V[-1]), 8)) if np.ndim(a) == 1 else a.reshape(-1, 8)); cnt += len(V[-1]); return np.arange(cnt-len(V[-1]), cnt)
    def att(px, py, c=0., s=0., th=1., m=0., rad=0., sw=0.): return np.stack([np.broadcast_to(np.asarray(q, 'f8'), np.shape(px)) for q in (px, py, c, s, th, m, rad, sw)], -1)
    # uneven sectors; at the outer row odd sectors are wide, at the inner row even ones
    jit = np.cumsum(np.exp(g.normal(0, .16, K))); base = (jit-jit[0])/jit[-1]*TW*(K-1)/K+g.uniform(0, 1); pitch = TW/K; alt = np.where(np.arange(K) % 2 == 0, 1., -1.)
    # mouth: a slit with puffy lips, mostly shut
    m4 = K//4; t4 = base[::4]; op = ri*(g.uniform(.05, .075) if g.random() < .17 else g.uniform(.006, .018)); sl = ri*g.uniform(.085, .15)*(1 if op < .03*ri else .75); bow = g.normal(0, .10)*sl; ang = g.uniform(0, TW); zc = lambda x, y: disc(i, np.hypot(x, y)/ri, np.arctan2(y, x))[2]
    rings = []; puff = 1+.35*rnoise(t4, 1, 3, 1500+i)+.2*g.normal(0, 1, m4)
    for off, z, mth in ((op*.25, -.17, 1.), (op*.7, -.10, .95), (op, -.030, .6), (op+.018*ri, .012, .12), (op+.055*ri, .043, 0), (op+.115*ri, .008, 0)):
        t = t4-ang; o = off*(1+.10*(off > op*1.1)*(puff-1)); x = np.sign(np.cos(t))*np.abs(np.cos(t))**.8*(sl+o); y = np.sin(t)*o+bow*np.cos(2*t); z = z*ri*(puff if z > 0 else 1); x, y = x*np.cos(ang)-y*np.sin(ang), x*np.sin(ang)+y*np.cos(ang); q = np.hypot(x, y)/ri; rings.append(add(to_world(i, x, y, zc(x, y)+z), att(x/ri, y/ri, th=.9, m=mth, rad=.7*q, sw=.35)))
    F.append(rings[0].tolist()); quad = lambda a, b: [F.append([a[j], b[j], b[(j+1) % len(b)], a[(j+1) % len(a)]]) for j in range(len(a))]; penta = lambda a, b: [F.append([a[j], b[2*j], b[2*j+1], b[(2*j+2) % len(b)], a[(j+1) % len(a)]]) for j in range(len(a))]
    [quad(a, b) for a, b in zip(rings, rings[1:])]
    def row(rho, th): R = PR[i][np.round(th/TW*360).astype(int) % 360]; rr_ = np.full(len(th), rho); x, y, z = disc(i, rr_, th, R); return add(to_world(i, x, y, z), att(rho*np.cos(th), rho*np.sin(th), th=.75+.7*rho**2, rad=.7*rho, sw=.35*rho**2))
    h1, h2 = row(.315, base[::2]), row(.39, base[::2]); penta(rings[-1], h1); quad(h1, h2); full = [row(q, base) for q in (.47, .59, .70, .785)]; penta(h2, full[0])
    wide = lambda sgn: base+sgn*alt*pitch*.13; fi, fo = row(.835, wide(1)), row(.925, wide(1)); rim = row(.995, wide(-1)); full += [fi, fo, rim]; th = wide(-1); er = np.cos(th)[:, None]*E1[i]+np.sin(th)[:, None]*E2[i]; sn = -np.sin(f)*er+np.cos(f)*A[i]; tg = np.cos(f)*er+np.sin(f)*A[i]; l = .080*ri; allV = lambda: np.concatenate(V)
    roll = [add(allV()[rim]+l*np.sin(a)*tg-l*(1-np.cos(a))*sn, att(k*np.cos(th), k*np.sin(th), th=1.1, rad=.7, sw=.35)) for a, k in ((np.radians(75), 1.04), (np.radians(135), 1.07))]; full += roll
    hole = {}; ns = len(full); last = allV()[full[-1]]
    # lashes: rows (4,5) carry the inner ring on even sectors, rows (6,7) the outer ring on odd sectors
    pts = allV(); atn = np.concatenate(At)
    for ring, q in ((1, 4), (0, 6)):
        js = np.arange(1-ring, K, 2); mid_ = (base[js]+np.append(base, base[0]+TW)[js+1])/2; mood = 12*rnoise(mid_, 1, 4, 900+i+40*ring); lm = 1+.12*rnoise(mid_, 1, 3, 950+i+40*ring)
        for kk, j in enumerate(js):
            if g.random() < .035: continue
            j2 = (j+1) % K; loop = np.array([full[q][j], full[q+1][j], full[q+1][j2], full[q][j2]]); P = pts[loop]; o = P.mean(0); a = mid_[kk]; er1 = E1[i]*np.cos(a)+E2[i]*np.sin(a); et = -E1[i]*np.sin(a)+E2[i]*np.cos(a); fd = np.degrees(f)
            ln = ri*(.54 if ring == 0 else .46)*np.clip(g.normal(1, .17), .62, 1.38)*lm[kk]*(1 if g.random() > .06 else .5); ln = max(ln, 1.1); wd = min(TW*PR[i][int(round(a/TW*360)) % 360]*np.cos(f*.5)/K*1.05, .86)*g.uniform(.86, 1.12)*(1 if ring == 0 else .94)
            el = fd*.9+(0 if ring == 0 else 30)+mood[kk]+g.normal(0, 9); curl = g.normal(14, 26) if fd < 45 else g.normal(38, 14); side = g.normal(0, 17); kink = g.normal(0, 9); R = PR[i][int(round(a/TW*360)) % 360]; el += np.clip((ri-R)/ri, 0, .35)*150; e0 = fd+(90 if ring else -38)
            ss = np.linspace(0, 1, 25); lead = smoothstep(0, .42, ss)*.72+.28*smoothstep(0, .1, ss); best = None
            def line(e_, side): e = np.radians(lerp(e0, e_, lead)+curl*ss**1.3+kink*np.sin(TW*ss*.8)); sd = np.radians(side*ss*1.6+kink*np.sin(5*ss+j)); T = np.cos(e)[:, None]*(np.cos(sd)[:, None]*er1+np.sin(sd)[:, None]*et)+np.sin(e)[:, None]*A[i]; return o+np.concatenate([[np.zeros(3)], np.cumsum((T[1:]+T[:-1])/2, 0)])*ln/24, T
            for de, ds in ((0, 0), (11, 0), (0, 14), (0, -14), (-12, 0), (22, 0), (14, 16), (14, -16), (33, 0), (-14, 18), (-14, -18), (44, 0), (55, 0), (66, 0), (77, 0), (88, 0)):       # step out of the flesh of other discs and of lashes already placed
                Pc, T = line(np.clip(el+de, fd-55, 155), side+ds); b = inside_neighbour(i, Pc[[8, 13, 19, 24]]).sum(); L_ = near_lashes(i); b += 1.5*np.maximum(wd*.8-np.linalg.norm(Pc[[7, 12, 17, 22]][:, None]-L_[None], axis=2).min(1), 0).sum() if len(L_) else 0
                if best is None or b < best[0]-.05: best = (b, Pc, T)
                if b < .04: break
            HIT.append(best[0]); PLACED[i].append(best[1][[6, 9, 12, 15, 18, 21, 24]]); Pc, T = best[1:]; hole[(q, j)] = 1; prev = loop; ac = atn[loop].mean(0); dirp = np.array([np.cos(a), np.sin(a)]); shape0 = P-o; tap = g.uniform(.40, .60)
            for s in (.10, .27, .50, .74, .93, 1.):
                p = np.array([np.interp(s, ss, Pc[:, c]) for c in range(3)]); t = unit(np.array([np.interp(s, ss, T[:, c]) for c in range(3)])); X = unit(et-(t@et)*t); Y = np.cross(t, X); w = 1.5*.5*wd*(1-tap*s**1.15)*(1 if s < .9 else .80 if s < .99 else .36)*g.uniform(.96, 1.04); sq = np.stack([-X+Y, -X-Y, X-Y, X+Y])*w*.7071      # corner order follows the cell
                sh = lerp(shape0*.86, sq, smoothstep(0, .27, s)); pxy = atn[loop][:, :2]-ac[:2]; new = add(p+sh, np.concatenate([dirp*(np.hypot(*ac[:2])+.44*s)+lerp(pxy, np.array([-.5, -1, 1, .5])[:, None]*.095*np.array([-dirp[1], dirp[0]]), smoothstep(0, .2, s)), np.tile([0, s, max(wd*(1-tap*s), .25), 0, lerp(ac[6], 1, s), lerp(.35, 1, s**1.2)], (4, 1))], 1)); [F.append([prev[c], prev[(c+1) % 4], new[(c+1) % 4], new[c]]) for c in range(4)]; prev = new
            F.append(prev.tolist())
    for q in range(ns-1):
        for j in range(K):
            if (q, j) not in hole: F.append([full[q][j], full[q+1][j], full[q+1][(j+1) % K], full[q][(j+1) % K]])
    # column
    c = np.array([.10, .28, .60, 1.03]); tc = base[::2]; top = C[i]-A[i]*.42*ri; h = np.linalg.norm(top-B[i]); cc = np.concatenate([[0], c]); p1 = top-A[i]*h*.45; p2 = B[i]+Bn[i]*h*.3; k_ = cc[:, None]; cen = (1-k_)**3*top+3*(1-k_)**2*k_*p1+3*(1-k_)*k_**2*p2+k_**3*B[i]; ax = unit(lerp(A[i], Bn[i], smoothstep(.2, 1, k_))); e1 = unit(E1[i]-(ax@E1[i])[:, None]*ax); e2 = np.cross(ax, e1); rad = max(1.35, .43*ri)*(1+.05*np.sin(7*cc+i)+.75*np.exp(-cc/.16)+.55*smoothstep(.72, 1.03, cc)**2); wob = 1+.06*rnoise(tc, 2, 5, 700+i)[None]
    Kc = cen[:, None]+(rad[:, None]*wob)[..., None]*(np.cos(tc)[None, :, None]*e1[:, None]+np.sin(tc)[None, :, None]*e2[:, None]); Kc = Kc+(last[::2][None]-Kc[:1])*(1-smoothstep(0, .62, cc))[:, None, None]; prev = full[-1]
    for q, cq in enumerate(c):
        new = add(Kc[q+1], att(np.cos(tc), np.sin(tc), c=cq, th=(1.4+.8*cq)*ri/5.5, rad=.7*(1-cq), sw=.35*max(1-cq, 0)**1.3))
        if q == 0: [F.append([prev[2*j], new[j], new[(j+1) % len(new)], prev[(2*j+2) % K], prev[2*j+1]]) for j in range(len(new))]
        else: quad(prev, new)
        prev = new
    return np.concatenate(V), [f_[::-1] for f_ in F], np.concatenate(At)
def bead_cage(i):
    """a shut polyp: the column's mouth drawn together over the lashes, puckered folds at the top"""
    K = 22; th = np.arange(K)*TW/K+np.random.default_rng(i).normal(0, .05, K); h = max(hc[i]*.8, 4.); b = max(1.7, .5*r[i]); v = np.array([0, .12, .3, .5, .68, .82, .92, .98, 1.]); kv = [0, .15, .45, .7, .86, .95, 1]; R0 = np.interp(v, kv, [1.45, 1.0, .95, 1.16, .92, .45, .16]); y0 = np.interp(v, kv, [0, .16, .5, .8, .97, 1.0, .86]); fold = np.interp(v, [0, .5, .8, .95, 1], [0, .02, .07, .24, .4]); fr = 1+fold[:, None]*(np.where(np.arange(K) % 2, 1, -1)*(1+.5*rnoise(th, 1, 5, 40+i)))[None]+.06*rnoise(th, 2, 4, 50+i)[None]
    ax = unit(lerp(Bn[i], A[i], v[:, None])); e1 = unit(E1[i]-(ax@E1[i])[:, None]*ax); e2 = np.cross(ax, e1); X = (B[i]+ax*(y0*h)[:, None])[:, None]+(b*R0[:, None]*fr)[..., None]*(np.cos(th)[None, :, None]*e1[:, None]+np.sin(th)[None, :, None]*e2[:, None]); n = len(v); F = [[q*K+j, q*K+(j+1) % K, (q+1)*K+(j+1) % K, (q+1)*K+j][::-1] for q in range(n-1) for j in range(K)]; F.append(((n-1)*K+np.arange(K))[::-1].tolist())
    vv = np.repeat(v, K); t = np.tile(th, n); return X.reshape(-1, 3), F, np.stack([np.cos(t), np.sin(t), .02+.97*vv, 0*vv, 2.6+0*vv, np.clip(smoothstep(.93, 1, vv)*.7+np.maximum(-(fr.ravel()-1)*2.5, 0)*(vv > .6), 0, 1), .7*vv, .3*vv**1.3], 1)
def skin(V, F, At, levels=2):
    """Catmull-Clark -> fine triangles with attributes"""
    me = bpy.data.meshes.new('c'); me.from_pydata(V.tolist(), [], F)
    for k in (0, 1): me.color_attributes.new(f'a{k}', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', At[:, 4*k:4*k+4].astype('f4').ravel())
    o = bpy.data.objects.new('c', me); bpy.context.scene.collection.objects.link(o); m = o.modifiers.new('s', 'SUBSURF'); m.levels = levels; bpy.context.view_layer.update(); e = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); n = len(e.vertices); v = np.empty(n*3, 'f4'); e.vertices.foreach_get('co', v); a = [np.empty(n*4, 'f4') for _ in (0, 1)]; [e.color_attributes[f'a{k}'].data.foreach_get('color', a[k]) for k in (0, 1)]; f = np.empty(len(e.loops), 'i4'); e.loops.foreach_get('vertex_index', f); f = f.reshape(-1, 4).astype('i8'); bpy.data.objects.remove(o); bpy.data.meshes.remove(e); return v.reshape(-1, 3).astype('f8'), np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]), np.concatenate([q.reshape(-1, 4) for q in a], 1).astype('f8')
def reduce(V, F, count):
    o = new_object('h', V, F); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, count/len(F)); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.calc_loop_triangles(); t = np.empty(len(me.loop_triangles)*3, 'i4'); me.loop_triangles.foreach_get('vertices', t); v = np.empty(len(me.vertices)*3, 'f4'); me.vertices.foreach_get('co', v); bpy.data.objects.remove(o); bpy.data.meshes.remove(me); return v.reshape(-1, 3).astype('f8'), t.reshape(-1, 3).astype('i8')
def polyp(M, i, budgets):
    V, F, At = bead_cage(i) if i in shut else cage(i); V, F, At = skin(V, F, At, 2); up = (face_normals(V, F)@A[i])[np.hypot(*At[F].mean(1)[:, :2].T) < .7].sum(); F = F if up > 0 or i in shut else F[:, ::-1]; N = vertex_normals(V, F); s, c = At[:, 3], At[:, 2]; V = V+N*((.013*noise(V, 1.3, 60+i % 7))*(.12+.88*smoothstep(0, .2, s))*(1-At[:, 5]))[:, None]; N = vertex_normals(V, F); tree = bvh(V, F)
    for m, cnt in zip(M, budgets):
        v, f = reduce(V, F, cnt); SHARE.append([len(v), 0]); near = [tree.find_nearest(p) for p in v.tolist()]; fi = np.array([q[2] for q in near]); p = np.array([q[0][:] for q in near]); t = V[F[fi]]; a, b, c_ = t[:, 0], t[:, 1], t[:, 2]; e0, e1, e2 = b-a, c_-a, p-a; d00, d01, d11, d20, d21 = [(x*y).sum(1) for x, y in ((e0, e0), (e0, e1), (e1, e1), (e2, e0), (e2, e1))]; dn = np.maximum(d00*d11-d01**2, 1e-18); w1 = (d11*d20-d01*d21)/dn; w2 = (d00*d21-d01*d20)/dn; w = np.clip(np.stack([1-w1-w2, w1, w2], 1), 0, 1); w /= w.sum(1)[:, None]; at = np.einsum('ij,ijk->ik', w, At[F[fi]]); nn = unit(np.einsum('ij,ijk->ik', w, N[F[fi]]))
        px, py, c, s, th, mo, rad, sw = at.T; SHARE[-1][1] = (s > .02).sum(); x, y = spin(i, px, py); ux, uy = x[f], y[f]; cf = c[f]; col = cf.mean(1) > .02; ln = np.maximum(np.hypot(ux, uy), 1e-6); k = (1-.62*np.clip(cf, 0, 1))/ln if i not in shut else (1-.95*np.clip(cf, 0, 1))/ln; U = np.where(col[:, None, None], chart(COL[i % 2], ux*k*.49+.5, uy*k*.49+.5), chart(DT[TILE[i]], ux/SP*.5+.5, uy/SP*.5+.5)); one = np.ones(len(v)); tip = smoothstep(.45, 1, s) if i not in shut else .35*smoothstep(.9, 1, c)
        m.add(v, f, U, np.stack([th/10, tip, np.maximum(mo, .3*np.exp(-((c-.1)/.1)**2)*(c > .02)), one], 1), np.stack([SEED[i]*one, rad, sw, np.where(c > 0, 1-smoothstep(0, .08, c), 1.) if i not in shut else 0*one], 1), nn)
def mat(M, n, rep):
    s = np.linspace(-1, 1, n+1); a, b = np.meshgrid(s, s); x = a*np.sqrt(1-b*b/2); z = b*np.sqrt(1-a*a/2); q = np.hypot(x, z); th = np.arctan2(z, x); R = outline(th); X = x*R; Z = z*R; Y = rock(X, Z); P = np.stack([X, Z], -1)
    for i in range(NP): d = np.hypot(X-B[i, 0], Z-B[i, 2])/max(1.6, .55*r[i]); Y += 1.1*np.exp(-(d/1.35)**2)
    Y += .30*noise(P, 6, 8)+.16*noise(P, 3.2, 9); lipz = smoothstep(.90, 1., q); Y += .5*np.exp(-((q-.93)/.035)**2)-5.5*lipz**2.2; V = np.stack([X, Y, Z], -1).reshape(-1, 3); i, j = np.meshgrid(np.arange(n), np.arange(n), indexing='ij'); i, j = i.ravel(), j.ravel(); k = i*(n+1)+j; F = np.concatenate([np.stack([k, k+n+1, k+n+2], 1), np.stack([k, k+n+2, k+1], 1)]); ga, gb = tri((a.ravel()+1)/2*rep), tri((b.ravel()+1)/2*rep); U = chart(MATC, ga[F], gb[F]); qq = q.ravel()
    M.add(V, F, U, np.stack([.30-.18*smoothstep(.85, 1, qq), smoothstep(.88, .97, qq)*.7, np.zeros(len(V)), np.ones(len(V))], 1), np.stack([np.full(len(V), .5), np.zeros(len(V)), np.zeros(len(V)), np.zeros(len(V))], 1))
# ---------------------------------------------------------------- textures: height in mm and a grey detail
def rays(nth, lrho, seed, W=2048, Hh=256):
    """noise in polar coordinates, drawn out along the radius: nth waves round the disc, lrho long (in rho); -> function of angle, rho"""
    g = np.random.default_rng(seed); fy, fx = np.fft.fftfreq(Hh)*Hh/2, np.fft.rfftfreq(W)*W; q = np.sqrt((fy[:, None]*lrho)**2+(fx[None]/nth)**2); z = np.fft.irfft2(np.fft.rfft2(g.normal(size=(Hh, W)))*np.exp(-((q-1)/.5)**2), s=(Hh, W)); z /= z.std()
    def f(th, rho): u = np.mod(th/TW, 1)*W; v = np.mod(rho/2, 1)*Hh; i, j = v.astype(int) % Hh, u.astype(int) % W; a, b = v-np.floor(v), u-np.floor(u); i1, j1 = (i+1) % Hh, (j+1) % W; return (1-a)*((1-b)*z[i, j]+b*z[i, j1])+a*((1-b)*z[i1, j]+b*z[i1, j1])
    return f
def paint():
    D = np.full((S, S), .5, 'f4'); NM = np.zeros((S, S, 3), 'f4'); NM[..., 2] = 1
    def put(c, h, d, mm): x, y, w = c; e = 4; pad = lambda a: np.pad(a, e, mode='edge'); NM[y-e:y+w+e, x-e:x+w+e] = np.stack([pad(q) for q in np.moveaxis(height_normal(h, mm), -1, 0)], -1); D[y-e:y+w+e, x-e:x+w+e] = pad(d)
    for t, c in enumerate(DT):
        g = np.random.default_rng(80+t); n = c[2]; q = ((np.arange(n)+.5)/n*2-1)*SP; X, Y = np.meshgrid(q, q); rho = np.hypot(X, Y); th = np.arctan2(Y, X); mm = 2*SP*6/n; g1, g2, g3, g4 = (grain(n, n, p/mm, 10*t+k) for k, p in enumerate((3.2, .8, .22, .09))); N = int(g.integers(38, 58)); amp = g.uniform(.7, 1.25)
        wob = th+.030*g1*np.minimum(rho*2, 1)+.05*rays(9, .5, 700+t)(th, rho); env = smoothstep(.16, .36, rho); inn = 1-smoothstep(.80, .95, rho); st, st2, st3, ln = rays(70, .35, 100+t)(th, rho), rays(150, .16, 200+t)(th, rho), rays(26, .8, 300+t)(th, rho), rays(11, .9, 400+t)(th, rho)
        ridge = (.5+.5*np.cos(N*wob))**.7; ridge2 = (.5+.5*np.cos(2*N*wob+.8))**.7*smoothstep(.45, .7, rho); mod = np.clip(1+.45*st3, .2, 2)
        h = env*(.075*amp*ridge*mod+.028*ridge2)*(.25+.75*inn)+.018*st*env+.010*st2*env+.014*g2+.0045*g3+.0012*g4
        d = .5+env*(.075*(ridge-.55)*amp*mod+.055*st+.035*st2)*(.45+.55*inn)+.045*st3*env+.055*ln*(1-inn)+.030*g1+.016*g2+.010*g3+g.uniform(.05, .16)*smoothstep(1.3, 2.4, grain(n, n, g.uniform(.25, .6)/mm, 70+t))*env*inn
        put(c, h, d, mm)
    for t, c in enumerate(COL):
        n = c[2]; q = ((np.arange(n)+.5)/n*2-1)/.98; X, Y = np.meshgrid(q, q); rho = np.hypot(X, Y); th = np.arctan2(Y, X); mm = .011; g1, g2, g3, g4 = (grain(n, n, p, 200+10*t+k) for k, p in enumerate((150, 50, 18, 7))); a, b, e = rays(17, .5, 500+t)(th, rho), rays(46, .25, 510+t)(th, rho), rays(6, .05, 520+t)(th, rho); put(c, .07*a+.022*b+.022*e+.02*g2+.007*g3+.0025*g4, .5+.05*a+.03*b+.04*g1+.03*g2+.025*g3, mm)
    n = MATC[2]; g1, g2, g3, g4 = (grain(n, n, p, 300+k) for k, p in enumerate((480, 170, 64, 22))); put(MATC, .16*g1+.10*g2-.10*np.maximum(g3-.9, 0)+.04*g3+.010*g4, .5+.05*g1+.05*g2+.05*g3+.08*np.maximum(grain(n, n, 34, 9)-1.6, 0), 30/n)
    D += .5-D.mean(); return NM*.5+.5, np.clip(D, .03, .97)
def micro():
    """tileable skin grain, 2 mm across 512 px"""
    h = sum(a*grain(512, 512, p, 600+p) for p, a in ((64, .010), (26, .006), (11, .0022))); q = np.pad(h, 1, mode='wrap'); return height_normal(q, 2/512)[1:-1, 1:-1]*.5+.5
HIT, SHARE = [], []
if __name__ == '__main__':
    half_ = lambda a, k: a.reshape(S//k, k, S//k, k, *a.shape[2:]).mean((1, 3)); (HERE/'build').mkdir(exist_ok=True); T = lambda n: HERE/f'build/{n}.jpg'
    NM, D = paint(); save_image(T('normal'), NM, 90); save_image(T('detail'), half_(D, 2), 90); save_image(OUT/'zoanthid-micro-normal.jpg', micro(), 93); u = lambda a: unit(a*2-1)*.5+.5; save_image(T('normal-mid'), u(half_(NM, 4)), 91); save_image(T('detail-mid'), half_(D, 4), 90); del NM, D
    share = np.where(np.isin(np.arange(NP), shut), .35, (r/6)**.9); share = share/share.sum(); hi, mi = Mesh(), Mesh(); mat(hi, 38, 4); mat(mi, 22, 4)
    for i in range(NP): polyp((hi, mi), i, (int(246500*share[i]), int(31000*share[i])))
    hit = np.array(HIT); print('LASHES', len(hit), 'still in a neighbour', int((hit > .3).sum()), flush=True)
    for M, nm, sf in ((hi, 'zoanthid', ''), (mi, 'zoanthid-mid', '-mid')):
        V, F, U, N, c0, c1 = M.done(); V = V*MM; e = V[F]; sh = np.array(SHARE)[(1 if sf else 0)::2].sum(0); print('lash share of points', sh, (sh[1]/sh[0]).round(2)); ok = np.linalg.norm(np.cross(e[:, 1]-e[:, 0], e[:, 2]-e[:, 0]), axis=1) > 1e-12; F, U = F[ok], U[ok]; c0[:, 3] = np.clip(ao_bake(V, F, N, 14*MM), 0, 1); write_glb(OUT/f'{nm}.glb', V, F, U, N, c0, c1, dict(detail=T('detail'+sf), normal=T('normal'+sf)))
        if not sf: print('SIZE mm', (np.ptp(V, 0)/MM).round(1), 'low', (V.min(0)/MM).round(1), 'AO', np.percentile(c0[:, 3], [5, 50, 95]).round(2)); write_layout(OUT, 'zoanthid', C*MM, r*MM, A, SEED, V, dict(usnm=None, licence='own work'), dict(channels=dict(COLOR_1=['polyp random', 'radius: 0 mouth, 0.7 rim, 1 lash tip', 'sway', 'top side'])))
