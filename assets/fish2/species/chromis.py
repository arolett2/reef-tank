"""Chromis viridis, adult. Numbers from docs/m0/FISH.md sections 2-4."""

import numpy as np
from fishlib import *

LENGTH, TL_SL, POWER, EVEN = 0.065, 1.30, 2.1, 0.6
FILL = '#45A99C'
STATIONS = dict(
    s=[0, 0.03, 0.07, 0.12, 0.18, 0.25, 0.33, 0.41, 0.50, 0.60, 0.70, 0.80, 0.88, 0.95, 1],
    top=[
        0.018,
        0.068,
        0.110,
        0.151,
        0.188,
        0.214,
        0.233,
        0.240,
        0.234,
        0.208,
        0.166,
        0.116,
        0.082,
        0.070,
        0.072,
    ],
    bot=[
        0.018,
        0.054,
        0.092,
        0.137,
        0.178,
        0.210,
        0.232,
        0.238,
        0.232,
        0.204,
        0.160,
        0.110,
        0.078,
        0.066,
        0.068,
    ],
    hw=[
        0.016,
        0.037,
        0.049,
        0.065,
        0.079,
        0.088,
        0.092,
        0.090,
        0.082,
        0.068,
        0.052,
        0.036,
        0.026,
        0.019,
        0.015,
    ],
)
MOUTH = dict(half=0.040, v=0.004, droop=0.009, gap=0.0011, r1=0.055, fade=0.10, near=0.045, deep=0.025)
EYE = dict(s=0.112, v=0.034, dia=0.089, pupil=0.62, bulge=0.23)
SCALE = dict(
    pitch=0.0278, s=[0, 0.10, 0.20, 0.30, 0.50, 0.80, 1.0], size=[0.42, 0.46, 0.66, 0.92, 1.0, 0.80, 0.55]
)
MESH = dict(lips=16, head=40, trunk=34, around=66)
PINCH = ((1, 0.27, 0.83, 0.55), (-1, 0.56, 0.83, 0.55))
TAIL_END, LEVEL = 0.60, (0.88, 0.985)
DENSE = ((0.034, 0.055, 1.4),)
MID = dict(lips=7, head=16, trunk=20, around=30, cols={'dorsal': 2, 'caudal': 2}, rows=7)

GILL = ([-0.16, -0.12, -0.07, -0.01, 0.05, 0.10, 0.13], [0.170, 0.212, 0.242, 0.256, 0.252, 0.236, 0.220])
PRE = ([-0.11, -0.075, -0.03, 0.02, 0.06], [0.135, 0.172, 0.190, 0.194, 0.190])


def head(b):
    s, v = b.s0, b.v0
    P = b.P0
    D = np.zeros_like(s)
    cav = np.zeros_like(s)
    side = np.abs(P[..., 2])
    lip = np.exp(-(((b.rho - 0.0085) / 0.0070) ** 2)) * (0.40 + 0.60 * np.abs(b.sn))
    D += np.where(b.sn > 0, 0.0014, 0.0030) * lip - 0.0010 * np.exp(-(((b.rho - 0.0240) / 0.0050) ** 2))
    cav += 0.40 * np.exp(-(((b.rho - 0.0225) / 0.0040) ** 2)) + 0.9 * gauss(b.rho - 0.0011, 0.0025)
    m = (
        np.exp(-((((s - 0.048) + 0.55 * (v + 0.004)) / 0.009) ** 2))
        * np.exp(-(((v + 0.010) / 0.024) ** 2))
        * (side > 0.015)
    )
    D += 0.0022 * m  # jaw bone
    D += 0.0030 * np.exp(-(((s - 0.165) / 0.040) ** 2) - ((v + 0.045) / 0.040) ** 2) + 0.0090 * np.exp(
        -(((-0.559 * (s - 0.291) + 0.829 * (v + 0.014)) / 0.040) ** 4)
        - ((0.829 * (s - 0.291) + 0.559 * (v + 0.014) - 0.004) / 0.019) ** 2
    )
    D, cav, b.gill, b.gill_f = flap(b, D, cav, GILL, -0.165, 0.13, 0.0016, 0.06, 0.10, 2.2)
    D, cav, _, _ = flap(b, D, cav, PRE, -0.115, 0.065, 0.0004, 0.04, 0.03, 2.0)
    D, cav = orbit(b, D, cav, sink=0.0018, rim=0.0010, crease=0.40, reach=1.6, wide=0.0065)
    D, cav = pits(b, D, cav, (((0.052, 0.050), 0.0017),), depth=0.0010, dark=0.4)
    D += 0.0016 * fbm(P, 8, 11, 3) * smooth(0.04, 0.15, s)
    D += 0.0012 * gauss(side, 0.005) * smooth(0.23, 0.28, s) * (1 - smooth(0.78, 0.83, s)) * (
        v > 0
    ) + 0.0012 * gauss(side, 0.005) * smooth(0.52, 0.57, s) * (1 - smooth(0.78, 0.82, s)) * (v < 0)
    return D, np.clip(cav, 0, 1)


