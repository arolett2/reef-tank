"""Amphiprion ocellaris, adult female. Numbers from docs/m0/FISH.md sections 2-4.
Built by build_clownfish.py. Started as a copy of assets/fish/species/clownfish.py; bars, fin edges and eye differ."""
import numpy as np
from fishlib import *

LENGTH, TL_SL, POWER, MALE_SCALE = .075, 1.19, 2.25, .75
FILL = '#E8641A'
STATIONS = dict(
    s=[0, .02, .05, .10, .15, .20, .28, .36, .45, .55, .65, .75, .85, .92, 1],
    top=[.030, .082, .126, .172, .201, .221, .242, .255, .254, .238, .208, .168, .122, .098, .092],
    bot=[.026, .056, .080, .108, .129, .146, .168, .182, .186, .178, .158, .130, .102, .088, .084],
    hw=[.024, .046, .062, .080, .092, .100, .106, .107, .102, .092, .077, .058, .040, .029, .020])
MOUTH = dict(half=.050, v=-.012, droop=.008, gap=.0020)
EYE = dict(s=.127, v=.084, dia=.078, pupil=.64, bulge=.15)
SCALE = dict(pitch=.0185, s=[0, .12, .20, .28, .45, .75, 1.], size=[.42, .46, .62, .95, 1., .80, .62])
MESH = dict(lips=19, head=38, trunk=30, around=58)

# ---------------------------------------------------------------- shape
GV = [-.16, -.125, -.07, -.02, .03, .08, .115, .14]          # gill-cover edge s(v)
GS = [.165, .215, .256, .272, .272, .258, .238, .215]
PV = [-.12, -.09, -.055, -.01, .04, .08]                     # preopercle edge
PS = [.110, .160, .190, .203, .205, .198]


