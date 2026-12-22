"""Zebrasoma flavescens, adult. Numbers from docs/m0/FISH.md sections 2-4."""
import numpy as np
from fishlib import *

LENGTH, TL_SL, POWER, EVEN = .140, 1.155, 1.85, .75
FILL = '#F2CB14'
STATIONS = dict(
    s=[0, .03, .07, .12, .17, .22, .30, .38, .46, .54, .62, .70, .78, .86, .93, 1],
    top=[.014, .034, .060, .112, .184, .247, .303, .322, .325, .312, .284, .240, .180, .110, .060, .054],
    bot=[.015, .034, .055, .090, .132, .170, .215, .240, .246, .238, .216, .184, .140, .090, .052, .048],
    hw=[.011, .021, .030, .041, .052, .060, .067, .070, .067, .060, .051, .041, .031, .022, .016, .013])
MOUTH = dict(half=.017, v=-.004, droop=.004, gap=.0010, r1=.045, fade=.050, near=.030, deep=.015)
EYE = dict(s=.226, v=.150, dia=.070, pupil=.54, bulge=.17)
TAIL_END = .78
SAILS = ('dorsal', 'anal')      # fins whose light and colour run down on to the body
SCALE = dict(loose=.20, warp=.6, sizes=.08, pitch=.0074, s=[0, .12, .25, .45, .8, 1.], size=[.6, .7, .9, 1., .9, .7])
MESH = dict(lips=13, head=36, trunk=29, around=68)
PINCH = ((1, .225, .955, .74), (-1, .40, .945, .74))
LEVEL = (.78, .97)
DENSE = ((.150, .045, 1.2), (-.032, .045, .6), (.262, .040, 1.3), (-.185, .035, 1.3))
MID = dict(lips=8, head=20, trunk=25, around=36, cols={'pelvic': 2, 'caudal': 2, 'pectoral': 2}, rows=7)
RECT = dict(eye=(1598, 1600, 448, 376), extra=(1598, 1980, 448, 68))

GILL = ([-.150, -.11, -.06, -.01, .04, .08], [.190, .216, .236, .245, .246, .240])
PRE = ([-.13, -.09, -.03, .03, .08], [.150, .180, .198, .203, .200])


def head(b):
    s, v = b.s0, b.v0; P = b.P0; D = np.zeros_like(s); cav = np.zeros_like(s); side = np.abs(P[..., 2])
    # small fleshy lips at the end of the snout
    lip = np.exp(-((b.rho - .0090)/.0062)**2)*(.45 + .55*np.abs(b.sn)); D += np.where(b.sn > 0, .0019, .0024)*lip - .0011*np.exp(-((b.rho - .0215)/.0045)**2)
    cav += .50*np.exp(-((b.rho - .0205)/.0034)**2) + .9*gauss(b.rho - .0010, .0022)
    # snout
    D += .0085*np.exp(-((s - .205)/.055)**2 - ((v - .055)/.055)**2)*(side > .004)                           # full cheek, so that the eye throws no long shadow down it
    x, y = s - AT[0], v - AT[1]; al, ac = -np.cos(TILT)*x + np.sin(TILT)*y, np.sin(TILT)*x + np.cos(TILT)*y     # along and across the pectoral base
    D += .0085*np.exp(-(al/.030)**2 - ((ac - .004)/.021)**2)                                                 # its fleshy foot
    D, cav, b.gill, b.gill_f = flap(b, D, cav, GILL, -.172, .125, .0030, .05, .38, 1.25, (.10, .10))
    D, cav, _, _ = flap(b, D, cav, PRE, -.12, .07, .0008, .035, .10, 1.6)
    D, cav = orbit(b, D, cav, sink=.0022, rim=.0008, crease=.45, reach=1.5, wide=.0070)
    D, cav = pits(b, D, cav, (((.176, .140), .0014), ((.186, .147), .0019)), depth=.0007, dark=.35)
    D += .0012*fbm(P, 5, 11, 2)*smooth(.05, .2, s)
    # sheaths under the long fins
    D += .0010*gauss(side, .004)*smooth(.19, .24, s)*(1 - smooth(.92, .96, s))*(v > 0)
    D += .0010*gauss(side, .004)*smooth(.37, .42, s)*(1 - smooth(.91, .95, s))*(v < 0)
    # groove in which the spine lies
    D -= .0036*np.exp(-((s - .950)/.033)**4 - (v/.0075)**2)
    return D, np.clip(cav + .30*np.exp(-((s - .950)/.033)**4 - (v/.0085)**2), 0, 1)


