"""Zebrasoma flavescens, adult. Numbers from docs/m0/FISH.md sections 2-4."""

import numpy as np
from fishlib import *

LENGTH, TL_SL, POWER, EVEN = 0.140, 1.155, 1.85, 0.75
FILL = '#F2CB14'
STATIONS = dict(
    s=[0, 0.03, 0.07, 0.12, 0.17, 0.22, 0.30, 0.38, 0.46, 0.54, 0.62, 0.70, 0.78, 0.86, 0.93, 1],
    top=[
        0.014,
        0.034,
        0.060,
        0.112,
        0.184,
        0.247,
        0.303,
        0.322,
        0.325,
        0.312,
        0.284,
        0.240,
        0.180,
        0.110,
        0.060,
        0.054,
    ],
    bot=[
        0.015,
        0.034,
        0.055,
        0.090,
        0.132,
        0.170,
        0.215,
        0.240,
        0.246,
        0.238,
        0.216,
        0.184,
        0.140,
        0.090,
        0.052,
        0.048,
    ],
    hw=[
        0.011,
        0.021,
        0.030,
        0.041,
        0.052,
        0.060,
        0.067,
        0.070,
        0.067,
        0.060,
        0.051,
        0.041,
        0.031,
        0.022,
        0.016,
        0.013,
    ],
)
MOUTH = dict(half=0.017, v=-0.004, droop=0.004, gap=0.0010, r1=0.045, fade=0.050, near=0.030, deep=0.015)
EYE = dict(s=0.226, v=0.150, dia=0.070, pupil=0.54, bulge=0.17)
TAIL_END = 0.78
SAILS = ('dorsal', 'anal')  # fins whose light and colour run down on to the body
SCALE = dict(
    loose=0.20,
    warp=0.6,
    sizes=0.08,
    pitch=0.0074,
    s=[0, 0.12, 0.25, 0.45, 0.8, 1.0],
    size=[0.6, 0.7, 0.9, 1.0, 0.9, 0.7],
)
MESH = dict(lips=13, head=36, trunk=29, around=68)
PINCH = ((1, 0.225, 0.955, 0.74), (-1, 0.40, 0.945, 0.74))
LEVEL = (0.78, 0.97)
DENSE = ((0.150, 0.045, 1.2), (-0.032, 0.045, 0.6), (0.262, 0.040, 1.3), (-0.185, 0.035, 1.3))
MID = dict(lips=8, head=20, trunk=25, around=36, cols={'pelvic': 2, 'caudal': 2, 'pectoral': 2}, rows=7)
RECT = dict(eye=(1598, 1600, 448, 376), extra=(1598, 1980, 448, 68))

GILL = ([-0.150, -0.11, -0.06, -0.01, 0.04, 0.08], [0.190, 0.216, 0.236, 0.245, 0.246, 0.240])
PRE = ([-0.13, -0.09, -0.03, 0.03, 0.08], [0.150, 0.180, 0.198, 0.203, 0.200])