def head(b):
    s, v = b.s0, b.v0; P = b.P0; D = np.zeros_like(s); cav = np.zeros_like(s)
    b.eyes = {sd: (E, unit(n*.55 + np.array([0, .02, sd])*.45)) for sd, (E, n) in b.eyes.items()}      # the eye looks sideways, so the pupil sits in its middle
    # lips: thick roll, crease behind, thinner at the corners
    r, w = b.rho, .12 + .88*np.abs(b.sn)
    lip = np.exp(-((r - .0100)/.0090)**2)*w
    D += np.where(b.sn > 0, .0010, .0015)*lip - .0007*np.exp(-((r - .0275)/.0090)**2)*(.6 + .4*w)
    cav += .16*np.exp(-((r - .0265)/.0060)**2) + .9*gauss(r - .0013, .0028)
    # upper jaw bone: a soft fold running down and back from the lip corner
    side = np.abs(P[..., 2]); m = np.exp(-(((s - .062) + .45*(v + .012))/.011)**2)*np.exp(-((v + .018)/.030)**2)*(side > .02)
    D += .0016*m
    # orbit
    for sd, (E, n) in b.eyes.items():
        d = np.linalg.norm(P - E, axis=-1)
        h = np.sum((P - E)*n, -1); flat = 1 - smooth(.047, .074, d)             # seat the eye on a flat bed so it meets skin in a clean ring
        q = P - E; a = np.arctan2(q[..., 1], -q[..., 0]); lid = np.clip(.5 + .5*np.cos(a - 1.25) + .22*np.sin(3*a + sd) + .12*np.sin(5*a + 2*sd), 0, 1.2)      # skin laps over the rim, most at the top and front
        D = D*(1 - flat) + flat*np.clip(-.0018 + .0006*np.cos(a - 1.25) - h, -.03, .03) + .0004*lid*np.exp(-((d - .0480)/.0070)**2)
        cav += (.16 + .20*lid)*np.exp(-((d - .0385 + .0025*lid)/.0032)**2)
    # nostrils: rim and pit
    for nose, rad in (((.058, .066), .0026), ((.073, .082), .0017)):
        d = np.hypot(s - nose[0], v - nose[1]); D += .00018*np.exp(-((d - rad*1.5)/(rad*.6))**2) - .0040*(1 - smooth(rad*.4, rad*1.1, d)); cav += 1.0*(1 - smooth(rad*.5, rad*1.25, d))
    # gill cover: rounded raised edge, then a drop and a crease
    x = s - pchip(GV, GS, v); f = smooth(-.160, -.135, v)*(1 - smooth(.090, .150, v)); b.gill = x; b.gill_f = f; lat = smooth(.018, .055, side)
    D += lat*f*(.0048*smooth(-.085, -.006, x)*(1 - smooth(-.0022, .0022, x)) - .0026*gauss(x - .0055, .0060))
    cav += f*(.95*gauss(x - .0022, .0017) + .32*gauss(x - .0050, .0060))
    # soft flap along the edge
    D += .0010*lat*f*gauss(x + .005, .004)
    x = s - pchip(PV, PS, v); g = smooth(-.12, -.09, v)*(1 - smooth(.05, .085, v)); b.preop = x
    D += lat*g*(.0012*smooth(-.05, -.004, x)*(1 - smooth(-.004, .005, x)) - .0005*gauss(x - .005, .005)); cav += .16*g*gauss(x - .003, .0040)
    # cheek, nape and pectoral-base muscle; slow unevenness so no two highlights match
    D += .0040*np.exp(-((s - .165)/.040)**2 - ((v + .030)/.045)**2)*(side > .02)
    D += .0040*np.exp(-((s - .295)/.032)**2 - ((v + .025)/.055)**2)*(side > .02)
    al, ac = -(s - .296)*.5 + (v + .020)*.866, (s - .296)*.866 + (v + .020)*.5       # fleshy pad the pectoral rays grow out of
    D += .0075*np.exp(-(ac/.017)**2)*(1 - smooth(.022, .052, np.abs(al)))*(side > .02)
    D += .0016*fbm(P, 9, 11, 3)*smooth(.03, .12, s)
    # sheaths where the dorsal and anal fins leave the back and belly
    mid = np.abs(P[..., 2]); D += .0045*gauss(mid, .012)*smooth(.25, .30, s)*(1 - smooth(.88, .93, s))*(v > 0)
    D += .0040*gauss(mid, .010)*smooth(.60, .64, s)*(1 - smooth(.84, .89, s))*(v < 0)
    return D, np.clip(cav, 0, 1)


def scale_mask(b):
    d = np.minimum(*[np.linalg.norm(b.P0 - E, axis=-1) for E, n in b.eyes.values()])
    low = 1 - smooth(-.01, .06, b.v0); return smooth(.115 - .030*low, .20 - .045*low, b.s0 + .25*np.maximum(b.v0 - .05, 0))*smooth(.050, .075, d)


def lateral(b):
    vl = b.top_at(b.s0)*pchip([.25, .40, .80], [.56, .66, .70], b.s0); f = smooth(.27, .29, b.s0)*(1 - smooth(.76, .80, b.s0))
    dash = smooth(.10, .28, np.mod(b.scale['X'], 1))*(1 - smooth(.72, .92, np.mod(b.scale['X'], 1)))
    return gauss(b.v0 - vl, .0018)*dash*f


def pores(b):
    """Sensory pores: a broken ring under the eye and a row down the cheek plate."""
    a = np.radians([200, 222, 247, 270, 296, 318, 342]); pts = [(EYE['s'] - .056*np.cos(t)*(1 + .05*np.sin(9*t)), EYE['v'] + .056*np.sin(t)) for t in a]
    pts += [(pchip(PV, PS, v) - .010, v) for v in (-.082, -.058, -.030, -.004, .024)] + [(.040, .030), (.052, .044), (.036, -.034), (.060, -.050), (.088, -.066)]
    return sum(gauss(np.hypot(b.s0 - x, b.v0 - y), .0013 + .0004*np.sin(i*7.)) for i, (x, y) in enumerate(pts))


