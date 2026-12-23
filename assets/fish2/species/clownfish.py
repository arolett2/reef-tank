"""Amphiprion ocellaris, adult female. Numbers from docs/m0/FISH.md sections 2-4.
Built by build_clownfish.py. Started as a copy of assets/fish/species/clownfish.py; bars, fin edges and eye differ."""

import numpy as np
from fishlib import *

LENGTH, TL_SL, POWER, MALE_SCALE = 0.075, 1.19, 2.25, 0.75
FILL = '#E8641A'
STATIONS = dict(
    s=[0, 0.02, 0.05, 0.10, 0.15, 0.20, 0.28, 0.36, 0.45, 0.55, 0.65, 0.75, 0.85, 0.92, 1],
    top=[
        0.030,
        0.082,
        0.126,
        0.172,
        0.201,
        0.221,
        0.242,
        0.255,
        0.254,
        0.238,
        0.208,
        0.168,
        0.122,
        0.098,
        0.092,
    ],
    bot=[
        0.026,
        0.056,
        0.080,
        0.108,
        0.129,
        0.146,
        0.168,
        0.182,
        0.186,
        0.178,
        0.158,
        0.130,
        0.102,
        0.088,
        0.084,
    ],
    hw=[
        0.024,
        0.046,
        0.062,
        0.080,
        0.092,
        0.100,
        0.106,
        0.107,
        0.102,
        0.092,
        0.077,
        0.058,
        0.040,
        0.029,
        0.020,
    ],
)
MOUTH = dict(half=0.050, v=-0.012, droop=0.008, gap=0.0020)
EYE = dict(s=0.127, v=0.084, dia=0.078, pupil=0.64, bulge=0.15)
SCALE = dict(
    pitch=0.0185, s=[0, 0.12, 0.20, 0.28, 0.45, 0.75, 1.0], size=[0.42, 0.46, 0.62, 0.95, 1.0, 0.80, 0.62]
)
MESH = dict(lips=19, head=38, trunk=30, around=58)

# ---------------------------------------------------------------- shape
GV = [-0.16, -0.125, -0.07, -0.02, 0.03, 0.08, 0.115, 0.14]  # gill-cover edge s(v)
GS = [0.165, 0.215, 0.256, 0.272, 0.272, 0.258, 0.238, 0.215]
PV = [-0.12, -0.09, -0.055, -0.01, 0.04, 0.08]  # preopercle edge
PS = [0.110, 0.160, 0.190, 0.203, 0.205, 0.198]