def scale_mask(b):
    d = np.minimum(*[np.linalg.norm(b.P0 - E, axis=-1) for E, n in b.eyes.values()])
    return (
        smooth(0.070, 0.125, b.s0 + 0.5 * np.maximum(b.v0 - 0.02, 0))
        * smooth(0.048, 0.062, d)
        * (1 - smooth(0.965, 1.025, b.s0))
    )


def soft(b):
    """Scales stand out on back and flank, hardly on belly and cheek."""
    h = b.v0 / np.where(b.v0 > 0, np.maximum(b.top_at(b.s0), 0.02), np.maximum(b.bot_at(b.s0), 0.02))
    return (1 - 0.75 * smooth(0.25, 0.80, -h)) * (
        0.30 + 0.70 * smooth(0.20, 0.30, b.s0 + 0.25 * np.maximum(b.v0, 0))
    )


def lateral(b):
    vl = b.top_at(b.s0) * pchip([0.24, 0.40, 0.74], [0.58, 0.70, 0.74], b.s0)
    x = np.mod(b.scale['X'], 1)
    return (
        gauss(b.v0 - vl, 0.0026)
        * smooth(0.10, 0.3, x)
        * (1 - smooth(0.7, 0.95, x))
        * smooth(0.25, 0.29, b.s0)
        * (1 - smooth(0.66, 0.72, b.s0))
    )


def micro(b):
    """Large overlapping scales: a step at each free edge, growth rings and grooves on the plate."""
    k = b.scale
    m = scale_mask(b) * soft(b)
    r = k['R']
    big = 0.5 * k['pitch'] / 0.037  # half the relief of the first build
    plate = 0.5 * (k['du'] + r) / r
    lip = 1 - np.exp(-k['edge'] / 0.10)
    ang = np.arctan2(k['dw'], k['du'] + 0.9 * r)
    rings = np.sin(k['edge'] * 42 + 2 * k['rnd']) * 0.00003 + 0.00004 * np.sin(ang * 24) * smooth(
        0.0, 0.5, k['edge']
    )
    skin = 0.00008 * fbm(b.P0, 140, 21, 3)
    return m * big * (0.00080 * plate * lip + rings) + skin * (1.2 - 0.7 * m) + 0.00016 * lateral(b) * m


def tilt(b):
    """Tangent-space lean of each scale: a shallow dome plus its own random angle, so single scales light up."""
    k = b.scale
    m = 0.5 * scale_mask(b) * soft(b) * smooth(0.0, 0.22, k['edge'])
    r2 = np.modf(k['rnd'] * 97.13)[0]
    up = np.where((b.phi < np.pi / 2) & (b.phi > -np.pi / 2), -1.0, 1.0)
    x = 0.20 * k['du'] / k['R'] + 0.09 * (k['rnd'] - 0.5)
    y = up * (0.20 * k['dw'] / k['R']) + 0.09 * (r2 - 0.5)
    return np.stack([x * m, y * m, 0 * x], -1)


