"""Tank hardware -> public/assets/hardware/{wavemaker,nozzle,weir,probe}.glb + hardware.json
  Blender -b --factory-startup --python-exit-code 1 -P assets/hardware/build.py -- [name ...]
Deterministic (fixed seeds), no inputs. Modelled in millimetres y-up, exported in metres."""

import bpy, sys, json, pathlib

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from hwlib import *
from mathutils.bvhtree import BVHTree
from mathutils import Vector

OUT = HERE.parents[1] / 'public/assets/hardware'
OUT.mkdir(parents=True, exist_ok=True)
# surface classes: swatch index, COLOR_0.b, growth factor
MAT = dict(
    plastic=(0, 0.0, 1.0),
    gloss=(1, 0.0, 0.75),
    rubber=(2, 0.5, 0.6),
    steel=(3, 1.0, 0.12),
    prop=(4, 0.0, 0.25),
)
SWATCH = [
    ((14, 14, 15), 0.46, 0.0),
    ((12, 12, 13), 0.24, 0.0),
    ((20, 20, 21), 0.68, 0.0),
    ((176, 178, 180), 0.28, 1.0),
    ((52, 54, 58), 0.3, 0.0),
]  # sRGB, roughness, metalness


def part(mesh, mat, age=1.0):
    V, F = mesh
    return (V, F, mat, age)


# ------------------------------------------------------------------ wavemaker
PIVOT_Z = 65.0