def lateral(b):
    vl = b.top_at(b.s0)*pchip([.25, .40, .62, .82, .95], [.62, .70, .66, .50, .20], b.s0) + .003*fbm(b.P0*[1, 0, 0], 18, 9, 2)
    return gauss(b.v0 - vl, .0024)*smooth(.27, .31, b.s0)*(1 - smooth(.88, .93, b.s0))


def bare(b):
    d = np.minimum(*[np.linalg.norm(b.P0 - E, axis=-1) for E, n in b.eyes.values()]); return smooth(.018, .05, b.rho)*smooth(.036, .049, d)


def scaly(b):
    """Where the tiny scales show: not on lips and eye ring, fading out where the skin runs on to a fin."""
    return bare(b)*smooth(.05, .16, b.s0)*(1 - .75*b.level)


def micro(b):
    """Velvet: tiny rough-edged scales, each a low plate that ends in a step, over a fine even grain."""
    k = b.scale; plate = .5*(k['du'] + k['R'])/k['R']; lip = 1 - np.exp(-k['edge']/.16); fine = noise(b.P0, 330, 25) + .6*noise(b.P0, 520, 26)
    return scaly(b)*.00042*plate*lip + .00005*fine*(.35 + .65*bare(b))*(1 - .7*b.level) - .00014*lateral(b)*(.6 + .4*np.sin(k['X']*2*np.pi))


def tilt(b):
    """Lean of every single scale, too small for the grid of texels to carry as height."""
    k = b.scale; m = scaly(b)*smooth(.0, .25, k['edge'])*(1 + .5*fbm(b.P0, 14, 27, 2)); r2 = np.modf(k['rnd']*97.13)[0]; up = np.where((b.phi < np.pi/2) & (b.phi > -np.pi/2), -1., 1.)
    return np.stack([(.11*k['du']/k['R'] + .13*(k['rnd'] - .5))*m, (up*.13*k['dw']/k['R'] + .13*(r2 - .5))*m, 0*m], -1)


AT, TILT = (.287, -.032), np.radians(58)
SAIL = [(.232, .245), (.262, .355), (.370, .468), (.550, .535), (.740, .515), (.900, .420), (.995, .290), (1.005, .170), (.995, .070), (.940, .025)]
KEEL = [(.410, -.235), (.430, -.325), (.530, -.412), (.680, -.420), (.830, -.362), (.945, -.255), (.975, -.150), (.970, -.065), (.915, -.020)]