def relief(k):
    r = k['R']
    plate = .5*(k['du'] + r)/r; lip = 1 - np.exp(-k['edge']/.15)
    ang = np.arctan2(k['dw'], k['du'] + .5*r); cten = np.sin(ang*46)*np.exp(-k['edge']/.16)*(k['du'] > 0)
    h = .00038*plate*lip*(k['pitch']/.0185) + .00003*cten
    return h


def micro(b):
    m = scale_mask(b); skin = .00008*fbm(b.P0, 150, 21, 3)      # soft pores and wrinkles, stronger on the bare snout
    return relief(b.scale)*m + skin*(1.2 - .8*m) + .0003*lateral(b) - .00045*pores(b) - .0012*b.gill_f*gauss(b.gill - .0020, .0016)


# ---------------------------------------------------------------- fins
def ray(root, ang, length, spine=False, curl=.0, side=0.):
    """ang in degrees above the tailward axis, in the fish's mid-plane."""
    a = np.radians(ang); d = np.array([np.cos(a), np.sin(a), side]); return dict(root=root, dir=d, len=length, spine=spine, curl=(curl*abs(np.sin(a)), -curl*np.sin(a)*.5, 0))


def fins(b):
    out = []; Z = lambda j: (0, 0, 1.)
    # dorsal XI,15
    s = np.r_[np.linspace(.275, .610, 11), np.linspace(.633, .895, 15)]
    ht = np.r_[.050, .078, .097, .108, .113, .113, .110, .105, .100, .096, .094, pchip([0, 3, 7, 10, 12, 13, 14], [.102, .124, .148, .144, .122, .096, .056], np.arange(15.))]
    an = np.r_[np.linspace(66, 52, 11), np.linspace(52, 20, 15)]
    R = [ray((x, b.top_at(x) - .008, 0), a, h/np.sin(np.radians(max(a, 38))), i < 11, .10 if i > 10 else .05) for i, (x, h, a) in enumerate(zip(s, ht, an))]
    out.append(Fin('dorsal', 1, R, Z, notch_soft=.018, notch_spine=.055, wave=(.012, 1.4, .1), pleat=.0016, cols=4, seg=.0115, rows=10, seed=3))
    # caudal, rounded, 17 rays
    n = 17; k = np.linspace(1, -1, n); L = .182*pchip([0, .4, .7, .85, .93, 1], [1, .97, .88, .76, .64, .42], np.abs(k))
    R = [dict(root=(1.012 - .010*abs(x)**2, .004 + .080*x, 0), dir=(np.cos(np.radians(35*x)), np.sin(np.radians(35*x)), 0), len=l, spine=False, curl=(0, -.05*x, 0)) for x, l in zip(k, L)]
    out.append(Fin('caudal', 3, R, Z, notch_soft=.012, wave=(.013, .9, .3), pleat=.0014, cols=5, rows=10, seed=5, root_t=.020, oval=True, ridge=(.16, .46)))
    # anal II,12
    s = np.r_[.612, .632, np.linspace(.652, .855, 12)]; ht = np.r_[.045, .080, pchip([0, 4, 7, 9, 10, 11], [.110, .140, .140, .118, .092, .054], np.arange(12.))]
    an = np.r_[62, 58, np.linspace(56, 22, 12)]
    R = [ray((x, -b.bot_at(x) + .008, 0), -a, h/np.sin(np.radians(max(a, 38))), i < 2, .08) for i, (x, h, a) in enumerate(zip(s, ht, an))]
    out.append(Fin('anal', 2, R, Z, notch_soft=.018, notch_spine=.08, wave=(.010, 1.0, .5), cols=4, seg=.0105, rows=9, seed=8))
    # pectoral, 17 rays, right side; the builder mirrors it
    n = 17; k = np.linspace(1, -1, n); base = np.radians(60); up = np.array([-np.cos(base)*1., np.sin(base), 0])*np.array([1, 1, 1])
    out_, splay = np.array([0, 0, 1.]), np.radians(36); back = np.array([np.cos(splay), 0, np.sin(splay)]); R = []
    f = np.where(np.abs(b.P0[..., 2]) > .02, 0, 9)
    for x in k:
        q = np.array([.290, -.020, 0]) + up*x*.036; d = (b.s0 - q[0])**2 + (b.v0 - q[1])**2 + f + 9*(b.P0[..., 2] < 0)
        j = np.unravel_index(np.argmin(d), d.shape); q = b.Pm[j] - back*.010
        fan = np.radians(58*x - 6); dr = back*np.cos(fan) + up*np.sin(fan)
        R.append(dict(root=q, dir=dr, len=.236*pchip([-1, -.88, -.7, -.4, 0, .4, .65, .8, .9, 1], [.34, .52, .70, .87, .97, 1, .97, .88, .72, .42], x), spine=False, curl=out_*-.16 + np.array([.05*abs(x), -.16*x, 0])))
    nr = unit(np.cross(up, back)); nr = nr if nr[2] > 0 else -nr
    out.append(Fin('pectoral', 5, R, lambda j: nr, notch_soft=.016, wave=(.010, .8, .2), pleat=.0016, cols=4, seg=.0080, rows=9, trans=(.12, .62), root_t=.016, oval=True, ridge=(.05, .28), seed=12))
    # pelvic I,5, right side
    R = []; ax = np.array([.45, -.62, .30])
    for i in range(6):
        x = i/5; q = np.array([.288 + .040*x, 0, 0]); w = .030 + .000*x
        d = (b.s0 - q[0])**2 + (b.P0[..., 2] - w)**2 + 9*(b.v0 > -.05); j = np.unravel_index(np.argmin(d), d.shape); q = b.Pm[j] + np.array([0, .022, -.006])
        a = np.radians(-66 + 40*x); R.append(dict(root=q, dir=(np.cos(a), np.sin(a), .34 - .16*x), len=[.120, .188, .212, .205, .172, .110][i], spine=i == 0, curl=(.10, .02, -.05)))
    out.append(Fin('pelvic', 6, R, lambda j: unit(np.array([.25, .15, 1.])), notch_soft=.030, notch_spine=.06, wave=(.014, .8, .4), pleat=.0022, cols=6, rows=9, seed=14, rod=.0026))
    b.caudal = out[1]
    for f in out:                                                     # scales run on to the base of the upright fins in uneven tongues between the rays
        if f.name in ('pectoral', 'pelvic'): continue
        lo, hi = (.26, .52) if f.name == 'caudal' else (.10, .30)
        f.scale = b.scales_on(f.mid); f.scaly = 1 - smooth(lo, hi, f.p + .12*f.ray + .10*crom(np.random.default_rng(f.id).uniform(-1, 1, f.n*2), f.q*2) + .05*fbm(f.mid, 40, 63, 2))
        f.hi = f.hi + f.Nq*(relief(f.scale)*f.scaly)[..., None]
    return out