def wavemaker():
    S = []
    # magnet puck on the glass: soft pad, shell with a seam groove and domed face
    S.append(
        part(
            revolve(
                fillet(
                    [(0, 0), (22, 0), (22, 2.2), (0, 2.2)], [0, 0.7, 0.7, 0], closed=False, seg=2, maxlen=5
                ),
                40,
            ),
            'rubber',
        )
    )
    pk = [
        (0, 2),
        (21.5, 2),
        (23.5, 3.5),
        (23.5, 9.3),
        (22.8, 9.6),
        (22.8, 10.3),
        (23.5, 10.6),
        (23.5, 15),
        (20, 18),
        (12, 19),
        (0, 19.3),
    ]
    S.append(
        part(
            revolve(
                fillet(pk, [0, 1, 1, 0.2, 0.15, 0.15, 0.2, 2.5, 2, 3, 0], closed=False, seg=2, maxlen=4),
                40,
                rfun=parting(0.16, (np.pi / 2, 3 * np.pi / 2), 0.08),
            ),
            'plastic',
        )
    )
    # short mount: collar, ball, socket
    S.append(
        part(
            revolve(
                fillet(
                    [(0, 18), (11, 18), (11, 22), (7, 23), (6, 25), (0, 25)],
                    [0, 0.8, 1, 0.6, 0, 0],
                    closed=False,
                ),
                28,
            ),
            'gloss',
            0.8,
        )
    )
    S.append(
        part(
            revolve([(9 * np.sin(a), 27 - 9 * np.cos(a)) for a in np.linspace(0, np.pi, 16)], 28),
            'gloss',
            0.6,
        )
    )
    # knurled lock ring
    S.append(
        part(
            revolve(
                fillet([(7, 27.5), (13, 27.5), (13, 32.5), (7, 32.5)], 0.9, seg=1, maxlen=3),
                72,
                closed=True,
                rfun=lambda T, r, a: r + np.where(r > 12, 0.45 * np.clip(np.sin(T * 18) * 2, -1, 1), 0),
            ),
            'plastic',
        )
    )
    # motor pod
    pod = [
        (0, 31),
        (13, 31),
        (19, 33.5),
        (21.5, 38),
        (21.5, 43.2),
        (20.8, 43.5),
        (20.8, 44.3),
        (21.5, 44.6),
        (21.5, 50),
        (19, 54),
        (8, 55),
        (0, 55),
    ]
    S.append(
        part(
            revolve(
                fillet(
                    pod, [0, 2, 3, 3, 0.2, 0.15, 0.15, 0.2, 3, 1.5, 0.5, 0], closed=False, seg=2, maxlen=4
                ),
                40,
                rfun=parting(0.18, width=0.08),
            ),
            'plastic',
        )
    )
    # cable gland on top
    gl = spline([(0, 19, 42), (0, 26, 41), (0, 30, 37)], 1.1)
    S.append(part(tube(gl, 3.6 + 0.45 * np.sin(np.arange(len(gl)) * 1.9), 12), 'rubber'))
    S.append(part(revolve([(0, 54), (3.2, 54), (3.2, 57), (1.7, 57.4), (1.7, 64), (0, 64)], 18), 'steel'))
    # rear intake bell: curved thin ribs from pod to the waist ring
    zr = 68.0

    def bell(t):
        return (
            17 + 20.3 * np.sin(t * np.pi / 2) ** 0.9,
            50 + (zr - 50) * (1 - np.cos(t * np.pi / 2)) ** 0.75,
        )

    def rib(curve, th0, swirl, w, h, t0=0.0, t1=1.0, ns=11):
        t = np.linspace(t0, t1, ns)
        r, z = curve(t)
        th = th0 + swirl * t**1.4
        p = np.stack([r * np.cos(th), r * np.sin(th), z], 1)
        up = np.stack([np.cos(th), np.sin(th), np.zeros(ns)], 1)
        dr = np.gradient(r)
        dz = np.gradient(z)
        nrm = unit(np.stack([np.abs(dz), -dr * np.sign(dz + 1e-9)], 1))
        up = np.stack([nrm[:, 0] * np.cos(th), nrm[:, 0] * np.sin(th), nrm[:, 1]], 1)
        return sweep(p, rect(w, h, min(w, h) * 0.42, seg=1, maxlen=9), up)

    for k in range(12):
        S.append(part(rib(bell, TAU * k / 12, -0.3, 2.6, 1.5, t1=1.0), 'plastic'))
    S.append(
        part(
            revolve(
                fillet([(35.2, 66), (37.5, 66), (37.5, 72), (35.2, 72)], 0.9, seg=2, maxlen=3),
                60,
                closed=True,
            ),
            'gloss',
        )
    )
    S.append(
        part(
            revolve(fillet([(16, 49), (19, 49), (19, 52), (16, 52)], 0.8, seg=1, maxlen=3), 40, closed=True),
            'plastic',
        )
    )

    # front grille: swirled ribs from the waist ring to the hub
    def dome(t):
        return (36.4 * np.cos(t * np.pi / 2 * 0.855), 71 + 25 * np.sin(t * np.pi / 2) ** 0.95)

    for k in range(13):
        S.append(part(rib(dome, TAU * k / 13 + 0.07, 0.85, 1.2, 2.6, ns=15), 'plastic'))
    for t in (0.5,):
        r, z = dome(t)
        S.append(
            part(
                revolve(
                    fillet(
                        [(r - 0.9, z - 0.7), (r + 0.9, z - 0.7), (r + 0.9, z + 0.9), (r - 0.9, z + 0.9)],
                        0.7,
                        seg=1,
                    ),
                    48,
                    closed=True,
                ),
                'plastic',
            )
        )
    hub = [(0, 93), (6, 93), (9.6, 94), (9.6, 96.8), (7.5, 98.2), (5.2, 98.2), (4.6, 97.6), (0, 98.6)]
    S.append(
        part(
            revolve(fillet(hub, [0, 1, 0.8, 0.9, 0.5, 0.3, 0.3, 0], closed=False, seg=2, maxlen=3), 28),
            'gloss',
        )
    )
    # propeller, its own node: hub, spinner and three twisted blades
    P = [
        part(
            revolve(
                fillet(
                    [(0, -6), (6.6, -6), (7.2, 3), (4.5, 7.5), (0, 8.6)],
                    [0, 0.8, 1.5, 2, 0],
                    closed=False,
                    seg=3,
                    maxlen=3,
                ),
                28,
            ),
            'prop',
        )
    ]
    for k in range(3):
        loops = []
        for u in np.r_[np.linspace(0, 0.9, 10), 0.95, 0.985, 1.0]:
            r = 5.6 + 21.4 * u
            chord = (9 + 17 * np.sin(np.pi * min(u * 0.8, 1)) ** 0.8) * np.sqrt(max(1 - u**6, 0.04))
            beta = np.radians(40 - 18 * u)
            th = TAU * k / 3 + 0.55 * u * u
            v = -np.cos(np.linspace(0, np.pi, 11))
            tk = (1.5 - 0.7 * u) * np.sqrt(np.clip(1 - v**2, 0, 1)) ** 0.7 + 0.12
            v2 = np.r_[v, v[-2:0:-1]]
            off = np.r_[tk, -tk[-2:0:-1]] / 2
            s = v2 * chord / 2
            camber = 0.9 * (1 - v2**2)
            ang = th + (s * np.cos(beta) - (off + camber) * np.sin(beta)) / r
            z = s * np.sin(beta) + (off + camber) * np.cos(beta)
            loops.append(np.stack([r * np.cos(ang), r * np.sin(ang), z], 1))
        P.append(part(loft(loops), 'prop'))
    P = [(V + [0, 0, PIVOT_Z], F, m, a) for V, F, m, a in P]
    # power cable: up from the gland, back to the glass, then up
    cb = spline(
        [
            (0, 29, 38),
            (0, 40, 30),
            (0.8, 49, 14),
            (1.6, 62, 4.2),
            (4, 88, 2.2),
            (2.5, 120, 2.2),
            (5, 150, 2.2),
        ],
        2.2,
    )
    C = [part(tube(cb, 2.1, 7), 'rubber')]
    return dict(wavemaker=(S, (0, 0, 0)), propeller=(P, (0, 0, PIVOT_Z)), cable=(C, (0, 0, 0)))