def fins(b):
    out = []; Z = lambda j: (0, 0, 1.); I = np.arange
    # dorsal V,25: one long sail. Every ray ends on one convex curve
    s = np.r_[np.linspace(.238, .345, 5), np.linspace(.370, .925, 25)]; an = np.r_[np.linspace(68, 60, 5), pchip([0, 8, 16, 21, 24], [59, 56, 50, 40, 28], I(25.))]; edge = hull(SAIL)
    rt = [(x, b.top_at(x) - np.minimum(.045, .22*b.top_at(x)), 0) for x in s]; R = [ray(q, a, reach_edge(q, a, edge), i < 5, .05) for i, (q, a) in enumerate(zip(rt, an))]
    out.append(Fin('dorsal', 1, R, Z, corner=((1.2, .12), (2.4, .45)), notch_soft=.002, notch_spine=.008, wave=(.006, 1.6, .1), pleat=.0008, corrug=.0006, edges=("first", "last"), cols=4, rows=9, trans=(.85, .55), rod=.0011, root_t=.005, seed=3, ragged=0, rise=(.0, .32), stagger=.05, raycut=.45, quick=(.003, .024)))
    # caudal, cut nearly straight
    n = 16; k = np.linspace(1, -1, n); a = 37*k; L = pchip([0, .5, .78, .88, .95, 1], [.157, .159, .163, .164, .163, .162], np.abs(k))/np.cos(np.radians(a)); dirs = lambda t: np.array([np.cos(np.radians(t)), np.sin(np.radians(t)), 0])
    R = [dict(root=(.990 - .008*x*x, .003 + .046*x, 0), dir=dirs(.62*t), len=l, spine=False, curl=dirs(t) - dirs(.62*t) - np.array([0, .03*x, 0])) for x, l, t in zip(k, L, a)]
    out.append(Fin('caudal', 3, R, Z, corner=((1.3, .10), (1.3, .10)), notch_soft=.004, wave=(.008, .9, .3), pleat=.0009, edges=('first', 'last'), cols=4, rows=12, seed=5, root_t=.0135, trans=(.85, .55), rod=.0013, ragged=0, rise=(.06, .46), stagger=.09, raycut=.45, quick=(.02, .42)))
    # change from flesh to fin light: its dark middle is passed quickly, and at another place on every ray
    f = out[-1]; j = crom(np.random.default_rng(61).uniform(-1, 1, n), f.q); f.colour[..., 1] = pchip([0, .02, .12, .28, .48, .75, 1], [0, .004, .09, .27, .36, .76, 1], np.clip(f.p + .035*j*np.exp(-((f.p - .18)/.14)**2), 0, 1))
    # anal III,20
    s = np.r_[.422, .447, .470, np.linspace(.494, .912, 20)]; an = np.r_[66, 63, 60, pchip([0, 8, 13, 17, 19], [58, 53, 47, 37, 27], I(20.))]; edge = hull(KEEL)
    rt = [(x, -b.bot_at(x) + np.minimum(.045, .22*b.bot_at(x)), 0) for x in s]; R = [ray(q, -a, reach_edge(q, -a, edge), i < 3, .05) for i, (q, a) in enumerate(zip(rt, an))]
    out.append(Fin('anal', 2, R, Z, corner=((1.2, .15), (2.4, .45)), notch_soft=.002, ragged=0, notch_spine=.008, wave=(.006, 1.4, .5), corrug=.0005, pleat=.0008, edges=('first', 'last'), cols=3, rows=9, seed=8, trans=(.85, .55), rod=.0011, root_t=.005, rise=(.0, .32), stagger=.05, raycut=.45, quick=(.003, .024)))
    # pectoral: a rounded triangle, upper rays longest. The runtime folds it by up to .5 rad, so it is built open and closes to a few degrees off the flank
    blade = [(.08, -.26), (.36, -.36), (.62, -.28), (.86, .02), (.94, .34), (.88, .64), (.68, .74), (.36, .46)]
    out.append(pectoral(b, AT, 58, .0085, 42, (38, 3), .255, blade, 15, curl=.0, sink=(.005, .004), bow=.08, first=(), last=(), corner=((2.6, .24), (2.2, .22)), ragged=0, notch_soft=.002, wave=(.005, .8, .2), pleat=.0007, edges=('first',), cols=3, rows=11, trans=(.45, .95), root_t=.008, rod=.0011, seed=12, rise=(.10, .34), raycut=.25))
    out.append(pelvic(b, .275, .040, .020, -.05, (-60, -30), [.184, .200, .192, .173, .146, .106], .16, (.08, .02, -.03), corner=((1.2, .16), (1.8, .3)), notch_soft=.006, notch_spine=.01, ragged=0, wave=(.007, .8, .4), pleat=.0009, edges=('first',), cols=5, rows=9, seed=14, rod=.0016, trans=(.42, .50), rise=(.08, .35), raycut=.25))
    b.sails = out[:3]; return out


