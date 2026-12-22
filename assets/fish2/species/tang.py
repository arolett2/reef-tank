"""Zebrasoma flavescens, adult. Numbers from docs/m0/FISH.md sections 2-4."""
import numpy as np
from fishlib import *

LENGTH, TL_SL, POWER, EVEN = .140, 1.155, 1.85, .75
FILL = '#F2CB14'
STATIONS = dict(
    s=[0, .03, .07, .12, .17, .22, .30, .38, .46, .54, .62, .70, .78, .86, .93, 1],
    top=[.017, .034, .052, .090, .166, .240, .302, .322, .325, .312, .284, .240, .180, .110, .060, .054],
    bot=[.018, .036, .050, .074, .114, .157, .212, .240, .246, .238, .216, .184, .140, .090, .052, .048],
    hw=[.013, .021, .027, .036, .048, .058, .067, .070, .067, .060, .051, .041, .031, .022, .016, .013])
MOUTH = dict(half=.017, v=-.004, droop=.004, gap=.0010, r1=.045, fade=.050, near=.030, deep=.015)
EYE = dict(s=.226, v=.146, dia=.070, pupil=.54, bulge=.13)
SCALE = dict(pitch=.0088, s=[0, .12, .25, .45, .8, 1.], size=[.6, .7, .9, 1., .9, .7])
MESH = dict(lips=20, head=38, trunk=38, around=60)
MID = dict(lips=8, head=20, trunk=25, around=36, cols={'pelvic': 2, 'caudal': 2, 'pectoral': 2}, rows=7)
RECT = dict(eye=(1598, 1600, 448, 376), extra=(1598, 1980, 448, 68))

GILL = ([-.185, -.14, -.08, -.01, .05, .10, .135], [.170, .205, .238, .254, .256, .248, .236])
PRE = ([-.13, -.09, -.03, .03, .08], [.150, .180, .198, .203, .200])


def head(b):
    s, v = b.s0, b.v0; P = b.P0; D = np.zeros_like(s); cav = np.zeros_like(s); side = np.abs(P[..., 2])
    # small fleshy lips at the end of the snout
    lip = np.exp(-((b.rho - .0085)/.0060)**2)*(.45 + .55*np.abs(b.sn)); D += np.where(b.sn > 0, .0024, .0030)*lip - .0016*np.exp(-((b.rho - .0215)/.0045)**2)
    cav += .45*np.exp(-((b.rho - .0205)/.0040)**2) + .9*gauss(b.rho - .0010, .0022)
    # snout: a shallow trough under the eye, ridge of the long preorbital bone, hollow cheeks
    D -= .0045*np.exp(-((s - .115)/.045)**2 - ((v - .030)/.024)**2)
    D += .0030*np.exp(-((v - .062 - .55*(s - .12))/.013)**2)*smooth(.05, .10, s)*(1 - smooth(.17, .21, s))
    D += .0035*np.exp(-((s - .165)/.045)**2 - ((v + .045)/.045)**2)
    D += .0040*np.exp(-((s - .285)/.028)**2 - ((v + .030)/.050)**2)                      # muscle at the pectoral base
    D, cav, b.gill, b.gill_f = flap(b, D, cav, GILL, -.150, .135, .0042, .06, .85)
    D, cav, _, _ = flap(b, D, cav, PRE, -.13, .08, .0013, .04, .18)
    D, cav = orbit(b, D, cav, sink=.0020, rim=.0014, crease=.75)
    D, cav = pits(b, D, cav, (((.172, .134), .0024), ((.183, .142), .0034)))
    # flank muscle: faint chevrons, and slow unevenness so highlights break up
    D += .00022*np.sin((s + .32*np.abs(v - .03))*2*np.pi/.040)*smooth(.34, .46, s)*(1 - smooth(.80, .90, s))*(1 - smooth(.5, .9, np.abs(v)/.3))
    D += .0022*fbm(P, 7, 11, 3)*smooth(.05, .2, s)
    # sheaths under the long fins
    D += .0050*gauss(side, .010)*smooth(.19, .24, s)*(1 - smooth(.92, .96, s))*(v > 0)
    D += .0045*gauss(side, .010)*smooth(.37, .42, s)*(1 - smooth(.91, .95, s))*(v < 0)
    # groove in which the spine lies
    D -= .0032*np.exp(-((s - .950)/.034)**4 - (v/.0085)**2)
    return D, np.clip(cav + .35*np.exp(-((s - .950)/.034)**4 - (v/.0100)**2), 0, 1)