def fins(b):
    out = []
    Z = lambda j: (0, 0, 1.0)
    I = np.arange
    T = (0.40, 0.82)
    # dorsal XII,10, pointed behind
    s = np.r_[np.linspace(0.285, 0.610, 12), np.linspace(0.632, 0.795, 10)]
    edge = hull(
        [
            (0.272, 0.205),
            (0.292, 0.268),
            (0.350, 0.325),
            (0.460, 0.350),
            (0.580, 0.338),
            (0.700, 0.312),
            (0.830, 0.290),
            (1.010, 0.283),
            (0.925, 0.185),
            (0.870, 0.125),
            (0.810, 0.095),
        ]
    )
    an = np.r_[np.linspace(66, 46, 12), np.linspace(44, 22, 10)]
    R = [
        ray((x, b.top_at(x) - 0.012, 0), a, reach_edge((x, b.top_at(x) - 0.012), a, edge), i < 12, 0.04)
        for i, (x, a) in enumerate(zip(s, an))
    ]
    out.append(
        Fin(
            'dorsal',
            1,
            R,
            Z,
            corner=((1.2, 0.12), (1.6, 0.3)),
            notch_soft=0.002,
            notch_spine=0.010,
            wave=(0.004, 1.5, 0.1),
            pleat=0.0010,
            edges=('first', 'last'),
            cols=4,
            rows=9,
            seed=3,
            trans=T,
            raycut=0.70,
            rod=0.0016,
            ragged=0,
            rise=(0.05, 0.28),
            quick=(0.004, 0.04),
        )
    )
    # caudal: deep fork, outer rays drawn out into filaments
    n = 19
    k = np.linspace(1, -1, n)
    L = pchip(
        [-0.22, 0, 0.22, 0.45, 0.62, 0.74, 0.84, 0.90, 0.95, 1],
        [0.178, 0.168, 0.178, 0.206, 0.246, 0.300, 0.386, 0.348, 0.208, 0.098],
        np.abs(k),
    )
    L = L * (1 + 0.03 * k)
    R = [
        dict(
            root=(0.992 - 0.010 * x * x, 0.002 + 0.062 * x, 0),
            dir=(np.cos(np.radians(31 * x)), np.sin(np.radians(31 * x)), 0),
            len=l,
            spine=False,
            curl=(0.02, -0.13 * x * abs(x), 0.03 * x),
        )
        for x, l in zip(k, L)
    ]
    out.append(
        Fin(
            'caudal',
            3,
            R,
            Z,
            notch_soft=0.004,
            wave=(0.009, 0.9, 0.3),
            pleat=0.0011,
            edges=('first', 'last'),
            cols=4,
            rows=12,
            seed=5,
            root_t=0.0135,
            trans=T,
            raycut=0.65,
            rod=0.0017,
            ragged=0,
            rise=(0.24, 0.50),
            quick=(0.02, 0.42),
        )
    )
    # anal II,10
    s = np.r_[0.575, 0.597, np.linspace(0.620, 0.795, 10)]
    edge = hull(
        [
            (0.556, -0.190),
            (0.580, -0.265),
            (0.640, -0.322),
            (0.740, -0.338),
            (0.850, -0.318),
            (0.925, -0.262),
            (0.905, -0.175),
            (0.805, -0.090),
        ]
    )
    an = np.r_[62, 58, np.linspace(54, 24, 10)]
    R = [
        ray((x, -b.bot_at(x) + 0.012, 0), -a, reach_edge((x, -b.bot_at(x) + 0.012), -a, edge), i < 2, 0.04)
        for i, (x, a) in enumerate(zip(s, an))
    ]
    out.append(
        Fin(
            'anal',
            2,
            R,
            Z,
            corner=((1.2, 0.15), (1.6, 0.3)),
            notch_soft=0.002,
            notch_spine=0.010,
            wave=(0.004, 1.0, 0.5),
            pleat=0.0010,
            edges=('first', 'last'),
            cols=4,
            rows=9,
            seed=8,
            trans=T,
            raycut=0.70,
            rod=0.0016,
            ragged=0,
            rise=(0.05, 0.28),
            quick=(0.004, 0.04),
        )
    )
    blade = [
        (0.06, -0.30),
        (0.34, -0.48),
        (0.66, -0.42),
        (0.92, -0.10),
        (1.00, 0.24),
        (0.90, 0.56),
        (0.66, 0.70),
        (0.34, 0.52),
    ]
    out.append(
        pectoral(
            b,
            (0.291, -0.014),
            56,
            0.015,
            40,
            (44, 0),
            0.258,
            blade,
            17,
            curl=0.02,
            first=(),
            last=(),
            corner=((2.6, 0.22), (2.2, 0.22)),
            sink=(0.004, 0.003),
            bow=0.10,
            notch_soft=0.002,
            ragged=0,
            rise=(0.08, 0.30),
            wave=(0.006, 0.8, 0.2),
            pleat=0.0009,
            edges=('first',),
            cols=3,
            rows=10,
            quick=(0.004, 0.10),
            trans=(0.90, 1.0),
            raycut=0.35,
            root_t=0.006,
            rod=0.0008,
            seed=12,
        )
    )
    out.append(
        pelvic(
            b,
            0.300,
            0.036,
            0.028,
            -0.05,
            (-58, -26),
            [0.215, 0.260, 0.232, 0.195, 0.156, 0.116],
            0.22,
            (0.09, 0.02, -0.04),
            corner=((1.0, 0.10), (1.8, 0.3)),
            notch_soft=0.004,
            notch_spine=0.01,
            ragged=0,
            rise=(0.08, 0.32),
            wave=(0.008, 0.8, 0.4),
            pleat=0.0010,
            edges=('first',),
            cols=5,
            rows=10,
            seed=14,
            rod=0.0018,
            trans=T,
            raycut=0.6,
        )
    )
    return out