# ---------------------------------------------------------------- colour
BARS = [(([-.13, -.10, -.07, 0, .05, .12, .17], [.178, .180, .190, .205, .203, .184, .152]), ([-.13, -.10, -.07, 0, .05, .12, .17, .21], [.232, .240, .236, .250, .262, .256, .240, .222])),
        (([-.19, -.145, -.05, .025, .07, .12, .19, .265, .36], [.545, .540, .520, .478, .432, .462, .518, .545, .560]), ([-.19, -.145, -.05, .025, .07, .12, .19, .265, .36], [.606, .615, .625, .625, .620, .630, .642, .655, .668])),
        (([-.12, -.09, -.05, 0, .07, .12], [.905, .905, .905, .915, .925, .915]), ([-.12, -.09, -.05, 0, .07, .12], [.950, .952, .965, .982, .985, .985]))]
OR, BACK, BELLY, SNOUT = rgb('#E96A1A'), rgb('#CC4C12'), rgb('#F39C42'), rgb('#F39C40')
WHITE, BLUEW, BLACK, FINM = rgb('#EFEEE6'), rgb('#D3E0E8'), rgb('#100D0D'), rgb('#F0821E')


def bars(P, use=(0, 1, 2), k=None, m=0.):
    """White amount, black amount and a cool-edge amount at fish-space points. With a scale lattice k
    the edges yield a hair from scale to scale; the line itself stays a smooth curve."""
    s, v = P[..., 0], P[..., 1]
    if k is not None:
        s = s - .018*m*np.clip(k['du'], -.6, .6)*k['pitch'] + .0003*m*(k['rnd'] - .5)
    w = np.zeros_like(s); blk = np.zeros_like(s); cool = np.zeros_like(s)
    n1 = .0050*noise(P, 9, 31)
    for i, (f, r) in enumerate(BARS):
        if i not in use: continue
        e = 1e-3; sf = 1/np.hypot(1, (pchip(*f, v+e) - pchip(*f, v-e))/(2*e)); sr = 1/np.hypot(1, (pchip(*r, v+e) - pchip(*r, v-e))/(2*e))
        df, dr = (s - pchip(*f, v))*sf + n1, (pchip(*r, v) - s)*sr + .0045*noise(P, 9, 41+i)
        # from a hairline to a thick stroke along one edge
        tf, tr = (.0088*(.30 + 1.20*smooth(-.42, .42, noise(P, q, sd))) for q, sd in ((8, 51+i), (9, 61+i))); tr = tr*.80
        d = np.minimum(df, dr); soft = .0016
        wi = smooth(-soft, soft, d); bl = np.minimum(smooth(-tf-.0024, -tf+.0012, df), smooth(-tr-.0024, -tr+.0012, dr))*(1 - wi)
        w = np.maximum(w, wi); blk = np.maximum(blk, bl); cool = np.maximum(cool, wi*(1 - smooth(.002, .014, d)))
    return w, blk*(1 - w), cool