def lateral(b):
    vl = b.top_at(b.s0)*pchip([.25, .40, .62, .82, .95], [.62, .70, .66, .50, .20], b.s0) + .003*fbm(b.P0*[1, 0, 0], 18, 9, 2)
    return gauss(b.v0 - vl, .0030)*smooth(.27, .31, b.s0)*(1 - smooth(.88, .93, b.s0))


def bare(b):
    d = np.minimum(*[np.linalg.norm(b.P0 - E, axis=-1) for E, n in b.eyes.values()]); return smooth(.018, .05, b.rho)*smooth(.040, .058, d)


def micro(b):
    """Velvet: tiny upright scales in broken rows, with fine wrinkles between; no plates."""
    k = b.scale; q = b.P0*[1, .55, 1]
    plate = np.clip(k['edge']/.5, 0, 1)*(.6 + .8*k['rnd'])
    wr = noise(q + .004*fbm(b.P0, 40, 23, 2)[..., None], 190, 21); fine = fbm(b.P0, 330, 25, 2)
    furrow = -np.abs(fbm(b.P0*[.5, 1.3, 1], 62, 27, 3))                                     # wavy lines along the flank
    return bare(b)*(.00007*plate + .00006*wr + .00005*fine + .00022*furrow) + .00006*fine + .00045*lateral(b)*(.6 + .4*np.sin(k['X']*2*np.pi))


def fins(b):
    out = []; Z = lambda j: (0, 0, 1.); I = np.arange
    # dorsal V,25: one long sail, rounded at the rear
    s = np.r_[np.linspace(.245, .345, 5), np.linspace(.370, .925, 25)]
    ht = np.r_[.045, .088, .122, .145, .160, pchip([0, 5, 11, 16, 19, 21, 23, 24], [.170, .186, .200, .204, .192, .168, .118, .075], I(25.))]
    an = np.r_[np.linspace(66, 60, 5), pchip([0, 8, 16, 21, 24], [59, 56, 50, 40, 26], I(25.))]
    R = [ray((x, b.top_at(x) - .008, 0), a, h/np.sin(np.radians(max(a, 40))), i < 5, .07) for i, (x, h, a) in enumerate(zip(s, ht, an))]
    out.append(Fin('dorsal', 1, R, Z, notch_soft=.006, notch_spine=.07, wave=(.012, 2.1, .1), pleat=.0016, corrug=.0014, edges=('first', 'last'), cols=4, rows=10, trans=(.20, .55), rod=.0017, seed=3, nicks=4, ragged=.004))
    # caudal, cut straight, slightly hollow
    n = 16; k = np.linspace(1, -1, n); a = 37*k; L = pchip([0, .5, .78, .88, .95, 1], [.144, .146, .151, .154, .138, .085], np.abs(k))/np.cos(np.radians(a))
    R = [dict(root=(1.008 - .008*x*x, .003 + .050*x, 0), dir=(np.cos(np.radians(t)), np.sin(np.radians(t)), 0), len=l, spine=False, curl=(0, -.05*x, 0)) for x, l, t in zip(k, L, a)]
    out.append(Fin('caudal', 3, R, Z, notch_soft=.012, wave=(.010, .9, .3), pleat=.0016, edges=('first', 'last'), cols=4, rows=10, seed=5, root_t=.009, trans=(.20, .55), nicks=2, ragged=.005))
    # anal III,20
    s = np.r_[.425, .447, .470, np.linspace(.494, .912, 20)]; ht = np.r_[.045, .082, .110, pchip([0, 5, 11, 14, 16, 18, 19], [.128, .150, .162, .154, .134, .092, .058], I(20.))]
    an = np.r_[64, 62, 60, pchip([0, 8, 13, 17, 19], [58, 53, 47, 37, 25], I(20.))]
    R = [ray((x, -b.bot_at(x) + .008, 0), -a, h/np.sin(np.radians(max(a, 40))), i < 3, .07) for i, (x, h, a) in enumerate(zip(s, ht, an))]
    out.append(Fin('anal', 2, R, Z, notch_soft=.006, ragged=.004, notch_spine=.07, wave=(.011, 1.7, .5), corrug=.0012, edges=('first', 'last'), cols=3, rows=9, seed=8, trans=(.20, .55), rod=.0017, nicks=3))
    prof = ([-1, -.88, -.6, -.2, .2, .55, .8, .92, 1], [.24, .36, .52, .69, .85, .96, 1, .95, .66])
    out.append(pectoral(b, (.287, -.032), 58, .034, 30, (44, 2), .250, prof, 15, curl=.10, ragged=.004, notch_soft=.006, wave=(.008, .8, .2), pleat=.0016, edges=('first',), cols=4, rows=10, trans=(.45, .85), root_t=.009, seed=12, nicks=2))
    out.append(pelvic(b, .275, .040, .020, -.05, (-62, -28), [.120, .192, .186, .160, .128, .085], .16, (.08, .02, -.03), notch_soft=.03, notch_spine=.05, wave=(.010, .8, .4), pleat=.0022, edges=('first',), cols=5, rows=9, seed=14, rod=.0026, trans=(.15, .45), nicks=1))
    return out