# ------------------------------------------------------------------ return nozzle
def rot_to(d):
    z = unit(np.array(d, 'f8'))
    x = unit(np.cross([0, 1, 0], z))
    return np.stack([x, np.cross(z, x), z], 1)


def nozzle():
    rng = np.random.default_rng(7)
    S = []
    GLASS = 10.0
    # rim saddle: U clip over a 10 mm pane (pane z -10..0, top at y 0), inverted U in (z, y)
    u = [
        (0.3, -24),
        (3.2, -24),
        (3.6, -20),
        (3.4, 4),
        (-13.4, 4),
        (-13.4, -28),
        (-10.3, -28),
        (-10.3, 0.3),
        (0.3, 0.3),
    ]
    V, F = slab(
        fillet(u, [0.8, 1, 1.5, 3, 3, 1.2, 1.2, 0.5, 0.5], seg=3, maxlen=2.4)[::1],
        30,
        1.1,
        spacing=3.4,
        seg=2,
    )
    V = np.stack([V[:, 2] - 15, V[:, 1], V[:, 0]], 1)
    S.append(part((V, F[:, ::-1]), 'plastic'))
    # cradle that grips the pipe
    S.append(
        part(
            revolve(
                fillet([(9.6, -5), (13.4, -5), (13.4, 5), (9.6, 5)], 1.1, maxlen=2),
                28,
                closed=True,
                origin=(0, 14.5, -5),
            ),
            'plastic',
        )
    )
    S.append(part(slab(rect(14, 9, 1.5) + [0, 7.2], 8, 1.0), 'plastic')) if False else None
    V, F = slab(rect(13, 8, 1.2), 9, 1.0)
    S.append(part((V + [0, 6.3, -9.5], F), 'plastic'))
    # rigid elbow from the pump hose outside, over the rim
    pipe = spline(
        [(0, -34, -24.5), (0, -12, -24.5), (0, 4, -22.5), (0, 13, -15), (0, 14.8, -6), (0, 14.5, 3)], 1.8
    )
    S.append(part(tube(resample(pipe, 3.0), 9.2, 28, round_ends=False), 'gloss'))
    barb = [(9.2, -0.5), (10.8, 0), (10.8, 2), (9.6, 7), (10.8, 7.2), (9.4, 12), (8.6, 12), (8.6, -0.5)]
    S.append(
        part(
            revolve(
                fillet(barb, 0.35, seg=2, maxlen=3), 28, closed=True, origin=(0, -33, -24.5), axis=(0, -1, 0)
            ),
            'gloss',
        )
    )
    # ball-and-socket segments
    P = 17.6

    def segment():
        o = []  # (r, s): joint at s=0, next joint at s=P
        for s in np.linspace(-4.5, 6.6, 9):
            o.append((np.sqrt(9.6**2 - s * s), s))
        o += [(6.9, 7.4), (7.3, 8.6)]
        for s in np.linspace(P - 7.8, P + 1.6, 9):
            o.append((np.sqrt(12.1**2 - (s - P) ** 2), s))
        o += [(12.15, P + 2.3), (11.7, P + 3.0), (10.3, P + 3.05), (9.75, P + 2.4)]
        for s in np.linspace(P + 1.4, P - 6.4, 6):
            o.append((np.sqrt(9.85**2 - (s - P) ** 2), s))
        o += [(6.4, P - 8.2), (6.4, -4.5)]
        rr = np.zeros(len(o))
        i = int(np.argmax([q[1] for q in o]))
        rr[i - 2 : i + 1] = 0.35
        return fillet(o, rr, seg=2, maxlen=3.4)

    pos = np.array([0, 14.5, 1.5])
    pitch = [6, -16, -34, -50, -63]
    yaw = [1.5, 5, 7, 12, 14]
    S.append(
        part(
            revolve(
                fillet([(6.4, -4), (10.8, -4), (12, -1), (12, 2.2), (9.8, 3), (6.4, -1)], 0.5, seg=2),
                32,
                closed=True,
                origin=pos,
                axis=(0, 0, 1),
            ),
            'plastic',
        )
    )
    joints = []
    for i, (pt, yw) in enumerate(zip(pitch, yaw)):
        a, b = np.radians(pt + rng.uniform(-2, 2)), np.radians(yw + rng.uniform(-2, 2))
        d = np.array([np.sin(b) * np.cos(a), np.sin(a), np.cos(b) * np.cos(a)])
        phase = rng.uniform(0, np.pi)
        S.append(
            part(
                revolve(
                    segment(),
                    32,
                    closed=True,
                    origin=pos,
                    axis=d,
                    rfun=parting(0.2, (phase, phase + np.pi), 0.06),
                ),
                'plastic',
                rng.uniform(0.6, 1.15),
            )
        )
        joints.append(pos.tolist())
        pos = pos + d * P
    # flat fan nozzle: ball, neck, flare to a wide slot with two vanes
    d = unit(
        np.array(
            [
                np.sin(np.radians(15)) * np.cos(np.radians(-68)),
                np.sin(np.radians(-68)),
                np.cos(np.radians(15)) * np.cos(np.radians(-68)),
            ]
        )
    )
    R = rot_to(d)
    th = np.linspace(0, TAU, 38, endpoint=False)

    def se(s, a, b, p):
        c, q = np.cos(th), np.sin(th)
        return (
            pos
            + np.stack(
                [a * np.sign(c) * np.abs(c) ** p, b * np.sign(q) * np.abs(q) ** p, np.full(len(th), s)], 1
            )
            @ R.T
        )

    st = [
        (-4.5, 8.5, 8.5, 1),
        (-2, 9.35, 9.35, 1),
        (0, 9.6, 9.6, 1),
        (3, 9.1, 9.1, 1),
        (6.4, 7.1, 7.1, 1),
        (8.6, 7.3, 7.3, 1),
        (9.4, 9.6, 9.6, 1),
        (11.5, 9.6, 9.6, 1),
        (13, 8.9, 8.6, 1),
        (16, 10, 7.6, 0.9),
        (19, 12, 6.6, 0.75),
        (22, 14.6, 5.7, 0.65),
        (25, 17.2, 5, 0.55),
        (28, 19.4, 4.7, 0.5),
        (30.5, 20.6, 4.6, 0.45),
        (32, 21.3, 5.1, 0.45),
        (34.3, 21.4, 5.2, 0.45),
        (35.2, 20.9, 4.7, 0.45),
        (35.2, 19.9, 3.3, 0.45),
        (34.2, 19.4, 3.0, 0.45),
        (31, 18.6, 3.0, 0.5),
        (26, 14.5, 3.2, 0.6),
        (19, 8.5, 4.4, 0.8),
        (10, 6.2, 6.2, 1),
        (-4.5, 6.2, 6.2, 1),
    ]
    V, F = grid(np.array([se(*x) for x in st]), close_u=True, close_v=True)
    S.append(part((V, outward(V, F)), 'plastic'))
    for x in (-6.6, 6.6):
        V, F = slab(
            fillet([(-4, 22), (4, 22), (4, 33.6), (-4, 33.6)], 0.4, seg=2, maxlen=2), 1.1, 0.35, spacing=2
        )
        W = np.stack([V[:, 2] - 0.55 + x * ((V[:, 1] - 12) / 22), V[:, 0] * 0.85, V[:, 1]], 1)
        S.append(part((pos + W @ R.T, F[:, ::-1]), 'plastic'))
    mouth = pos + d * 35.2
    path = resample(np.array([(0, 4, -5)] + joints + [pos.tolist(), mouth.tolist()]), 2.0)
    info = dict(
        mouth=(mouth / 1000).round(4).tolist(), mouthDirection=d.round(4).tolist(), glassThickness=0.010
    )
    return dict(nozzle=(S, (0, 0, 0))), info


