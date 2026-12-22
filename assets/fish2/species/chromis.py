"""Chromis viridis, adult. Numbers from docs/m0/FISH.md sections 2-4."""
import numpy as np
from fishlib import *

LENGTH, TL_SL, POWER, EVEN = .065, 1.30, 2.1, .6
FILL = '#45A99C'
STATIONS = dict(
    s=[0, .03, .07, .12, .18, .25, .33, .41, .50, .60, .70, .80, .88, .95, 1],
    top=[.018, .068, .110, .151, .188, .214, .233, .240, .234, .208, .166, .116, .082, .070, .072],
    bot=[.018, .054, .092, .137, .178, .210, .232, .238, .232, .204, .160, .110, .078, .066, .068],
    hw=[.016, .037, .049, .065, .079, .088, .092, .090, .082, .068, .052, .036, .026, .019, .015])
MOUTH = dict(half=.040, v=.004, droop=.009, gap=.0011, r1=.055, fade=.10, near=.045, deep=.025)
EYE = dict(s=.112, v=.034, dia=.089, pupil=.62, bulge=.23)
SCALE = dict(pitch=.0278, s=[0, .10, .20, .30, .50, .80, 1.], size=[.42, .46, .66, .92, 1., .80, .55])
MESH = dict(lips=16, head=40, trunk=34, around=66)
PINCH = ((1, .27, .83, .55), (-1, .56, .83, .55))
TAIL_END, LEVEL = .60, (.88, .985)
DENSE = ((.034, .055, 1.4),)
MID = dict(lips=7, head=16, trunk=20, around=30, cols={'dorsal': 2, 'caudal': 2}, rows=7)

GILL = ([-.16, -.12, -.07, -.01, .05, .10, .13], [.170, .212, .242, .256, .252, .236, .220])
PRE = ([-.11, -.075, -.03, .02, .06], [.135, .172, .190, .194, .190])


def head(b):
    s, v = b.s0, b.v0; P = b.P0; D = np.zeros_like(s); cav = np.zeros_like(s); side = np.abs(P[..., 2])
    lip = np.exp(-((b.rho - .0085)/.0070)**2)*(.40 + .60*np.abs(b.sn)); D += np.where(b.sn > 0, .0014, .0030)*lip - .0010*np.exp(-((b.rho - .0240)/.0050)**2)
    cav += .40*np.exp(-((b.rho - .0225)/.0040)**2) + .9*gauss(b.rho - .0011, .0025)
    m = np.exp(-(((s - .048) + .55*(v + .004))/.009)**2)*np.exp(-((v + .010)/.024)**2)*(side > .015); D += .0022*m             # jaw bone
    D += .0030*np.exp(-((s - .165)/.040)**2 - ((v + .045)/.040)**2) + .0090*np.exp(-((-.559*(s - .291) + .829*(v + .014))/.040)**4 - ((.829*(s - .291) + .559*(v + .014) - .004)/.019)**2)
    D, cav, b.gill, b.gill_f = flap(b, D, cav, GILL, -.165, .13, .0016, .06, .10, 2.2)
    D, cav, _, _ = flap(b, D, cav, PRE, -.115, .065, .0004, .04, .03, 2.)
    D, cav = orbit(b, D, cav, sink=.0018, rim=.0010, crease=.40, reach=1.6, wide=.0065)
    D, cav = pits(b, D, cav, (((.052, .050), .0017),), depth=.0010, dark=.4)
    D += .0016*fbm(P, 8, 11, 3)*smooth(.04, .15, s)
    D += .0012*gauss(side, .005)*smooth(.23, .28, s)*(1 - smooth(.78, .83, s))*(v > 0) + .0012*gauss(side, .005)*smooth(.52, .57, s)*(1 - smooth(.78, .82, s))*(v < 0)
    return D, np.clip(cav, 0, 1)


def scale_mask(b):
    d = np.minimum(*[np.linalg.norm(b.P0 - E, axis=-1) for E, n in b.eyes.values()])
    return smooth(.070, .125, b.s0 + .5*np.maximum(b.v0 - .02, 0))*smooth(.048, .062, d)*(1 - smooth(.965, 1.025, b.s0))


def soft(b):
    """Scales stand out on back and flank, hardly on belly and cheek."""
    h = b.v0/np.where(b.v0 > 0, np.maximum(b.top_at(b.s0), .02), np.maximum(b.bot_at(b.s0), .02))
    return (1 - .75*smooth(.25, .80, -h))*(.30 + .70*smooth(.20, .30, b.s0 + .25*np.maximum(b.v0, 0)))