def head(b):
    s, v = b.s0, b.v0
    P = b.P0
    D = np.zeros_like(s)
    cav = np.zeros_like(s)
    side = np.abs(P[..., 2])
    # small fleshy lips at the end of the snout
    lip = np.exp(-(((b.rho - 0.0090) / 0.0062) ** 2)) * (0.45 + 0.55 * np.abs(b.sn))
    D += np.where(b.sn > 0, 0.0019, 0.0024) * lip - 0.0011 * np.exp(-(((b.rho - 0.0215) / 0.0045) ** 2))
    cav += 0.50 * np.exp(-(((b.rho - 0.0205) / 0.0034) ** 2)) + 0.9 * gauss(b.rho - 0.0010, 0.0022)
    # snout
    D += (
        0.0085 * np.exp(-(((s - 0.205) / 0.055) ** 2) - ((v - 0.055) / 0.055) ** 2) * (side > 0.004)
    )  # full cheek, so that the eye throws no long shadow down it
    x, y = s - AT[0], v - AT[1]
    al, ac = (
        -np.cos(TILT) * x + np.sin(TILT) * y,
        np.sin(TILT) * x + np.cos(TILT) * y,
    )  # along and across the pectoral base
    D += 0.0085 * np.exp(-((al / 0.030) ** 2) - ((ac - 0.004) / 0.021) ** 2)  # its fleshy foot
    D, cav, b.gill, b.gill_f = flap(b, D, cav, GILL, -0.172, 0.125, 0.0030, 0.05, 0.38, 1.25, (0.10, 0.10))
    D, cav, _, _ = flap(b, D, cav, PRE, -0.12, 0.07, 0.0008, 0.035, 0.10, 1.6)
    D, cav = orbit(b, D, cav, sink=0.0022, rim=0.0008, crease=0.45, reach=1.5, wide=0.0070)
    D, cav = pits(b, D, cav, (((0.176, 0.140), 0.0014), ((0.186, 0.147), 0.0019)), depth=0.0007, dark=0.35)
    D += 0.0012 * fbm(P, 5, 11, 2) * smooth(0.05, 0.2, s)
    # sheaths under the long fins
    D += 0.0010 * gauss(side, 0.004) * smooth(0.19, 0.24, s) * (1 - smooth(0.92, 0.96, s)) * (v > 0)
    D += 0.0010 * gauss(side, 0.004) * smooth(0.37, 0.42, s) * (1 - smooth(0.91, 0.95, s)) * (v < 0)
    # groove in which the spine lies
    D -= 0.0036 * np.exp(-(((s - 0.950) / 0.033) ** 4) - (v / 0.0075) ** 2)
    return D, np.clip(cav + 0.30 * np.exp(-(((s - 0.950) / 0.033) ** 4) - (v / 0.0085) ** 2), 0, 1)


def lateral(b):
    vl = b.top_at(b.s0) * pchip(
        [0.25, 0.40, 0.62, 0.82, 0.95], [0.62, 0.70, 0.66, 0.50, 0.20], b.s0
    ) + 0.003 * fbm(b.P0 * [1, 0, 0], 18, 9, 2)
    return gauss(b.v0 - vl, 0.0024) * smooth(0.27, 0.31, b.s0) * (1 - smooth(0.88, 0.93, b.s0))


def bare(b):
    d = np.minimum(*[np.linalg.norm(b.P0 - E, axis=-1) for E, n in b.eyes.values()])
    return smooth(0.018, 0.05, b.rho) * smooth(0.036, 0.049, d)


def scaly(b):
    """Where the tiny scales show: not on lips and eye ring, fading out where the skin runs on to a fin."""
    return bare(b) * smooth(0.05, 0.16, b.s0) * (1 - 0.75 * b.level)


def micro(b):
    """Velvet: tiny rough-edged scales, each a low plate that ends in a step, over a fine even grain."""
    k = b.scale
    plate = 0.5 * (k['du'] + k['R']) / k['R']
    lip = 1 - np.exp(-k['edge'] / 0.16)
    fine = noise(b.P0, 330, 25) + 0.6 * noise(b.P0, 520, 26)
    return (
        scaly(b) * 0.00042 * plate * lip
        + 0.00005 * fine * (0.35 + 0.65 * bare(b)) * (1 - 0.7 * b.level)
        - 0.00014 * lateral(b) * (0.6 + 0.4 * np.sin(k['X'] * 2 * np.pi))
    )


def tilt(b):
    """Lean of every single scale, too small for the grid of texels to carry as height."""
    k = b.scale
    m = scaly(b) * smooth(0.0, 0.25, k['edge']) * (1 + 0.5 * fbm(b.P0, 14, 27, 2))
    r2 = np.modf(k['rnd'] * 97.13)[0]
    up = np.where((b.phi < np.pi / 2) & (b.phi > -np.pi / 2), -1.0, 1.0)
    return np.stack(
        [
            (0.11 * k['du'] / k['R'] + 0.13 * (k['rnd'] - 0.5)) * m,
            (up * 0.13 * k['dw'] / k['R'] + 0.13 * (r2 - 0.5)) * m,
            0 * m,
        ],
        -1,
    )


