"""Corallite and polyp pieces -> public/assets/corallite. Blender's Python only for numpy and its BVH; GLBs are written directly.
Cup outlines (outer wall and pit, radius against angle) come from cups.json, measured on real cups by measure.py.
Every cup is one sheet P(u, v): u round the calice, v from the hidden foot, up the outer wall, over the rim, down past the septa to the mouth.
Units here are mm; skin of the branch is y = SKIN, origin is below it."""

import sys, json, pathlib, struct

H = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(H.parent / 'common'))
from meshkit import *
from mathutils import Vector

OUT = H / 'pieces' if '--staged' in sys.argv else ROOT / 'public/assets/corallite'
OUT.mkdir(parents=True, exist_ok=True)
SKIN = 0.15
TAU = 2 * np.pi
CUPS = json.loads((H / 'cups.json').read_text())
VO, VR = 0.46, 0.62  # v at the top of the outer wall, at the inside of the rim


def outline(name, what, lo, hi, order=5):
    """mean-1 periodic radius curve of a real cup, low harmonics only; missing or merged rays are filled from the fit"""
    c = CUPS[name]
    h = np.array(c['h'])
    r = np.array([[np.nan if x is None else x for x in q] for q in c[what]], 'f8')[
        (h >= lo - 1e-6) & (h <= hi + 1e-6)
    ]
    r[r > np.nanmedian(r) * 1.55] = np.nan
    y = np.nanmedian(r, 0)
    k = np.arange(len(y)) * TAU / len(y)
    ok = np.isfinite(y)
    A = lambda t: np.stack(
        [np.ones_like(t)] + [f(n * t) for n in range(1, order + 1) for f in (np.cos, np.sin)], -1
    )
    R = np.diag([0] + [n**2 * 0.35 for n in range(1, order + 1) for _ in 'ab'])
    c = np.linalg.solve(A(k[ok]).T @ A(k[ok]) + R, A(k[ok]).T @ y[ok])
    return lambda t: np.clip(A(t) @ c / c[0], 0.72, 1.32)


def vnoise(p, seed, wrap=1 << 20):
    """smooth lattice noise, -1..1, p (...,3)"""
    i = np.floor(p).astype('i8')
    f = p - i
    f = f * f * (3 - 2 * f)
    s = 0
    for k in range(8):
        o = np.array([k & 1, k >> 1 & 1, k >> 2 & 1])
        q = (i + o) % wrap
        h = (q[..., 0] * 73856093 ^ q[..., 1] * 19349663 ^ q[..., 2] * 83492791 ^ seed * 2654435) & 0x7FFFFFFF
        h = (h * 1103515245 + 12345) & 0x7FFFFFFF
        h = (h >> 8) % 10007 / 5003.5 - 1
        s = s + h * np.where(o, f, 1 - f).prod(-1)
    return s


def blobs(p, seed, wrap=1 << 20):
    """soft rounded grains on a jittered lattice, summed so that neighbours melt together; about 0..1"""
    i = np.floor(p).astype('i8')
    s = 0
    for o in np.ndindex(3, 3, 3):
        q0 = i + np.array(o) - 1
        q = q0 % wrap
        h = [
            (
                (
                    (
                        q[..., 0] * 73856093
                        ^ q[..., 1] * 19349663
                        ^ q[..., 2] * 83492791
                        ^ (seed * 7 + k) * 2654435
                    )
                    & 0x7FFFFFFF
                )
                * 1103515245
                + 12345
                & 0x7FFFFFFF
            )
            >> 8
            for k in range(4)
        ]
        r = [(x % 10007) / 10007.0 for x in h]
        d = np.linalg.norm(q0 + np.stack(r[:3], -1) * 0.8 + 0.1 - p, axis=-1)
        s = s + np.maximum(0, 1 - (d / (0.55 + 0.35 * r[3])) ** 2) ** 2 * (0.35 + 0.65 * r[3])
    return s


def bez(a, b, c, d, t):
    t = t[..., None]
    s = 1 - t
    return s**3 * a + 3 * s * s * t * b + 3 * s * t * t * c + t**3 * d


TILE = 2.4  # mm, repeat of the skin-grain tile


def grain_height(P, seed, wrap=False):
    """the one tissue pattern of cups and skin, mm: rounded grains about 0.15 across, each its own size, on a soft swell"""
    k = (lambda f: int(round(TILE * f))) if wrap else (lambda f: 1 << 20)
    q = P + 0.03 * np.stack([vnoise(P * 5, seed + j, k(5)) for j in (5, 6, 7)], -1)
    return (
        blobs(q / 0.15, seed, k(1 / 0.15)) * 0.0135
        + vnoise(P * 2.5, seed + 2, k(2.5)) * 0.016
        + vnoise(P * 10, seed + 4, k(10)) * 0.004
    )


def skin0(x, z, axial):
    """skin height the foot is baked for, relative to the skin point; the runtime swaps it for the instance's own quadric"""
    return -(x * x + z * z) / (2 * AXR) if axial else -x * x / (2 * RAR)


AXR, RAR, SINK = (
    1.3,
    1.9,
    0.10,
)  # baked radius of the skin under an axial, under a radial; depth of the foot's edge below the skin


