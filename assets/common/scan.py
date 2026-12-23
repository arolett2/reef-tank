"""From a museum scan to the raw coral of coral_prep.py: cut free of its plinth, holes mended, turned, scaled,
with every texel of the scan as a point that carries its normal and brightness."""

import bmesh
from flesh import *


def rot(axis, deg):
    return np.array(mathutils.Matrix.Rotation(np.radians(deg), 3, axis))


def plinth_plane(V, F, lum, hint):
    """top face of the black museum block: densest dark plane facing `hint`"""
    fn = face_normals(V, F)
    A = np.linalg.norm(fn, axis=1) / 2
    fn = unit(fn)
    u = unit(np.array(hint, 'f8'))
    c = V[F].mean(1)
    g = (lum < 0.2) & (fn @ u > 0.985)
    h, b = np.histogram(c[g] @ u, 400, weights=A[g])
    k = h.argmax()
    m = g & (np.abs(c @ u - b[k]) < 1.5 * MM)
    u = unit((fn[m] * A[m][:, None]).sum(0))
    return u, np.average(c[m] @ u, weights=A[m])


def clip_below(V, F, UV, y):
    """exact plane cut at height y, keeping what is above"""
    me = new_object('c', V, F, UV).data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.bisect_plane(
        bm,
        geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
        dist=1e-7,
        plane_co=(0, y, 0),
        plane_no=(0, 1, 0),
        clear_inner=True,
    )
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return from_object(me)


def drop_small(V, F, UV, frac=0.02):
    lab = components(len(V), F)[F[:, 0]]
    u, c = np.unique(lab, return_counts=True)
    keep = np.isin(lab, u[c > frac * len(F)])
    V, F2 = compact(V, F[keep])
    return V, F2, UV[keep]


def boundary_loops(F):
    d = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    k = d[:, 0] * (1 << 32) + d[:, 1]
    r = d[:, 1] * (1 << 32) + d[:, 0]
    b = d[~np.isin(k, r)]
    nxt = {}
    for a, c in b:
        nxt.setdefault(int(a), []).append(int(c))
    loops = []
    while nxt:
        s = next(iter(nxt))
        path = [s]
        seen = {s: 0}
        while path[-1] in nxt:
            c = nxt[path[-1]].pop()
            nxt[path[-1]] or nxt.pop(path[-1])
            if c in seen:
                i = seen[c]
                loops.append(path[i:])
                [seen.pop(q) for q in path[i + 1 :]]
                path = path[: i + 1]
            else:
                seen[c] = len(path)
                path.append(c)
            if len(path) == 1 and path[0] not in nxt:
                break
    return [l for l in loops if len(l) > 2]


def mend(V, F, UV, box, texel, step, bulge=0.0):
    """close every hole with rings of new surface, relaxed so it meets its rim without a crease; the new
    texture is laid into `box`, the atlas area the plinth used"""
    loops = sorted(boundary_loops(F), key=len, reverse=True)
    new = np.zeros(len(F), bool)
    info = []
    x0, y0, side = box
    cx, cy = x0 + side / 2, y0 + side / 2
    for l in loops:
        l = np.array(l)[::-1]
        n = len(l)
        P = V[l]
        c = P.mean(0)
        R = np.linalg.norm(P - c, axis=1)
        m = int(np.clip(np.ceil(R.mean() / step), 1, 60))
        base = len(V)
        s = 1 - np.arange(1, m + 1) / (m + 0.35)
        ring = c + (P - c)[None] * s[:, None, None]
        V = np.concatenate([V, ring.reshape(-1, 3), c[None]])
        idx = np.concatenate([l[None], base + np.arange(m * n).reshape(m, n)])
        i, j = idx[:-1], idx[1:]
        A = np.stack([i, np.roll(i, -1, 1), j], -1).reshape(-1, 3)
        B = np.stack([np.roll(i, -1, 1), np.roll(j, -1, 1), j], -1).reshape(-1, 3)
        C = np.stack([idx[-1], np.roll(idx[-1], -1), np.full(n, base + m * n)], -1)
        ang = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(P, -1, 0) - P, axis=1))])
        ang = 2 * np.pi * ang / ang[-1]
        rr = min(side * 0.47, R.mean() / texel)
        sr = np.concatenate([[1], s]) * rr

        def uvat(ri, k):
            return np.stack([cx + sr[ri] * np.cos(ang[k]), cy + sr[ri] * np.sin(ang[k])], -1)

        ri, k = [q.ravel() for q in np.meshgrid(np.arange(m), np.arange(n), indexing='ij')]
        uA = np.stack([uvat(ri, k), uvat(ri, k + 1), uvat(ri + 1, k)], 1)
        uB = np.stack([uvat(ri, k + 1), uvat(ri + 1, k + 1), uvat(ri + 1, k)], 1)
        k = np.arange(n)
        uC = np.stack([uvat(np.full(n, m), k), uvat(np.full(n, m), k + 1), np.tile([cx, cy], (n, 1))], 1)
        F = np.concatenate([F, A, B, C])
        UV = np.concatenate([UV, uA, uB, uC])
        new = np.concatenate([new, np.ones(2 * m * n + n, bool)])
        info.append((n, R.mean() / MM))
        free = np.arange(base, len(V))
        lp = Lap1(len(V), np.concatenate([A, B, C]))
        for _ in range(250):
            V[free] = lp.avg(V)[free]
        if bulge:  # carry the slope of the rim into the patch
            loc = Lap1(len(V), F[np.isin(F, np.concatenate([l, free])).any(1)])
            for _ in range(400):
                d = loc.avg(V) - V
                V[free] += 0.45 * bulge * (d - loc.avg(d))[free]
    return V, F, UV, new, info