def lateral(b):
    vl = b.top_at(b.s0)*pchip([.24, .40, .74], [.58, .70, .74], b.s0); x = np.mod(b.scale['X'], 1)
    return gauss(b.v0 - vl, .0026)*smooth(.10, .3, x)*(1 - smooth(.7, .95, x))*smooth(.25, .29, b.s0)*(1 - smooth(.66, .72, b.s0))


def micro(b):
    """Large overlapping scales: a step at each free edge, growth rings and grooves on the plate."""
    k = b.scale; m = scale_mask(b)*soft(b); r = k['R']; big = .5*k['pitch']/.037                           # half the relief of the first build
    plate = .5*(k['du'] + r)/r; lip = 1 - np.exp(-k['edge']/.10); ang = np.arctan2(k['dw'], k['du'] + .9*r)
    rings = np.sin(k['edge']*42 + 2*k['rnd'])*.00003 + .00004*np.sin(ang*24)*smooth(.0, .5, k['edge'])
    skin = .00008*fbm(b.P0, 140, 21, 3)
    return m*big*(.00080*plate*lip + rings) + skin*(1.2 - .7*m) + .00016*lateral(b)*m


def tilt(b):
    """Tangent-space lean of each scale: a shallow dome plus its own random angle, so single scales light up."""
    k = b.scale; m = .5*scale_mask(b)*soft(b)*smooth(.0, .22, k['edge']); r2 = np.modf(k['rnd']*97.13)[0]; up = np.where((b.phi < np.pi/2) & (b.phi > -np.pi/2), -1., 1.)
    x = .20*k['du']/k['R'] + .09*(k['rnd'] - .5); y = up*(.20*k['dw']/k['R']) + .09*(r2 - .5)
    return np.stack([x*m, y*m, 0*x], -1)


def fins(b):
    out = []; Z = lambda j: (0, 0, 1.); I = np.arange; T = (.40, .82)
    # dorsal XII,10, pointed behind
    s = np.r_[np.linspace(.285, .610, 12), np.linspace(.632, .795, 10)]
    edge = hull([(.272, .205), (.292, .268), (.350, .325), (.460, .350), (.580, .338), (.700, .312), (.830, .290), (1.010, .283), (.925, .185), (.870, .125), (.810, .095)])
    an = np.r_[np.linspace(66, 46, 12), np.linspace(44, 22, 10)]
    R = [ray((x, b.top_at(x) - .012, 0), a, reach_edge((x, b.top_at(x) - .012), a, edge), i < 12, .04) for i, (x, a) in enumerate(zip(s, an))]
    out.append(Fin('dorsal', 1, R, Z, corner=((1.2, .12), (1.6, .3)), notch_soft=.002, notch_spine=.010, wave=(.004, 1.5, .1), pleat=.0010, edges=('first', 'last'), cols=4, rows=9, seed=3, trans=T, raycut=.70, rod=.0016, ragged=0, rise=(.05, .28), quick=(.004, .04)))
    # caudal: deep fork, outer rays drawn out into filaments
    n = 19; k = np.linspace(1, -1, n); L = pchip([-.22, 0, .22, .45, .62, .74, .84, .90, .95, 1], [.178, .168, .178, .206, .246, .300, .386, .348, .208, .098], np.abs(k)); L = L*(1 + .03*k)
    R = [dict(root=(.992 - .010*x*x, .002 + .062*x, 0), dir=(np.cos(np.radians(31*x)), np.sin(np.radians(31*x)), 0), len=l, spine=False, curl=(.02, -.13*x*abs(x), .03*x)) for x, l in zip(k, L)]
    out.append(Fin('caudal', 3, R, Z, notch_soft=.004, wave=(.009, .9, .3), pleat=.0011, edges=('first', 'last'), cols=4, rows=12, seed=5, root_t=.0135, trans=T, raycut=.65, rod=.0017, ragged=0, rise=(.24, .50), quick=(.02, .42)))
    # anal II,10
    s = np.r_[.575, .597, np.linspace(.620, .795, 10)]; edge = hull([(.556, -.190), (.580, -.265), (.640, -.322), (.740, -.338), (.850, -.318), (.925, -.262), (.905, -.175), (.805, -.090)])
    an = np.r_[62, 58, np.linspace(54, 24, 10)]
    R = [ray((x, -b.bot_at(x) + .012, 0), -a, reach_edge((x, -b.bot_at(x) + .012), -a, edge), i < 2, .04) for i, (x, a) in enumerate(zip(s, an))]
    out.append(Fin('anal', 2, R, Z, corner=((1.2, .15), (1.6, .3)), notch_soft=.002, notch_spine=.010, wave=(.004, 1.0, .5), pleat=.0010, edges=('first', 'last'), cols=4, rows=9, seed=8, trans=T, raycut=.70, rod=.0016, ragged=0, rise=(.05, .28), quick=(.004, .04)))
    blade = [(.06, -.30), (.34, -.48), (.66, -.42), (.92, -.10), (1.00, .24), (.90, .56), (.66, .70), (.34, .52)]
    out.append(pectoral(b, (.291, -.014), 56, .015, 40, (44, 0), .258, blade, 17, curl=.02, first=(), last=(), corner=((2.6, .22), (2.2, .22)), sink=(.004, .003), bow=.10, notch_soft=.002, ragged=0, rise=(.08, .30), wave=(.006, .8, .2), pleat=.0009, edges=('first',), cols=3, rows=10, quick=(.004, .10), trans=(.90, 1.), raycut=.35, root_t=.006, rod=.0008, seed=12))
    out.append(pelvic(b, .300, .036, .028, -.05, (-58, -26), [.215, .260, .232, .195, .156, .116], .22, (.09, .02, -.04), corner=((1., .10), (1.8, .3)), notch_soft=.004, notch_spine=.01, ragged=0, rise=(.08, .32), wave=(.008, .8, .4), pleat=.0010, edges=('first',), cols=5, rows=10, seed=14, rod=.0018, trans=T, raycut=.6))
    return out


