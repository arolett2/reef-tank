"""Museum scan -> living coral asset, as docs/ASSETS.md asks. One coral per run, a few minutes:

  Blender -b --factory-startup --python-exit-code 1 -P assets/common/coral_prep.py -- <name>

Settings live in assets/<name>/config.json. Lengths in configs are millimetres at final size. The scan is cut
free of its plinth, rebuilt as one smooth surface through a distance field (which removes folds, flakes and
facets), clothed in tissue, given a new texture atlas, and the scan's own fine detail is carried across by
position. Optional steps, each switched on by its own key: `root` grows a foot onto the rock the coral stands
on (root.py; run ground.py first), `droop` lets the rim hang down to it, `tone` paints soft patches of
lighter and darker tissue. Then render the evidence with assets/common/turntable.py."""

import sys, json, time, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cups import *
from detail import *
from export import *
from flesh import *
from root import Droop, Root
from scan import *
from skin import *


def build(name):
    cfg = json.loads((ROOT / f'assets/{name}/config.json').read_text())
    out = ROOT / f'public/assets/{name}'
    out.mkdir(parents=True, exist_ok=True)
    rep = {}
    sk = cfg['skin']
    pc = cfg['polyps']
    f = cfg['form']
    Vm, Fm, Pt, Nt, Lt, St, graft = free_the_coral(cfg, rep)
    root = Root(name, cfg['root']) if 'root' in cfg else None
    dead_foot = root is not None and root.dead
    fall = None
    if 'droop' in cfg:
        fall = Droop(Vm, cfg['droop'], root.ground)
        Vm = fall(Vm)
        for i in range(0, len(Pt), 2000000):
            Pt[i : i + 2000000] = fall(Pt[i : i + 2000000])
        q = cfg['cups']
        q['not_in'] = [[*fall([b[:3]], 1)[0], *b[3:]] for b in q.get('not_in', [])]
        q['add'] = [[fall([b[0]], 1)[0].tolist(), *b[1:]] for b in q.get('add', [])]
        [c.update(c=fall([c['c']], 1)[0].tolist()) for c in cfg.get('carve', [])]
    raw = bvh(Vm, Fm)
    hp = high_pass(cfg, Pt, Lt)
    # scan normals: keep only what they add below `relief` mm; the larger form comes from the mesh, which is
    # smooth where the scan was faceted
    sub = np.random.default_rng(3).random(len(Pt)) < min(1, 5e6 / len(Pt))
    Hv = pc.get('voxel', 0.2) * MM
    cl = Cloud(Pt[sub].astype('f8'), Hv, N=Nt[sub], L=Lt[sub], S=St[sub])
    cl.N = unit(cl.N)
    key = np.floor((Pt - cl.org) / Hv).astype('i8') + 4
    key = (key[:, 0] * cl.dim[1] + key[:, 1]) * cl.dim[2] + key[:, 2]
    j = np.minimum(np.searchsorted(cl.k, key), cl.n - 1)
    D = (
        Nt
        - unit(cl.blur(cl.N, max(1, round(2 * (sk['relief'] / pc.get('voxel', 0.2)) ** 2)))).astype('f4')[j]
    )
    D *= np.minimum(1, sk.get('steepest', 0.9) / np.maximum(np.linalg.norm(D, axis=1)[:, None], 1e-6))
    del key, j
    log('scan detail split off,', cl.n, 'cells')
    fine = Hash(Pt, sk.get('cell', 0.15) * MM, np.column_stack([D, hp]))
    rough = Hash(cl.P, 0.5 * MM, np.column_stack([cl.S, cl.L]))
    del Pt, Nt, Lt, St, D, hp
    log('look-up tables')
    V, F = clothe(cfg, Vm, Fm, root=root)
    near = [raw.find_nearest(p) for p in V.tolist()]
    onraw = np.array([x[0] for x in near])
    sat, w = rough.get(onraw)
    sat = np.where(w > 0, sat[:, 0], 0)
    cups = None
    mouth = np.zeros(len(V))
    if 'cups' in cfg:
        q = cfg['cups']
        Vq, Fq = close_open(Vm, Fm, q['voxel'], q['close'], 0)
        S = Field(Vq, Fq, q['voxel'], 3 * q['voxel'] + 2 * q['round'])
        S.smooth(q['round'])
        Vq, Fq = biggest(*S.mesh())
        aq = occlusion(Vq, vertex_normals(Vq, Fq), bvh(Vq, Fq), 30 * MM, 16)
        cups, _ = find_cups(
            Vq, Fq, q['reach'], q['persist'], q['area'], aq, q.get('open', 0), q.get('long', 1.9)
        )
        taken = np.zeros(len(Vq), bool)
        taken[np.concatenate([c['verts'] for c in cups])] = True
        if 'shallow' in q:
            cups += [
                c
                for c in find_cups(
                    Vq, Fq, q['reach'], q['shallow'], q['area'], aq, q.get('open', 0), q.get('long', 1.9)
                )[0]
                if not taken[c['verts']].any()
            ]  # second look for shallow cups, only where the first found none
        T = bvh(V, F)
        kq = kdtree(Vq)
        for c in cups:
            c['rim'] = 2.0 + max(0, ((Vq[c['verts']] - c['centres'][0]) @ c['axis']).max() / MM)
        if 'sat_min' in q:
            kv = kdtree(V[::4])
            s4 = Lap(V, F).radius(sat, 3.0 * MM)[::4]
            cups = [c for c in cups if s4[kv.find(c['centres'][0].tolist())[1]] > q['sat_min']]
        # below a real cup the raw skeleton is right there; below a closed-over gap between cups it is far down
        if 'drop' in q:

            def drop(c):
                i = c['verts'][:: max(1, len(c['verts']) // 40)]
                return np.median(
                    [
                        (lambda h: 99 if h[0] is None else h[3] / MM)(
                            raw.ray_cast((p + c['axis'] * MM * 0.5).tolist(), (-c['axis']).tolist())
                        )
                        for p in Vq[i]
                    ]
                )

            cups = [c for c in cups if drop(c) < q['drop']]
        if root and not root.on_sand:
            cups = [
                c
                for c in cups
                if root.above_ground(np.array(c['centres'])).min() > cfg['root'].get('cups', 2.5)
            ]  # cups the lip has grown over
        for b in q.get('not_in', []):
            cups = [c for c in cups if (((c['centres'][0] / MM - b[:3]) / np.array(b[3:])) ** 2).sum() > 1]
        if 'down' in q:
            cups = [c for c in cups if c['axis'][1] > q['down']]  # hollows on the underside of a stalk
        if 'above' in q:
            cups = [
                c
                for c in cups
                if c['centres'][0][1] + (fall.drop(c['centres'][0][None] / MM)[0] * MM if fall else 0)
                > q['above'] * MM
            ]
        Tq = bvh(Vq, Fq)
        for p, ax, long_dir, semi in q.get(
            'add', []
        ):  # cups with a broken rim, picked by hand: centre, axis, long direction (mm)
            ax = unit(np.array(ax, 'f8'))
            h = Tq.ray_cast((np.array(p) * MM + ax * 15 * MM).tolist(), (-ax).tolist())
            assert h[0] is not None
            p = np.array(h[0])
            u = np.array(long_dir, 'f8')
            u = unit(u - (u @ ax) * ax)
            vs = np.array([x[1] for x in kq.find_range(p.tolist(), semi[0] * MM)])
            cups.append(
                dict(
                    verts=vs,
                    centres=[p],
                    axis=ax,
                    semi=(semi[0] * MM, semi[1] * MM),
                    dir=u,
                    rim=2.0 + max(0, ((Vq[vs] - p) @ ax).max() / MM),
                )
            )
        if 'swell' in cfg:  # now that the cups are known, build the surface again with a cushion on each
            for c in cups:
                c['pts'] = Vq[c['verts']]
            V, F = clothe(cfg, Vm, Fm, cups, root)
            T = bvh(V, F)
            near = [raw.find_nearest(p) for p in V.tolist()]
            onraw = np.array([x[0] for x in near])
            sat, w = rough.get(onraw)
            sat = np.where(w > 0, sat[:, 0], 0)
            for c in cups:
                h = [
                    T.ray_cast((p + c['axis'] * 9 * MM).tolist(), (-c['axis']).tolist()) for p in c['centres']
                ]
                c['centres'] = [p if x[0] is None else np.array(x[0]) for p, x in zip(c['centres'], h)]
                c['rim'] = cfg['swell']['dish'] + 3
            rep['cushion_mm'] = np.percentile([c['R'] / MM for c in cups], [0, 50, 100]).round(1).tolist()
            log('cushions', rep['cushion_mm'])
        cv = np.concatenate([c['pad'] if 'pad' in c else Vq[c['verts']] for c in cups])
        kc = kdtree(cv)
        tocup = np.array([kc.find(p)[2] for p in V.tolist()]) / MM
        rep['cups'] = len(cups)
        log('cups', len(cups), 'surface', len(Fq))
    dead = dead_field(cfg, V, F, sat)
    dc = cfg.get('dead', {})
    if cups is not None and 'far' in dc:
        l = Lap(V, F)
        bare = smoothstep(dc['far'] - 1.5, dc['far'] + 1.5, tocup + 1.5 * waves((V / MM).T, 9, 31, 20))
        if 'share' in dc:
            bare = smoothstep(
                dc['share'] - 0.08,
                dc['share'] + 0.08,
                l.radius((tocup > dc['far']).astype('f8'), dc['over'] * MM)
                + 0.06 * waves((V / MM).T, 9, 31, 20),
            )  # mostly cupless country, not the odd gap
        for b in dc.get('alive', []):
            bare = np.minimum(bare, smoothstep(b[3] - 2, b[3] + 2, np.linalg.norm(V / MM - b[:3], axis=1)))
        dead = np.maximum(dead, l.radius(bare, MM))
    if root:
        dead = root.dead_share(V, F, dead)
    if cups is not None and 'keep' in dc and not (root and root.on_sand):
        dead = dead * smoothstep(*dc['keep'], tocup)  # a polyp is alive however low it sits
    lp = Lap(V, F)
    N = vertex_normals(V, F)
    live = 1 - dead
    back = onraw - V
    bl = np.linalg.norm(back, axis=1)[:, None]
    back *= np.minimum(1, 1.2 * MM / np.maximum(bl, 1e-9))
    V = V + back * (dead * dc.get('sharp', 0.7))[:, None] + N * (live * cfg['push'] * MM)[:, None]
    X = (V / MM).T
    V = (
        V
        + N
        * ((waves(X, 5, 41) * 0.55 + waves(X, 2.2, 42) * 0.25) * dead * dc.get('rough', 0.4) * MM)[:, None]
    )
    V = lp.smooth(V, 1, 0.3)
    if dead_foot:
        N = vertex_normals(V, F)
        V = V + N * (root.relief(V, unit(lp.radius(N, 2 * MM))) * dead * MM)[:, None]
    rep['dead_share'] = round(float(np.average(dead)), 3)
    if 'valleys' in cfg:
        open_skin = live
        if root and 'calm' in cfg['root']:  # no cups are cut into the lip itself
            open_skin = live * smoothstep(*cfg['root']['calm'], root.above_ground(V))
        V = cut_valleys(V, F, cups, open_skin, cfg['valleys'], rep)
    if 'swell' in cfg:  # each cushion is gathered into soft lobes
        cid = np.concatenate([np.full(len(c['pad']), i) for i, c in enumerate(cups)])
        kc = kdtree(cv)
        own = np.array([cid[kc.find(p)[1]] for p in V.tolist()])
        N = vertex_normals(V, F)
        w = cfg['swell']
        for i, c in enumerate(cups):
            g = np.where(own == i)[0]
            V[g] += (
                N[g]
                * (
                    (
                        folds(c, V[g], w['lobe'][0], i)[0] * w['lobe'][1]
                        + folds(c, V[g], w['pleat'][0], i + 50)[0] * w['pleat'][1]
                    )
                    * live[g]
                    * MM
                )[:, None]
            )
        V = lp.smooth(V, 1, 0.3)
    if 'mouths' in cfg:
        V, mouth = mouth_discs(V, F, cups, cfg['mouths'], rep)
    if 'taper' in cfg:
        V = taper_tips(V, F, cfg['taper'], rep)
    N = vertex_normals(V, F)
    lp = Lap(V, F)
    log('clothed')
    # triangles go where a viewer looks: open to the front, curved, alive
    im = cfg.get('importance', {})
    vis = seen(V, F)
    bump = smoothstep(
        *im.get('curve', [0.1, 0.5]), lp.smooth(((V - lp.radius(V, 2 * MM)) * N).sum(1), 2) / MM
    )
    want = np.clip(
        0.03 + np.clip(vis * 1.3, 0, 1) * (0.22 + 0.75 * np.maximum(bump, im.get('mouth', 0.8) * mouth)), 0, 1
    ) * (1 - 0.6 * dead)
    want = np.maximum(want, dc.get('trim', 0) * 4 * dead * (1 - dead) * np.clip(vis * 2 + 0.3, 0, 1))
    rep['seen_share'] = round(float(np.mean(vis > 0.3)), 3)
    Vh, Fh = collapse(V, F, cfg['close'], want, im.get('k', 2))
    Vh, Fh = biggest(Vh, Fh)
    tree0 = bvh(V, F)
    Vh = even_out(Vh, Fh, tree0, im.get('even', 3))
    assert (edges(Fh)[2] == 2).all(), 'open or shared edges'
    assert volume(Vh, Fh) > 0, 'inside out'
    rep['close'] = len(Fh)
    log('close level', len(Fh))
    lh = Lap(Vh, Fh)
    tree = bvh(Vh, Fh)
    kv = kdtree(V)
    kvh = kdtree(Vh)
    nv = np.array([kv.find(p)[1] for p in Vh.tolist()])
    Nh = unit(vertex_normals(Vh, Fh) + N[nv])
    dh = dead[nv]
    mh = mouth[nv]
    vh = vis[nv]
    e = lh.L / MM
    a = vh[lh.e].mean(1)
    rep['edge_mm'] = dict(
        front=round(float(np.median(e[a > 0.5])), 2), hidden=round(float(np.median(e[a < 0.1])), 2)
    )
    log('median edge mm', rep['edge_mm'])
    th = thickness(Vh, Nh, tree)
    ao = ao_raw = occlusion(Vh, Nh, tree, cfg.get('ao_reach', 30) * MM)
    log('rays done')
    r = f['scale'] * MM
    bigw = ((V - lp.radius(V, r)) * unit(lp.radius(N, r * 0.5))).sum(1) / r
    tips = np.zeros(0, int)
    along = None  # shape is measured on the working mesh, whose triangles are even
    if 'tip' in f:
        tw, aw = branch_tips(V, F, lp, N, f['tip_gap'] * MM, 4 * MM)
        along = aw[nv]
        tips = np.unique([kvh.find(p)[1] for p in V[tw[dead[tw] < 0.3]].tolist()])
        d = np.minimum(geodesic(len(Vh), lh.e, lh.L, tips, f['tip'] * 2 * MM), f['tip'] * 2 * MM)
        g = 1 - smoothstep(0, f['tip'] * MM, d)
        rep['tips'] = len(tips)
    else:
        g = lp.radius(smoothstep(*f['edge'], bigw), 0.5 * MM)[nv]
    g = lh.smooth(g, f.get('soft', 2)) * (1 - dh)
    pit = lp.radius(smoothstep(*f['pit'], -bigw), 0.5 * MM)[nv] * (1 - dh)
    rep['shape_pct'] = np.percentile(bigw, [1, 5, 25, 50, 75, 95, 99]).round(3).tolist()
    if cups is not None and 'cup_pit' in f:  # inside a cup only: gaps between cups are not mouths
        pit = pit * 0
        kd = kdtree(Vh)
        for c in cups:
            A, B = c['semi']
            for p in c['centres']:
                q = np.array([x[1] for x in kd.find_range(p.tolist(), max(A, B) * 1.2)], int)
                d = Vh[q] - p
                e = np.sqrt((d @ c['dir'] / A) ** 2 + (d @ np.cross(c['axis'], c['dir']) / B) ** 2)
                pit[q] = np.maximum(
                    pit[q],
                    (1 - smoothstep(*f['cup_pit'], e)) * (Nh[q] @ c['axis'] > 0) * f.get('cup_deep', 0.75),
                )
        pit = np.maximum(lh.smooth(pit, 2), mh) * (1 - dh)
    if f.get('pit_top'):
        pit = f['pit_top'] * pit ** f.get(
            'pit_pow', 1.0
        )  # so that the green fades over the whole wall instead of filling the floor evenly
    if 'vary' in sk:
        g = np.clip(g * np.random.default_rng(31).uniform(*sk['vary'], len(cups))[own[nv]], 0, 1)
        g = lh.smooth(g, 3)
    # polyps
    rng = np.random.default_rng(5)
    fa = np.linalg.norm(face_normals(Vh, Fh), axis=1)

    def scatter_on(n):
        fi = rng.choice(len(Fh), n, p=fa / fa.sum())
        w = rng.dirichlet((1, 1, 1), n)
        return np.einsum('ij,ijk->ik', w, Vh[Fh[fi]]), fi, w

    nn = None
    it = lambda mm: max(1, round(2 * (mm / pc['voxel']) ** 2))
    if pc['find'] == 'mouth':  # dark, hollow, lipped spots of the scan
        Dn = cl.N - unit(cl.blur(cl.N, it(pc['wide'])))
        Ls = cl.blur(cl.L, it(pc['small']))
        Lw = cl.blur(cl.L, it(pc['wide']))
        z = lambda x: x / np.sqrt(np.mean(x * x))
        sc = cl.blur(
            pc['dark'] * z((Lw - Ls) / np.maximum(Lw, 0.03))
            + pc['hole'] * z(-cl.relief(Dn, it(pc['small'])))
            + pc['lip'] * z(cl.relief(Dn, it(pc['wide'] * 0.6))),
            1,
        )
        pk = np.where(cl.peaks(sc, 2) & (sc > pc['level']) & (cl.c > 1))[0]
        P = cl.P[pk[thin_out(cl.P[pk], sc[pk], pc['gap'] * MM)]]
        if graft:
            Q = P @ graft[0].T - graft[1]
            P = np.concatenate([P, Q[[x[3] < 0.6 * MM for x in (tree.find_nearest(p) for p in Q.tolist())]]])
            P = P[thin_out(P, rng.random(len(P)), pc['gap'] * MM)]
        rad = np.full(len(P), pc['r'] * MM)
    elif (
        pc['find'] == 'cup'
    ):  # one per cup, two or more in a long one: look down the cup's axis and take the first surface met
        P, rad, nn = [], [], []
        for c in cups:
            A, B = c['semi']
            s = pc['share'] * np.sqrt(A * B)
            for p in c['centres']:
                found = None
                for up in (
                    c['rim'] + 6,
                    6,
                    4,
                    2.5,
                    1.5,
                    3,
                    5,
                    8,
                ):  # a neighbour may overhang: then start lower
                    h = tree.ray_cast((p + c['axis'] * up * MM).tolist(), (-c['axis']).tolist())
                    if (
                        h[0] is None
                        or h[1].dot(c['axis'].tolist()) <= 0
                        or np.linalg.norm(np.array(h[0]) - p) > pc.get('drop', 6) * MM
                    ):
                        continue
                    n = c['axis']
                    q = tree.ray_cast((np.array(h[0]) + n * 0.4 * MM).tolist(), n.tolist())
                    if q[0] is None or q[1].dot(n.tolist()) <= 0:
                        found = h
                        break
                if not found:
                    rep['cups_covered'] = rep.get('cups_covered', 0) + 1
                    continue
                P.append(np.array(found[0]))
                rad.append(np.clip(s, pc['r'][0] * MM, pc['r'][1] * MM))
                nn.append(c['axis'])
        order = np.argsort(-np.array(rad))
        # neighbours that share one floor: the larger stays, and the rest shrink until discs only touch
        keep = []
        for i in order.tolist():
            if all(np.linalg.norm(P[i] - P[j]) > pc.get('apart', 0.72) * (rad[i] + rad[j]) for j in keep):
                keep.append(i)
        rep['crowded_dropped'] = len(P) - len(keep)
        P, rad, nn = [P[i] for i in keep], [rad[i] for i in keep], [nn[i] for i in keep]
        rad = [
            min(
                r,
                max(
                    0.55 * r,
                    r * min([np.linalg.norm(P[i] - P[j]) / (r + rad[j]) for j in range(len(P)) if j != i]),
                ),
            )
            for i, r in enumerate(rad)
        ]
        P, rad, nn = np.array(P), np.array(rad), np.array(nn)
        assert rep.get('cups_covered', 0) <= 0.06 * len(P), (
            f"{rep.get('cups_covered')} of {len(P)} cups without a point"
        )
    elif pc['find'] == 'margin':  # Pavona: rows parallel to the leaf margin
        margin = np.where((g > 0.55) & (dh < 0.3))[0]
        along = geodesic(len(Vh), lh.e, lh.L, margin)
        along[~np.isfinite(along)] = 0
        along = lh.smooth(along, 4)
        P, fi, w = scatter_on(260000)
        a = (along[Fh[fi]] * w).sum(1) / MM / pc['rows']
        ph = np.abs((a % 1) - 0.5)
        k = (ph < 0.12) & (a > 0.3)
        P, ph = P[k], ph[k]
        k = thin_out(P, -ph + rng.random(len(P)) * 0.02, pc['gap'] * MM)
        P = P[k]
        rad = rng.uniform(*pc['r'], len(P)) * MM
    rep['found'] = len(P)
    if 'fill_gap' in pc:  # worn or shaded skin where the scan shows no cup: continue the pattern
        Q, fi, w = scatter_on(120000)
        kd = kdtree(P)
        far = np.array([kd.find(p)[2] for p in Q.tolist()]) > pc['fill_gap'] * MM
        far &= face_normals(Vh, Fh)[fi, 1] / fa[fi] > pc.get('fill_up', -0.35)
        Q = Q[far]
        Q = Q[thin_out(Q, rng.random(len(Q)), pc['fill_gap'] * MM)]
        rep['inferred'] = len(Q)
        P = np.concatenate([P, Q])
        rad = np.concatenate([rad, np.full(len(Q), pc['r'] * MM)])
    if 'rows' in pc and pc['find'] == 'mouth':
        P = into_rows(P, Vh, Fh, along, tree, pc['rows'] * MM)
    na = 0
    if pc.get('axial'):  # Acropora: one larger polyp on the end of every branch
        A = Vh[tips]
        kd = kdtree(A)
        far = np.array([kd.find(p)[2] for p in P.tolist()]) > pc['axial'] * 1.7 * MM
        P = np.concatenate([A, P[far]])
        rad = np.concatenate([np.full(len(A), pc['axial'] * MM), rad[far]])
        na = len(A)
    h = [tree.find_nearest(p) for p in P.tolist()]
    hit = np.array([x[2] for x in h])
    moved = np.array([x[3] for x in h])
    P = np.array([x[0] for x in h])
    Nf = lh.smooth(Nh, 2)
    if nn is None:
        nn = unit(Nf[Fh[hit]].mean(1))
    if na:
        nn[:na] = unit(
            unit(Vh - lh.radius(Vh, 3 * MM))[tips] + 0.25 * nn[:na]
        )  # tips face along their branch

    def buried(P, nn):  # a ray from just above the point must not meet the inside of the skin
        bad = np.zeros(len(P), bool)
        for i in range(len(P)):
            h = tree.ray_cast((P[i] + nn[i] * 0.4 * MM).tolist(), nn[i].tolist())
            bad[i] = h[0] is not None and h[1].dot(nn[i].tolist()) > 0
        return bad

    bad = buried(P, nn)
    rep['buried_dropped'] = int(bad.sum())
    if cups is not None:
        assert not bad.any(), f'{bad.sum()} cup points start inside the mesh'
    ok = ~bad & (dh[Fh[hit]].mean(1) < 0.35)
    if cups is None:
        ok &= (
            (ao[Fh[hit]].mean(1) > pc.get('open', 0.12))
            & (P[:, 1] > pc.get('above', 2) * MM)
            & (moved < 2 * MM)
            & (lh.radius(th, 2 * MM)[Fh[hit]].mean(1) < pc.get('max_thick', 99) * MM)
        )
    if root and cups is None:
        y1 = Vh[:, 1].max()
        ok &= (1 - smoothstep(0.10 * y1, 0.30 * y1, P[:, 1])) * (
            1 - smoothstep(0.45, 0.75, ao[Fh[hit]].mean(1))
        ) < 0.4  # where the app paints old crust no polyp stands
    first = np.arange(len(P)) < na
    rep['axial'] = int((ok & first).sum())
    P, rad, nn, first = P[ok], rad[ok], nn[ok], first[ok]
    o = np.random.default_rng(11).permutation(len(P))
    o = np.concatenate([o[first[o]], o[~first[o]]])
    P, rad, nn = P[o], rad[o], nn[o]
    poly = np.column_stack([P, rad, nn, rng.random(len(P))]).astype('<f4')
    rep['polyps'] = len(poly)
    d = kdtree(P)
    rep['polyp_gap_mm'] = round(float(np.median([d.find_n(p, 2)[1][2] for p in P[:3000].tolist()])) / MM, 2)
    log('polyps', len(poly), 'median gap mm', rep['polyp_gap_mm'])
    if 'low_ao' in f:
        y0, y1, a0 = f['low_ao']
        ao = np.maximum(
            ao, a0 * (1 - smoothstep(y0, y1, Vh[:, 1] / MM)) * (1 - dh)
        )  # the app reads dark and low as old crust; low living cups are not
    if 'low_ao_root' in f:
        k0, k1, a0 = f['low_ao_root']
        ao = np.maximum(ao, a0 * (1 - smoothstep(k0, k1, root.above_ground(Vh))) * (1 - dh))
    if 'tone' in cfg:
        q = cfg['tone']
        dark = np.random.default_rng(q.get('seed', 4)).permutation(np.linspace(0, 1, len(cups))) ** q.get(
            'pow', 1.2
        )
        dv = lh.smooth(dark[own[nv]], 10)
        hi = smoothstep(20, 31, Vh[:, 1] / MM)
        ao = ao * (1 - q['shade'] * dv * hi)
    red = np.maximum(th / (10 * MM), 0.06) * (1 - smoothstep(0.25, 0.75, dh))
    if 'fade' in dc:
        l1 = 1 - dh
        red = np.where(
            l1 < 0.04,
            0,
            np.minimum(
                np.maximum(th / (10 * MM), 0.06),
                np.where(l1 < 0.7, dc['fade'] * l1 / 0.7, dc['fade'] + (l1 - 0.7) * 3),
            ),
        )  # thin skin over a wide strip, then bare
    C = np.column_stack([red, g, pit, ao])  # red 0 = dead: living tissue never goes below .06
    # atlas and textures
    size = 4096
    Uh, nc, use = unwrap(Vh, Fh)
    Uh = np.clip(Uh, 0, 1)
    texel = np.sqrt(fa.sum() / 2 / use) / size
    rep.update(charts=int(nc), atlas_use=round(use, 3), texel_mm=round(texel / MM, 4))
    log('atlas', nc, 'charts', round(use, 3), 'used, texel mm', rep['texel_mm'])
    tx, tf, tb = raster(Uh, size)
    _, u1 = np.unique(tx, return_index=True)
    tx, tf, tb = tx[u1], tf[u1], tb[u1]
    near = np.array([(lambda x: (*x[0], x[3]))(raw.find_nearest(p)) for p in Vh.tolist()])
    G = lambda A: np.einsum('ij,ijk->ik', tb, A[Fh[tf]].astype('f4'))
    g1 = lambda a: (tb * a[Fh[tf]].astype('f4')).sum(1)
    Px = G(Vh)
    Nx = unit(G(Nh))
    Qx = G(near[:, :3])
    far = g1(near[:, 3]) / MM
    dx = g1(dh)
    mx = g1(mh)
    smooth_n = Hash(V, 0.45 * MM, N)
    nf, w = smooth_n.get(Px)
    nf = unit(nf)
    bad = (w < 0.05) | ((nf * Nx).sum(1) < 0.5)
    nf[bad] = Nx[bad]
    del smooth_n
    log('texels', len(tx))
    val, w = fine.get(Qx)
    fade = np.clip(w / 0.15, 0, 1) * (1 - smoothstep(sk.get('trust', 1.2), sk.get('trust', 1.2) * 2, far))
    if graft:
        m = np.where(w < 0.02)[0]
        v2, w2 = fine.get(((Qx[m] + graft[1]) @ graft[0]).astype('f4'))
        v2[:, :3] = v2[:, :3] @ graft[0].T
        val[m] = v2
        fade[m] = np.clip(w2 / 0.15, 0, 1)
    gain = sk['gain'] * (1 - dx) + sk.get('dead_gain', 1.0) * dx
    dn = val[:, :3] * (gain * fade)[:, None]
    dt = np.float32(sk.get('detail', 0.11)) * val[:, 3] * fade * (sk.get('detail_live', 1.0) * (1 - dx) + dx)
    del val, Qx
    for wave, h, tone in sk.get('grain', []):
        v, s = Grain(wave, int(wave * 100)).at(Px / MM)
        dn -= s * (h * (1 - 0.5 * dx))[:, None]
        dt += tone * v
    for wave, h, tone in sk.get('blister', []):
        v, s = Grain(wave, int(wave * 100) + 7).at(Px / MM)
        v = np.maximum(v, 0)
        dn -= s * (h * 2 * v * (1 - dx))[:, None]
        dt += tone * (v * v - 0.5) * (1 - dx)
    if 'swell' in cfg:  # fine radial folds from the disc over the rim
        ot = own[nv][Fh[tf, tb.argmax(1)]]
        for wave, h, tone in sk['folds']:
            for i, c in enumerate(cups):
                g = np.where(ot == i)[0]
                v, s, _ = folds(c, Px[g].astype('f8'), wave, i + wave)
                k = 1 - dx[g]
                dn[g] -= (s * (h * k)[:, None]).astype('f4')
                dt[g] += (tone * v * k).astype('f4')
        rt = np.random.default_rng(32).uniform(-1, 1, len(cups)) * sk.get('each', 0)
        wall = smoothstep(-0.45, 0.1, -(Nh * np.array([c['axis'] for c in cups])[own[nv]]).sum(1)) * 0.8
        skirt = smoothstep(0.5, 2.5, tocup[nv] - np.array([c['R'] for c in cups])[own[nv]] / MM)
        wx = g1(lh.smooth(wall * (1 - skirt), 2))
        sx = g1(lh.smooth(skirt * (1 - smoothstep(0.5, 0.85, np.abs(Nh[:, 1]))), 2))
        wave, h, tone = sk.get('costae', (2, 0, 0))
        for i, c in enumerate(cups):
            g = np.where(ot == i)[0]
            v, s = costae(c, Px[g].astype('f8'), wave, i)
            k = (1 - dx[g]) * wx[g]
            dn[g] -= (s * (h * k)[:, None]).astype('f4')
            dt[g] += (tone * v * k + rt[i] * (1 - dx[g])).astype('f4')
        if h:  # below the cushions the ribs run straight down the wall
            Q = Px / MM
            c0 = Vh[Vh[:, 1] < 35 * MM].mean(0) / MM
            x, z = Q[:, 0] - c0[0], Q[:, 2] - c0[2]
            r = np.maximum(np.hypot(x, z), 8)
            m = round(2 * np.pi * 48 / wave)
            ph = m * np.arctan2(z, x) + 1.3 * Grain(9, 77).at(Q)[0]
            tz = 2 * np.pi * Q[:, 1] / 1.7 + np.floor(ph / (2 * np.pi) + 0.5) * 2.4
            k = sx * (1 - dx) * (1 - smoothstep(0.5, 1.2, 25 / r - 0.5))
            a = h * k
            sl = -a * np.sin(ph) * (1 + 0.35 * np.cos(tz)) * m / r
            dn -= np.stack(
                [
                    -z / r * sl,
                    -a * np.maximum(np.cos(ph), 0) * 0.35 * np.sin(tz) * 2 * np.pi / 1.7,
                    x / r * sl,
                ],
                1,
            ).astype('f4')
            dt += (tone * np.cos(ph) * (1 + 0.35 * np.cos(tz)) * k).astype('f4')
    for wave, tone in sk.get('mottle', []):
        dt += (tone * Grain(wave, int(wave * 100) + 3).at(Px / MM)[0] * (1 - dx)).astype('f4')
    if 'septa' in sk:  # Goniastrea: blades climb from every mouth over the crest to meet the neighbour's
        q = sk['septa']
        cc = np.concatenate([c['centres'] for c in cups]).astype('f8')
        ax = np.array([c['axis'] for c in cups for _ in c['centres']])
        kc = kdtree(cc)
        vo = np.array([kc.find(p)[1] for p in Vh.tolist()])
        o3 = vo[Fh[tf]]
        best = np.full(len(tx), 1e9, 'f4')
        bo = o3[:, 0].copy()
        for k in range(3):
            r2 = np.linalg.norm(Px - cc[o3[:, k]], axis=1)
            m = r2 < best
            best[m] = r2[m]
            bo[m] = o3[m, k]
        for s0 in range(0, len(tx), 4000000):
            z = slice(s0, s0 + 4000000)
            o = bo[z]
            a = ax[o]
            u1, u2 = frame(a)
            v = Px[z] - cc[o]
            v = v - (v * a).sum(1)[:, None] * a
            d = np.maximum(np.linalg.norm(v, axis=1), 1e-9) / MM
            ph = np.arctan2((v * u2).sum(1), (v * u1).sum(1)) * q['n'] + o % 7
            e = smoothstep(0.35, 0.9, d) * (1 - smoothstep(*q.get('reach', [3.2, 4.5]), d)) * (1 - dx[z])
            cr = np.cross(a, v / MM) / d[:, None]
            dn[z] -= (cr * (-e * q['h'] * q['n'] * np.sin(ph) / d)[:, None]).astype('f4')
            dt[z] += (q['tone'] * np.cos(ph) * e).astype('f4')
    v, s = Grain(1.4, 9).at(Px / MM)
    q = dx * (1 - fade) + 0.35 * dx
    dn -= s * (0.12 * q)[:, None]
    dt += 0.07 * v * q  # bare rock the scan did not see
    if 'stamp' in cfg:  # the scan blurs each corallite; restore cup, lip and septa where one was found
        ti, d1, d2 = stamp(Px, Nx, np.arange(len(tx)), P, nn, rad, np.random.default_rng(12), cfg['stamp'])
        k = 1 - dx[ti]
        dn[ti] -= d1 * k[:, None]
        dt[ti] += d2 * k
        log('stamped texels', len(ti))
    if 'ridges' in cfg:  # Pavona: low ridges between the corallite rows, following the leaf margin
        q = cfg['ridges']
        p3 = Vh[Fh]
        fnn = face_normals(Vh, Fh)
        gr = (
            sum(
                along[Fh[:, k]][:, None] * np.cross(fnn, p3[:, (k + 2) % 3] - p3[:, (k + 1) % 3])
                for k in range(3)
            )
            / np.maximum((fnn * fnn).sum(1), 1e-20)[:, None]
        )
        gv = (
            sum(scatter(len(Vh), Fh[:, k], np.clip(gr, -1.5, 1.5)) for k in range(3))
            / np.maximum(np.bincount(Fh.ravel(), minlength=len(Vh)), 1)[:, None]
        )
        a = g1(along) / MM
        w = (1 - dx) * (1 - 0.6 * smoothstep(18, 40, a)) * smoothstep(0.5, 2, a)
        ph = 2 * np.pi * a / pc['rows']
        dn -= G(gv) * (-q['h'] * 2 * np.pi / pc['rows'] * np.sin(ph) * w)[:, None]
        dt += q['tone'] * np.cos(ph) * w
    if 'tone' in cfg:  # every polyp its own red, gaps and undersides deeper
        q = cfg['tone']
        low = smoothstep(q['under'][0], q['under'][1], -Nh[:, 1]) * q['under'][2]
        gap = smoothstep(0.5, 3.5, tocup[nv] - np.array([c['R'] for c in cups])[own[nv]] / MM) * q['gap']
        shade = (1 - smoothstep(*q['ao'][:2], ao_raw)) * q['ao'][2]
        dt += g1(
            -(q['each'] + q.get('low', 0) * (1 - hi)) * dv
            - q.get('foot', 0) * (1 - smoothstep(1, 16, root.above_ground(Vh)))
            - lh.smooth(np.maximum(np.maximum(low, gap), shade), 4)
        ) * (1 - dx)
    dt -= 0.16 * mx
    if dead_foot:  # the foot wears the rock's own colour and pores
        k = np.where(dx > 0.02)[0]
        c, sl = root.crust((Px[k] / MM).astype('f8'), Nx[k])
        a = smoothstep(0.15, 0.6, dx[k])
        al = dx < 0.3
        dt -= dt[al].mean()
        dn[k] = dn[k] * (1 - a)[:, None] - sl * (a * cfg['root'].get('gain', 1.0))[:, None]
        dt[k] = dt[k] * (1 - a) + c * a
        log('rock on', len(k), 'texels, mean', round(float(c.mean()), 3))
        dt[al] -= dt.mean() * len(dt) / al.sum()
    else:
        dt -= dt.mean()
    W = unit(nf + dn - (dn * nf).sum(1)[:, None] * nf)
    mask = np.zeros(size * size, bool)
    mask[tx] = True
    mask = mask.reshape(size, size)
    det = np.full((size, size), 0.5, 'f4')
    det.reshape(-1)[tx] = np.clip(0.5 + dt, 0.04, 0.96)
    world = np.zeros((size, size, 3), 'f4')
    world.reshape(-1, 3)[tx] = W
    del W, dn, nf

    def halve(a, m, k):
        s = size // k
        w = m.reshape(s, k, s, k).sum((1, 3)).astype('f4')
        b = (a * (m if a.ndim == 2 else m[..., None])).reshape(s, k, s, k, *a.shape[2:]).sum((1, 3))
        return b / np.maximum(w if a.ndim == 2 else w[..., None], 1), w > 0

    def tangent_map(V, F, UV, N, wn, wm):
        """world-space normals re-expressed in this mesh's own tangent frames; every unused texel is flat"""
        S = len(wn)
        T, sg = corner_tangents(V, F, UV, N)
        x, fi, b = raster(UV, S)
        n = unit(np.einsum('ij,ijk->ik', b, N[F[fi]].astype('f4')))
        t = np.einsum('ij,ijk->ik', b, T[fi])
        bt = np.cross(n, t) * sg[fi][:, :1]
        w = wn.reshape(-1, 3)[x]
        e = np.stack([(w * t).sum(1), (w * bt).sum(1), (w * n).sum(1)], 1)
        e[:, 2] = np.maximum(e[:, 2], 0.15)
        I = np.zeros((S, S, 3), 'f4')
        I[..., 2] = 1
        I.reshape(-1, 3)[x] = unit(e)
        m = np.zeros((S, S), bool)
        m.reshape(-1)[x] = True
        m &= wm
        I, _ = dilate(I, m, 6 if S > 2000 else 3)
        return unit(I), T, sg

    tmp = pathlib.Path(bpy.app.tempdir)

    def put(path, V, F, UV, N, C, S, dS, tag):
        wn, wm = (world, mask) if S == size else halve(world, mask, size // S)
        I, T, sg = tangent_map(V, F, UV, N, unit(wn), wm)
        d, m = (det, mask) if dS == size else halve(det, mask, size // dS)
        d, _ = dilate(d, m, 6 if dS > 2000 else 3)
        d = np.where(m | (d != 0), d, 0.5)
        save_image(tmp / 'n.jpg', I * 0.5 + 0.5, 92)
        save_image(tmp / 'd.jpg', d, 90)
        n = write_glb(path, tag, V, F, UV, N, T, sg, C, dict(normal=tmp / 'n.jpg', detail=tmp / 'd.jpg'))
        log('wrote', tag, len(F), 'triangles', n, 'vertices', path.stat().st_size >> 10, 'KB')
        rep['detail_mean_unused'] = [round(float(d[m].mean()), 3), round(float(d[~m].mean()), 3)]
        return n

    rep['close_vertices'] = put(
        out / f'{name}.glb', Vh, Fh, Uh, Nh, C, cfg.get('normal_px', size), cfg.get('detail_px', 2048), name
    )
    Vl, Fl, Ul = decimate(Vh, Fh, Uh, cfg['mid'])
    Ul = np.clip(Ul, 0, 1)
    near = np.array([kvh.find(p)[1] for p in Vl.tolist()])
    Nl = unit(vertex_normals(Vl, Fl) + Nh[near])
    rep['mid'] = len(Fl)
    put(out / f'{name}-mid.glb', Vl, Fl, Ul, Nl, C[near], 1024, 1024, name + '-mid')
    # collision: a few dozen balls that hold the colony
    rng = np.random.default_rng(2)
    Q, *_ = scatter_on(12000)
    K = cfg.get('spheres', 40)
    c = Q[thin_out(Q[:3000], rng.random(3000), np.ptp(Vh, 0).max() / 12)][:K]
    for _ in range(25):
        a = ((Q[:, None] - c[None]) ** 2).sum(2).argmin(1)
        c = np.array([Q[a == i].mean(0) if (a == i).any() else c[i] for i in range(len(c))])
    sp = [
        [*c[i], np.percentile(np.linalg.norm(Q[a == i] - c[i], axis=1), 90)]
        for i in range(len(c))
        if (a == i).sum() > 5
    ]
    (out / f'{name}.bin').write_bytes(poly.tobytes())
    lo, hi = Vh.min(0), Vh.max(0)
    (out / f'{name}.json').write_text(
        json.dumps(
            dict(
                layout=dict(polyps=dict(offset=0, shape=[len(poly), 8])),
                spheres=[[round(float(x), 5) for x in s] for s in sp],
                size=[round(float(x), 5) for x in hi - lo],
                source=cfg['source'],
            )
        )
    )
    rep.update(
        size_mm=((hi - lo) / MM).round(1).tolist(),
        low_mm=round(float(lo[1]) / MM, 1),
        masks=dict(zip('rgba', [np.percentile(C[:, i], [5, 50, 95]).round(2).tolist() for i in range(4)])),
        spheres=len(sp),
        seconds=round(time.time() - STARTED),
    )
    (ROOT / f'assets/{name}/report.json').write_text(json.dumps(rep, indent=1))
    log('report', json.dumps(rep))


if __name__ == '__main__':
    build(sys.argv[sys.argv.index('--') + 1])