def extras(b):
    """The white scalpel: a flat blade lying in its groove, point forward and a little lifted."""
    U, V = texel_params('extra'); u, v = np.clip(U, 0, 1), np.clip(V, 0, 1)*2 - 1
    x = .926 + .050*u; hgt = .0072*np.clip(u/.62, 0, 1)**.75*np.sqrt(np.clip(1 - np.clip((u-.62)/.40, 0, 1)**2, 0, 1)) + .0002
    row = np.argmin(np.abs(b.phi[:, 0])); srf = np.interp(x, b.P0[row, 600:, 0], np.abs(b.Pm[row, 600:, 2]))
    w = srf - .0010 + .0052*np.sqrt(np.clip(1 - v**2, 0, 1))*np.clip(u/.15, 0, 1)**.6*(1 - .6*smooth(.6, 1, u)) + .0022*(1 - smooth(0, .5, u))
    P = np.stack([x, .0015*np.sin(u*3) + hgt*v, w], -1); c = mix(np.broadcast_to(rgb('#F7F6EF'), P.shape), rgb('#EFD766'), .8*smooth(.72, 1, u + .1*v*v)); c = c*(1 - .10*np.abs(v)**3)[..., None]
    yield P, np.linspace(0, 1, 9 if LODF() else 17), np.linspace(0, 1, 5 if LODF() else 9), (0, 0, 1.), np.clip(c, 0, 1), .42 + 0*u


def LODF():
    import fishlib; return fishlib.LOD


# ---------------------------------------------------------------- colour
FLANK, BACK, BELLY, SNOUT, FINC = rgb('#FBD508'), rgb('#EDBC06'), rgb('#FDE448'), rgb('#EFBD0C'), rgb('#FDDD1C')


def skin(P, h):
    n = fbm(P, 6, 71, 4); f = fbm(P, 34, 75, 3)
    c = mix(np.broadcast_to(FLANK, P.shape), BACK, .75*smooth(.35, 1.05, h + .22*n)); c = mix(c, BELLY, .70*smooth(.30, 1.0, -h + .20*n))
    c = c*(1 + .070*n + .025*f)[..., None]; c[..., 1] *= 1 + .045*fbm(P, 9, 79, 3); return c