# ------------------------------------------------------------------ overflow weir
def weir():
    W, H, SW, TW, DEPTH, N = 200.0, 60.0, 6.0, 4.0, 39.0, 19
    x0 = -(N * SW + (N - 1) * TW) / 2
    pts, rad = [(-W / 2, -H), (W / 2, -H), (W / 2, 0)], [2.5, 2.5, 1.4]
    for i in range(N - 1, -1, -1):
        a = x0 + i * (SW + TW)
        b = a + SW
        pts += [(b, 0), (b, -DEPTH), (a, -DEPTH), (a, 0)]
        rad += [1.3, 2.98, 2.98, 1.3]
    pts.append((-W / 2, 0))
    rad.append(1.4)
    S = [part(slab(fillet(pts, rad, seg=4, maxlen=3.0), 3.4, 0.9, spacing=3.3, seg=2), 'plastic')]
    V, F = slab(rect(W - 8, 5.5, 2.4, seg=4, maxlen=2.6), 2.4, 1.1, spacing=3.2, seg=2)
    S.append(part((V + [0, -H + 6.5, 2.9], F), 'plastic', 0.9))
    # mould parting line just under the slots, and two snap bosses with screw recesses
    S.append(
        part(
            tube(resample(np.array([(-W / 2 + 2.5, -44.6, 3.38), (W / 2 - 2.5, -44.6, 3.38)]), 2.5), 0.22, 6),
            'plastic',
        )
    )
    for x in (-86, 86):
        boss = [(0, 0), (6, 0), (6, 4.4), (4.8, 5.4), (3, 5.4), (2.4, 3.6), (1, 3.6), (0, 3.8)]
        S.append(
            part(
                revolve(
                    fillet(boss, [0, 0.4, 0.9, 0.6, 0.3, 0.3, 0.2, 0], closed=False, maxlen=1.8),
                    30,
                    origin=(x, -50.5 + 0, 2.6),
                ),
                'gloss',
            )
        )
    return dict(weir=(S, (0, 0, 0))), dict(
        slots=N, slotWidth=0.006, toothWidth=0.004, slotDepth=DEPTH / 1000, plate=0.0034
    )