def extras(b):
    """The white scalpel: a flat blade lying in its groove, point forward and a little lifted."""
    U, V = texel_params('extra'); u, v = np.clip(U, 0, 1), np.clip(V, 0, 1)*2 - 1
    x = .926 + .050*u; hgt = .0050*np.clip(u/.62, 0, 1)**.75*np.sqrt(np.clip(1 - np.clip((u-.62)/.40, 0, 1)**2, 0, 1)) + .0002
    row = np.argmin(np.abs(b.phi[:, 0])); srf = np.interp(x, b.P0[row, 600:, 0], np.abs(b.Pm[row, 600:, 2]))
    w = srf - .0012 + .0040*np.sqrt(np.clip(1 - v**2, 0, 1))*np.clip(u/.15, 0, 1)**.6*(1 - .6*smooth(.6, 1, u)) + .0012*(1 - smooth(0, .5, u))
    P = np.stack([x, .0015*np.sin(u*3) + hgt*v, w], -1); c = mix(np.broadcast_to(rgb('#FFF0CE'), P.shape), rgb('#FBDC50'), .8*smooth(.72, 1, u + .1*v*v)); c = c*(1 - .10*np.abs(v)**3)[..., None]
    yield P, np.linspace(0, 1, 9 if LODF() else 17), np.linspace(0, 1, 5 if LODF() else 9), (0, 0, 1.), np.clip(c, 0, 1), .42 + 0*u


def LODF():
    import fishlib; return fishlib.LOD


# ---------------------------------------------------------------- colour
FLANK, BACK, BELLY, SNOUT, FINC = rgb('#F8CE12'), rgb('#ECC50E'), rgb('#FFDF48'), rgb('#F5C60E'), rgb('#FBDB22')


def skin(P, h):
    n = fbm(P, 6, 71, 3); f = fbm(P, 26, 73, 3)
    c = mix(np.broadcast_to(FLANK, P.shape), BACK, .70*smooth(.15, 1.0, h + .15*n)); c = mix(c, BELLY, .80*smooth(.15, .95, -h + .12*n))
    return c*(1 + .030*n + .010*f)[..., None]


def paint_body(b):
    P = b.P0; s, v = b.s0, b.v0; h = b.rel(s, v); q = bare(b); k = b.scale; m = scaly(b); calm = 1 - .7*b.level
    c = skin(P, h); c = mix(c, SNOUT, .6*(1 - smooth(.06, .24, s)))
    # every scale has its own value, a paler rough edge and shade in the pocket behind the next one
    pocket = 1 - smooth(-.60, -.05, k['du']); rim = np.exp(-((k['edge'] - .12)/.09)**2)*(k['du'] > -.1)
    c = c*(1 + m*(.080*(k['rnd'] - .5) - .125*pocket + .070*rim + .032))[..., None]; c[..., 1] *= 1 - .035*m*pocket
    c = c*(1 - .17*lateral(b)*(.7 + .3*np.sin(k['X']*2*np.pi))*calm)[..., None]
    grain = noise(P, 330, 25); c = c*(1 + .016*q*grain*calm)[..., None]
    c = mix(c, rgb('#F0AE3A'), .50*np.exp(-((b.rho - .0085)/.006)**2))                                           # lips a touch warmer
    cav = b.cavity; c = c*(1 - np.array([.42, .48, .60])*cav[..., None]); c = mix(c, rgb('#5A2E10'), smooth(.02, .4, b.pocket))
    ro = .61 + (.035*grain*q + .11*(pocket - .4)*m + .08*(k['rnd'] - .5)*m)*calm - .05*(1-q); ao = 1 - (.50*cav + .16*pocket*m)*calm
    for f in b.sails:                                                                                               # over a fin's root the skin takes the fin's own colour at that place, so nothing changes at the outline
        if f.name != 'caudal': c = lift_mid(c, pchip(*RAMP, np.maximum(sail_depth(b, s, v, f)[0], 0)))
        G = paint_fin(f, b); G, ok = field(f, np.concatenate([G[0], G[1][..., None], G[2][..., None]], -1), s, v)
        if f.name == 'caudal': w = smooth(.995, 1.030, s)*ok
        else: d, on = sail_depth(b, s, v, f); w = (1 - smooth(.004, .030, d))*on*ok*(d < 1)
        c = mix(c, G[..., :3], w); ro = ro*(1-w) + G[..., 3]*w; ao = ao*(1-w) + G[..., 4]*w
    return np.clip(c, 0, 1), np.clip(ro, .3, .9), ao


