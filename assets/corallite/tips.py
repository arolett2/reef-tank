"""Turns every real branch end of a scanned colony into a smooth taper that an axial corallite can grow out of. Used by colony.py, which finds the ends, calls shape() and then places the cups on the new skin.
Edits POSITION, NORMAL, TANGENT and COLOR_0 g, a of <name>.glb and <name>-mid.glb in place; index, UVs and textures stay. What it replaces is kept in assets/<name>/before-tips*.npz, so a rerun starts from the scan again. A fresh coral_prep build carries no mark and replaces that file.
The end becomes a paraboloid, height = -r^2 / (2 A) below the apex: narrow at the corallite, as wide as the branch about 4 mm down. Units mm, glTF axes."""

import json, struct, pathlib, numpy as np
from meshkit import bvh, unit, smoothstep, lerp, vertex_normals, Lap, face_normals
from mathutils import kdtree

C0 = lambda R: np.clip(
    4.5 + 1.9 * (np.asarray(R) - 1.7), 4.5, 6.0
)  # mm from the apex down to the centre the end is reshaped about; a stout branch tapers over a longer way


class Glb:
    def __init__(s, p):
        s.p = p
        s.b = bytearray(p.read_bytes())
        n = struct.unpack('<I', s.b[12:16])[0]
        s.J = json.loads(s.b[20 : 20 + n])
        s.n = n
        g = s.J['meshes'][0]['primitives'][0]
        s.A = {k: s.view(i) for k, i in g['attributes'].items()}
        s.F = s.view(g['indices']).reshape(-1, 3).astype('i8')

    def view(s, i):
        a = s.J['accessors'][i]
        v = s.J['bufferViews'][a['bufferView']]
        k = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)[a['type']]
        return np.frombuffer(
            s.b,
            {5126: '<f4', 5121: 'u1', 5125: '<u4'}[a['componentType']],
            a['count'] * k,
            28 + s.n + v['byteOffset'],
        ).reshape(-1, k)

    def save(s):
        q = s.A['POSITION']
        a = s.J['accessors'][s.J['meshes'][0]['primitives'][0]['attributes']['POSITION']]
        a['min'], a['max'] = q.min(0).astype(float).tolist(), q.max(0).astype(float).tolist()
        s.J['asset'].setdefault('extras', {})['tips'] = 1
        j = json.dumps(s.J, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        d = bytes(s.b[20 + s.n :])
        s.p.write_bytes(
            struct.pack('<III', 0x46546C67, 2, 20 + len(j) + len(d))
            + struct.pack('<II', len(j), 0x4E4F534A)
            + j
            + d
        )


KEYS = ('POSITION', 'NORMAL', 'TANGENT', 'COLOR_0')


def restore(root, name):
    """the skin as coral_prep left it, back in the public files"""
    for lv in ('', '-mid'):
        m = Glb(root / f'public/assets/{name}/{name}{lv}.glb')
        f = root / f'assets/{name}/before-tips{lv}.npz'
        if m.J['asset'].get('extras', {}).get('tips'):
            z = np.load(f)
            for k in KEYS:
                m.A[k][z['i'] if k != 'COLOR_0' else slice(None)] = z[k]
            if not lv:
                rows(root, name, z['rows'])
            m.J['asset']['extras'].pop('tips')
            m.save()
            m = Glb(m.p)
            m.J['asset']['extras'].pop('tips')
            j = json.dumps(m.J, separators=(',', ':')).encode()
            j += b' ' * (-len(j) % 4)
            d = bytes(m.b[20 + m.n :])
            m.p.write_bytes(
                struct.pack('<III', 0x46546C67, 2, 20 + len(j) + len(d))
                + struct.pack('<II', len(j), 0x4E4F534A)
                + j
                + d
            )


def rows(root, name, new=None):
    """the polyp rows of <name>.bin; with `new`, write them"""
    j, b = root / f'public/assets/{name}/{name}.json', root / f'public/assets/{name}/{name}.bin'
    if new is not None:
        J = json.loads(j.read_text())
        J['layout']['polyps']['shape'] = [len(new), 8]
        j.write_text(json.dumps(J))
        b.write_bytes(new.astype('<f4').tobytes())
    return np.frombuffer(b.read_bytes(), '<f4').reshape(-1, 8).copy()


def carry(P, V, mv, V2, N2, F):
    """polyp rows follow the skin; the few that end up under a fold are dropped"""
    kd = kdtree.KDTree(len(V))
    [kd.insert(v, i) for i, v in enumerate(V)]
    kd.balance()
    T = bvh(V2 * 1e-3, F)
    out = []
    for r in P.astype('f8'):
        h = kd.find_n(r[:3] * 1e3, 4)
        w = np.array([1 / (0.05 + x[2]) for x in h])
        w /= w.sum()
        i = [x[1] for x in h]
        d = w @ mv[i]
        if np.linalg.norm(d) > 1e-3:
            q, fn, _, _ = T.find_nearest((r[:3] + d * 1e-3).tolist())
            fn = np.array(fn)
            m = unit(w @ N2[i])
            r[:3] = np.array(q) + fn * 2e-5
            r[4:7] = m if m @ fn > 0.5 else fn
        q = np.float32(r).astype('f8')
        h = T.ray_cast((q[:3] + q[4:7] * 4e-4).tolist(), q[4:7].tolist())
        if h[0] is None or np.array(h[1]) @ q[4:7] <= 0:
            out.append(r)
    return np.array(out, '<f4')


def branch_fit(p, d, P, N, kd, ray):
    """fit a branch to the skin below an end: axis = the direction its normals avoid, centre = where its normals meet. -> apex, axis, A, why-not"""
    c = p - d * 3.0
    for _ in range(5):
        m = np.array([i for _, i, _ in kd.find_range(c, 5.2)])
        q = P[m] - c
        al = q @ d
        R = q - al[:, None] * d
        la = np.linalg.norm(R, axis=1)
        k = (np.abs(al) < 2.4) & ((N[m] * R).sum(1) > 0.25 * la) & (np.abs(N[m] @ d) < 0.8)
        if k.sum() < 16:
            return None, 'thin'
        near = np.percentile(la[k], 35)
        w = k * np.exp(-(np.maximum(la / max(near, 0.8) - 1.15, 0) ** 2) / 0.05)
        n = N[m]
        W = w / w.sum()
        C = (n * W[:, None]).T @ n
        _, v = np.linalg.eigh(C)
        e = v[:, 0] * np.sign(v[:, 0] @ d + 1e-9)
        d = unit(0.55 * d + 0.45 * e) if e @ d > 0.5 else d
        t = unit(n - (n @ d)[:, None] * d)
        M = (W[:, None, None] * (np.eye(3) - t[:, :, None] * t[:, None, :])).sum(0)
        M += np.outer(d, d) + np.eye(3) * 0.03
        s = (W[:, None, None] * (np.eye(3) - t[:, :, None] * t[:, None, :]) @ (P[m] - c)[:, :, None]).sum(0)[
            :, 0
        ]
        s = np.linalg.solve(M, s - d * (d @ s))
        L = np.linalg.norm(s)
        c = c + s * min(1, 1.2 / max(L, 1e-6))
        h = ray(c + d * 9, -d)
        if h is None or (h - c) @ d < 0.3:
            return None, 'axis'
        c = h - d * 3.0
    q = P[m] - c
    al = q @ d
    R = q - al[:, None] * d
    la = np.linalg.norm(R, axis=1)
    k = (np.abs(al) < 1.8) & ((N[m] * R).sum(1) > 0.2 * la)
    if k.sum() < 12:
        return None, 'thin'
    x = unit(np.cross(d, [0.3, 0.9, 0.1]))
    y = np.cross(d, x)
    sec = ((np.arctan2(R[k] @ y, R[k] @ x) / np.pi + 1) * 8).astype(int) % 16
    r = np.array([np.percentile(la[k][sec == s], 30) if (sec == s).sum() > 0 else np.nan for s in range(16)])
    Rf = np.nanmedian(r)
    whole = np.mean(np.isfinite(r) & (r < 1.6 * Rf))
    ahead = ((al > 3.8) & (la < 2.6) & (N[m] @ d > -0.3)).mean()
    if whole < 0.62:
        return None, 'lobe'  # skin on too few sides: part of a fused plate, not a branch
    if Rf > 4.6:
        return None, 'fat'
    if ahead > 0.03:
        return None, 'inside'
    up = 0.55 + 0.30 * np.clip(Rf - 1.6, 0, 0.7)
    return (h + d * up, d, float(np.clip(Rf**2 / (2 * C0(Rf)), 0.50, 1.0)), Rf), ''


def shape(root, name, T, D, A, R, reach, blunt=(), seed=11):
    """T apex, D axis, A curvature, reach = how far down the tip colour runs. blunt = foil-thin spikes no cup can sit on: melted down. Reshapes both levels and repaints g (tip) and a (shade)"""
    T, D, A, reach = (np.asarray(x, 'f8') for x in (T, D, A, reach))
    C = C0(R)
    stout = smoothstep(2.1, 3.0, np.asarray(R, 'f8'))
    cen = T - D * C[:, None]
    kt = kdtree.KDTree(len(T))
    [kt.insert(c, i) for i, c in enumerate(cen)]
    kt.balance()
    prev = None
    for lv in ('', '-mid'):
        m = Glb(root / f'public/assets/{name}/{name}{lv}.glb')
        X = m.A['POSITION'].astype('f8') * 1e3
        N0 = m.A['NORMAL'].astype('f8')
        Cl = m.A['COLOR_0']
        _, first, inv = np.unique(
            np.round(X * 2000).astype('i8'), axis=0, return_index=True, return_inverse=True
        )
        inv = inv.reshape(-1)
        V = X[first]
        F = inv[m.F]
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        lap = Lap(V, F)
        Nv = vertex_normals(V, F)
        if prev is None:
            # daylight: share of the open sky above each end that nothing of the colony covers. Ends low under the plate stay body-coloured
            B = bvh(V, F)
            k = np.arange(48) + 0.5
            rr = np.sqrt(k / 48) * 0.80
            ph_ = np.pi * (1 + 5**0.5) * k
            sky_ = np.stack([rr * np.cos(ph_), np.sqrt(1 - rr * rr), rr * np.sin(ph_)], 1)
            lit = np.array(
                [
                    np.mean(
                        [B.ray_cast((T[i] + D[i] * 1.2).tolist(), q.tolist(), 90)[0] is None for q in sky_]
                    )
                    for i in range(len(T))
                ]
            )
            print('DAYLIGHT p5/25/50/75', np.percentile(lit, [5, 25, 50, 75]).round(2))
            lit = lerp(dict(hyacinthus=0.6).get(name, 0.10), 1, smoothstep(0.12, 0.62, lit))
            mv = np.zeros_like(V)
            ws = np.zeros(len(V))
            An = np.zeros_like(V)
            aw = np.zeros(len(V))
            for i in range(len(T)):
                j = np.where(((V - cen[i]) ** 2).sum(1) < (C[i] + 3.5) ** 2)[0]
                q = V[j] - cen[i]
                r = np.linalg.norm(q, axis=1)
                u = q / np.maximum(r, 1e-6)[:, None]
                co = u @ D[i]
                s2 = np.maximum(1 - co * co, 1e-6)
                goal = A[i] * (-co + np.sqrt(co * co + 2 * C[i] * s2 / A[i])) / s2
                goal = np.where(s2 < 1e-4, C[i], goal)
                w = smoothstep(np.cos(np.radians(108)), np.cos(np.radians(62)), co) * smoothstep(
                    -0.15, 0.25, (Nv[j] * u).sum(1)
                )
                far = 1 - smoothstep(1.55 + 0.2 * stout[i], 2.3 + 0.4 * stout[i], r / goal)
                w = w * far
                mv[j] += u * ((goal - r) * w * w)[:, None]
                ws[j] += w
                q2 = u * goal[:, None] - D[i] * C[i]
                la = q2 - (q2 @ D[i])[:, None] * D[i]
                k = w > aw[j]
                An[j[k]] = unit(D[i] + la / A[i])[k]
                aw[j[k]] = (w * (1 - smoothstep(2.0, 3.6, -(q2 @ D[i]))))[
                    k
                ]  # the shaped end's true normal, so skin and the axial's foot shade as one
            bw = np.zeros(len(V))
            for b in blunt:
                bw = np.maximum(bw, 1 - smoothstep(1.2, 3.0, np.linalg.norm(V - b, axis=1)))
            mw = np.zeros(len(V))
            for b in MELT.get(name, []):
                mw = np.maximum(mw, 1 - smoothstep(2.6, 4.6, np.linalg.norm(V - b, axis=1)))
            keep_ = 1 - np.clip(ws, 0, 1)
            bw = (bw * keep_)[:, None]
            mw = (mw * keep_)[:, None]
            Vs = V.copy()
            for k in range(240):
                Vs = Vs + 0.6 * (np.maximum(bw, mw) if k < 40 else mw) * (lap.avg(Vs) - Vs)
            bw = np.maximum(bw, mw)
            mv /= np.maximum(ws, 1e-6)[:, None]
            hold = smoothstep(0.75, 1.0, ws)[:, None]
            sm = lap.smooth(mv, 4)
            mv = lerp(sm, mv, hold) + (Vs - V)
            for _ in range(30):  # faces the move turned over: let their corners slide back into line
                t = (unit(face_normals(V + mv, F)) * unit(face_normals(V, F))).sum(1) < -0.2
                if not t.any():
                    break
                b = np.zeros(len(V))
                b[F[t]] = 1
                b = lap.smooth(lap.spread_max(b, 1), 1)[:, None]
                mv = mv + 0.6 * b * (lap.avg(V + mv) - V - mv)
            prev = (V, mv, An, aw, np.clip(1.5 * bw[:, 0], 0, 1))
            revive = prev[4]
        else:
            kd = kdtree.KDTree(len(prev[0]))
            [kd.insert(v, i) for i, v in enumerate(prev[0])]
            kd.balance()
            mv = np.zeros_like(V)
            An = mv.copy()
            aw = np.zeros(len(V))
            revive = aw.copy()
            for i, v in enumerate(V):
                h = kd.find_n(v, 4)
                w = np.array([1 / (0.05 + x[2]) for x in h])
                mv[i] = (prev[1][[x[1] for x in h]] * w[:, None]).sum(0) / w.sum()
                An[i] = prev[2][h[0][1]]
                aw[i] = prev[3][h[0][1]]
                revive[i] = prev[4][h[0][1]]
        V2 = V + mv
        changed = lap.spread_max((np.linalg.norm(mv, axis=1) > 1e-3).astype('f8'), 1) > 0
        N2 = vertex_normals(V2, F)
        aw = aw * smoothstep(0.3, 0.7, (An * N2).sum(1))
        N2 = unit(lerp(N2, An, aw[:, None]))
        part = np.clip(np.linalg.norm(mv, axis=1) / 0.12, 0, 1)
        part = np.maximum(lap.smooth(part, 2), aw)[inv][:, None]
        # tip colour: 1 at the end, gone 4-8 mm down, lower on some sides than on others
        L = np.full(len(V2), 40.0)
        own = np.zeros(len(V2), int)
        for i in range(len(T)):
            j = np.where(((V2 - T[i]) ** 2).sum(1) < 170)[0]
            q = V2[j] - T[i]
            al = -(q @ D[i])
            la = np.linalg.norm(q + al[:, None] * D[i], axis=1)
            l = np.where(
                (la < 3.4 + 0.12 * np.maximum(al, 0)) & (al > -1.5),
                np.hypot(np.maximum(al, 0), 0.45 * la) / reach[i],
                40,
            )
            k = l < L[j]
            L[j[k]] = l[k]
            own[j[k]] = i
        f = V2 / 1.9
        rg = np.random.default_rng(seed)
        ph = rg.uniform(0, 6.28, (6, 3))
        k3 = rg.normal(size=(6, 3))
        wob = sum(np.sin(f @ k3[a] + ph[a, 0]) for a in range(6)) / 6
        t = L * (1 + 0.30 * wob)
        tip = 1 - smoothstep(0.12, 1.0, t)
        tip = lap.smooth(np.clip(tip, 0, 1) * lit[own], 3)
        old = np.zeros(len(V))
        np.maximum.at(old, inv, Cl[:, 1] / 255.0)
        lone = smoothstep(1.1, 2.2, np.minimum(L, 3))
        g = np.maximum(tip, 0.30 * old * lone)
        live = np.zeros(len(V))
        np.maximum.at(live, inv, Cl[:, 0] / 255.0)
        sky = np.zeros(len(V))
        np.maximum.at(sky, inv, np.interp(Cl[:, 3] / 255.0, *SHADE[name]))
        sky = smoothstep(0.34, 0.74, lap.radius(sky, 1.3))
        g = (
            lap.smooth(g, 1) * smoothstep(0.02, 0.10, live) * lerp(0.12, 1, sky)
        )  # growing tips are pale only where they stand in the light
        # shade: the scan's occlusion was lifted in the depths (0.3 where a cosine-weighted 60 mm sky count gives 0.06); put the depths back
        a = Cl[:, 3] / 255.0
        curve = SHADE[name]
        a2 = np.interp(a, *curve)
        a2 = np.maximum(a2, 0.9 * part[:, 0] * smoothstep(0.3, 0.8, tip[inv]) * np.minimum(a * 1.15, 1))
        i = np.where(changed[inv])[0]
        more = {}
        if not lv:
            more['rows'] = rows(root, name)
            new = carry(more['rows'], V, mv, V2, N2, F)
            rows(root, name, new)
            print('ROWS', name, len(more['rows']), '->', len(new))
        np.savez_compressed(
            root / f'assets/{name}/before-tips{lv}.npz',
            i=i,
            **more,
            **{k: m.A[k][i] if k != 'COLOR_0' else m.A[k] for k in KEYS},
        )
        n = unit(lerp(N0, N2[inv], part))
        tg = m.A['TANGENT'].astype('f8')
        tt = tg[:, :3]
        tt = unit(tt - (tt * n).sum(1, keepdims=True) * n)
        ok = changed[inv]
        m.A['POSITION'][ok] = (V2[inv] * 1e-3)[ok]
        m.A['NORMAL'][ok] = n[ok]
        m.A['TANGENT'][ok, :3] = tt[ok]
        m.A['COLOR_0'][:, 1] = np.round(g[inv] * 255)
        m.A['COLOR_0'][:, 0] = np.maximum(m.A['COLOR_0'][:, 0], np.round(64 * revive[inv]))
        m.A['COLOR_0'][:, 3] = np.round(np.clip(a2, 0, 1) * 255)
        m.save()
        fl = (unit(face_normals(V2, F)) * unit(face_normals(V, F))).sum(1) < -0.2
        print(
            'SHAPE',
            name + lv,
            'ends',
            len(T),
            'moved',
            int(ok.sum()),
            'move mm p50/p95/max',
            np.percentile(np.linalg.norm(mv[changed], axis=1), [50, 95, 100]).round(2),
            'turned faces',
            int(fl.sum()),
            'shade p5/50',
            np.percentile(a2, [5, 50]).round(2),
        )


MELT = dict(
    hyacinthus=[
        [48.2, 67.0, 7.8],
        [11.2, 62.0, 16.1],
        [-15.4, 52.5, 47.5],
        [1.1, 68.8, 13.5],
        [-20.3, 46.6, 68.8],
    ]
)  # thin splinters the search does not see, found by eye; smoothed away and given living thickness
SHADE = dict(
    hyacinthus=(
        [0, 0.16, 0.23, 0.30, 0.42, 0.57, 0.71, 0.90, 1],
        [0, 0.05, 0.11, 0.18, 0.32, 0.50, 0.67, 0.89, 1],
    ),
    secale=(
        [0, 0.30, 0.36, 0.41, 0.49, 0.61, 0.75, 0.92, 1],
        [0, 0.06, 0.13, 0.20, 0.32, 0.50, 0.70, 0.90, 1],
    ),
)