# ------------------------------------------------------------------ thermometer probe
def probe():
    S = []
    cup = [
        (0, 0.9),
        (4, 0.9),
        (9, 0.55),
        (12.5, 0.1),
        (14, 0),
        (14.3, 0.5),
        (13.6, 1.3),
        (10, 3.3),
        (6, 4.6),
        (4, 6),
        (3.3, 8),
        (3.3, 9),
        (0, 9),
    ]
    S.append(
        part(
            revolve(
                fillet(cup, [0, 1, 2, 1, 0.25, 0.3, 0.5, 2.5, 1.5, 1, 0.5, 0.6, 0], closed=False, maxlen=2),
                64,
            ),
            'rubber',
        )
    )
    V, F = slab(
        fillet([(9.5, -1.5), (20.5, -1.5), (20.5, 7.5), (15, 7.5), (13, 1.5), (9.5, 1.5)], 0.7, maxlen=2),
        3,
        0.5,
        spacing=2,
    )
    S.append(part((V + [-1.5, 6, -1.5], F), 'plastic'))  # pull tab
    Z = 13.0
    X = 0.0
    V, F = slab(rect(5.6, 9, 1.4, seg=3), 4.6, 1.0)
    S.append(part((V + [X, 0, 6.6], F), 'rubber'))
    S.append(
        part(
            revolve(
                fillet([(3.05, -4.5), (5, -4.5), (5, 4.5), (3.05, 4.5)], 0.8, maxlen=1.6),
                36,
                closed=True,
                origin=(X, 0, Z),
                axis=(0, 1, 0),
            ),
            'rubber',
        )
    )
    tip = (
        [(0, -43)]
        + [(3 * np.sin(a), -40 - 3 * np.cos(a)) for a in np.linspace(0.25, np.pi / 2, 6)]
        + [(3, y) for y in np.arange(-38, 8, 2.4)]
        + [(3, 8), (2.7, 8.5), (0, 8.5)]
    )
    S.append(part(revolve(tip, 28, origin=(X, 0, Z), axis=(0, 1, 0)), 'steel'))
    boot = [(0, 7), (3.5, 7), (3.7, 7.6), (3.7, 15), (3.2, 15.8)]
    for k in range(5):
        y = 16.2 + k * 2.1
        r = 3.1 - 0.28 * k
        boot += [(r - 0.6, y + 0.3), (r, y + 0.8), (r - 0.15, y + 1.5)]
    boot += [(1.55, 28), (0, 28)]
    S.append(
        part(
            revolve(fillet(boot, 0.3, closed=False, seg=2, maxlen=2), 24, origin=(X, 0, Z), axis=(0, 1, 0)),
            'rubber',
        )
    )
    cb = spline(
        [
            (0, 26, Z),
            (0.3, 38, Z - 0.2),
            (1.8, 52, 9.5),
            (3, 63, 2.2),
            (3.6, 71.5, -4.5),
            (4.6, 69, -12.5),
            (6, 55, -13.5),
            (9, 25, -13),
            (8, -5, -14.5),
            (12, -30, -13.5),
            (13, -62, -16),
        ],
        1.6,
    )
    S.append(part(tube(cb, 1.45, 9), 'rubber'))
    return dict(probe=(S, (0, 0, 0))), dict(
        rimAboveOrigin=0.064, glassThickness=0.010, tipBottom=[0, -0.043, 0.013]
    )


