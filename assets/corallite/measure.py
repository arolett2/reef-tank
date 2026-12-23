"""Measure real corallites on the Acropora digitifera macro scan (millimetres) -> cups.json
Each pick is a pixel in a look_source.py view. The calice axis is the mean of the unblocked directions seen from
inside the pit; radial rays off that axis then give inner wall (1st hit) and outer wall (2nd hit) per angle and height."""

import sys, json, pathlib

H = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(H.parent / 'common'))
from meshkit import *
from mathutils import Vector

V, F, UV, N, T, im = load_scan('USNM_48086_macro-150k-4096-high.glb', 1.0)  # y-up mm
V = V @ np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], 'f8')  # back to the z-up axes of the views
B = bvh(V, F)
W = 14 / 640


def pick(c, d, px):
    d = Vector(d).normalized()
    q = d.to_track_quat('Z', 'Y')
    p = Vector(c) + q @ Vector(((px[0] - 320) * W, (320 - px[1]) * W, 0)) + d * 100
    h = B.ray_cast(p, -d)
    return np.array(h[0]), np.array(d)


v1 = ((-8, -23, 9), (0, -1, 0))
v2 = ((-9, -23, 1), (0, -1, 0.3))
v3 = ((-9, -23, -1), (0, -1, 0.9))
v4 = ((-19, -23, 1), (-0.3, -1, 0.5))
P = [
    ('r1', v2, (207, 145)),
    ('r2', v2, (222, 312)),
    ('r3', v2, (130, 365)),
    ('r4', v2, (240, 430)),
    ('r5', v2, (275, 222)),
    ('r6', v2, (125, 535)),
    ('r7', v2, (405, 188)),
    ('r8', v1, (160, 355)),
    ('r9', v1, (235, 440)),
    ('r10', v1, (180, 550)),
    ('r11', v1, (375, 510)),
    ('r12', v3, (205, 340)),
    ('x1', v4, (282, 380)),
    ('x2', v3, (203, 110)),
    ('x3', v3, (415, 280)),
]
i = np.arange(3000) + 0.5
ph = np.arccos(1 - 2 * i / 3000)
g = np.pi * (1 + 5**0.5) * i
S = np.stack([np.cos(g) * np.sin(ph), np.sin(g) * np.sin(ph), np.cos(ph)], 1)
out = {}
na = 48
hs = np.arange(-1.2, 1.6, 0.1)
for name, v, px in P:
    p, d = pick(*v, px)
    for _ in range(4):
        q = p + d * 0.12
        free = np.array([B.ray_cast(q, s, 4.0)[0] is None and s @ d > -0.2 for s in S])
        a = S[free].mean(0) if free.any() else d
        a /= np.linalg.norm(a)
        d = a
        U, w = frame(a[None])
        U, w = U[0], w[0]
        k = np.arange(24) * np.pi / 12
        r = np.array([(B.ray_cast(q + a * 0.1, U * np.cos(t) + w * np.sin(t), 3)[3] or 3) for t in k])
        r = np.minimum(r, np.median(r) * 1.6)
        p = p + (r[:, None] * (np.cos(k)[:, None] * U + np.sin(k)[:, None] * w)).mean(0) * 0.7
    up = np.array([0, 0, 1.0])
    up -= up @ a * a
    up /= np.linalg.norm(up)
    w = np.cross(a, up)
    inn = []
    ou = []
    k = np.arange(na) * 2 * np.pi / na  # angle 0 = towards the branch tip
    for h in hs:
        ri = []
        ro = []
        for t in k:
            D = up * np.cos(t) + w * np.sin(t)
            o = p + a * h
            h1 = B.ray_cast(o, D, 4)
            x = h1[3]
            y = None
            if x is not None:
                h2 = B.ray_cast(o + D * (x + 0.02), D, 4)
                y = x + 0.02 + h2[3] if h2[3] is not None else None
            ri.append(x)
            ro.append(y)
        inn.append(ri)
        ou.append(ro)
    out[name] = dict(p=p.tolist(), a=a.tolist(), inner=inn, outer=ou, h=hs.tolist())
    f = lambda L: ' '.join(
        '--' if sum(x is not None for x in r) < 12 else '%.2f' % np.median([x for x in r if x is not None])
        for r in L[::3]
    )
    print(
        name,
        np.round(p, 1),
        np.round(a, 2),
        '\n  in ',
        f(inn),
        '\n  out',
        f(ou),
        '\n  rim top per 45deg',
        [
            round(max([h for h, r in zip(hs, inn) if r[j] is not None and r[j] < 2.2], default=9), 1)
            for j in range(0, na, 6)
        ],
    )
(H / 'cups.json').write_text(json.dumps(out, default=float))
