"""Amphiprion ocellaris, adult female. Numbers from docs/m0/FISH.md sections 2-4."""
import numpy as np
from fishlib import *

LENGTH, TL_SL, POWER, MALE_SCALE = .075, 1.19, 2.25, .75
FILL = '#E8641A'
STATIONS = dict(
    s=[0, .02, .05, .10, .15, .20, .28, .36, .45, .55, .65, .75, .85, .92, 1],
    top=[.012, .052, .095, .150, .188, .215, .242, .255, .254, .238, .208, .168, .122, .098, .092],
    bot=[.012, .040, .068, .100, .125, .145, .168, .182, .186, .178, .158, .130, .102, .088, .084],
    hw=[.010, .030, .050, .072, .088, .098, .106, .107, .102, .092, .077, .058, .040, .029, .020])
MOUTH = dict(half=.062, v=-.004, droop=.016, gap=.0022)
EYE = dict(s=.127, v=.084, dia=.080, pupil=.50, bulge=.18)
SCALE = dict(pitch=.0185, s=[0, .12, .20, .28, .45, .75, 1.], size=[.5, .52, .66, .95, 1., .80, .62])
MESH = dict(lips=22, head=40, trunk=44, around=64)

# ---------------------------------------------------------------- shape
GV = [-.16, -.12, -.07, -.02, .03, .08, .115, .14]          # gill-cover edge s(v)
GS = [.165, .215, .256, .272, .272, .258, .238, .215]
PV = [-.12, -.09, -.055, -.01, .04, .08]                     # preopercle edge
PS = [.110, .160, .190, .203, .205, .198]


def head(b):
    s, v = b.s0, b.v0; P = b.P0; D = np.zeros_like(s); cav = np.zeros_like(s)
    # lips: thick roll, crease behind, thinner at the corners
    r, w = b.rho, .40 + .60*np.abs(b.sn)
    lip = np.exp(-((r - .0125)/.0085)**2)*w
    D += .0048*lip - .0024*np.exp(-((r - .0275)/.0055)**2)*(.6 + .4*w)
    cav += .50*np.exp(-((r - .0265)/.0045)**2) + gauss(r - .0022, .0035)
    # upper jaw bone: a soft fold running down and back from the lip corner
    side = np.abs(P[..., 2]); m = np.exp(-(((s - .062) + .45*(v + .012))/.011)**2)*np.exp(-((v + .018)/.030)**2)*(side > .02)
    D += .0030*m
    # orbit
    for sd, (E, n) in b.eyes.items():
        d = np.linalg.norm(P - E, axis=-1)
        h = np.sum((P - E)*n, -1); flat = 1 - smooth(.040, .060, d)             # seat the eye on a flat bed so it meets skin in a clean ring
        D = D*(1 - flat) + flat*np.clip(-.0022 - h, -.02, .02) + .0020*np.exp(-((d - .0480)/.0055)**2)
        cav += .85*np.exp(-((d - .0400)/.0032)**2)
    # nostrils: rim and pit
    for nose, rad in (((.058, .066), .0026), ((.073, .082), .0017)):
        d = np.hypot(s - nose[0], v - nose[1]); D += .0009*np.exp(-((d - rad*1.5)/(rad*.6))**2) - .0040*(1 - smooth(rad*.4, rad*1.1, d)); cav += 1.0*(1 - smooth(rad*.5, rad*1.25, d))
    # gill cover: rounded raised edge, then a drop and a crease
    x = s - pchip(GV, GS, v); f = smooth(-.165, -.13, v)*(1 - smooth(.105, .14, v)); b.gill = x; b.gill_f = f
    D += f*(.0062*smooth(-.085, -.006, x)*(1 - smooth(-.0030, .0030, x)) - .0030*gauss(x - .0055, .0055))
    cav += f*1.0*gauss(x - .0035, .0040)
    # soft flap along the edge
    D += .0012*f*gauss(x + .005, .004)
    x = s - pchip(PV, PS, v); g = smooth(-.12, -.09, v)*(1 - smooth(.05, .085, v)); b.preop = x
    D += g*(.0030*smooth(-.05, -.004, x)*(1 - smooth(-.003, .004, x)) - .0014*gauss(x - .005, .004)); cav += .55*g*gauss(x - .003, .0035)
    # cheek, nape and pectoral-base muscle; slow unevenness so no two highlights match
    D += .0040*np.exp(-((s - .165)/.040)**2 - ((v + .030)/.045)**2)*(side > .02)
    D += .0050*np.exp(-((s - .295)/.028)**2 - ((v + .025)/.050)**2)*(side > .02)
    D += .0016*fbm(P, 9, 11, 3)*smooth(.03, .12, s)
    # sheaths where the dorsal and anal fins leave the back and belly
    mid = np.abs(P[..., 2]); D += .0045*gauss(mid, .012)*smooth(.25, .30, s)*(1 - smooth(.88, .93, s))*(v > 0)
    D += .0040*gauss(mid, .010)*smooth(.60, .64, s)*(1 - smooth(.84, .89, s))*(v < 0)
    return D, np.clip(cav, 0, 1)