def free_the_coral(cfg, rep):
    """scan -> closed raw surface at final size and pose, plus every texel of the scan as a point with normal
    and brightness"""
    V, F, UV, Nc, Tc, im = load_scan(cfg['scan'], cfg['unit'])
    base = im['base']
    size = base.shape[0]
    log('scan', len(F), 'triangles', size, 'px')
    col = face_colour(base, UV)
    V -= (V.min(0) + V.max(0)) / 2
    R = np.eye(3)
    if 'plinth' in cfg:
        u, h = plinth_plane(V, F, col.mean(1), cfg['plinth'])
        R = np.array(mathutils.Vector(u).rotation_difference(mathutils.Vector((0, 1, 0))).to_matrix())
    for ax, deg in cfg.get('turn', []):
        R = rot(ax, deg) @ R
    V = V @ R.T
    cut = h + cfg.get('cut', 1.0) * MM if 'plinth' in cfg else V[:, 1].min() + cfg['cut'] * MM
    gone = V[F].mean(1)[:, 1] < cut
    F0 = F
    organ = None
    if 'red' in cfg:  # the organ-pipe coral on secale, found by its colour
        r = cfg['red']
        lp = Lap(V, F)
        fr = ((col[:, 0] - (col[:, 1] + col[:, 2]) / 2) / np.maximum(col.mean(1), 0.02) > r['ratio']).astype(
            'f8'
        )
        red = np.bincount(F.ravel(), np.repeat(fr, 3), len(V)) / np.bincount(F.ravel(), minlength=len(V))
        hot = lp.radius(red, r['blur'] * MM) > r['level']
        lab = components(len(V), F[hot[F].all(1)])
        u, c = np.unique(lab[hot], return_counts=True)
        hot = lab == u[c.argmax()]
        d = lp.smooth(
            np.minimum(
                geodesic(len(V), lp.e, lp.L, np.where(hot)[0], r['margin'] * 1.5 * MM), r['margin'] * 1.5 * MM
            ),
            6,
        )
        hot = d < r['margin'] * MM
        k = hot[F].any(1)
        organ = V[hot].mean(0)
        gone |= k
        F0 = F[~k]
        UV0 = UV[~k]
        log('organ-pipe faces', k.sum())
    else:
        UV0 = UV
    Vc, Fc, Uc = clip_below(*compact(V, F0), UV0, cut)
    Vc, Fc, Uc = drop_small(Vc, Fc, Uc)
    s = cfg['width'] * MM / np.ptp(Vc[:, 0])
    foot = Vc[Vc[:, 1] < cut + 4 * MM / s]
    mid = (foot.min(0) + foot.max(0)) / 2
    org = (
        np.array([mid[0], cut + cfg.get('sink', 2.0) * MM / s, mid[2]])
        + np.array(cfg.get('shift', [0, 0, 0])) * MM / s
    )
    V = (V - org) * s
    Vc = (Vc - org) * s
    rep['scale'] = round(float(s), 4)
    Vm, Fm, _, _, info = mend(
        Vc, Fc, Uc, (0, 0, 1), 0.1 * MM, cfg.get('patch_step', 1.2) * MM, cfg.get('bulge', 0)
    )
    rep['holes'] = len(info)
    graft = None
    if (
        'graft' in cfg
    ):  # branches from an intact side, turned about the stem, stand where the organ-pipe coral was
        g = cfg['graft']
        w = (organ - org) * s
        ga = np.degrees(np.arctan2(w[0], w[2]))
        an = np.degrees(np.arctan2(Vm[:, 0], Vm[:, 2]))
        off = (an - g['from'] + 180) % 360 - 180
        sel = (
            (np.abs(off) < g['half'])
            & (np.hypot(Vm[:, 0], Vm[:, 2]) > g['rmin'] * MM)
            & (Vm[:, 1] > g['ymin'] * MM)
        ).astype('f8')
        sel = Lap(Vm, Fm).radius(sel, 5 * MM) > 0.5
        Rg = rot('Y', ga - g['from'])
        sh = np.array([np.sin(np.radians(ga)), 0, np.cos(np.radians(ga))]) * g['inward'] * MM
        Vg, Fg = compact(Vm, Fm[sel[Fm].all(1)])
        Vg, Fg, _ = drop_small(Vg, Fg, np.zeros((len(Fg), 3, 2)), 0.05)
        Vg, Fg, *_ = mend(Vg, Fg, np.zeros((len(Fg), 3, 2)), (0, 0, 1), 0.1 * MM, 1.2 * MM)
        Fm = np.concatenate([Fm, Fg + len(Vm)])
        Vm = np.concatenate([Vm, Vg @ Rg.T - sh])
        graft = (Rg, sh)
        log('graft', len(Fg), 'faces to', round(float(ga)), 'deg')
    tx, tf, tb = raster(UV, size)
    ok = ~gone[tf]
    tx, tf, tb = tx[ok], tf[ok], tb[ok]
    Rf = R.astype('f4')
    nm = im['normal'].reshape(-1, 3)[tx] * 2 - 1
    n = np.einsum('ij,ijk->ik', tb, Nc[tf].astype('f4'))
    t = np.einsum('ij,ijk->ik', tb, Tc[tf][..., :3].astype('f4'))
    b = np.cross(n, t) * Tc[tf][:, 0, 3:].astype('f4')
    objspace = (
        float((unit(nm[::50]) * n[::50]).sum(1).mean()) > 0.8
    )  # one Smithsonian file stores object-space normals in a tangent-space slot
    Nt = unit((nm if objspace else nm[:, :1] * t + nm[:, 1:2] * b + nm[:, 2:] * n) @ Rf.T).astype('f4')
    rep['scan_normals'] = 'object space' if objspace else 'tangent space'
    Pt = np.einsum('ij,ijk->ik', tb, V[F[tf]].astype('f4'))
    c = base.reshape(-1, 3)[tx]
    log(
        'raw surface',
        len(Fm),
        'triangles, size mm',
        (np.ptp(Vm, 0) / MM).round(1),
        'holes',
        len(info),
        'scan texels',
        len(tx),
    )
    return Vm, Fm, Pt, Nt, c.mean(1), (c[:, 0] - c[:, 2]) / np.maximum(c.max(1), 0.02), graft