class Cup:
    """R rim, r mouth, L height of the rim centre, tilt of the opening up the branch, lip overshoot, reach of the rim centre towards the tip, foot half-axes,
    bulge = degrees by which the wall leans in where it meets the rim, so it swells below it, oval = mouth and rim wider across than along"""

    def __init__(
        s,
        src,
        R,
        r,
        L,
        tilt,
        lip,
        reach,
        foot,
        deep,
        seed,
        axial=False,
        bulge=20.0,
        bend=0.0,
        oval=0.0,
        neck=0.30,
    ):
        s.__dict__.update({k: v for k, v in locals().items() if k != 's'})
        rg = np.random.default_rng(seed)
        s.ro = outline(src, 'outer', 0.1, 0.6)
        s.ri = outline(src, 'inner', -0.1, 0.5, 4)
        s.ph = rg.uniform(0, TAU, 12)
        s.sept = np.r_[1, 0.5, 1, 0.5, 1, 0.5, 1, 0.5, 1, 0.5, 1, 0.5] * rg.uniform(0.75, 1.2, 12)
        s.sept[0] *= 1.35
        s.sept[6] *= 1.2
        s.a = np.array([bend, np.cos(tilt), np.sin(tilt)])
        s.a /= np.linalg.norm(s.a)
        s.U = np.array([0.0, np.sin(tilt), -np.cos(tilt)])
        s.U -= s.U @ s.a * s.a
        s.U /= np.linalg.norm(s.U)
        s.W = np.cross(s.a, s.U)
        s.E = np.array([bend * L * 0.45, SKIN + L, reach])

    def __call__(s, u, v, fine=False):
        a, U, W, E, p = s.a, s.U, s.W, s.E, s.ph
        th = TAU * u + 0.07 * np.sin(TAU * u * 2 + p[0]) + 0.05 * np.sin(TAU * u * 3 + p[1])
        c, n = np.cos(th), np.sin(th)
        rad = c[..., None] * U * (1 - s.oval) + n[..., None] * W * (1 + s.oval)
        low = 0.5 + 0.5 * c
        R = s.R * (1 + 0.7 * (s.ro(th) - 1))
        r = np.minimum(s.r * (1 + 0.7 * (s.ri(th + 0.3) - 1)), R * 0.66)
        h = s.lip * (low**1.3 - 0.5) + 0.05 * s.R * (np.sin(2 * th + p[2]) + 0.6 * np.sin(3 * th + p[3]))
        w = (R - r) * 0.5
        mid = E + rad * ((R + r) * 0.5)[..., None] + a * (h - w * 0.55)[..., None]
        top = w * (1.12 + 0.08 * np.sin(3 * th + p[6]))
        q0 = np.radians(s.bulge) * (0.75 + 0.35 * low)
        O = (
            mid + rad * (w * np.cos(q0))[..., None] + a * (top * np.sin(q0))[..., None]
        )  # top of the outer wall
        fx, fz = s.foot
        fr = 1 + 0.09 * np.sin(2 * th + p[4]) + 0.08 * np.sin(3 * th + p[5]) + 0.05 * np.sin(5 * th + p[7])
        d = np.stack([n * np.sign(W[0]), 0 * n, -c], -1)
        F = d * np.array([fx, 0, fz]) * fr[..., None]
        F[..., 2] -= 0 if s.axial else 0.10 * fz
        F[..., 1] = SKIN - SINK + skin0(F[..., 0], F[..., 2], s.axial)
        g0 = np.stack(
            [
                0 * n,
                (F[..., 0] * d[..., 0] + F[..., 2] * d[..., 2]) / AXR
                if s.axial
                else F[..., 0] * d[..., 0] / RAR,
                0 * n,
            ],
            -1,
        )
        k1 = s.neck * np.hypot(F[..., 0], F[..., 2])
        t = np.clip(v / VO, 0, 1)
        P1 = F + (-d + g0) * k1[..., None] + np.array([0, 0.10, 0])
        span = np.linalg.norm(O - F, axis=-1)
        up = np.minimum((0.62 + 0.1 * low) * s.L, 0.46 * span)
        P2 = O - a * (up * np.cos(q0))[..., None] + rad * (up * np.sin(q0))[..., None]
        wall = bez(F, P1, P2, O, t)
        swell = (
            s.R
            * (
                0.055 * np.sin(2 * th + 3.1 * t + p[6])
                + 0.035 * np.sin(3 * th - 4.3 * t + p[10])
                + 0.03 * np.sin(6.5 * t + p[11])
            )
            * np.sin(np.pi * t) ** 2
        )
        wall = wall + rad * swell[..., None]  # uneven girth
        q = q0 + np.clip((v - VO) / (VR - VO), 0, 1) * (np.pi - q0)
        arc = mid + rad * (w * np.cos(q))[..., None] + a * (top * np.sin(q))[..., None]
        g = np.clip((v - VR) / (1 - VR), 0, 1)
        I = E + rad * r[..., None] + a * (h - w * 0.55)[..., None]
        fl = E - a * s.deep
        x = u * 12 - np.round(u * 12)
        sh = np.exp(-((x / 0.30) ** 2))
        ks = np.round(u * 12).astype(int) % 12
        # the wall drops a little, then rolls into the soft oral disc that fills the calice
        G1 = fl + rad * (r * 0.95)[..., None] + a * (0.40 * s.deep)
        G2 = fl + rad * (r * 0.66)[..., None] + a * (0.10 * s.deep)
        G3 = fl - a * (0.10 * s.deep) + rad * (0 * r)[..., None]
        inn = bez(I, G1, G2, G3, g)
        amp = s.sept[ks] * (sh - 0.35) * smoothstep(0, 0.25, g) * (1 - smoothstep(0.60, 0.95, g))
        inn = inn + (a * 0.20 * s.r - rad * 0.10 * s.r) * (amp * smoothstep(0.1, 0.5, g))[..., None]
        inn = inn + a * (0.16 * s.r * np.exp(-(((g - 0.84) / 0.08) ** 2)))[..., None]
        P = np.where((v < VO)[..., None], wall, np.where((v < VR)[..., None], arc, inn))
        cost = (
            np.cos(th * 24 + 0.9 * np.sin(th * 2 + p[8]))
            * (1 + 0.6 * np.sin(5 * th + p[9]))
            * (0.0014 if s.axial else 0.0030)
            * smoothstep(VO * 0.45, VO, v)
            * (1 - smoothstep(VR, VR + 0.12, v))
        )
        P = P + rad * cost[..., None]  # soft ribs running over the rim
        if fine:
            P = P + s.nrm(u, v) * s.grain(P, th, v)[..., None]
        return P

    def grain(s, P, th, v):
        return (
            grain_height(P, s.seed)
            if not s.axial
            else grain_height(P, s.seed) * 0.8 - blobs(P / 0.26, s.seed + 60) * 0.030
        ) * (
            (1 - smoothstep(VR - 0.03, VR + 0.08, v)) * (1 - 0.45 * smoothstep(VO - 0.05, VO + 0.03, v))
            + 0.10
        )

    def nrm(s, u, v, fine=False):
        e = 2e-3
        f = lambda u, v: s(u, v, fine)
        du = f(u + e, v) - f(u - e, v)
        v0 = np.maximum(v - e, 0)
        v1 = np.minimum(v + e, 1)
        return unit(np.cross(du, f(u, v1) - f(u, v0)))