def skin(P, v, top, bot):
    """Orange with depth: dusky back, clean flank, yellow throat and belly, blotches."""
    h = v/np.where(v > 0, top, bot); n = fbm(P, 7, 71, 4); f = fbm(P, 38, 75, 3)
    c = mix(np.broadcast_to(OR, P.shape), BACK, .85*smooth(.35, 1.02, h + .16*n)); c = mix(c, BELLY, .80*smooth(.38, 1.0, -h + .18*n))
    c = c*(1 + .075*n + .050*f)[..., None]; c[..., 1] *= 1 + .10*fbm(P, 11, 79, 3)
    return c


def scale_tone(k):
    """Each scale has its own value, a bright free edge, and shade in the pocket behind the next."""
    rim = np.exp(-((k['edge'] - .10)/.075)**2)*(k['du'] > -.1); pocket = 1 - smooth(-.55, .05, k['du'])
    return .075*(k['rnd'] - .5) + .045*rim - .13*pocket, rim, pocket


def paint_body(b):
    P = b.P0; s, v = b.s0, b.v0; k = b.scale; m = scale_mask(b)
    c = skin(P, v, np.maximum(b.top_at(s), .02), np.maximum(b.bot_at(s), .02))
    face = 1 - smooth(.035, .195, s + .05*fbm(P, 9, 81, 3) + .25*np.maximum(v - .09, 0))        # the face is paler and yellower than the flank
    c = mix(c, SNOUT*(1 + .05*fbm(P, 24, 83, 3))[..., None], .88*face)
    c = mix(c, rgb('#D2641C'), .30*np.exp(-((s - .10)/.05)**2 - ((v - .150)/.030)**2))           # forehead a little dusky
    lip = np.exp(-((b.rho - .0125)/.009)**2); c = mix(c, rgb('#F0A862'), .22*lip)
    # freckling of pigment cells, visible only when leaning in
    pig = fbm(P, 210, 85, 2); c = c*(1 - .05*smooth(.15, .7, pig))[..., None]; c = mix(c, rgb('#F9A845'), .16*smooth(.2, .7, -pig))
    c = mix(c, rgb('#B5521A'), .16*smooth(.05, .6, fbm(P, 75, 87, 3))*face)
    w, blk, cool = bars(P, k=k, m=m)
    tone, rim, pocket = scale_tone(k); amt = m*(1 - .55*w)
    wc = mix(np.broadcast_to(WHITE, P.shape), BLUEW, np.clip(.75*cool + .30*(fbm(P, 16, 91, 3) + .3), 0, 1))
    wc = wc*(1 + .035*fbm(P, 45, 93, 3))[..., None]
    c = mix(c, wc, w); c = mix(c, BLACK*(1 + .5*fbm(P, 60, 95, 2))[..., None], blk*.96)
    c = c*(1 + tone*amt)[..., None]
    c = mix(c, c*np.array([.62, .50, .46]), lateral(b)*.11 + .16*pores(b))
    cav = b.cavity; c = c*(1 - np.array([.45, .60, .66])*(cav*.80)[..., None])
    c = mix(c, rgb('#2A0B08'), smooth(.05, .5, b.pocket))
    c[(b.pocket > .6)] = rgb('#140605')
    rough = .50 + .08*w + .05*fbm(P, 60, 97, 3) + .05*pocket*m - .06*lip*(b.rho < .03) - .05*rim*m
    from fishlib2 import field
    f = b.caudal; keep = f.clear.copy(), f.colour.copy(); G = paint_fin(f, b); f.clear[:], f.colour[:] = keep         # the end of the body lies on the tail fin and takes its colour there
    G, ok = field(f, np.concatenate([G[0], G[1][..., None]], -1), s, v); q = smooth(1.012, 1.045, s + .010*fbm(P, 30, 99, 2))*ok
    c = mix(c, G[..., :3], q); rough = rough*(1-q) + G[..., 3]*q; ao = (1 - .75*cav)*(1-q) + q
    return np.clip(c, 0, 1), np.clip(rough, .3, .9), ao