# ------------------------------------------------------------------ vertex data, export
def hemi(n):
    i = np.arange(n) + 0.5
    r = np.sqrt(i / n)
    t = i * 2.399963
    return np.stack([r * np.cos(t), r * np.sin(t), np.sqrt(1 - r * r)], 1)


def attributes(nodes, seed, glass):
    """AO by ray casts against the whole assembly (and the glass), growth mask from facing, convex edges, age and noise."""
    allV, allF = merge([(p[0], p[1]) for parts, _ in nodes.values() for p in parts])
    vs, fs = allV.tolist(), allF.tolist()
    if glass is not None:
        n = len(vs)
        vs += glass
        fs += [[n, n + 1, n + 2], [n, n + 2, n + 3]]
    bvh = BVHTree.FromPolygons(vs, fs)
    H = hemi(48)
    out = {}
    for name, (parts, pivot) in nodes.items():
        res = []
        for V, F, mat, age in parts:
            fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
            N = np.zeros_like(V)
            for k in range(3):
                np.add.at(N, F[:, k], fn)
            N = unit(N)
            t = unit(np.cross(N, np.where(np.abs(N[:, :1]) < 0.9, [1.0, 0, 0], [0, 1.0, 0])))
            b = np.cross(N, t)
            ao = np.ones(len(V))
            for i in range(len(V)):
                D = H[:, :1] * t[i] + H[:, 1:2] * b[i] + H[:, 2:] * N[i]
                o = Vector(V[i] + N[i] * 0.06)
                hit = 0.0
                for d in D:
                    h = bvh.ray_cast(o, Vector(d), 22.0)
                    if h[0] is not None:
                        hit += 1 - (h[3] / 22.0) ** 2
                ao[i] = 1 - hit / len(H)
            E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)
            d = V[E[:, 1]] - V[E[:, 0]]
            L = np.maximum(np.linalg.norm(d, axis=1), 0.25)  # convex curvature, 1/mm
            cv = np.zeros(len(V))
            cnt = np.zeros(len(V))
            for a_, s_ in ((0, 1), (1, -1)):
                np.add.at(cv, E[:, a_], -(s_ * d * N[E[:, a_]]).sum(1) * 2 / L**2)
                np.add.at(cnt, E[:, a_], 1)
            edge = np.clip(cv / np.maximum(cnt, 1) * 1.1, 0, 1)
            W = V + np.array([11.3, 5.7, 2.9])
            colony = noise(W / 17, seed) * 0.65 + noise(W / 7.5, seed + 1) * 0.35
            crust = noise(W / 3.6, seed + 2) * 0.6 + noise(W / 1.7, seed + 3) * 0.4
            up = np.clip(N[:, 1] * 0.6 + 0.4, 0, 1)
            bias = 0.50 * up + 0.2 * edge + 0.16 * (1 - ao) * (ao > 0.25) + (age - 1) * 0.25
            sm = lambda a, b, x: (lambda u: u * u * (3 - 2 * u))(np.clip((x - a) / (b - a), 0, 1))
            patch = sm(0.78, 1.08, colony + bias * 0.62 + (crust - 0.5) * 0.45)
            speck = sm(0.66, 0.80, noise(W / 2.1, seed + 9)) * (0.25 + 0.75 * up)
            g = (
                np.clip(patch * (0.55 + 0.75 * sm(0.3, 0.7, crust)) + speck * 0.55 + edge * patch * 0.2, 0, 1)
                * MAT[mat][2]
                * sm(0.08, 0.4, ao)
            )
            col = np.stack([ao, g, np.full(len(V), MAT[mat][1]), np.ones(len(V))], 1)
            res.append((V, F, mat, col))
        out[name] = (res, pivot)
    return out