def head(b):
    s, v = b.s0, b.v0
    P = b.P0
    D = np.zeros_like(s)
    cav = np.zeros_like(s)
    b.eyes = {
        sd: (E, unit(n * 0.55 + np.array([0, 0.02, sd]) * 0.45)) for sd, (E, n) in b.eyes.items()
    }  # the eye looks sideways, so the pupil sits in its middle
    # lips: thick roll, crease behind, thinner at the corners
    r, w = b.rho, 0.12 + 0.88 * np.abs(b.sn)
    lip = np.exp(-(((r - 0.0100) / 0.0090) ** 2)) * w
    D += np.where(b.sn > 0, 0.0010, 0.0015) * lip - 0.0007 * np.exp(-(((r - 0.0275) / 0.0090) ** 2)) * (
        0.6 + 0.4 * w
    )
    cav += 0.16 * np.exp(-(((r - 0.0265) / 0.0060) ** 2)) + 0.9 * gauss(r - 0.0013, 0.0028)
    # upper jaw bone: a soft fold running down and back from the lip corner
    side = np.abs(P[..., 2])
    m = (
        np.exp(-((((s - 0.062) + 0.45 * (v + 0.012)) / 0.011) ** 2))
        * np.exp(-(((v + 0.018) / 0.030) ** 2))
        * (side > 0.02)
    )
    D += 0.0016 * m
    # orbit
    for sd, (E, n) in b.eyes.items():
        d = np.linalg.norm(P - E, axis=-1)
        h = np.sum((P - E) * n, -1)
        flat = 1 - smooth(0.047, 0.074, d)  # seat the eye on a flat bed so it meets skin in a clean ring
        q = P - E
        a = np.arctan2(q[..., 1], -q[..., 0])
        lid = np.clip(
            0.5 + 0.5 * np.cos(a - 1.25) + 0.22 * np.sin(3 * a + sd) + 0.12 * np.sin(5 * a + 2 * sd), 0, 1.2
        )  # skin laps over the rim, most at the top and front
        D = (
            D * (1 - flat)
            + flat * np.clip(-0.0018 + 0.0006 * np.cos(a - 1.25) - h, -0.03, 0.03)
            + 0.0004 * lid * np.exp(-(((d - 0.0480) / 0.0070) ** 2))
        )
        cav += (0.16 + 0.20 * lid) * np.exp(-(((d - 0.0385 + 0.0025 * lid) / 0.0032) ** 2))
    # nostrils: rim and pit
    for nose, rad in (((0.058, 0.066), 0.0026), ((0.073, 0.082), 0.0017)):
        d = np.hypot(s - nose[0], v - nose[1])
        D += 0.00018 * np.exp(-(((d - rad * 1.5) / (rad * 0.6)) ** 2)) - 0.0040 * (
            1 - smooth(rad * 0.4, rad * 1.1, d)
        )
        cav += 1.0 * (1 - smooth(rad * 0.5, rad * 1.25, d))
    # gill cover: rounded raised edge, then a drop and a crease
    x = s - pchip(GV, GS, v)
    f = smooth(-0.160, -0.135, v) * (1 - smooth(0.090, 0.150, v))
    b.gill = x
    b.gill_f = f
    lat = smooth(0.018, 0.055, side)
    D += (
        lat
        * f
        * (
            0.0048 * smooth(-0.085, -0.006, x) * (1 - smooth(-0.0022, 0.0022, x))
            - 0.0026 * gauss(x - 0.0055, 0.0060)
        )
    )
    cav += f * (0.95 * gauss(x - 0.0022, 0.0017) + 0.32 * gauss(x - 0.0050, 0.0060))
    # soft flap along the edge
    D += 0.0010 * lat * f * gauss(x + 0.005, 0.004)
    x = s - pchip(PV, PS, v)
    g = smooth(-0.12, -0.09, v) * (1 - smooth(0.05, 0.085, v))
    b.preop = x
    D += (
        lat
        * g
        * (
            0.0012 * smooth(-0.05, -0.004, x) * (1 - smooth(-0.004, 0.005, x))
            - 0.0005 * gauss(x - 0.005, 0.005)
        )
    )
    cav += 0.16 * g * gauss(x - 0.003, 0.0040)
    # cheek, nape and pectoral-base muscle; slow unevenness so no two highlights match
    D += 0.0040 * np.exp(-(((s - 0.165) / 0.040) ** 2) - ((v + 0.030) / 0.045) ** 2) * (side > 0.02)
    D += 0.0040 * np.exp(-(((s - 0.295) / 0.032) ** 2) - ((v + 0.025) / 0.055) ** 2) * (side > 0.02)
    al, ac = (
        -(s - 0.296) * 0.5 + (v + 0.020) * 0.866,
        (s - 0.296) * 0.866 + (v + 0.020) * 0.5,
    )  # fleshy pad the pectoral rays grow out of
    D += 0.0075 * np.exp(-((ac / 0.017) ** 2)) * (1 - smooth(0.022, 0.052, np.abs(al))) * (side > 0.02)
    D += 0.0016 * fbm(P, 9, 11, 3) * smooth(0.03, 0.12, s)
    # sheaths where the dorsal and anal fins leave the back and belly
    mid = np.abs(P[..., 2])
    D += 0.0045 * gauss(mid, 0.012) * smooth(0.25, 0.30, s) * (1 - smooth(0.88, 0.93, s)) * (v > 0)
    D += 0.0040 * gauss(mid, 0.010) * smooth(0.60, 0.64, s) * (1 - smooth(0.84, 0.89, s)) * (v < 0)
    return D, np.clip(cav, 0, 1)


def scale_mask(b):
    d = np.minimum(*[np.linalg.norm(b.P0 - E, axis=-1) for E, n in b.eyes.values()])
    low = 1 - smooth(-0.01, 0.06, b.v0)
    return smooth(0.115 - 0.030 * low, 0.20 - 0.045 * low, b.s0 + 0.25 * np.maximum(b.v0 - 0.05, 0)) * smooth(
        0.050, 0.075, d
    )