# width of the black edge from the first ray to the last, in SL: heavy on the trailing side, thin on the leading one
EDGE = dict(dorsal=([0, .12, .30, .42, .55, .72, .90, 1], [.005, .009, .014, .010, .014, .027, .031, .022]),
            caudal=([0, .12, .35, .5, .65, .88, 1], [.010, .020, .031, .034, .031, .020, .010]),
            anal=([0, .3, .6, .85, 1], [.007, .015, .024, .029, .020]),
            pectoral=([0, .15, .40, .65, .85, 1], [.005, .012, .026, .031, .022, .008]),
            pelvic=([0, .2, .5, .8, 1], [.008, .020, .034, .030, .012]))


def paint_fin(f, b):
    P = f.mid; p, d = f.p, f.d_edge; tail = f.name == 'caudal'; u = f.q/(f.n - 1)
    s_ = np.clip(P[..., 0], 0, 1); root = skin(P*[1, 1, 0], P[..., 1], b.top_at(s_), b.bot_at(s_))        # carries the body colour on to the fin
    mem = np.broadcast_to(FINM, P.shape)*(1 + .07*fbm(P, 26, 103, 3))[..., None]
    lo, hi = (.24, .74) if tail else (.13, .68)
    c = mix(root, mem, smooth(lo, hi, p - .07*f.ray + .10*fbm(P, 22, 101, 3)))
    c = mix(c, rgb('#F8A83C'), .45*(1 - f.ray)*smooth(.25, .85, p))                      # thin membrane glows paler
    c = mix(c, rgb('#B8480E'), .34*f.ray*smooth(.08, .35, p))                            # rays darker, joints lighter
    c = mix(c, rgb('#F6A050'), .30*f.joint*f.ray)
    c = c*(1 - .06*smooth(.1, .7, fbm(P, 170, 105, 2)))[..., None]
    if hasattr(f, 'scaly'): c = c*(1 + scale_tone(f.scale)[0]*f.scaly)[..., None]
    white = np.zeros_like(p); black = np.zeros_like(p)
    if f.name in ('dorsal', 'caudal'):
        white, black, cool = bars(P, (1,) if f.name == 'dorsal' else (2,), f.scale, f.scaly)
        if f.name == 'dorsal':                                                          # the middle bar thins out up the fin
            fade = 1 - smooth(.55, .90, p + .10*fbm(P, 25, 107, 2)); black = black*(.25 + .75*fade); white = white*fade
        c = mix(c, mix(np.broadcast_to(WHITE, P.shape), BLUEW, .3 + .5*cool)*(1 - .12*f.ray)[..., None], white); c = mix(c, BLACK, black*.96)
    off = smooth(.04, .13, p*f.len)                                      # black and margin die away towards the root
    # thin clear edge outside the black: of uneven width, gone in places, faint on the tail and hardly there on the other fins
    wm = np.maximum((.0060 if tail else .0016)*(.55 + .9*fbm(P, 11, 119, 2)), 0)*(.25 + .75*off)
    bw = pchip(*EDGE[f.name], u)*(.06 + .94*off)*(1 + .30*fbm(P, 12, 115, 2))
    per_ray = crom(np.random.default_rng(40 + f.id).uniform(-1, 1, f.n*2), f.q*2)
    out_ = d + .0016*fbm(P, 30, 109, 3); in_ = d + .0035*fbm(P, 34, 111, 3) - bw*(.40*f.ray*(.6 + .6*per_ray) + .16*per_ray)          # black runs to the very edge; pigment runs down the rays
    band = (1 - smooth(wm + .70*bw, wm + 1.30*bw + .0015, in_))
    margin = 1 - smooth(wm - .0016, wm + .0012, out_)
    c = mix(c, BLACK*1.3, band*.96); c = mix(c, rgb('#D6D6CE')*(1 + .04*fbm(P, 40, 117, 2))[..., None], margin*(.20 if tail else .05))
    dark = np.maximum(band, black)
    for a in (f.clear, f.colour[..., 3]): m_ = a*(1 - .70*white) + .06*white; a[:] = (m_ + (.10 - m_)*dark)*(1 - margin) + .16*margin
    return np.clip(c, 0, 1), np.clip(.52 + .06*fbm(P, 60, 113, 2) - .06*f.ray, .3, .9), 1 - .25*np.exp(-p/.06)