def paint_fin(f, b):
    P = f.mid; p, d = f.p, f.d_edge; paired = f.name in ('pectoral', 'pelvic')
    root = skin(P, 0*p if paired else b.rel(P[..., 0], P[..., 1])); mem = FINC*(1 + .020*fbm(P, 20, 103, 2) + .02*fbm(P, 60, 104, 2))[..., None]
    a, z = (.10, .60) if f.name == 'caudal' else (.05, .50) if paired else (-.12, .34)
    if paired: mem = mem*[.93, .90, .8]
    c = mix(root, mem, smooth(a, z, p - .12*(np.abs(f.fr) < .22)))                                                  # skin runs out along the rays
    side = np.exp(-((np.abs(f.fr)*f.gap - .0034)/.0018)**2)*f.rel*(~f.near_sp)                                          # membrane is thinnest, and darkest, close to a ray
    c = mix(c, rgb('#D8A80A'), (.34 if paired else .34)*f.ray*(1 - .45*p)); c = mix(c, rgb('#FFE560'), .22*(1 - f.ray)*f.rel*(1 - side)); c = c*(1 - .045*side - .06*f.joint*f.ray)[..., None]
    c = mix(c, rgb('#FDE96A'), (.05 if paired else .22)*(1 - smooth(.002, .012, d)))                                                       # paler thin rim
    if f.name == 'caudal': c = lift_mid(c, f.colour[..., 1])
    return np.clip(c, 0, 1), np.clip(.61 + .02*noise(P, 200, 113) - .05*f.ray, .3, .9), 1 - .10*side


def paint_eye(e):
    """Brown-gold iris: a thin bright ring at the pupil, fine spokes, darker outwards and above, where the socket shades it."""
    a, r = e.ang, e.r; X = np.stack([np.cos(a)*r, np.sin(a)*r, 0*r], -1); sn = np.sin(a)
    pe = e.C['pupil']*(1 + .06*np.maximum(np.cos(a), 0)**8 + .012*noise(X, 5, 200)); C = lambda q, k: np.stack([np.cos(a)*q, sn*q, r*k], -1)
    streak = noise(C(9, 2.2), 1.6, 201) + .6*noise(C(22, 3), 1.5, 203); spoke = noise(C(30, 1.5), 1.7, 207); blot = fbm(X, 4, 205, 3)
    c = mix(np.broadcast_to(rgb('#C09A2C'), X.shape), rgb('#4E3A12'), np.clip(smooth(pe + .03, 1.2, r)*.70 + .12*streak + .10*spoke + .28*blot + .20*sn, 0, 1))
    x = (r - pe)/.045; c = mix(c, rgb('#F2D66A'), .75*smooth(-.1, .4, x)*(1 - smooth(.6, 1.5, x)))
    c = mix(c, rgb('#1E1606'), .85*smooth(.92, 1.16, r + .03*streak)); c = mix(c, rgb('#040406'), 1 - smooth(-.03, .03, r - pe))          # the iris runs on under the skin, so a turned eye shows iris there, not bare ball
    return np.clip(c, 0, 1), np.where(r < pe, .06, .30) + .2*smooth(1.0, 1.2, r)