# ---------------------------------------------------------------- colour
FLANK, BACK, BELLY = rgb('#2FA886'), rgb('#0E5F74'), rgb('#C2E6D8')


def skin(P, h):
    n = fbm(P, 6, 71, 4); f = fbm(P, 30, 75, 3)
    c = mix(np.broadcast_to(FLANK, P.shape), rgb('#1C8C8C'), .8*smooth(.0, .6, h + .25*n)); c = mix(c, BACK, .85*smooth(.40, 1.02, h + .20*n)); c = mix(c, BELLY, .90*smooth(.28, .95, -h + .22*n))
    return c*(1 + .060*n + .045*f)[..., None]


def paint_body(b):
    P = b.P0; s, v = b.s0, b.v0; k = b.scale; m = scale_mask(b); h = b.rel(s, v)
    c = skin(P, h); r2 = np.modf(k['rnd']*53.7)[0]; w = fbm(P, 9, 81, 3)
    # each scale has its own hue between apple green and blue, a pale centre and a dusky pocket behind the next one
    hue = np.clip(.5 + .40*(k['rnd'] - .5) + .7*w, 0, 1); tint = mix(np.broadcast_to(np.array([.98, 1.03, .95]), P.shape), np.array([.95, .98, 1.07]), hue); c = c*(1 + (tint - 1)*(.4 + .6*m)[..., None])
    core = np.exp(-(np.hypot(k['du'] - .12, k['dw']*1.1)/.36)**2); rim = np.exp(-((k['edge'] - .09)/.06)**2); pocket = 1 - smooth(-.62, -.12, k['du'])
    c = mix(c, rgb('#8FE6CF'), m*.16*core*(.5 + r2)); c = c*(1 + m*(.08*(r2 - .5) - .09*pocket*smooth(-1.1, .4, h) + .05*rim))[..., None]
    c = mix(c, rgb('#1F6E78'), m*.12*np.exp(-(k['edge']/.055)**2)*smooth(-1., .3, h))
    # face: greener, silvery cheek, dusky forehead
    face = 1 - smooth(.12, .27, s + .05*w); c = mix(c, rgb('#3FAE9E'), .45*face*(v > -.4)); c = mix(c, rgb('#9AD2C8'), .55*face*smooth(.02, .09, -v + .02*w)); c = mix(c, rgb('#1D6675'), .50*np.exp(-((s - .10)/.08)**2)*smooth(.35, 1., h + .2*w))
    # blue lines from the eye to the snout, broken as in life
    nn = .0035*fbm(P, 22, 61, 2); brk = smooth(-.55, .05, fbm(P, 55, 63, 2))
    for y0, y1, x1, wd, a in ((.004, .040, .078, .0034, .95), (.034, .062, .080, .0028, .70), (-.020, .008, .085, .0024, .55)):
        t = np.clip((s - .012)/(x1 - .012), 0, 1); l = gauss(v - (y0 + (y1 - y0)*t) + nn, wd)*smooth(.008, .02, s)*(1 - smooth(x1, x1 + .012, s)); c = mix(c, rgb('#3C9CF2'), a*l*(.35 + .65*brk))
    cell, idr = voronoi(s/.0155 + 3*(P[..., 2] > 0), v/.0135, 67); spot = np.exp(-(cell/.26)**2)*(idr > .45)*face*smooth(-.115, -.085, v)*smooth(.10, .15, s + .3*np.abs(v))*smooth(.045, .06, np.minimum(*[np.linalg.norm(P - E, axis=-1) for E, _ in b.eyes.values()]))
    c = mix(c, rgb('#4FA8F0'), .50*spot)
    pig = fbm(P, 210, 85, 2); c = c*(1 - .10*smooth(.2, .8, pig)*(.4 + .6*smooth(-.4, .9, h)))[..., None]
    c = mix(c, rgb('#6FBFB6'), .35*np.exp(-((b.rho - .0095)/.008)**2)); c = c*(1 - .035*lateral(b)*m)[..., None]
    c = mix(c, rgb('#1E5C70'), .35*np.exp(-((s - .278)/.010)**2 - ((v - .005)/.030)**2))                                          # shade in the fin's armpit
    cav = b.cavity; c = c*(1 - np.array([.62, .50, .42])*(cav*.75)[..., None]); c = mix(c, rgb('#17201F'), smooth(.05, .5, b.pocket))
    return np.clip(c, 0, 1), np.clip(.42 + .05*fbm(P, 60, 97, 3) + .10*pocket*m + .10*(1-m) - .05*k['rnd']*m, .25, .9), 1 - .70*cav