def high_pass(cfg, Pt, Lt):
    """scan brightness against its own surroundings, so lamps, stains and dust go and pores stay; zero mean,
    unit spread"""
    gh = cfg.get('detail_reach', 1.6) * MM
    lo = Pt.min(0) - 2 * gh
    q = (Pt - lo) / gh
    dim = np.ceil(q.max(0)).astype(int) + 3
    i0 = np.floor(q).astype('i8')
    fr = q - i0
    W = np.zeros(dim.prod())
    G = np.zeros(dim.prod())
    c8 = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]

    def corner(a, b, c):
        return ((i0[:, 0] + a) * dim[1] + i0[:, 1] + b) * dim[2] + i0[:, 2] + c, np.abs(
            1 - a - fr[:, 0]
        ) * np.abs(1 - b - fr[:, 1]) * np.abs(1 - c - fr[:, 2])

    for a in c8:
        j, w = corner(*a)
        W += np.bincount(j, w, len(W))
        G += np.bincount(j, w * Lt, len(W))
    low = np.zeros(len(Pt))
    ws = np.zeros(len(Pt))
    for a in c8:
        j, w = corner(*a)
        low += w * G[j]
        ws += w * W[j]
    hp = Lt / np.maximum(low / np.maximum(ws, 1e-9), 0.04) - 1
    hp = np.clip(hp / max(np.std(np.clip(hp, -1, 1)), 1e-3), -3, 3)
    return (hp - hp.mean()).astype('f4')