def lateral(b):
    vl = b.top_at(b.s0) * pchip([0.25, 0.40, 0.80], [0.56, 0.66, 0.70], b.s0)
    f = smooth(0.27, 0.29, b.s0) * (1 - smooth(0.76, 0.80, b.s0))
    dash = smooth(0.10, 0.28, np.mod(b.scale['X'], 1)) * (1 - smooth(0.72, 0.92, np.mod(b.scale['X'], 1)))
    return gauss(b.v0 - vl, 0.0018) * dash * f


def pores(b):
    """Sensory pores: a broken ring under the eye and a row down the cheek plate."""
    a = np.radians([200, 222, 247, 270, 296, 318, 342])
    pts = [
        (EYE['s'] - 0.056 * np.cos(t) * (1 + 0.05 * np.sin(9 * t)), EYE['v'] + 0.056 * np.sin(t)) for t in a
    ]
    pts += [(pchip(PV, PS, v) - 0.010, v) for v in (-0.082, -0.058, -0.030, -0.004, 0.024)] + [
        (0.040, 0.030),
        (0.052, 0.044),
        (0.036, -0.034),
        (0.060, -0.050),
        (0.088, -0.066),
    ]
    return sum(
        gauss(np.hypot(b.s0 - x, b.v0 - y), 0.0013 + 0.0004 * np.sin(i * 7.0)) for i, (x, y) in enumerate(pts)
    )


def relief(k):
    r = k['R']
    plate = 0.5 * (k['du'] + r) / r
    lip = 1 - np.exp(-k['edge'] / 0.15)
    ang = np.arctan2(k['dw'], k['du'] + 0.5 * r)
    cten = np.sin(ang * 46) * np.exp(-k['edge'] / 0.16) * (k['du'] > 0)
    h = 0.00038 * plate * lip * (k['pitch'] / 0.0185) + 0.00003 * cten
    return h


def micro(b):
    m = scale_mask(b)
    skin = 0.00008 * fbm(b.P0, 150, 21, 3)  # soft pores and wrinkles, stronger on the bare snout
    return (
        relief(b.scale) * m
        + skin * (1.2 - 0.8 * m)
        + 0.0003 * lateral(b)
        - 0.00045 * pores(b)
        - 0.0012 * b.gill_f * gauss(b.gill - 0.0020, 0.0016)
    )


# ---------------------------------------------------------------- fins
def ray(root, ang, length, spine=False, curl=0.0, side=0.0):
    """ang in degrees above the tailward axis, in the fish's mid-plane."""
    a = np.radians(ang)
    d = np.array([np.cos(a), np.sin(a), side])
    return dict(
        root=root, dir=d, len=length, spine=spine, curl=(curl * abs(np.sin(a)), -curl * np.sin(a) * 0.5, 0)
    )