def paint_fin(f, b):
    P = f.mid; p, d = f.p, f.d_edge; paired = f.name in ('pectoral', 'pelvic'); up = P[..., 1] > 0
    c = skin(P, 0*p if paired else b.rel(P[..., 0], P[..., 1])); mem = rgb('#6FC4C0')*(1 + .06*fbm(P, 30, 103, 3))[..., None]
    c = mix(c, mem, smooth(*((.32, .75) if f.name == 'caudal' else (.05, .50)), p - .10*(np.abs(f.fr) < .22))); c = mix(c, rgb('#2C8294'), (.35 if not paired else .22)*f.ray*(1 - .4*p)); c = mix(c, rgb('#A6E0D8'), .12*f.joint*f.ray)
    if not paired: c = mix(c, rgb('#5CAFD6'), .16*(1 - f.ray)*smooth(-.1, .5, fbm(P, 28, 107, 3))*(1 - .5*p))
    if f.name == 'pectoral': c = skin(P, .10 + 0*p)*(.88 - .08*smooth(.05, .5, p) + .22*f.ray)[..., None]*[.95, 1., 1.12]          # clear skin: the colour of the flank behind it, fine rays a little lighter
    lead = {'pelvic': np.exp(-(f.q/.8)**2), 'caudal': np.exp(-((np.minimum(f.q, f.n - 1 - f.q) - 1.6)/1.5)**2), 'dorsal': .7*np.exp(-(d/.012)**2), 'anal': .7*np.exp(-(f.q/1.2)**2)}.get(f.name, .30*np.exp(-(f.q/.5)**2))
    c = mix(c, rgb('#3F95DC'), .70*lead*(.7 + .5*fbm(P, 24, 109, 2)))
    if f.name == 'caudal': c = mix(c, rgb('#2F6F8C'), .35*lead*smooth(.1, .6, p))
    return np.clip(c, 0, 1), np.clip(.46 + .05*fbm(P, 60, 113, 2) - .06*f.ray, .3, .9), 1 - .25*np.exp(-p/.05)


def paint_eye(e):
    a, r = e.ang, e.r; X = np.stack([np.cos(a)*r, np.sin(a)*r, 0*r], -1); sn = np.sin(a)
    pe = e.C['pupil']*(1 + .10*np.maximum(np.cos(a), 0)**10 + .012*noise(X, 5, 200))
    streak = noise(np.stack([np.cos(a)*9, sn*9, r*2.2], -1), 1.6, 201) + .6*noise(np.stack([np.cos(a)*22, sn*22, r*3], -1), 1.5, 203); blot = fbm(X, 4, 205, 3)
    c = mix(np.broadcast_to(rgb('#345C68'), X.shape), rgb('#1F4658'), np.clip(.35 + .20*streak + .7*blot, 0, 1)); c = mix(c, rgb('#1F6E7C'), .75*smooth(.15, .95, sn + .15*streak)); c = mix(c, rgb('#6E9CA2'), .25*smooth(.2, 1, -sn))
    x = (r - pe)/.05; c = mix(c, rgb('#E7D48C')*(1 + .12*streak)[..., None], .22*smooth(-.1, .25, x)*(1 - smooth(.5, 1.4, x)))
    c = mix(c, rgb('#12303A'), .9*smooth(.80, .97, r + .02*streak)); c = mix(c, rgb('#1B5A58'), smooth(1.01, 1.08, r)); c = mix(c, rgb('#050507'), 1 - smooth(-.04, .03, r - pe))          # beyond the iris the ball is covered by skin
    return np.clip(c, 0, 1), np.where(r < pe, .06, .28) + .3*smooth(.88, 1, r)