def scale_mask(b):
    d = np.minimum(*[np.linalg.norm(b.P0 - E, axis=-1) for E, n in b.eyes.values()])
    return smooth(.115, .20, b.s0 + .25*np.maximum(b.v0 - .05, 0))*smooth(.050, .075, d)


def lateral(b):
    vl = b.top_at(b.s0)*pchip([.25, .40, .80], [.56, .66, .70], b.s0); f = smooth(.27, .29, b.s0)*(1 - smooth(.76, .80, b.s0))
    dash = smooth(.10, .28, np.mod(b.scale['X'], 1))*(1 - smooth(.72, .92, np.mod(b.scale['X'], 1)))
    return gauss(b.v0 - vl, .0018)*dash*f


def micro(b):
    k = b.scale; m = scale_mask(b); r = k['R']
    plate = .5*(k['du'] + r)/r; lip = 1 - np.exp(-k['edge']/.09)
    ang = np.arctan2(k['dw'], k['du'] + .5*r); cten = np.sin(ang*46)*np.exp(-k['edge']/.16)*(k['du'] > 0)
    h = .00050*plate*lip*(k['pitch']/.0185) + .00003*cten
    skin = .00016*fbm(b.P0, 150, 21, 3)                        # soft pores and wrinkles, stronger on the bare snout
    return h*m + skin*(1.2 - .8*m) + .0005*lateral(b)


# ---------------------------------------------------------------- fins
def ray(root, ang, length, spine=False, curl=.0, side=0.):
    """ang in degrees above the tailward axis, in the fish's mid-plane."""
    a = np.radians(ang); d = np.array([np.cos(a), np.sin(a), side]); return dict(root=root, dir=d, len=length, spine=spine, curl=(curl*abs(np.sin(a)), -curl*np.sin(a)*.5, 0))