def fins(b):
    out = []
    Z = lambda j: (0, 0, 1.0)
    # dorsal XI,15
    s = np.r_[np.linspace(0.275, 0.610, 11), np.linspace(0.633, 0.895, 15)]
    ht = np.r_[
        0.050,
        0.078,
        0.097,
        0.108,
        0.113,
        0.113,
        0.110,
        0.105,
        0.100,
        0.096,
        0.094,
        pchip([0, 3, 7, 10, 12, 13, 14], [0.102, 0.124, 0.148, 0.144, 0.122, 0.096, 0.056], np.arange(15.0)),
    ]
    an = np.r_[np.linspace(66, 52, 11), np.linspace(52, 20, 15)]
    R = [
        ray(
            (x, b.top_at(x) - 0.008, 0),
            a,
            h / np.sin(np.radians(max(a, 38))),
            i < 11,
            0.10 if i > 10 else 0.05,
        )
        for i, (x, h, a) in enumerate(zip(s, ht, an))
    ]
    out.append(
        Fin(
            'dorsal',
            1,
            R,
            Z,
            notch_soft=0.018,
            notch_spine=0.055,
            wave=(0.012, 1.4, 0.1),
            pleat=0.0016,
            cols=4,
            seg=0.0115,
            rows=10,
            seed=3,
        )
    )
    # caudal, rounded, 17 rays
    n = 17
    k = np.linspace(1, -1, n)
    L = 0.182 * pchip([0, 0.4, 0.7, 0.85, 0.93, 1], [1, 0.97, 0.88, 0.76, 0.64, 0.42], np.abs(k))
    R = [
        dict(
            root=(1.012 - 0.010 * abs(x) ** 2, 0.004 + 0.080 * x, 0),
            dir=(np.cos(np.radians(35 * x)), np.sin(np.radians(35 * x)), 0),
            len=l,
            spine=False,
            curl=(0, -0.05 * x, 0),
        )
        for x, l in zip(k, L)
    ]
    out.append(
        Fin(
            'caudal',
            3,
            R,
            Z,
            notch_soft=0.012,
            wave=(0.013, 0.9, 0.3),
            pleat=0.0014,
            cols=5,
            rows=10,
            seed=5,
            root_t=0.020,
            oval=True,
            ridge=(0.16, 0.46),
        )
    )
    # anal II,12
    s = np.r_[0.612, 0.632, np.linspace(0.652, 0.855, 12)]
    ht = np.r_[
        0.045, 0.080, pchip([0, 4, 7, 9, 10, 11], [0.110, 0.140, 0.140, 0.118, 0.092, 0.054], np.arange(12.0))
    ]
    an = np.r_[62, 58, np.linspace(56, 22, 12)]
    R = [
        ray((x, -b.bot_at(x) + 0.008, 0), -a, h / np.sin(np.radians(max(a, 38))), i < 2, 0.08)
        for i, (x, h, a) in enumerate(zip(s, ht, an))
    ]
    out.append(
        Fin(
            'anal',
            2,
            R,
            Z,
            notch_soft=0.018,
            notch_spine=0.08,
            wave=(0.010, 1.0, 0.5),
            cols=4,
            seg=0.0105,
            rows=9,
            seed=8,
        )
    )
    # pectoral, 17 rays, right side; the builder mirrors it
    n = 17
    k = np.linspace(1, -1, n)
    base = np.radians(60)
    up = np.array([-np.cos(base) * 1.0, np.sin(base), 0]) * np.array([1, 1, 1])
    out_, splay = np.array([0, 0, 1.0]), np.radians(36)
    back = np.array([np.cos(splay), 0, np.sin(splay)])
    R = []
    f = np.where(np.abs(b.P0[..., 2]) > 0.02, 0, 9)
    for x in k:
        q = np.array([0.290, -0.020, 0]) + up * x * 0.036
        d = (b.s0 - q[0]) ** 2 + (b.v0 - q[1]) ** 2 + f + 9 * (b.P0[..., 2] < 0)
        j = np.unravel_index(np.argmin(d), d.shape)
        q = b.Pm[j] - back * 0.010
        fan = np.radians(58 * x - 6)
        dr = back * np.cos(fan) + up * np.sin(fan)
        R.append(
            dict(
                root=q,
                dir=dr,
                len=0.236
                * pchip(
                    [-1, -0.88, -0.7, -0.4, 0, 0.4, 0.65, 0.8, 0.9, 1],
                    [0.34, 0.52, 0.70, 0.87, 0.97, 1, 0.97, 0.88, 0.72, 0.42],
                    x,
                ),
                spine=False,
                curl=out_ * -0.16 + np.array([0.05 * abs(x), -0.16 * x, 0]),
            )
        )
    nr = unit(np.cross(up, back))
    nr = nr if nr[2] > 0 else -nr
    out.append(
        Fin(
            'pectoral',
            5,
            R,
            lambda j: nr,
            notch_soft=0.016,
            wave=(0.010, 0.8, 0.2),
            pleat=0.0016,
            cols=4,
            seg=0.0080,
            rows=9,
            trans=(0.12, 0.62),
            root_t=0.016,
            oval=True,
            ridge=(0.05, 0.28),
            seed=12,
        )
    )
    # pelvic I,5, right side
    R = []
    ax = np.array([0.45, -0.62, 0.30])
    for i in range(6):
        x = i / 5
        q = np.array([0.288 + 0.040 * x, 0, 0])
        w = 0.030 + 0.000 * x
        d = (b.s0 - q[0]) ** 2 + (b.P0[..., 2] - w) ** 2 + 9 * (b.v0 > -0.05)
        j = np.unravel_index(np.argmin(d), d.shape)
        q = b.Pm[j] + np.array([0, 0.022, -0.006])
        a = np.radians(-66 + 40 * x)
        R.append(
            dict(
                root=q,
                dir=(np.cos(a), np.sin(a), 0.34 - 0.16 * x),
                len=[0.120, 0.188, 0.212, 0.205, 0.172, 0.110][i],
                spine=i == 0,
                curl=(0.10, 0.02, -0.05),
            )
        )
    out.append(
        Fin(
            'pelvic',
            6,
            R,
            lambda j: unit(np.array([0.25, 0.15, 1.0])),
            notch_soft=0.030,
            notch_spine=0.06,
            wave=(0.014, 0.8, 0.4),
            pleat=0.0022,
            cols=6,
            rows=9,
            seed=14,
            rod=0.0026,
        )
    )
    b.caudal = out[1]
    for f in out:  # scales run on to the base of the upright fins in uneven tongues between the rays
        if f.name in ('pectoral', 'pelvic'):
            continue
        lo, hi = (0.26, 0.52) if f.name == 'caudal' else (0.10, 0.30)
        f.scale = b.scales_on(f.mid)
        f.scaly = 1 - smooth(
            lo,
            hi,
            f.p
            + 0.12 * f.ray
            + 0.10 * crom(np.random.default_rng(f.id).uniform(-1, 1, f.n * 2), f.q * 2)
            + 0.05 * fbm(f.mid, 40, 63, 2),
        )
        f.hi = f.hi + f.Nq * (relief(f.scale) * f.scaly)[..., None]
    return out