def material():
    imgs = {}
    for key, vals in (
        ('base', [(*c, 255) for c, r, m in SWATCH]),
        ('orm', [(255, int(r * 255), int(m * 255), 255) for c, r, m in SWATCH]),
    ):
        im = bpy.data.images.new('hw_' + key, 40, 8, alpha=True)
        if key == 'orm':
            im.colorspace_settings.name = 'Non-Color'
        px = np.zeros((8, 40, 4), 'f4')
        for i, v in enumerate(vals):
            px[:, i * 8 : (i + 1) * 8] = np.array(v) / 255
        im.pixels.foreach_set(px.ravel())
        im.pack()
        imgs[key] = im
    m = bpy.data.materials.new('hardware')
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeTexImage')
    a.image = imgs['base']
    a.interpolation = 'Closest'
    nt.links.new(a.outputs[0], bs.inputs['Base Color'])
    b = nt.nodes.new('ShaderNodeTexImage')
    b.image = imgs['orm']
    b.interpolation = 'Closest'
    s = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(b.outputs[0], s.inputs[0])
    nt.links.new(s.outputs[1], bs.inputs['Roughness'])
    nt.links.new(s.outputs[2], bs.inputs['Metallic'])
    return m


def to_bl(v):
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)


def export(asset, nodes, info):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = material()
    entry = dict(file=asset + '.glb', nodes={}, **info)
    total = 0
    lo = np.full(3, 1e9)
    hi = -lo
    for name, (parts, pivot) in nodes.items():
        V, F = merge([(p[0], p[1]) for p in parts])
        col = np.concatenate([p[3] for p in parts])
        sw = np.concatenate([np.full(len(p[1]), MAT[p[2]][0]) for p in parts])
        lo = np.minimum(lo, V.min(0))
        hi = np.maximum(hi, V.max(0))
        me = bpy.data.meshes.new(name)
        me.from_pydata((to_bl(V - pivot) / 1000).tolist(), [], F.tolist())
        me.update()
        uv = me.uv_layers.new(name='UVMap')
        U = np.zeros((len(F), 3, 2), 'f4')
        U[..., 0] = ((sw + 0.5) / len(SWATCH))[:, None]
        U[..., 1] = 0.5
        uv.data.foreach_set('uv', U.ravel())
        ca = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
        ca.data.foreach_set('color', col.astype('f4').ravel())
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = 0
        me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
        me.set_sharp_from_angle(angle=np.radians(50))
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        o.location = to_bl(np.array([pivot], 'f8'))[0] / 1000
        total += len(F)
        entry['nodes'][name] = dict(triangles=len(F), pivot=[round(float(p) / 1000, 4) for p in pivot])
        print(
            asset,
            name,
            'tris',
            len(F),
            'verts',
            len(V),
            'growth mean %.2f' % col[:, 1].mean(),
            '>0.5 %.2f' % (col[:, 1] > 0.5).mean(),
        )
    entry.update(
        triangles=total,
        min=(lo / 1000).round(4).tolist(),
        max=(hi / 1000).round(4).tolist(),
        size=((hi - lo) / 1000).round(4).tolist(),
    )
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / (asset + '.glb')),
        export_format='GLB',
        export_yup=True,
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=True,
        export_tangents=False,
        export_normals=True,
        export_image_format='AUTO',
        export_animations=False,
    )
    if total >= 25000:
        print('OVER BUDGET', asset, total)
    print(
        asset, 'TOTAL', total, 'size mm', (hi - lo).round(1), 'bytes', (OUT / (asset + '.glb')).stat().st_size
    )
    return entry