AT, TILT = (0.287, -0.032), np.radians(58)
SAIL = [
    (0.232, 0.245),
    (0.262, 0.355),
    (0.370, 0.468),
    (0.550, 0.535),
    (0.740, 0.515),
    (0.900, 0.420),
    (0.995, 0.290),
    (1.005, 0.170),
    (0.995, 0.070),
    (0.940, 0.025),
]
KEEL = [
    (0.410, -0.235),
    (0.430, -0.325),
    (0.530, -0.412),
    (0.680, -0.420),
    (0.830, -0.362),
    (0.945, -0.255),
    (0.975, -0.150),
    (0.970, -0.065),
    (0.915, -0.020),
]


def fins(b):
    out = []
    Z = lambda j: (0, 0, 1.0)
    I = np.arange
    # dorsal V,25: one long sail. Every ray ends on one convex curve
    s = np.r_[np.linspace(0.238, 0.345, 5), np.linspace(0.370, 0.925, 25)]
    an = np.r_[np.linspace(68, 60, 5), pchip([0, 8, 16, 21, 24], [59, 56, 50, 40, 28], I(25.0))]
    edge = hull(SAIL)
    rt = [(x, b.top_at(x) - np.minimum(0.045, 0.22 * b.top_at(x)), 0) for x in s]
    R = [ray(q, a, reach_edge(q, a, edge), i < 5, 0.05) for i, (q, a) in enumerate(zip(rt, an))]
    out.append(
        Fin(
            'dorsal',
            1,
            R,
            Z,
            corner=((1.2, 0.12), (2.4, 0.45)),
            notch_soft=0.002,
            notch_spine=0.008,
            wave=(0.006, 1.6, 0.1),
            pleat=0.0008,
            corrug=0.0006,
            edges=("first", "last"),
            cols=4,
            rows=9,
            trans=(0.85, 0.55),
            rod=0.0011,
            root_t=0.005,
            seed=3,
            ragged=0,
            rise=(0.0, 0.32),
            stagger=0.05,
            raycut=0.45,
            quick=(0.003, 0.024),
        )
    )
    # caudal, cut nearly straight
    n = 16
    k = np.linspace(1, -1, n)
    a = 37 * k
    L = pchip([0, 0.5, 0.78, 0.88, 0.95, 1], [0.157, 0.159, 0.163, 0.164, 0.163, 0.162], np.abs(k)) / np.cos(
        np.radians(a)
    )
    dirs = lambda t: np.array([np.cos(np.radians(t)), np.sin(np.radians(t)), 0])
    R = [
        dict(
            root=(0.990 - 0.008 * x * x, 0.003 + 0.046 * x, 0),
            dir=dirs(0.62 * t),
            len=l,
            spine=False,
            curl=dirs(t) - dirs(0.62 * t) - np.array([0, 0.03 * x, 0]),
        )
        for x, l, t in zip(k, L, a)
    ]
    out.append(
        Fin(
            'caudal',
            3,
            R,
            Z,
            corner=((1.3, 0.10), (1.3, 0.10)),
            notch_soft=0.004,
            wave=(0.008, 0.9, 0.3),
            pleat=0.0009,
            edges=('first', 'last'),
            cols=4,
            rows=12,
            seed=5,
            root_t=0.0135,
            trans=(0.85, 0.55),
            rod=0.0013,
            ragged=0,
            rise=(0.06, 0.46),
            stagger=0.09,
            raycut=0.45,
            quick=(0.02, 0.42),
        )
    )
    # change from flesh to fin light: its dark middle is passed quickly, and at another place on every ray
    f = out[-1]
    j = crom(np.random.default_rng(61).uniform(-1, 1, n), f.q)
    f.colour[..., 1] = pchip(
        [0, 0.02, 0.12, 0.28, 0.48, 0.75, 1],
        [0, 0.004, 0.09, 0.27, 0.36, 0.76, 1],
        np.clip(f.p + 0.035 * j * np.exp(-(((f.p - 0.18) / 0.14) ** 2)), 0, 1),
    )
    # anal III,20
    s = np.r_[0.422, 0.447, 0.470, np.linspace(0.494, 0.912, 20)]
    an = np.r_[66, 63, 60, pchip([0, 8, 13, 17, 19], [58, 53, 47, 37, 27], I(20.0))]
    edge = hull(KEEL)
    rt = [(x, -b.bot_at(x) + np.minimum(0.045, 0.22 * b.bot_at(x)), 0) for x in s]
    R = [ray(q, -a, reach_edge(q, -a, edge), i < 3, 0.05) for i, (q, a) in enumerate(zip(rt, an))]
    out.append(
        Fin(
            'anal',
            2,
            R,
            Z,
            corner=((1.2, 0.15), (2.4, 0.45)),
            notch_soft=0.002,
            ragged=0,
            notch_spine=0.008,
            wave=(0.006, 1.4, 0.5),
            corrug=0.0005,
            pleat=0.0008,
            edges=('first', 'last'),
            cols=3,
            rows=9,
            seed=8,
            trans=(0.85, 0.55),
            rod=0.0011,
            root_t=0.005,
            rise=(0.0, 0.32),
            stagger=0.05,
            raycut=0.45,
            quick=(0.003, 0.024),
        )
    )
    # pectoral: a rounded triangle, upper rays longest. The runtime folds it by up to .5 rad, so it is built open and closes to a few degrees off the flank
    blade = [
        (0.08, -0.26),
        (0.36, -0.36),
        (0.62, -0.28),
        (0.86, 0.02),
        (0.94, 0.34),
        (0.88, 0.64),
        (0.68, 0.74),
        (0.36, 0.46),
    ]
    out.append(
        pectoral(
            b,
            AT,
            58,
            0.0085,
            42,
            (38, 3),
            0.255,
            blade,
            15,
            curl=0.0,
            sink=(0.005, 0.004),
            bow=0.08,
            first=(),
            last=(),
            corner=((2.6, 0.24), (2.2, 0.22)),
            ragged=0,
            notch_soft=0.002,
            wave=(0.005, 0.8, 0.2),
            pleat=0.0007,
            edges=('first',),
            cols=3,
            rows=11,
            trans=(0.45, 0.95),
            root_t=0.008,
            rod=0.0011,
            seed=12,
            rise=(0.10, 0.34),
            raycut=0.25,
        )
    )
    out.append(
        pelvic(
            b,
            0.275,
            0.040,
            0.020,
            -0.05,
            (-60, -30),
            [0.184, 0.200, 0.192, 0.173, 0.146, 0.106],
            0.16,
            (0.08, 0.02, -0.03),
            corner=((1.2, 0.16), (1.8, 0.3)),
            notch_soft=0.006,
            notch_spine=0.01,
            ragged=0,
            wave=(0.007, 0.8, 0.4),
            pleat=0.0009,
            edges=('first',),
            cols=5,
            rows=9,
            seed=14,
            rod=0.0016,
            trans=(0.42, 0.50),
            rise=(0.08, 0.35),
            raycut=0.25,
        )
    )
    b.sails = out[:3]
    return out