def fins(b):
    out = []; Z = lambda j: (0, 0, 1.)
    # dorsal XI,15
    s = np.r_[np.linspace(.275, .610, 11), np.linspace(.633, .895, 15)]
    ht = np.r_[.050, .078, .097, .108, .113, .113, .110, .105, .100, .096, .094, pchip([0, 3, 7, 10, 12, 14], [.102, .124, .148, .146, .128, .088], np.arange(15.))]
    an = np.r_[np.linspace(66, 52, 11), np.linspace(52, 20, 15)]
    R = [ray((x, b.top_at(x) - .008, 0), a, h/np.sin(np.radians(max(a, 38))), i < 11, .10 if i > 10 else .05) for i, (x, h, a) in enumerate(zip(s, ht, an))]
    out.append(Fin('dorsal', 1, R, Z, notch_soft=.018, notch_spine=.13, wave=(.012, 1.4, .1), pleat=.0022, edges=('first', 'last'), cols=4, rows=10, seed=3))
    # caudal, rounded, 17 rays
    n = 17; k = np.linspace(1, -1, n); L = .205 - .058*np.abs(k)**2.6
    R = [dict(root=(1.012 - .010*abs(x)**2, .004 + .080*x, 0), dir=(np.cos(np.radians(25*x)), np.sin(np.radians(25*x)), 0), len=l, spine=False, curl=(0, -.05*x, 0)) for x, l in zip(k, L)]
    out.append(Fin('caudal', 3, R, Z, notch_soft=.014, wave=(.013, .9, .3), pleat=.0026, edges=('first', 'last'), cols=4, rows=11, seed=5, root_t=.010))
    # anal II,12
    s = np.r_[.612, .632, np.linspace(.652, .855, 12)]; ht = np.r_[.045, .080, pchip([0, 4, 7, 9, 11], [.112, .140, .142, .125, .080], np.arange(12.))]
    an = np.r_[62, 58, np.linspace(56, 22, 12)]
    R = [ray((x, -b.bot_at(x) + .008, 0), -a, h/np.sin(np.radians(max(a, 38))), i < 2, .08) for i, (x, h, a) in enumerate(zip(s, ht, an))]
    out.append(Fin('anal', 2, R, Z, notch_soft=.018, notch_spine=.15, wave=(.010, 1.0, .5), edges=('first', 'last'), cols=4, rows=9, seed=8))
    # pectoral, 17 rays, right side; the builder mirrors it
    n = 17; k = np.linspace(1, -1, n); base = np.radians(60); up = np.array([-np.cos(base)*1., np.sin(base), 0])*np.array([1, 1, 1])
    out_, splay = np.array([0, 0, 1.]), np.radians(36); back = np.array([np.cos(splay), 0, np.sin(splay)]); R = []
    f = np.where(np.abs(b.P0[..., 2]) > .02, 0, 9)
    for x in k:
        q = np.array([.290, -.020, 0]) + up*x*.036; d = (b.s0 - q[0])**2 + (b.v0 - q[1])**2 + f + 9*(b.P0[..., 2] < 0)
        j = np.unravel_index(np.argmin(d), d.shape); q = b.Pm[j] - back*.010
        fan = np.radians(58*x - 6); dr = back*np.cos(fan) + up*np.sin(fan)
        R.append(dict(root=q, dir=dr, len=.236*(1 - .42*abs(x - .10)**2.3), spine=False, curl=out_*-.16 + np.array([0, -.05*x, 0])))
    nr = unit(np.cross(up, back)); nr = nr if nr[2] > 0 else -nr
    out.append(Fin('pectoral', 5, R, lambda j: nr, notch_soft=.016, wave=(.010, .8, .2), pleat=.0024, edges=('first',), cols=3, rows=10, trans=(.25, .60), root_t=.009, seed=12))
    # pelvic I,5, right side
    R = []; ax = np.array([.45, -.62, .30])
    for i in range(6):
        x = i/5; q = np.array([.288 + .040*x, 0, 0]); w = .030 + .000*x
        d = (b.s0 - q[0])**2 + (b.P0[..., 2] - w)**2 + 9*(b.v0 > -.05); j = np.unravel_index(np.argmin(d), d.shape); q = b.Pm[j] + np.array([0, .010, -.002])
        a = np.radians(-66 + 40*x); R.append(dict(root=q, dir=(np.cos(a), np.sin(a), .34 - .16*x), len=[.135, .190, .212, .203, .172, .125][i], spine=i == 0, curl=(.10, .02, -.05)))
    out.append(Fin('pelvic', 6, R, lambda j: unit(np.array([.25, .15, 1.])), notch_soft=.030, notch_spine=.06, wave=(.014, .8, .4), pleat=.0030, edges=('first',), cols=6, rows=10, seed=14, rod=.0028))
    return out


# ---------------------------------------------------------------- colour
BARS = [(([-.13, -.10, -.07, 0, .05, .12, .17], [.178, .180, .190, .205, .203, .184, .152]), ([-.13, -.10, -.07, 0, .05, .12, .17, .21], [.232, .240, .236, .250, .262, .256, .240, .222])),
        (([-.19, -.145, -.05, .025, .07, .12, .19, .265, .36], [.545, .540, .520, .478, .432, .462, .518, .545, .560]), ([-.19, -.145, -.05, .025, .07, .12, .19, .265, .36], [.606, .615, .625, .625, .620, .630, .642, .655, .668])),
        (([-.12, -.09, -.05, 0, .07, .12], [.905, .905, .905, .915, .925, .915]), ([-.12, -.09, -.05, 0, .07, .12], [.950, .952, .965, .982, .985, .985]))]
OR, BACK, BELLY, SNOUT = rgb('#E8641A'), rgb('#C44411'), rgb('#F39A40'), rgb('#EC7E33')
WHITE, BLUEW, BLACK, FINM = rgb('#EFEEE6'), rgb('#D3E0E8'), rgb('#100D0D'), rgb('#EE7418')