def grid(cup, nu, vs, simple=False):
    """-> P, N, T, uv (u, v), F. Ring by ring with a seam column; last ring is the mouth"""
    vs = np.asarray(vs, 'f8')
    u, v = np.meshgrid(np.arange(nu + 1) / nu, vs)
    P = cup(u, v)
    sm = [cup.nrm(u + d, v) for d in ((-0.3 / nu, 0, 0.3 / nu) if not simple else (-0.33 / nu, 0, 0.33 / nu))]
    N = unit(sum(sm))
    e = 1e-3
    T = cup(u + e, v) - cup(u - e, v)
    N[-1] = cup.a
    P[-1] = P[-1, :-1].mean(0)
    q = P[:, :, [0, 2]]
    up = unit(
        np.stack(
            [q[..., 0] / (AXR if cup.axial else RAR), np.ones_like(q[..., 0]), q[..., 1] / AXR * cup.axial],
            -1,
        )
    )
    hh = P[..., 1] - SKIN - skin0(q[..., 0], q[..., 1], cup.axial)
    w = ((1 - smoothstep(0.0, 0.20, hh)) * (v < VO * 0.75))[..., None]
    N = unit(lerp(N, up, w))
    T = unit(T - (T * N).sum(-1, keepdims=True) * N)
    bad = ~np.isfinite(T).all(-1) | (np.linalg.norm(T, axis=-1) < 0.5)
    if bad.any():
        T[bad] = frame(N[bad])[0]
    n = nu + 1
    i, k = np.meshgrid(np.arange(len(vs) - 1), np.arange(nu), indexing='ij')
    A = (i * n + k).ravel()
    B = A + 1
    C = A + n
    D = C + 1
    last = i.ravel() == len(vs) - 2
    F = np.concatenate(
        [np.stack([A, B, D], 1)[~last], np.stack([A, D, C], 1)[~last], np.stack([A, B, C], 1)[last]]
    )
    if simple:  # few triangles: shade by the mesh itself, the true surface normal folds between rings
        wid = np.arange(len(vs) * n).reshape(-1, n)
        wid[:, -1] = wid[:, 0]
        wid[-1] = wid[-1, 0]
        G = vertex_normals(P.reshape(-1, 3), wid.ravel()[F])[wid.ravel()].reshape(-1, n, 3)
        N[1:] = unit(G[1:] + N[1:])
        N[1] = unit(lerp(N[1], N[0], 0.5))
        T = unit(T - (T * N).sum(-1, keepdims=True) * N)
    return P.reshape(-1, 3), N.reshape(-1, 3), T.reshape(-1, 3), np.stack([u, v], -1).reshape(-1, 2), F


def rays(P, N, F, n, reach, inward, cone, seed=3, skin=True):
    B = bvh(P, F)
    i = np.arange(n) + 0.5
    r = np.sqrt(i / n) * np.sin(cone)
    g = np.pi * (1 + 5**0.5) * i
    z = np.sqrt(1 - r * r)
    t, b = frame(N)
    s = -1 if inward else 1
    out = np.zeros((len(P), n))
    for a in range(n):
        d = unit(t * r[a] * np.cos(g[a]) + b * r[a] * np.sin(g[a]) + s * N * z[a])
        for k in range(len(P)):
            h = B.ray_cast(
                Vector(P[k] + d[k] * (0.012 if inward else 0.02) + (N[k] * 0.01 if not inward else 0)),
                Vector(d[k]),
                reach,
            )[3]
            out[k, a] = reach if h is None else h
            if skin and not inward and d[k, 1] < 0:
                out[k, a] = min(out[k, a], max(0, (SKIN - P[k, 1]) / d[k, 1]))
    return out