def paint_body(b):
    P = b.P0; s, v = b.s0, b.v0; k = b.scale; h = v/np.where(v > 0, np.maximum(b.top_at(s), .02), np.maximum(b.bot_at(s), .02)); q = bare(b)
    c = skin(P, h); m = fbm(P, 12, 81, 3)
    c = mix(c, SNOUT, .75*(1 - smooth(.08, .24, s + .10*m)))                                                      # warm face
    c = mix(c, rgb('#D08A0A'), .30*np.exp(-((s - .15)/.07)**2 - ((v - .125)/.05)**2) + .22*np.exp(-((s - .03)/.03)**2))
    for E, n in b.eyes.values(): c = mix(c, rgb('#C98F10'), .45*np.exp(-((np.linalg.norm(P - E, axis=-1) - .040)/.012)**2))
    c = mix(c, rgb('#FBE878'), .30*np.exp(-((v - .02)/.055)**2)*smooth(.30, .42, s)*(1 - smooth(.86, .97, s))*(1 + .7*m))          # pale zone along the flank
    c = mix(c, rgb('#FFF3A8'), .38*lateral(b)*(.7 + .5*m))
    tone = 1 + q*(.022*(k['rnd'] - .5) - .030*np.exp(-(k['edge']/.18)**2) + .030*noise(P, 170, 91)); c = c*tone[..., None]
    fur = np.exp(-(fbm(P*[.5, 1.3, 1], 62, 27, 3)/.035)**2); c = c*(1 - np.array([.05, .08, .25])*(q*fur*smooth(.18, .3, s))[..., None])  # the same wavy lines as in the relief
    pig = fbm(P, 230, 85, 2); c = mix(c, rgb('#C98A08'), .14*smooth(.22, .75, pig)*(.4 + .6*smooth(.0, .9, h)))              # pigment cells
    c = mix(c, rgb('#C07A12'), .30*np.exp(-((b.rho - .0085)/.007)**2))
    cav = b.cavity; c = c*(1 - np.array([.28, .42, .72])*(cav*.85)[..., None]); c = mix(c, rgb('#2A1206'), smooth(.05, .5, b.pocket))
    return np.clip(c, 0, 1), np.clip(.62 + .05*fbm(P, 60, 97, 3) - .05*(1-q), .3, .9), 1 - .70*cav


def paint_fin(f, b):
    P = f.mid; p, d = f.p, f.d_edge; paired = f.name in ('pectoral', 'pelvic')
    c = skin(P, np.where(P[..., 1] > 0, .9, -.5)*(.0 if paired else 1)); mem = FINC*(1 + .05*fbm(P, 26, 103, 3) + .05*noise(P, 9, 104))[..., None]
    c = mix(c, mem, smooth(.02, .35, p)); c = mix(c, rgb('#FBE65A'), .40*(1 - f.ray)*smooth(.25, .9, p))
    c = mix(c, rgb('#FFEB70'), .55*smooth(.05, .5, p)*(f.name == 'pectoral')); c = mix(c, rgb('#C98C06'), (.26 if paired else .40)*f.ray*(1 - .45*p)); c = mix(c, rgb('#FFEFA0'), .35*f.joint*f.ray)
    c = c*(1 + .025*fbm(P, 90, 105, 2))[..., None]
    c = mix(c, rgb('#CFC52E'), .45*(1 - smooth(.002, .014, d + .004*fbm(P, 40, 109, 2))))                                         # thinner, greener rim
    if f.name in ('dorsal', 'anal'): c = mix(c, rgb('#E3B010'), .14*np.exp(-((p - .62 - .06*fbm(P, 10, 111, 2))/.16)**2)*(1 - .4*f.ray))   # faint warm band
    return np.clip(c, 0, 1), np.clip(.58 + .05*fbm(P, 60, 113, 2) - .05*f.ray, .3, .9), 1 - .25*np.exp(-p/.05)


def paint_eye(e):
    a, r = e.ang, e.r; X = np.stack([np.cos(a)*r, np.sin(a)*r, 0*r], -1)
    pe = e.C['pupil']*(1 + .07*np.maximum(np.cos(a), 0)**8 + .012*noise(X, 5, 200))
    streak = noise(np.stack([np.cos(a)*9, np.sin(a)*9, r*2.2], -1), 1.6, 201) + .6*noise(np.stack([np.cos(a)*22, np.sin(a)*22, r*3], -1), 1.5, 203); blot = fbm(X, 4, 205, 3)
    c = mix(np.broadcast_to(rgb('#C99A1C'), X.shape), rgb('#7A5A16'), np.clip(.32 + .16*streak + .6*blot + .45*smooth(.1, 1, np.sin(a)), 0, 1))
    x = (r - pe)/.05; c = mix(c, rgb('#F3E3A6')*(1 + .10*streak)[..., None], .85*smooth(-.1, .25, x)*(1 - smooth(.6, 1.5, x)))
    c = mix(c, rgb('#4A3408'), .8*smooth(.86, .97, r + .02*streak)); c = mix(c, rgb('#050507'), 1 - smooth(-.02, .015, r - pe))
    return np.clip(c, 0, 1), np.where(r < pe, .06, .30) + .3*smooth(.88, 1, r)