def plane_z(z, x=200, y0=-200, y1=200):
    return [[-x, y0, z], [x, y0, z], [x, y1, z], [-x, y1, z]]


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    names = args or ['wavemaker', 'nozzle', 'weir', 'probe']
    J = OUT / 'hardware.json'
    doc = json.loads(J.read_text()) if J.exists() else {}
    doc.update(
        units='metres',
        up='+y',
        front='+z',
        color0='r ambient occlusion, g coralline growth mask 0-1, b surface class (0 hard plastic, 0.5 rubber, 1 steel), a 1. Data, do not multiply into base colour.',
    )
    notes = dict(
        wavemaker=dict(
            origin='centre of the magnet puck face that touches the glass; glass is the plane z=0, pump reaches into +z',
            spin=dict(node='propeller', axis=[0, 0, 1]),
        ),
        nozzle=dict(origin='inner top edge of the rim glass; pane occupies z -0.010..0, y<=0; water side +z'),
        weir=dict(origin='top centre of the back face; back face lies in z=0, comb hangs down -y'),
        probe=dict(
            origin='centre of the suction cup face on the glass (z=0); cable goes up and over the rim to -z'
        ),
    )
    for i, a in enumerate(names):
        if a == 'wavemaker':
            nodes, info = wavemaker(), {}
            glass = plane_z(-0.05)
        else:
            nodes, info = dict(nozzle=nozzle, weir=weir, probe=probe)[a]()
            glass = None if a == 'nozzle' else plane_z(-0.05)
        seed = dict(wavemaker=11, nozzle=23, weir=37, probe=41)[a]
        doc.setdefault('assets', {})[a] = export(a, attributes(nodes, seed, glass), {**notes[a], **info})
    J.write_text(json.dumps(doc, indent=1))