def extras(b):
    """The white scalpel: a flat blade lying in its groove, point forward and a little lifted."""
    U, V = texel_params('extra')
    u, v = np.clip(U, 0, 1), np.clip(V, 0, 1) * 2 - 1
    x = 0.926 + 0.050 * u
    hgt = (
        0.0050
        * np.clip(u / 0.62, 0, 1) ** 0.75
        * np.sqrt(np.clip(1 - np.clip((u - 0.62) / 0.40, 0, 1) ** 2, 0, 1))
        + 0.0002
    )
    row = np.argmin(np.abs(b.phi[:, 0]))
    srf = np.interp(x, b.P0[row, 600:, 0], np.abs(b.Pm[row, 600:, 2]))
    w = (
        srf
        - 0.0012
        + 0.0040
        * np.sqrt(np.clip(1 - v**2, 0, 1))
        * np.clip(u / 0.15, 0, 1) ** 0.6
        * (1 - 0.6 * smooth(0.6, 1, u))
        + 0.0012 * (1 - smooth(0, 0.5, u))
    )
    P = np.stack([x, 0.0015 * np.sin(u * 3) + hgt * v, w], -1)
    c = mix(np.broadcast_to(rgb('#FFF0CE'), P.shape), rgb('#FBDC50'), 0.8 * smooth(0.72, 1, u + 0.1 * v * v))
    c = c * (1 - 0.10 * np.abs(v) ** 3)[..., None]
    yield (
        P,
        np.linspace(0, 1, 9 if LODF() else 17),
        np.linspace(0, 1, 5 if LODF() else 9),
        (0, 0, 1.0),
        np.clip(c, 0, 1),
        0.42 + 0 * u,
    )