# ---------------------------------------------------------------- colour
BARS = [
    (
        ([-0.13, -0.10, -0.07, 0, 0.05, 0.12, 0.17], [0.178, 0.180, 0.190, 0.205, 0.203, 0.184, 0.152]),
        (
            [-0.13, -0.10, -0.07, 0, 0.05, 0.12, 0.17, 0.21],
            [0.232, 0.240, 0.236, 0.250, 0.262, 0.256, 0.240, 0.222],
        ),
    ),
    (
        (
            [-0.19, -0.145, -0.05, 0.025, 0.07, 0.12, 0.19, 0.265, 0.36],
            [0.545, 0.540, 0.520, 0.478, 0.432, 0.462, 0.518, 0.545, 0.560],
        ),
        (
            [-0.19, -0.145, -0.05, 0.025, 0.07, 0.12, 0.19, 0.265, 0.36],
            [0.606, 0.615, 0.625, 0.625, 0.620, 0.630, 0.642, 0.655, 0.668],
        ),
    ),
    (
        ([-0.12, -0.09, -0.05, 0, 0.07, 0.12], [0.905, 0.905, 0.905, 0.915, 0.925, 0.915]),
        ([-0.12, -0.09, -0.05, 0, 0.07, 0.12], [0.950, 0.952, 0.965, 0.982, 0.985, 0.985]),
    ),
]
OR, BACK, BELLY, SNOUT = rgb('#E96A1A'), rgb('#CC4C12'), rgb('#F39C42'), rgb('#F39C40')
WHITE, BLUEW, BLACK, FINM = rgb('#EFEEE6'), rgb('#D3E0E8'), rgb('#100D0D'), rgb('#F0821E')