# ---------------------------------------------------------------- colour
FLANK, BACK, BELLY = rgb('#2FA886'), rgb('#0E5F74'), rgb('#C2E6D8')


def skin(P, h):
    n = fbm(P, 6, 71, 4)
    f = fbm(P, 30, 75, 3)
    c = mix(np.broadcast_to(FLANK, P.shape), rgb('#1C8C8C'), 0.8 * smooth(0.0, 0.6, h + 0.25 * n))
    c = mix(c, BACK, 0.85 * smooth(0.40, 1.02, h + 0.20 * n))
    c = mix(c, BELLY, 0.90 * smooth(0.28, 0.95, -h + 0.22 * n))
    return c * (1 + 0.060 * n + 0.045 * f)[..., None]


def paint_body(b):
    P = b.P0
    s, v = b.s0, b.v0
    k = b.scale
    m = scale_mask(b)
    h = b.rel(s, v)
    c = skin(P, h)
    r2 = np.modf(k['rnd'] * 53.7)[0]
    w = fbm(P, 9, 81, 3)
    # each scale has its own hue between apple green and blue, a pale centre and a dusky pocket behind the next one
    hue = np.clip(0.5 + 0.40 * (k['rnd'] - 0.5) + 0.7 * w, 0, 1)
    tint = mix(np.broadcast_to(np.array([0.98, 1.03, 0.95]), P.shape), np.array([0.95, 0.98, 1.07]), hue)
    c = c * (1 + (tint - 1) * (0.4 + 0.6 * m)[..., None])
    core = np.exp(-((np.hypot(k['du'] - 0.12, k['dw'] * 1.1) / 0.36) ** 2))
    rim = np.exp(-(((k['edge'] - 0.09) / 0.06) ** 2))
    pocket = 1 - smooth(-0.62, -0.12, k['du'])
    c = mix(c, rgb('#8FE6CF'), m * 0.16 * core * (0.5 + r2))
    c = c * (1 + m * (0.08 * (r2 - 0.5) - 0.09 * pocket * smooth(-1.1, 0.4, h) + 0.05 * rim))[..., None]
    c = mix(c, rgb('#1F6E78'), m * 0.12 * np.exp(-((k['edge'] / 0.055) ** 2)) * smooth(-1.0, 0.3, h))
    # face: greener, silvery cheek, dusky forehead
    face = 1 - smooth(0.12, 0.27, s + 0.05 * w)
    c = mix(c, rgb('#3FAE9E'), 0.45 * face * (v > -0.4))
    c = mix(c, rgb('#9AD2C8'), 0.55 * face * smooth(0.02, 0.09, -v + 0.02 * w))
    c = mix(c, rgb('#1D6675'), 0.50 * np.exp(-(((s - 0.10) / 0.08) ** 2)) * smooth(0.35, 1.0, h + 0.2 * w))
    # blue lines from the eye to the snout, broken as in life
    nn = 0.0035 * fbm(P, 22, 61, 2)
    brk = smooth(-0.55, 0.05, fbm(P, 55, 63, 2))
    for y0, y1, x1, wd, a in (
        (0.004, 0.040, 0.078, 0.0034, 0.95),
        (0.034, 0.062, 0.080, 0.0028, 0.70),
        (-0.020, 0.008, 0.085, 0.0024, 0.55),
    ):
        t = np.clip((s - 0.012) / (x1 - 0.012), 0, 1)
        l = (
            gauss(v - (y0 + (y1 - y0) * t) + nn, wd)
            * smooth(0.008, 0.02, s)
            * (1 - smooth(x1, x1 + 0.012, s))
        )
        c = mix(c, rgb('#3C9CF2'), a * l * (0.35 + 0.65 * brk))
    cell, idr = voronoi(s / 0.0155 + 3 * (P[..., 2] > 0), v / 0.0135, 67)
    spot = (
        np.exp(-((cell / 0.26) ** 2))
        * (idr > 0.45)
        * face
        * smooth(-0.115, -0.085, v)
        * smooth(0.10, 0.15, s + 0.3 * np.abs(v))
        * smooth(0.045, 0.06, np.minimum(*[np.linalg.norm(P - E, axis=-1) for E, _ in b.eyes.values()]))
    )
    c = mix(c, rgb('#4FA8F0'), 0.50 * spot)
    pig = fbm(P, 210, 85, 2)
    c = c * (1 - 0.10 * smooth(0.2, 0.8, pig) * (0.4 + 0.6 * smooth(-0.4, 0.9, h)))[..., None]
    c = mix(c, rgb('#6FBFB6'), 0.35 * np.exp(-(((b.rho - 0.0095) / 0.008) ** 2)))
    c = c * (1 - 0.035 * lateral(b) * m)[..., None]
    c = mix(
        c, rgb('#1E5C70'), 0.35 * np.exp(-(((s - 0.278) / 0.010) ** 2) - ((v - 0.005) / 0.030) ** 2)
    )  # shade in the fin's armpit
    cav = b.cavity
    c = c * (1 - np.array([0.62, 0.50, 0.42]) * (cav * 0.75)[..., None])
    c = mix(c, rgb('#17201F'), smooth(0.05, 0.5, b.pocket))
    return (
        np.clip(c, 0, 1),
        np.clip(
            0.42 + 0.05 * fbm(P, 60, 97, 3) + 0.10 * pocket * m + 0.10 * (1 - m) - 0.05 * k['rnd'] * m,
            0.25,
            0.9,
        ),
        1 - 0.70 * cav,
    )