def LODF():
    import fishlib

    return fishlib.LOD


# ---------------------------------------------------------------- colour
FLANK, BACK, BELLY, SNOUT, FINC = (
    rgb('#F8CE12'),
    rgb('#ECC50E'),
    rgb('#FFDF48'),
    rgb('#F5C60E'),
    rgb('#FBDB22'),
)


def skin(P, h):
    n = fbm(P, 6, 71, 3)
    f = fbm(P, 26, 73, 3)
    c = mix(np.broadcast_to(FLANK, P.shape), BACK, 0.70 * smooth(0.15, 1.0, h + 0.15 * n))
    c = mix(c, BELLY, 0.80 * smooth(0.15, 0.95, -h + 0.12 * n))
    return c * (1 + 0.030 * n + 0.010 * f)[..., None]


def paint_body(b):
    P = b.P0
    s, v = b.s0, b.v0
    h = b.rel(s, v)
    q = bare(b)
    k = b.scale
    m = scaly(b)
    calm = 1 - 0.7 * b.level
    c = skin(P, h)
    c = mix(c, SNOUT, 0.6 * (1 - smooth(0.06, 0.24, s)))
    # every scale has its own value, a paler rough edge and shade in the pocket behind the next one
    pocket = 1 - smooth(-0.60, -0.05, k['du'])
    rim = np.exp(-(((k['edge'] - 0.12) / 0.09) ** 2)) * (k['du'] > -0.1)
    c = c * (1 + m * (0.080 * (k['rnd'] - 0.5) - 0.125 * pocket + 0.070 * rim + 0.032))[..., None]
    c[..., 1] *= 1 - 0.035 * m * pocket
    c = c * (1 - 0.17 * lateral(b) * (0.7 + 0.3 * np.sin(k['X'] * 2 * np.pi)) * calm)[..., None]
    grain = noise(P, 330, 25)
    c = c * (1 + 0.016 * q * grain * calm)[..., None]
    c = mix(c, rgb('#F0AE3A'), 0.50 * np.exp(-(((b.rho - 0.0085) / 0.006) ** 2)))  # lips a touch warmer
    cav = b.cavity
    c = c * (1 - np.array([0.42, 0.48, 0.60]) * cav[..., None])
    c = mix(c, rgb('#5A2E10'), smooth(0.02, 0.4, b.pocket))
    ro = (
        0.61
        + (0.035 * grain * q + 0.11 * (pocket - 0.4) * m + 0.08 * (k['rnd'] - 0.5) * m) * calm
        - 0.05 * (1 - q)
    )
    ao = 1 - (0.50 * cav + 0.16 * pocket * m) * calm
    for f in b.sails:  # over a fin's root the skin takes the fin's own colour at that place, so nothing changes at the outline
        if f.name != 'caudal':
            c = lift_mid(c, pchip(*RAMP, np.maximum(sail_depth(b, s, v, f)[0], 0)))
        G = paint_fin(f, b)
        G, ok = field(f, np.concatenate([G[0], G[1][..., None], G[2][..., None]], -1), s, v)
        if f.name == 'caudal':
            w = smooth(0.995, 1.030, s) * ok
        else:
            d, on = sail_depth(b, s, v, f)
            w = (1 - smooth(0.004, 0.030, d)) * on * ok * (d < 1)
        c = mix(c, G[..., :3], w)
        ro = ro * (1 - w) + G[..., 3] * w
        ao = ao * (1 - w) + G[..., 4] * w
    return np.clip(c, 0, 1), np.clip(ro, 0.3, 0.9), ao