def bars(P, use=(0, 1, 2), k=None, m=0.0):
    """White amount, black amount and a cool-edge amount at fish-space points. With a scale lattice k
    the edges yield a hair from scale to scale; the line itself stays a smooth curve."""
    s, v = P[..., 0], P[..., 1]
    if k is not None:
        s = s - 0.018 * m * np.clip(k['du'], -0.6, 0.6) * k['pitch'] + 0.0003 * m * (k['rnd'] - 0.5)
    w = np.zeros_like(s)
    blk = np.zeros_like(s)
    cool = np.zeros_like(s)
    n1 = 0.0050 * noise(P, 9, 31)
    for i, (f, r) in enumerate(BARS):
        if i not in use:
            continue
        e = 1e-3
        sf = 1 / np.hypot(1, (pchip(*f, v + e) - pchip(*f, v - e)) / (2 * e))
        sr = 1 / np.hypot(1, (pchip(*r, v + e) - pchip(*r, v - e)) / (2 * e))
        df, dr = (s - pchip(*f, v)) * sf + n1, (pchip(*r, v) - s) * sr + 0.0045 * noise(P, 9, 41 + i)
        # from a hairline to a thick stroke along one edge
        tf, tr = (
            0.0088 * (0.30 + 1.20 * smooth(-0.42, 0.42, noise(P, q, sd)))
            for q, sd in ((8, 51 + i), (9, 61 + i))
        )
        tr = tr * 0.80
        d = np.minimum(df, dr)
        soft = 0.0016
        wi = smooth(-soft, soft, d)
        bl = np.minimum(smooth(-tf - 0.0024, -tf + 0.0012, df), smooth(-tr - 0.0024, -tr + 0.0012, dr)) * (
            1 - wi
        )
        w = np.maximum(w, wi)
        blk = np.maximum(blk, bl)
        cool = np.maximum(cool, wi * (1 - smooth(0.002, 0.014, d)))
    return w, blk * (1 - w), cool


def skin(P, v, top, bot):
    """Orange with depth: dusky back, clean flank, yellow throat and belly, blotches."""
    h = v / np.where(v > 0, top, bot)
    n = fbm(P, 7, 71, 4)
    f = fbm(P, 38, 75, 3)
    c = mix(np.broadcast_to(OR, P.shape), BACK, 0.85 * smooth(0.35, 1.02, h + 0.16 * n))
    c = mix(c, BELLY, 0.80 * smooth(0.38, 1.0, -h + 0.18 * n))
    c = c * (1 + 0.075 * n + 0.050 * f)[..., None]
    c[..., 1] *= 1 + 0.10 * fbm(P, 11, 79, 3)
    return c


def scale_tone(k):
    """Each scale has its own value, a bright free edge, and shade in the pocket behind the next."""
    rim = np.exp(-(((k['edge'] - 0.10) / 0.075) ** 2)) * (k['du'] > -0.1)
    pocket = 1 - smooth(-0.55, 0.05, k['du'])
    return 0.075 * (k['rnd'] - 0.5) + 0.045 * rim - 0.13 * pocket, rim, pocket


def paint_body(b):
    P = b.P0
    s, v = b.s0, b.v0
    k = b.scale
    m = scale_mask(b)
    c = skin(P, v, np.maximum(b.top_at(s), 0.02), np.maximum(b.bot_at(s), 0.02))
    face = 1 - smooth(
        0.035, 0.195, s + 0.05 * fbm(P, 9, 81, 3) + 0.25 * np.maximum(v - 0.09, 0)
    )  # the face is paler and yellower than the flank
    c = mix(c, SNOUT * (1 + 0.05 * fbm(P, 24, 83, 3))[..., None], 0.88 * face)
    c = mix(
        c, rgb('#D2641C'), 0.30 * np.exp(-(((s - 0.10) / 0.05) ** 2) - ((v - 0.150) / 0.030) ** 2)
    )  # forehead a little dusky
    lip = np.exp(-(((b.rho - 0.0125) / 0.009) ** 2))
    c = mix(c, rgb('#F0A862'), 0.22 * lip)
    # freckling of pigment cells, visible only when leaning in
    pig = fbm(P, 210, 85, 2)
    c = c * (1 - 0.05 * smooth(0.15, 0.7, pig))[..., None]
    c = mix(c, rgb('#F9A845'), 0.16 * smooth(0.2, 0.7, -pig))
    c = mix(c, rgb('#B5521A'), 0.16 * smooth(0.05, 0.6, fbm(P, 75, 87, 3)) * face)
    w, blk, cool = bars(P, k=k, m=m)
    tone, rim, pocket = scale_tone(k)
    amt = m * (1 - 0.55 * w)
    wc = mix(
        np.broadcast_to(WHITE, P.shape), BLUEW, np.clip(0.75 * cool + 0.30 * (fbm(P, 16, 91, 3) + 0.3), 0, 1)
    )
    wc = wc * (1 + 0.035 * fbm(P, 45, 93, 3))[..., None]
    c = mix(c, wc, w)
    c = mix(c, BLACK * (1 + 0.5 * fbm(P, 60, 95, 2))[..., None], blk * 0.96)
    c = c * (1 + tone * amt)[..., None]
    c = mix(c, c * np.array([0.62, 0.50, 0.46]), lateral(b) * 0.11 + 0.16 * pores(b))
    cav = b.cavity
    c = c * (1 - np.array([0.45, 0.60, 0.66]) * (cav * 0.80)[..., None])
    c = mix(c, rgb('#2A0B08'), smooth(0.05, 0.5, b.pocket))
    c[(b.pocket > 0.6)] = rgb('#140605')
    rough = (
        0.50
        + 0.08 * w
        + 0.05 * fbm(P, 60, 97, 3)
        + 0.05 * pocket * m
        - 0.06 * lip * (b.rho < 0.03)
        - 0.05 * rim * m
    )
    from fishlib2 import field

    f = b.caudal
    keep = f.clear.copy(), f.colour.copy()
    G = paint_fin(f, b)
    f.clear[:], f.colour[:] = keep  # the end of the body lies on the tail fin and takes its colour there
    G, ok = field(f, np.concatenate([G[0], G[1][..., None]], -1), s, v)
    q = smooth(1.012, 1.045, s + 0.010 * fbm(P, 30, 99, 2)) * ok
    c = mix(c, G[..., :3], q)
    rough = rough * (1 - q) + G[..., 3] * q
    ao = (1 - 0.75 * cav) * (1 - q) + q
    return np.clip(c, 0, 1), np.clip(rough, 0.3, 0.9), ao