def paint_fin(f, b):
    P = f.mid
    p, d = f.p, f.d_edge
    paired = f.name in ('pectoral', 'pelvic')
    up = P[..., 1] > 0
    c = skin(P, 0 * p if paired else b.rel(P[..., 0], P[..., 1]))
    mem = rgb('#6FC4C0') * (1 + 0.06 * fbm(P, 30, 103, 3))[..., None]
    c = mix(
        c,
        mem,
        smooth(*((0.32, 0.75) if f.name == 'caudal' else (0.05, 0.50)), p - 0.10 * (np.abs(f.fr) < 0.22)),
    )
    c = mix(c, rgb('#2C8294'), (0.35 if not paired else 0.22) * f.ray * (1 - 0.4 * p))
    c = mix(c, rgb('#A6E0D8'), 0.12 * f.joint * f.ray)
    if not paired:
        c = mix(c, rgb('#5CAFD6'), 0.16 * (1 - f.ray) * smooth(-0.1, 0.5, fbm(P, 28, 107, 3)) * (1 - 0.5 * p))
    if f.name == 'pectoral':
        c = (
            skin(P, 0.10 + 0 * p)
            * (0.88 - 0.08 * smooth(0.05, 0.5, p) + 0.22 * f.ray)[..., None]
            * [0.95, 1.0, 1.12]
        )  # clear skin: the colour of the flank behind it, fine rays a little lighter
    lead = {
        'pelvic': np.exp(-((f.q / 0.8) ** 2)),
        'caudal': np.exp(-(((np.minimum(f.q, f.n - 1 - f.q) - 1.6) / 1.5) ** 2)),
        'dorsal': 0.7 * np.exp(-((d / 0.012) ** 2)),
        'anal': 0.7 * np.exp(-((f.q / 1.2) ** 2)),
    }.get(f.name, 0.30 * np.exp(-((f.q / 0.5) ** 2)))
    c = mix(c, rgb('#3F95DC'), 0.70 * lead * (0.7 + 0.5 * fbm(P, 24, 109, 2)))
    if f.name == 'caudal':
        c = mix(c, rgb('#2F6F8C'), 0.35 * lead * smooth(0.1, 0.6, p))
    return (
        np.clip(c, 0, 1),
        np.clip(0.46 + 0.05 * fbm(P, 60, 113, 2) - 0.06 * f.ray, 0.3, 0.9),
        1 - 0.25 * np.exp(-p / 0.05),
    )