def colour(cup, P, N, F, uv):
    v = uv[:, 1]
    D = cup(*np.meshgrid(np.arange(97) / 96, np.linspace(0, 1, 60))).reshape(
        -1, 3
    )  # dense copy, so close and low agree
    k = np.arange(59)[:, None] * 97 + np.arange(96)
    A = k.ravel()
    DF = np.concatenate([np.stack([A, A + 1, A + 98], 1), np.stack([A, A + 98, A + 97], 1)])
    r = rays(D[::1][:0] if 0 else P, N, F, 24, 3.0, True, 0.7)
    B = bvh(D, DF)
    th = thick(P, N, B, 3.0)
    ao = 1 - np.clip(occ(P, N, B, 2.0), 0, 1)
    foot = 1 - smoothstep(0.03, 0.22, v)
    th = lerp(th, np.maximum(th, 1.8), foot)
    ao = lerp(ao, 1, 1 - smoothstep(0, 0.10, v))  # the seam takes the branch's own values
    rim = np.exp(-(((v - (VO + VR) / 2) / 0.13) ** 2))
    h = (P @ cup.a - (P @ cup.a).min()) / np.ptp(P @ cup.a)
    g = smoothstep(0.0, 1.0, h) * (0.8 if cup.axial else 0.6) + 0.10 * rim
    g = g * (1 - 0.4 * smoothstep(VR, VR + 0.2, v))
    pit = smoothstep(VR - 0.02, VR + 0.26, v)
    ao = ao * (1 - 0.8 * smoothstep(VR + 0.02, VR + 0.22, v)) if cup.axial else ao
    return np.clip(np.stack([th / 10, g, pit, ao], 1), 0, 1)


def hemi(N, n, cone):
    i = np.arange(n) + 0.5
    r = np.sqrt(i / n) * np.sin(cone)
    g = np.pi * (1 + 5**0.5) * i
    t, b = frame(N)
    return unit(
        t[:, None] * (r * np.cos(g))[None, :, None]
        + b[:, None] * (r * np.sin(g))[None, :, None]
        + N[:, None] * np.sqrt(1 - r * r)[None, :, None]
    )


def thick(P, N, B, reach):
    d = hemi(-N, 24, 0.7)
    return np.array(
        [
            np.mean([B.ray_cast(Vector(p - n * 0.012), Vector(x), reach)[3] or reach for x in q])
            for p, n, q in zip(P, N, d)
        ]
    )


def occ(P, N, B, reach, skin=True):
    d = hemi(N, 64, 1.5)
    o = []
    for p, n, q in zip(P, N, d):
        s = 0
        for x in q:
            h = B.ray_cast(Vector(p + n * 0.02), Vector(x), reach)[3]
            if skin and x[1] < -1e-3 and h is None and p[1] > SKIN:
                h = (p[1] - SKIN) / -x[1]
            if h is not None and h < reach:
                s += 1 - 0.5 * h / reach
        o.append(s / len(q))
    return np.array(o)


def glb(name, P, N, T, uv, C, F, mat='corallite'):
    """P in mm. UV as stored: v already down (glTF)"""
    ok = np.linalg.norm(face_normals(P, F), axis=1) > 1e-7
    F = F[ok]
    col = np.round(np.clip(C, 0, 1) * 65535).astype('<u2')
    parts = [
        ('POSITION', (P * 1e-3).astype('<f4'), 5126, 'VEC3'),
        ('NORMAL', unit(N).astype('<f4'), 5126, 'VEC3'),
        ('TANGENT', np.c_[T, np.ones(len(T))].astype('<f4'), 5126, 'VEC4'),
        ('TEXCOORD_0', uv.astype('<f4'), 5126, 'VEC2'),
        ('COLOR_0', col, 5123, 'VEC4'),
    ]
    J = dict(
        asset=dict(version='2.0', generator='reef-tank corallite/build.py'),
        scene=0,
        scenes=[dict(nodes=[0])],
        nodes=[dict(mesh=0, name=name)],
        materials=[dict(name=mat, pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=0.45))],
        accessors=[],
        bufferViews=[],
        buffers=[],
    )
    buf = b''
    at = {}
    for k, a, ct, ty in parts + [('', F.astype('<u2').ravel(), 5123, 'SCALAR')]:
        J['bufferViews'].append(
            dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=34962 if k else 34963)
        )
        acc = dict(bufferView=len(J['accessors']), componentType=ct, count=len(a), type=ty)
        if k == 'POSITION':
            acc.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        if k == 'COLOR_0':
            acc['normalized'] = True
        if k:
            at[k] = len(J['accessors'])
        J['accessors'].append(acc)
        buf += a.tobytes()
        buf += b'\0' * (-len(buf) % 4)
    J['meshes'] = [dict(name=name, primitives=[dict(attributes=at, indices=5, material=0)])]
    J['buffers'] = [dict(byteLength=len(buf))]
    js = json.dumps(J, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    (OUT / f'{name}.glb').write_bytes(
        struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf))
        + struct.pack('<II', len(js), 0x4E4F534A)
        + js
        + struct.pack('<II', len(buf), 0x004E4942)
        + buf
    )
    return len(F), np.ptp(P, 0), P