# width of the black edge from the first ray to the last, in SL: heavy on the trailing side, thin on the leading one
EDGE = dict(
    dorsal=(
        [0, 0.12, 0.30, 0.42, 0.55, 0.72, 0.90, 1],
        [0.005, 0.009, 0.014, 0.010, 0.014, 0.027, 0.031, 0.022],
    ),
    caudal=([0, 0.12, 0.35, 0.5, 0.65, 0.88, 1], [0.010, 0.020, 0.031, 0.034, 0.031, 0.020, 0.010]),
    anal=([0, 0.3, 0.6, 0.85, 1], [0.007, 0.015, 0.024, 0.029, 0.020]),
    pectoral=([0, 0.15, 0.40, 0.65, 0.85, 1], [0.005, 0.012, 0.026, 0.031, 0.022, 0.008]),
    pelvic=([0, 0.2, 0.5, 0.8, 1], [0.008, 0.020, 0.034, 0.030, 0.012]),
)


def paint_fin(f, b):
    P = f.mid
    p, d = f.p, f.d_edge
    tail = f.name == 'caudal'
    u = f.q / (f.n - 1)
    s_ = np.clip(P[..., 0], 0, 1)
    root = skin(P * [1, 1, 0], P[..., 1], b.top_at(s_), b.bot_at(s_))  # carries the body colour on to the fin
    mem = np.broadcast_to(FINM, P.shape) * (1 + 0.07 * fbm(P, 26, 103, 3))[..., None]
    lo, hi = (0.24, 0.74) if tail else (0.13, 0.68)
    c = mix(root, mem, smooth(lo, hi, p - 0.07 * f.ray + 0.10 * fbm(P, 22, 101, 3)))
    c = mix(c, rgb('#F8A83C'), 0.45 * (1 - f.ray) * smooth(0.25, 0.85, p))  # thin membrane glows paler
    c = mix(c, rgb('#B8480E'), 0.34 * f.ray * smooth(0.08, 0.35, p))  # rays darker, joints lighter
    c = mix(c, rgb('#F6A050'), 0.30 * f.joint * f.ray)
    c = c * (1 - 0.06 * smooth(0.1, 0.7, fbm(P, 170, 105, 2)))[..., None]
    if hasattr(f, 'scaly'):
        c = c * (1 + scale_tone(f.scale)[0] * f.scaly)[..., None]
    white = np.zeros_like(p)
    black = np.zeros_like(p)
    if f.name in ('dorsal', 'caudal'):
        white, black, cool = bars(P, (1,) if f.name == 'dorsal' else (2,), f.scale, f.scaly)
        if f.name == 'dorsal':  # the middle bar thins out up the fin
            fade = 1 - smooth(0.55, 0.90, p + 0.10 * fbm(P, 25, 107, 2))
            black = black * (0.25 + 0.75 * fade)
            white = white * fade
        c = mix(
            c,
            mix(np.broadcast_to(WHITE, P.shape), BLUEW, 0.3 + 0.5 * cool) * (1 - 0.12 * f.ray)[..., None],
            white,
        )
        c = mix(c, BLACK, black * 0.96)
    off = smooth(0.04, 0.13, p * f.len)  # black and margin die away towards the root
    # thin clear edge outside the black: of uneven width, gone in places, faint on the tail and hardly there on the other fins
    wm = np.maximum((0.0060 if tail else 0.0016) * (0.55 + 0.9 * fbm(P, 11, 119, 2)), 0) * (0.25 + 0.75 * off)
    bw = pchip(*EDGE[f.name], u) * (0.06 + 0.94 * off) * (1 + 0.30 * fbm(P, 12, 115, 2))
    per_ray = crom(np.random.default_rng(40 + f.id).uniform(-1, 1, f.n * 2), f.q * 2)
    out_ = d + 0.0016 * fbm(P, 30, 109, 3)
    in_ = (
        d + 0.0035 * fbm(P, 34, 111, 3) - bw * (0.40 * f.ray * (0.6 + 0.6 * per_ray) + 0.16 * per_ray)
    )  # black runs to the very edge; pigment runs down the rays
    band = 1 - smooth(wm + 0.70 * bw, wm + 1.30 * bw + 0.0015, in_)
    margin = 1 - smooth(wm - 0.0016, wm + 0.0012, out_)
    c = mix(c, BLACK * 1.3, band * 0.96)
    c = mix(c, rgb('#D6D6CE') * (1 + 0.04 * fbm(P, 40, 117, 2))[..., None], margin * (0.20 if tail else 0.05))
    dark = np.maximum(band, black)
    for a in (f.clear, f.colour[..., 3]):
        m_ = a * (1 - 0.70 * white) + 0.06 * white
        a[:] = (m_ + (0.10 - m_) * dark) * (1 - margin) + 0.16 * margin
    return (
        np.clip(c, 0, 1),
        np.clip(0.52 + 0.06 * fbm(P, 60, 113, 2) - 0.06 * f.ray, 0.3, 0.9),
        1 - 0.25 * np.exp(-p / 0.06),
    )