def bars(P, use=(0, 1, 2)):
    """White amount, black amount and a cool-edge amount at fish-space points."""
    s, v = P[..., 0], P[..., 1]; w = np.zeros_like(s); k = np.zeros_like(s); cool = np.zeros_like(s)
    n1 = .0050*fbm(P, 17, 31, 2) + .0022*fbm(P, 240, 33, 2)
    for i, (f, r) in enumerate(BARS):
        if i not in use: continue
        e = 1e-3; sf = 1/np.hypot(1, (pchip(*f, v+e) - pchip(*f, v-e))/(2*e)); sr = 1/np.hypot(1, (pchip(*r, v+e) - pchip(*r, v-e))/(2*e))
        df, dr = (s - pchip(*f, v))*sf + n1, (pchip(*r, v) - s)*sr + .0045*fbm(P, 18, 41+i, 2) + .0020*fbm(P, 250, 47, 2)
        tf, tr = .0080*(1 + .45*fbm(P, 14, 51+i, 2)), .0056*(1 + .50*fbm(P, 16, 61+i, 2))
        d = np.minimum(df, dr); soft = .0013
        wi = smooth(-soft, soft, d); blk = np.minimum(smooth(-tf-.0022, -tf+.0012, df), smooth(-tr-.0022, -tr+.0012, dr))*(1 - wi)
        w = np.maximum(w, wi); k = np.maximum(k, blk); cool = np.maximum(cool, wi*(1 - smooth(.002, .014, d)))
    return w, k*(1 - w), cool


def skin(P, v, top, bot):
    """Orange with depth: dusky back, clean flank, yellow throat and belly, blotches."""
    h = v/np.where(v > 0, top, bot); n = fbm(P, 7, 71, 4); f = fbm(P, 38, 75, 3)
    c = mix(np.broadcast_to(OR, P.shape), BACK, .85*smooth(.35, 1.02, h + .16*n)); c = mix(c, BELLY, .80*smooth(.38, 1.0, -h + .18*n))
    c = c*(1 + .075*n + .050*f)[..., None]; c[..., 1] *= 1 + .10*fbm(P, 11, 79, 3)
    return c


def paint_body(b):
    P = b.P0; s, v = b.s0, b.v0; k = b.scale; m = scale_mask(b)
    c = skin(P, v, np.maximum(b.top_at(s), .02), np.maximum(b.bot_at(s), .02))
    c = mix(c, SNOUT, .65*(1 - smooth(.03, .15, s + .05*fbm(P, 12, 81, 3)))*(1 - .8*smooth(.03, .11, v)))
    c = mix(c, rgb('#A93A10'), .45*np.exp(-((s - .085)/.05)**2 - ((v - .125)/.035)**2))           # dusky forehead
    lip = np.exp(-((b.rho - .0125)/.009)**2); c = mix(c, rgb('#F2A065'), .35*lip)
    # freckling of pigment cells, visible only when leaning in
    pig = fbm(P, 210, 85, 2); c = c*(1 - .10*smooth(.15, .7, pig))[..., None]; c = mix(c, rgb('#F9A845'), .16*smooth(.2, .7, -pig))
    w, blk, cool = bars(P)
    # scales: each has its own value, a bright free edge, and shade in the pocket behind the next
    rim = np.exp(-((k['edge'] - .10)/.075)**2)*(k['du'] > -.1); pocket = 1 - smooth(-.55, .05, k['du'])
    tone = 1 + m*(.075*(k['rnd'] - .5) + .045*rim - .13*pocket); amt = 1 - .55*w
    wc = mix(np.broadcast_to(WHITE, P.shape), BLUEW, np.clip(.75*cool + .30*(fbm(P, 16, 91, 3) + .3), 0, 1))
    wc = wc*(1 + .035*fbm(P, 45, 93, 3))[..., None]
    c = mix(c, wc, w); c = mix(c, BLACK*(1 + .5*fbm(P, 60, 95, 2))[..., None], blk*.97)
    c = c*(1 + (tone - 1)*amt)[..., None]
    c = mix(c, c*np.array([.62, .50, .46]), lateral(b)*.22)
    cav = b.cavity; c = c*(1 - np.array([.45, .60, .66])*(cav*.80)[..., None])
    c = mix(c, rgb('#2A0B08'), smooth(.05, .5, b.pocket))
    c[(b.pocket > .6)] = rgb('#140605')
    rough = .50 + .08*w + .05*fbm(P, 60, 97, 3) + .05*pocket*m - .10*lip*(b.rho < .03) - .05*rim*m
    return np.clip(c, 0, 1), np.clip(rough, .3, .9), 1 - .75*cav