def paint_eye(e):
    """Seen from any distance the eye is a dark spot: a big pupil in the middle and a narrow orange-brown iris, dark at its rim."""
    a, r = e.ang, e.r; X = np.stack([np.cos(a)*r, np.sin(a)*r, 0*r], -1); C1 = np.stack([np.cos(a), np.sin(a), 0*r], -1); sn = np.sin(a)
    pe = e.C['pupil']*(1 + .035*np.maximum(np.cos(a), 0)**10 + .012*noise(X, 5, 200))
    streak = noise(np.stack([np.cos(a)*9, sn*9, r*3], -1), 1.6, 201) + .6*noise(np.stack([np.cos(a)*24, sn*24, r*2], -1), 1.5, 203); blot = fbm(X, 5, 205, 4)
    c = mix(np.broadcast_to(rgb('#A9602A'), X.shape), rgb('#5E2C12'), np.clip(.35 + .14*streak + .8*blot + .30*sn, 0, 1))
    x = (r - pe)/.030; br = smooth(-.3, .4, fbm(C1, 2.6, 207, 3) - .15*sn); c = mix(c, rgb('#D8964A'), .65*br*smooth(-.1, .4, x)*(1 - smooth(.6, 1.6, x)))
    c = mix(c, rgb('#24100A'), .86*smooth(.82, 1.12, r + .05*blot + .02*streak)); c = mix(c, rgb('#050506'), 1 - smooth(-.03, .02, r - pe))          # the iris darkens slowly and runs on under the skin, so a turned eye keeps iris all round its pupil
    return np.clip(c, 0, 1), np.where(r < pe, .06, .30) + .2*smooth(1.0, 1.2, r)