def paint_eye(e):
    """Seen from any distance the eye is a dark spot: a big pupil in the middle and a narrow orange-brown iris, dark at its rim."""
    a, r = e.ang, e.r
    X = np.stack([np.cos(a) * r, np.sin(a) * r, 0 * r], -1)
    C1 = np.stack([np.cos(a), np.sin(a), 0 * r], -1)
    sn = np.sin(a)
    pe = e.C['pupil'] * (1 + 0.035 * np.maximum(np.cos(a), 0) ** 10 + 0.012 * noise(X, 5, 200))
    streak = noise(np.stack([np.cos(a) * 9, sn * 9, r * 3], -1), 1.6, 201) + 0.6 * noise(
        np.stack([np.cos(a) * 24, sn * 24, r * 2], -1), 1.5, 203
    )
    blot = fbm(X, 5, 205, 4)
    c = mix(
        np.broadcast_to(rgb('#A9602A'), X.shape),
        rgb('#5E2C12'),
        np.clip(0.35 + 0.14 * streak + 0.8 * blot + 0.30 * sn, 0, 1),
    )
    x = (r - pe) / 0.030
    br = smooth(-0.3, 0.4, fbm(C1, 2.6, 207, 3) - 0.15 * sn)
    c = mix(c, rgb('#D8964A'), 0.65 * br * smooth(-0.1, 0.4, x) * (1 - smooth(0.6, 1.6, x)))
    c = mix(c, rgb('#24100A'), 0.86 * smooth(0.82, 1.12, r + 0.05 * blot + 0.02 * streak))
    c = mix(
        c, rgb('#050506'), 1 - smooth(-0.03, 0.02, r - pe)
    )  # the iris darkens slowly and runs on under the skin, so a turned eye keeps iris all round its pupil
    return np.clip(c, 0, 1), np.where(r < pe, 0.06, 0.30) + 0.2 * smooth(1.0, 1.2, r)