def paint_fin(f, b):
    P = f.mid; p, d = f.p, f.d_edge; tail = f.name == 'caudal'
    s_ = np.clip(P[..., 0], 0, 1); root = skin(P*[1, 1, 0], P[..., 1], b.top_at(s_), b.bot_at(s_))        # carries the body colour on to the fin
    mem = np.broadcast_to(FINM, P.shape)*(1 + .06*fbm(P, 30, 103, 3))[..., None]
    c = mix(root, mem, smooth(.05, .45, p))
    c = mix(c, rgb('#F79A35'), .30*(1 - f.ray)*smooth(.2, .8, p))                       # thin membrane glows paler
    c = mix(c, rgb('#C04A10'), .50*f.ray*smooth(.0, .25, p))                             # rays darker, joints lighter
    c = mix(c, rgb('#F6A050'), .30*f.joint*f.ray)
    c = c*(1 - .10*smooth(.1, .7, fbm(P, 170, 105, 2)))[..., None]
    if f.name in ('dorsal', 'caudal'):
        w, k, cool = bars(P, (1,) if f.name == 'dorsal' else (2,))
        if f.name == 'dorsal':                                                          # the middle bar thins out up the fin
            fade = 1 - smooth(.55, .90, p + .10*fbm(P, 25, 107, 2)); k = np.maximum(k, w*(1-fade)*.0)*(.25 + .75*fade); w = w*fade
        c = mix(c, mix(np.broadcast_to(WHITE, P.shape), BLUEW, .3 + .5*cool)*(1 - .12*f.ray)[..., None], w); c = mix(c, BLACK, k*.96)
    wm = .0085 if tail else .0030; bw = {'caudal': .012, 'pectoral': .012, 'pelvic': .016, 'anal': .013}.get(f.name, .010)*(1 + .35*fbm(P, 12, 115, 2))
    n = .0030*fbm(P, 30, 109, 3) + .0016*fbm(P, 110, 111, 2) - .0022*f.ray
    band = smooth(wm - .0012, wm + .0016, d + .3*n)*(1 - smooth(wm + bw - .003, wm + bw + .0045, d + n))
    margin = 1 - smooth(wm - .0014, wm + .0010, d + .3*n)
    c = mix(c, BLACK*1.3, band*.95); c = mix(c, rgb('#C9CFCE')*(1 - .06*f.ray)[..., None], margin*(.70 if tail else .85))
    return np.clip(c, 0, 1), np.clip(.52 + .06*fbm(P, 60, 113, 2) - .06*f.ray, .3, .9), 1 - .25*np.exp(-p/.06)


def paint_eye(e):
    a, r = e.ang, e.r; X = np.stack([np.cos(a)*r, np.sin(a)*r, 0*r], -1)
    pr = e.C['pupil']; pe = pr*(1 + .10*np.maximum(np.cos(a), 0)**10 + .012*noise(X*[1, 1, 0], 5, 200))       # slight forward point
    streak = noise(np.stack([np.cos(a)*9, np.sin(a)*9, r*2.2], -1), 1.6, 201) + .6*noise(np.stack([np.cos(a)*22, np.sin(a)*22, r*3], -1), 1.5, 203)
    blot = fbm(X, 5, 205, 3)
    c = mix(np.broadcast_to(rgb('#C65A1C'), X.shape), rgb('#7A2C10'), np.clip(.45 + .35*streak + .55*blot, 0, 1))
    c = mix(c, rgb('#4A1A0C'), .55*smooth(.2, 1, np.sin(a))*smooth(pr, .8, r))                                 # darker above
    x = (r - pe)/.055; c = mix(c, rgb('#F0B04A')*(1 + .12*streak)[..., None], .95*smooth(-.1, .25, x)*(1 - smooth(.9, 1.9, x)))
    c = mix(c, rgb('#1A0D0A'), smooth(.84, .95, r + .02*streak)); c = mix(c, rgb('#050506'), 1 - smooth(-.02, .015, r - pe))
    return np.clip(c, 0, 1), np.where(r < pe, .06, .30) + .3*smooth(.88, 1, r)