def paint_fin(f, b):
    P = f.mid
    p, d = f.p, f.d_edge
    paired = f.name in ('pectoral', 'pelvic')
    root = skin(P, 0 * p if paired else b.rel(P[..., 0], P[..., 1]))
    mem = FINC * (1 + 0.020 * fbm(P, 20, 103, 2) + 0.02 * fbm(P, 60, 104, 2))[..., None]
    a, z = (0.10, 0.60) if f.name == 'caudal' else (0.05, 0.50) if paired else (-0.12, 0.34)
    if paired:
        mem = mem * [0.93, 0.90, 0.8]
    c = mix(root, mem, smooth(a, z, p - 0.12 * (np.abs(f.fr) < 0.22)))  # skin runs out along the rays
    side = (
        np.exp(-(((np.abs(f.fr) * f.gap - 0.0034) / 0.0018) ** 2)) * f.rel * (~f.near_sp)
    )  # membrane is thinnest, and darkest, close to a ray
    c = mix(c, rgb('#D8A80A'), (0.34 if paired else 0.34) * f.ray * (1 - 0.45 * p))
    c = mix(c, rgb('#FFE560'), 0.22 * (1 - f.ray) * f.rel * (1 - side))
    c = c * (1 - 0.045 * side - 0.06 * f.joint * f.ray)[..., None]
    c = mix(c, rgb('#FDE96A'), (0.05 if paired else 0.22) * (1 - smooth(0.002, 0.012, d)))  # paler thin rim
    if f.name == 'caudal':
        c = lift_mid(c, f.colour[..., 1])
    return (
        np.clip(c, 0, 1),
        np.clip(0.61 + 0.02 * noise(P, 200, 113) - 0.05 * f.ray, 0.3, 0.9),
        1 - 0.10 * side,
    )


def paint_eye(e):
    """Brown-gold iris: a thin bright ring at the pupil, fine spokes, darker outwards and above, where the socket shades it."""
    a, r = e.ang, e.r
    X = np.stack([np.cos(a) * r, np.sin(a) * r, 0 * r], -1)
    sn = np.sin(a)
    pe = e.C['pupil'] * (1 + 0.06 * np.maximum(np.cos(a), 0) ** 8 + 0.012 * noise(X, 5, 200))
    C = lambda q, k: np.stack([np.cos(a) * q, sn * q, r * k], -1)
    streak = noise(C(9, 2.2), 1.6, 201) + 0.6 * noise(C(22, 3), 1.5, 203)
    spoke = noise(C(30, 1.5), 1.7, 207)
    blot = fbm(X, 4, 205, 3)
    c = mix(
        np.broadcast_to(rgb('#C09A2C'), X.shape),
        rgb('#4E3A12'),
        np.clip(
            smooth(pe + 0.03, 1.2, r) * 0.70 + 0.12 * streak + 0.10 * spoke + 0.28 * blot + 0.20 * sn, 0, 1
        ),
    )
    x = (r - pe) / 0.045
    c = mix(c, rgb('#F2D66A'), 0.75 * smooth(-0.1, 0.4, x) * (1 - smooth(0.6, 1.5, x)))
    c = mix(c, rgb('#1E1606'), 0.85 * smooth(0.92, 1.16, r + 0.03 * streak))
    c = mix(
        c, rgb('#040406'), 1 - smooth(-0.03, 0.03, r - pe)
    )  # the iris runs on under the skin, so a turned eye shows iris there, not bare ball
    return np.clip(c, 0, 1), np.where(r < pe, 0.06, 0.30) + 0.2 * smooth(1.0, 1.2, r)