def paint_eye(e):
    a, r = e.ang, e.r
    X = np.stack([np.cos(a) * r, np.sin(a) * r, 0 * r], -1)
    sn = np.sin(a)
    pe = e.C['pupil'] * (1 + 0.10 * np.maximum(np.cos(a), 0) ** 10 + 0.012 * noise(X, 5, 200))
    streak = noise(np.stack([np.cos(a) * 9, sn * 9, r * 2.2], -1), 1.6, 201) + 0.6 * noise(
        np.stack([np.cos(a) * 22, sn * 22, r * 3], -1), 1.5, 203
    )
    blot = fbm(X, 4, 205, 3)
    c = mix(
        np.broadcast_to(rgb('#345C68'), X.shape),
        rgb('#1F4658'),
        np.clip(0.35 + 0.20 * streak + 0.7 * blot, 0, 1),
    )
    c = mix(c, rgb('#1F6E7C'), 0.75 * smooth(0.15, 0.95, sn + 0.15 * streak))
    c = mix(c, rgb('#6E9CA2'), 0.25 * smooth(0.2, 1, -sn))
    x = (r - pe) / 0.05
    c = mix(
        c,
        rgb('#E7D48C') * (1 + 0.12 * streak)[..., None],
        0.22 * smooth(-0.1, 0.25, x) * (1 - smooth(0.5, 1.4, x)),
    )
    c = mix(c, rgb('#12303A'), 0.9 * smooth(0.80, 0.97, r + 0.02 * streak))
    c = mix(c, rgb('#1B5A58'), smooth(1.01, 1.08, r))
    c = mix(c, rgb('#050507'), 1 - smooth(-0.04, 0.03, r - pe))  # beyond the iris the ball is covered by skin
    return np.clip(c, 0, 1), np.where(r < pe, 0.06, 0.28) + 0.3 * smooth(0.88, 1, r)