rd = np.radians
SPEC = {  # name: real cup whose outline is used, then mm: outer and pit radius, height above skin, tilt of the opening up the branch, lip overshoot, reach of the rim centre up (+) the branch, foot half-axes, pit depth
    'radial-a': Cup(
        'r1', 0.40, 0.185, 0.66, rd(48), 0.24, 0.10, (0.56, 0.66), 0.17, 1, bulge=44, bend=0.05, neck=0.46
    ),  # nariform: swollen lower lip, opening up the branch
    'radial-b': Cup(
        'r7', 0.34, 0.125, 0.70, rd(38), 0.10, 0.06, (0.54, 0.58), 0.13, 2, bulge=56, bend=-0.08, neck=0.46
    ),  # plump bud, nearly closed
    'radial-c': Cup(
        'r11',
        0.45,
        0.19,
        0.58,
        rd(58),
        0.34,
        0.10,
        (0.68, 0.70),
        0.16,
        3,
        bulge=40,
        neck=0.44,
        bend=-0.05,
        oval=0.17,
    ),  # wide scale
    'radial-d': Cup(
        'r4',
        0.34,
        0.165,
        0.30,
        rd(34),
        0.10,
        0.06,
        (0.56, 0.58),
        0.15,
        4,
        bulge=44,
        neck=0.38,
        bend=0.05,
        oval=0.06,
    ),  # small, half immersed
    'axial-a': Cup(
        'x1',
        0.74,
        0.25,
        2.35,
        rd(4),
        0.10,
        0.08,
        (1.24, 1.24),
        0.46,
        5,
        axial=True,
        bulge=7,
        bend=0.06,
        neck=0.30,
    ),
    'axial-b': Cup(
        'x3',
        0.70,
        0.23,
        1.95,
        rd(-5),
        0.13,
        -0.07,
        (1.18, 1.18),
        0.42,
        6,
        axial=True,
        bulge=9,
        bend=-0.07,
        neck=0.30,
    ),
}
CELL = {n: (i % 2, i // 2) for i, n in enumerate(SPEC)}
NW, NH = 512, 256
atlas = np.zeros((NH * 3, NW * 2, 3), 'f4')
atlas[:] = (0.5, 0.5, 1)


def cell_uv(n, uv):
    c, r = CELL[n]
    q = np.stack([(c + (uv[:, 0] * (NW - 4) + 2) / NW) / 2, (r + 1 - (uv[:, 1] * (NH - 4) + 2) / NH) / 3], 1)
    return q


def tentacles(kind, seed, sides, rings, disc_n):
    """12 tapering tentacles in two rings of 6 round a small oral disc; P, N, T, uv, C, F with y out of the cup"""
    g = np.random.default_rng(seed)
    P, N, T, uv, C, F = [], [], [], [], [], []
    n0 = 0
    Rd = 0.20
    for k in range(12):
        big = k % 2 == 0
        th = TAU * (k + g.normal(0, 0.10)) / 12
        o = np.array([np.cos(th), 0, np.sin(th)])
        y = np.array([0, 1.0, 0])
        side = np.cross(y, o)
        if kind == 'open':
            L = (0.66 if big else 0.52) * g.uniform(0.72, 1.28)
            a0, a1 = rd(g.normal(14 if big else 6, 7)), rd(g.normal(70 if big else 50, 15))
            w0 = 0.070
        else:
            L = (0.36 if big else 0.28) * g.uniform(0.72, 1.25)
            a0, a1 = rd(g.normal(16, 8)), rd(g.normal(-34 if big else -20, 22))
            w0 = 0.072
        if k == 6:
            L *= 1.35  # Acropora often carries one longer tentacle
        s = 1 - (1 - np.linspace(0, 1, rings + 1)) ** (1.75 if rings > 3 else 1.2)
        ang = a0 + a1 * s**1.2 + rd(g.normal(0, 22)) * np.sin(s * 4.5)
        swy = g.normal(0, 0.32) * s**1.5 + g.normal(0, 0.25) * np.sin(s * 5)
        dv = np.sin(ang)[:, None] * o + np.cos(ang)[:, None] * y + swy[:, None] * side
        dv = unit(dv)
        c = o * (Rd * (1.0 if big else 0.86)) * (1 if kind == 'open' else 0.85) + np.concatenate(
            [[np.zeros(3)], np.cumsum((dv[1:] + dv[:-1]) / 2 * np.diff(s)[:, None] * L, 0)]
        )
        w = (
            w0
            * (1 - 0.50 * s**1.1)
            * np.sqrt(np.clip(1 - ((s - 0.86) / 0.14).clip(0) ** 2 * 0.92, 0, 1))
            * (1 + 0.10 * np.exp(-(((s - 0.84) / 0.09) ** 2)))
        )
        w[0] *= 1.25
        t = unit(np.gradient(c, axis=0))
        e1 = unit(np.cross(t, np.cross(o, t) + side * 1e-3))
        e2 = np.cross(t, e1)
        ph = np.arange(sides + 1) * TAU / sides
        ring = np.cos(ph)[None, :, None] * e1[:, None] + np.sin(ph)[None, :, None] * e2[:, None]
        p = c[:, None] + ring * w[:, None, None]
        nn = unit(ring + t[:, None] * (np.clip((s - 0.8) / 0.2, 0, 1) * 1.2)[:, None, None])
        p = np.concatenate([p[:-1].reshape(-1, 3), (c[-1] + t[-1] * w[-2] * 0.35)[None]])
        nn = np.concatenate([nn[:-1].reshape(-1, 3), t[-1:]])
        m = sides + 1
        S = np.concatenate([np.repeat(s[:-1], m), [1]])
        P.append(p)
        N.append(nn)
        T.append(np.concatenate([np.repeat(t[:-1], m, 0), e1[-1:]]))
        uv.append(np.stack([np.concatenate([np.tile(ph / TAU, rings), [0.5]]), 1 - S], 1))
        C.append(
            np.stack(
                [
                    0.1 * 2 * np.concatenate([np.repeat(w[:-1], m), [w[-2] * 0.5]]),
                    smoothstep(0.80, 0.97, S),
                    0.35 * (1 - smoothstep(0, 0.3, S)),
                    0.55 + 0.45 * smoothstep(0, 0.55, S),
                ],
                1,
            )
        )
        i, j = np.meshgrid(np.arange(rings - 1), np.arange(sides), indexing='ij')
        A = n0 + (i * m + j).ravel()
        tip = n0 + len(p) - 1
        l = n0 + (rings - 1) * m + np.arange(sides)
        F += [
            np.stack([A, A + m + 1, A + 1], 1)[:, [0, 2, 1]],
            np.stack([A, A + m, A + m + 1], 1)[:, [0, 2, 1]],
            np.stack([l, np.full(sides, tip), l + 1], 1)[:, [0, 2, 1]],
        ]
        n0 += len(p)
    prof = (
        [(1.22, -0.10), (1.12, 0.0), (0.75, 0.012), (0.42, 0.05), (0.24, 0.035), (0, -0.05)]
        if disc_n > 8
        else [(1.2, -0.08), (0, 0.03)]
    )
    ph = np.arange(disc_n + 1) * TAU / disc_n
    q = np.array(prof)
    p = np.stack(
        [
            q[:, :1] * Rd * np.cos(ph),
            np.repeat(q[:, 1:], disc_n + 1, 1),
            q[:, :1] * Rd * np.sin(ph) * np.where(q[:, :1] < 0.5, 0.7, 1),
        ],
        -1,
    )
    m = disc_n + 1
    i, j = np.meshgrid(np.arange(len(q) - 1), np.arange(disc_n), indexing='ij')
    A = n0 + (i * m + j).ravel()
    f = np.concatenate(
        [np.stack([A, A + m, A + 1], 1), np.stack([A + 1, A + m, A + m + 1], 1)[(i.ravel() < len(q) - 2)]]
    )
    p = p.reshape(-1, 3)
    nn = vertex_normals(p, f - n0)
    nn = unit(nn + [0, 0.3, 0])
    nn = nn if nn[:, 1].mean() > 0 else -nn
    P.append(p)
    N.append(nn)
    T.append(frame(nn)[0])
    uv.append(np.stack([np.tile(ph / TAU, len(q)), np.ones(len(p))], 1))
    C.append(
        np.stack(
            [
                np.full(len(p), 0.02),
                0 * p[:, 0],
                np.repeat(smoothstep(0.5, 0.1, q[:, 0]) if 0 else 1 - smoothstep(0.15, 0.7, q[:, 0]), m) * 0.8
                + 0.2,
                np.full(len(p), 0.6),
            ],
            1,
        )
    )
    F.append(f)
    P, N, T, uv, C, F = [np.concatenate(x) for x in (P, N, T, uv, C, F)]
    fn = face_normals(P, F)
    flip = (fn * N[F].mean(1)).sum(1) < 0
    F[flip] = F[flip][:, [0, 2, 1]]
    T = unit(T - (T * N).sum(1, keepdims=True) * N)
    return P, N, T, uv, C, F


GA = np.arange(12) * np.pi / 6
RING = np.concatenate(
    [np.stack([np.cos(GA), np.sin(GA)], 1), 0.5 * np.stack([np.cos(GA[::3] + 0.4), np.sin(GA[::3] + 0.4)], 1)]
)


def fit_quadric(B, p, X, y, Z, s, foot, axial=False, drop=0.9, start=1.0):
    """least-squares quadric (a, b, c, d, e, f) of the surface B round a foot, in piece mm; None and the reason = refuse the cup"""
    q = RING * foot
    h = []
    for x, z in q:
        d = B.ray_cast(
            Vector(p + (X * x + Z * z) * s + y * start),
            Vector(-y),
            start + drop * s * 1.6 + (1.5 if axial else 0),
        )[3]
        h.append(np.nan if d is None else (start - d) / s)
    h = np.array(h)
    ok = np.isfinite(h)
    if (~ok).sum() > (6 if axial else 2):
        return None, 'miss'
    if not axial and h[ok].min() < -drop:
        return None, 'drop'
    A = lambda x, z: np.stack([x, z, x * x, x * z, z * z, 0 * x + 1], -1)
    M = A(*q[ok].T)
    c = np.linalg.solve(M.T @ M + np.diag([1e-3, 1e-3, 1e-2, 1e-2, 1e-2, 1e-4]), M.T @ h[ok])
    gap = (M @ c - h[ok]).max()
    if gap > 0.15 and not axial:
        return None, 'gap'
    c[5] -= np.clip(gap - 0.04, 0, 0.3)
    return c, ''


def whorls(cup, seed, layouts=24):
    """buds growing on an axial, every layout different: a lower crowd of 2-5 and 1-4 smaller ones anywhere up to 0.5 mm below the lip. Position, axes, scale and foot quadric in the axial's own frame"""
    u, v = np.meshgrid(np.arange(97) / 96, np.linspace(0, 1, 60))
    D = cup(u, v).reshape(-1, 3)
    k = np.arange(59)[:, None] * 97 + np.arange(96)
    A = k.ravel()
    B = bvh(D, np.concatenate([np.stack([A, A + 1, A + 98], 1), np.stack([A, A + 98, A + 97], 1)]))
    g = np.random.default_rng(seed)
    out = []
    for _ in range(layouts):
        L = []
        at = []
        want = [(g.uniform(0.45, 0.95), g.uniform(0.66, 0.95)) for _ in range(g.integers(2, 6))] + [
            (g.uniform(0.95, max(1.0, cup.L - 0.62)), g.uniform(0.46, 0.70)) for _ in range(g.integers(1, 5))
        ]
        for y1, s in want:
            for _ in range(12):
                f = g.random() * TAU
                y0 = SKIN + y1
                d = np.array([np.sin(f), 0, np.cos(f)])
                c = np.array([cup.E[0] * y0 / cup.E[1], y0, cup.E[2] * y0 / cup.E[1]])
                h, m, _, _ = B.ray_cast(Vector(c + d * 4), Vector(-d), 5)
                if h is None:
                    continue
                h = np.array(h)
                if all(np.linalg.norm(h - o) > 0.55 * (s + t) for o, t in at):
                    break
            else:
                continue
            m = np.array(m)
            m = m * np.sign(m @ d)
            y = unit(m + [0, g.uniform(0.05, 0.45), 0])
            z = unit(np.array([0, 1.0, 0]) - y[1] * y)
            q, _ = fit_quadric(B, h, np.cross(y, z), y, z, s, 0.6, start=0.5)
            if q is not None:
                q[5] -= 0.06
                at.append((h, s))
                L.append(
                    dict(
                        piece='radial-' + 'abd'[g.choice(3, p=[0.35, 0.15, 0.50])],
                        at=[round(float(t), 3) for t in h],
                        y=[round(float(t), 3) for t in y],
                        z=[round(float(t), 3) for t in z],
                        scale=round(float(s), 3),
                        skin=[round(float(t), 3) for t in q],
                    )
                )
        out.append(L)
    return out


if __name__ == '__main__':
    info = {}
    R3 = lambda x: [round(float(q), 3) for q in x]
    for n, cup in SPEC.items():
        ax = cup.axial
        close = (
            (48, [0, 0.05, 0.12, 0.22, 0.34, VO, 0.50, 0.54, 0.58, VR, 0.67, 0.73, 0.80, 0.88, 0.94, 1])
            if ax
            else (
                24,
                [
                    0,
                    0.035,
                    0.08,
                    0.14,
                    0.20,
                    0.26,
                    0.33,
                    0.40,
                    VO,
                    0.49,
                    0.52,
                    0.55,
                    0.585,
                    VR,
                    0.66,
                    0.71,
                    0.76,
                    0.82,
                    0.88,
                    0.94,
                    1,
                ],
            )
        )
        low = (
            (16, [0, 0.09, 0.24, VO, 0.50, 0.54, 0.58, VR, 0.74, 1])
            if ax
            else (10, [0, 0.20, 0.41, 0.54, 0.66, 1])
        )
        e = info[n] = {}
        for tag, (nu, vs) in (('', close), ('-low', low)):
            P, N, T, uv, F = grid(cup, nu, vs, bool(tag))
            C = colour(cup, P, N, F, uv)
            k, size, _ = glb(n + tag, P, N, T, cell_uv(n, uv), C, F)
            e['triangles' + tag.replace('-', '_')] = k
            if not tag:
                e['size'] = R3(size)
                K = (nu, np.array(vs), N.reshape(len(vs), nu + 1, 3), T.reshape(len(vs), nu + 1, 3))
                print(
                    n,
                    k,
                    R3(size),
                    'colour min/mean/max',
                    np.round(C.min(0), 3),
                    np.round(C.mean(0), 3),
                    np.round(C.max(0), 3),
                )
            else:
                print(n + tag, k)
        # normal map: fine sheet against the close mesh's interpolated frame
        nu, vs, Ng, Tg = K
        u, v = np.meshgrid(
            (np.arange(NW) + 0.5 - 2) / (NW - 4), np.clip((np.arange(NH) + 0.5 - 2) / (NH - 4), 0, 1)
        )
        fine = cup.nrm(u, v, True)
        x = np.clip(u, 0, 1 - 1e-6) * nu
        i = x.astype(int)
        fx = (x - i)[..., None]
        r = np.clip(np.searchsorted(vs, v, 'right') - 1, 0, len(vs) - 2)
        fy = ((v - vs[r]) / (vs[r + 1] - vs[r]))[..., None]
        I = lambda G: unit(
            (G[r, i] * (1 - fx) + G[r, i + 1] * fx) * (1 - fy)
            + (G[r + 1, i] * (1 - fx) + G[r + 1, i + 1] * fx) * fy
        )
        nn, tt = I(Ng), I(Tg)
        bb = np.cross(nn, tt)
        m = np.stack([(fine * tt).sum(-1), (fine * bb).sum(-1), (fine * nn).sum(-1)], -1)
        m[..., 2] = np.maximum(m[..., 2], 0.25)
        fade = (smoothstep(0.02, 0.10, v) * (1 - smoothstep(0.93, 0.985, v)))[..., None]
        m = unit(m * np.concatenate([fade, fade, 0 * fade + 1], -1))
        c, rr = CELL[n]
        y0 = (2 - rr) * NH
        atlas[y0 : y0 + NH, c * NW : (c + 1) * NW] = m * 0.5 + 0.5
        q = cup.E - cup.a * cup.deep * 0.98
        e.update(
            rimRadius=cup.R,
            pitRadius=cup.r,
            height=round(cup.L + cup.lip / 2, 2),
            calice=dict(floor=R3(q), axis=R3(cup.a), radius=round(cup.r * 0.9, 3), depth=cup.deep),
            outlineFrom=cup.src,
        )
        if ax:
            e['whorls'] = whorls(cup, cup.seed + 40)
            print('  whorls', [len(w) for w in e['whorls']])
    save_image(OUT / 'corallite-normal.png', atlas)
    pol = {}
    m = 512
    x = (np.arange(m) + 0.5) / m * TILE
    X, Y = np.meshgrid(x, x)
    g_ = grain_height(np.stack([X, Y, 0 * X + 0.6], -1), 1, True)
    e = TILE / m
    gx, gy = [(np.roll(g_, -1, k) - np.roll(g_, 1, k)) / (2 * e) for k in (1, 0)]
    q = unit(np.stack([-gx, -gy, 1 + 0 * gx], -1))
    GR = [float(g_.min()), float(g_.max())]
    save_image(
        OUT / 'skin-grain.png',
        np.stack([q[..., 0] * 0.5 + 0.5, q[..., 1] * 0.5 + 0.5, (g_ - GR[0]) / (GR[1] - GR[0])], -1),
    )
    for n, kind, seed in (('polyp-a', 'half', 21), ('polyp-b', 'open', 22)):
        k, size, _ = glb(n, *tentacles(kind, seed, 6, 6, 12), mat='polyp')
        k2, _, _ = glb(
            n + '-low', *tentacles(kind, seed, 3, 2, 12) if 0 else tentacles(kind, seed, 3, 2, 6), mat='polyp'
        )
        pol[n] = dict(state=kind, size=R3(size), discRadius=0.2, triangles=k, triangles_low=k2)
        print(n, k, k2, R3(size))
    J = dict(
        units='mm unless a name says otherwise; GLB positions are metres',
        skinY=SKIN * 1e-3,
        axes='+y out of the branch, +z towards the branch tip',
        normalMap=dict(
            file='corallite-normal.png',
            size=[NW * 2, NH * 3],
            note='shared by all cup pieces, TEXCOORD_0 points into it; polyps have none',
        ),
        pieces={**info, **pol},
        skinGrain=dict(
            file='skin-grain.png',
            tile=TILE,
            height=R3(GR),
            note='tileable; r,g = tangent normal x,y (green up), b = height, 0-1 over the given mm range. Same pattern as the cup normal map: project it triplanar on the branch skin, and on cups fade it in as foot (below) goes to 1',
        ),
        conform=dict(
            radialRadius=RAR,
            axialRadius=AXR,
            foot='foot = 1 - smoothstep(0, 0.5, H), H = y - skinY - h0(x,z), all in piece mm before scale; h0 = -x^2/(2*radialRadius) for radials, -(x^2+z^2)/(2*axialRadius) for axials',
            position='y += foot * (h(x,z) - h0(x,z)), h = a*x + b*z + c*x^2 + d*x*z + e*z^2 + f: the instance own skin, fitted once to ray hits round the foot, coefficients divided for scale (a, b as is; c, d, e times scale; f over scale)',
            normal='n.xz -= n.y * grad(foot * (h - h0)), then lerp to normalize(-dh/dx, 1, -dh/dz) by 1 - smoothstep(0, 0.2, H)',
            reject='refuse a cup when more than 2 of 16 foot rays miss, the skin drops more than 0.9 mm under the foot, or the fit stands more than 0.15 mm (times 1/scale) above the skin, then try once more with a small bud (0.68 x scale, radial-d or -b); otherwise lower f by the worst gap less 0.04',
        ),
        colour=dict(
            rim='pale mix = g * 0.2 * tipMask * random(0.4-1.2) per instance; old cups get almost none',
            pit='deep mix = b * 0.3',
            tipMask='1 at the tip to 0 at 7.5 mm, the same smoothed field on skin and cups',
        ),
        placement=dict(
            along=[1.10, 1.28],
            around=[0.92, 1.06],
            minGap=0.80,
            youngWithin=8,
            scaleTip=0.80,
            youngMm=1.6,
            scaleOld=0.88,
            scaleJitter=0.13,
            twistDeg=14,
            axialClear=0.95,
            axialSink=0.25,
            axialScale=[0.85, 1.08],
            axialMaxTiltDeg=10,
            minTipGap=5.5,
            mix=dict(young=[0.38, 0.28, 0.24, 0.10], old=[0.26, 0.10, 0.24, 0.40]),
            polypShare=[0.30, 0.05],
            whorl='pieces.axial-*.whorls: ready layouts of small radials on the lower third of the axial, in mm in its piece frame (at = skin point, y and z axes, scale, skin = conform a..f). Pick one layout per axial',
            rule='Origin at the skin point minus skinY*scale along the normal; axial cups go axialSink mm deeper. One axial per finger, on the finger axis; a tip must point upward (30 deg or more above level), have no skin of its finger ahead of it and a stem behind it. Throw darts from the tip down; a cup is refused when (d_along/along)^2+(d_around/around)^2 < 1 to a neighbour, both times its own scale, or nearer than minGap*scale. Pairs are [near the tip, beyond 2*youngWithin]. scale = lerp(scaleTip, 1, 1-exp(-t/youngMm)) * lerp(1, scaleOld, smoothstep(6, 16, t)) * lognormal(scaleJitter), t = mm below the branch tip. Reference code: assets/corallite/branch.py',
            polyp='seat at calice.floor along calice.axis, uniform scale calice.radius/0.24, lifted 0.02 mm (polyp-a) or 0.05 mm (polyp-b); arms leave from inside the mouth. polypShare = share of cups with [a, b]',
        ),
    )
    (OUT / 'corallite.json').write_text(json.dumps(J, indent=1))
