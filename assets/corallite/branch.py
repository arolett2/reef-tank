"""Where the cups of a branching colony go: finds the branch ends on its skin, then sets one axial cup on each
end and radial cups all over the rest. Used by colony.py. Sizes, spacing and shares come from `placement` in
corallite.json. Units mm, Blender axes (z up)."""

import collections
from build import *

NO_TIP = 40.0  # distance to a tip that stands for "belongs to none"
RADIALS = [f'radial-{x}' for x in 'abcd']
KINDS = RADIALS + ['axial-a', 'axial-b']

# kind, skin point, the piece's three axes in space, scale, mm below the branch tip, foot quadric (piece mm),
# random number 0-1
Cup = collections.namedtuple('Cup', 'kind at x y z scale below foot seed')


def welded(V, F):
    """a mesh without the double vertices its texture seams need"""
    V, F = compact(V, F)
    _, first, back = np.unique(np.round(V * 200).astype('i8'), axis=0, return_index=True, return_inverse=True)
    F = back.reshape(-1)[F]
    return V[first], F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]


class Skin:
    """a colony's surface as even random samples, with a coarse field over some of them that knows which way
    the branches run"""

    def __init__(s, path, rng):
        clear()
        bpy.ops.import_scene.gltf(filepath=str(path))
        me = next(o for o in bpy.data.objects if o.type == 'MESH').data
        V = np.empty(len(me.vertices) * 3, 'f4')
        me.vertices.foreach_get('co', V)
        F = np.empty(len(me.loops), 'i4')
        me.loops.foreach_get('vertex_index', F)
        s.V, s.F = welded(V.reshape(-1, 3).astype('f8') * 1e3, F.reshape(-1, 3))
        fn = face_normals(s.V, s.F)
        s.areas = np.linalg.norm(fn, axis=1) / 2
        s.rng = rng
        s.bvh = bvh(s.V, s.F)
        s.P, k = s.scatter(int(max(30000, s.areas.sum() * 1.6)))
        s.N = unit(fn[k])
        s.near = kdtree(s.P)
        s.measure_branches(int(len(s.P) * 0.3))

    def scatter(s, count):
        """random points spread evenly over the skin, and the triangle of each"""
        k = s.rng.choice(len(s.F), count, p=s.areas / s.areas.sum())
        b = s.rng.dirichlet((1, 1, 1), count)
        return np.einsum('nk,nkc->nc', b, s.V[s.F[k]]), k

    def around(s, p, r):
        return np.array([i for _, i, _ in s.near.find_range(p, r)])

    def measure_branches(s, count):
        """for the first `count` samples: branch axis (the direction the surrounding normals avoid, signed
        towards their mean, which is the tip), the local normal, and how much each looks like the end of a
        finger"""
        P, N = s.P, s.N
        ball = [s.around(P[c], 4.2) for c in range(count)]
        axis = np.zeros((count, 3))
        s.normal = axis.copy()
        for c, m in enumerate(ball):
            w, v = np.linalg.eigh(N[m].T @ N[m] / len(m))
            mean = N[m].mean(0)
            e = v[:, 0]
            q = min(1, w[0] / max(w[1], 1e-6) * 1.3)
            axis[c] = unit(unit(mean) * q + e * np.sign(e @ mean + 1e-9) * (1 - q))
            close = m[np.linalg.norm(P[m] - P[c], axis=1) < 1.1]
            close = close[N[close] @ N[c] > 0.2]
            s.normal[c] = unit(N[close].sum(0))
        s.ball = [m[m < count] for m in ball]
        for _ in range(2):  # neighbours vote, so the axis runs smoothly along a finger
            axis = np.array(
                [unit((axis[m] * np.sign(axis[m] @ axis[c])[:, None]).sum(0)) for c, m in enumerate(s.ball)]
            )
        s.axis = axis
        s.back = np.array([P[c] - P[ball[c]].mean(0) for c in range(count)])
        s.score = (
            np.linalg.norm(s.back, axis=1)
            * ((unit(s.back) * s.normal).sum(1) > 0.55)
            * (np.array([(N[ball[c]] @ s.normal[c]).mean() for c in range(count)]) > 0.05)
        )  # skin far in front of its own neighbourhood = end of a finger

    def refine_end(s, p, d):
        """axis through the centroids of two slices of the finger below its end"""
        m = s.around(p - d * 3, 5.5)
        q = s.P[m] - p
        along = -(q @ d)
        aside = np.linalg.norm(q + along[:, None] * d, axis=1)
        c = []
        for lo, hi in ((0.6, 2.8), (2.8, 5.2)):
            k = (along > lo) & (along < hi) & (aside < 3.6) & (s.N[m] @ d > -0.5)
            if k.sum() < 12:
                return p, d
            c.append(s.P[m][k].mean(0))
        e = unit(c[0] - c[1])
        e = unit(e + 0.35 * d) if e @ d > 0.3 else d
        h = s.bvh.ray_cast(Vector(c[0] + e * 6), Vector(-e), 12)[0]
        return (np.array(h) if h is not None and np.linalg.norm(np.array(h) - p) < 3.2 else p), e

    def is_end(s, p, d):
        """a real end grows upward, has nothing of the finger in front of it and a stem behind it"""
        m = s.around(p, 5)
        q = s.P[m] - p
        along = q @ d
        aside = np.linalg.norm(q - along[:, None] * d, axis=1)
        ahead = ((along > 0.7) & (aside < 4) & (s.N[m] @ d > -0.3)).sum()
        behind = (along < -3).sum()
        return d[2] >= 0.5 and ahead <= 0.09 * len(m) and behind >= 0.08 * len(m)

    def find_ends(s, gap):
        """(point on the skin, finger axis), one per finger, at least `gap` apart"""
        ends = []
        for c in np.argsort(-s.score):
            if s.score[c] < 1.25:
                break
            p, d = s.P[c], unit(s.back[c])
            if any(np.linalg.norm(p - t) < gap and d @ e > 0.2 for t, e in ends):
                continue
            for _ in range(3):
                p, d = s.refine_end(p, d)
            if s.is_end(p, d) and all(
                np.linalg.norm(p - t) > gap * (1 if d @ e > 0.5 else 0.8) for t, e in ends
            ):
                ends.append((p, d))
        return ends


class Crowd:
    """the cups seated so far, in cells of 2.6 mm, to ask whether another one fits"""

    CELL = 2.6

    def __init__(s):
        s.cells = collections.defaultdict(list)

    def cell(s, p):
        return tuple(np.floor(p / s.CELL).astype(int))

    def seat(s, p, y):
        s.cells[s.cell(p)].append((p, y))

    def is_taken(s, p, y, z, along, around, least):
        """a seated cup lies inside the ellipse of p (`along` the branch direction z, `around` it) or nearer
        than `least`"""
        i, j, k = s.cell(p)
        for a, b, c in np.ndindex(3, 3, 3):
            for q, up in s.cells.get((i + a - 1, j + b - 1, k + c - 1), ()):
                d = q - p
                if d @ d < 6 and up @ y > -0.2:
                    u = d @ z
                    if (u / along) ** 2 + (d @ d - u * u) / around**2 < 1 or d @ d < least**2:
                        return True
        return False


def settle(B, p, x, y, z, s, A):
    """the end as it really came out: where the skin stops short of the apex the axial comes down to it
    instead of growing a long bare foot"""
    d = []
    for u in [(0, 0)] + [(0.4 * np.cos(a), 0.4 * np.sin(a)) for a in np.arange(8) * np.pi / 4]:
        h = B.ray_cast(Vector(p + (x * u[0] + z * u[1]) * s + y * 1.5), Vector(-y), 7)[3]
        if h is not None:
            d.append(h - 1.5 - (u[0] ** 2 + u[1] ** 2) * s * s / (2 * A))
    return p - y * np.clip(np.median(d), -0.6, 4.0) if d else p


def seat_axial(B, p, x, y, z, s, A):
    """foot = the shaped end's own paraboloid, turned and bent as far as the skin really asks for: it must
    neither float nor show an edge, so it is fitted to three rings of ray hits and then let down to the lowest
    side"""
    k = -s / (2 * A)
    q_, h_ = [], []
    for r in (0.55, 0.9, 1.22):
        for a in np.arange(16) * np.pi / 8:
            u = np.array([np.cos(a), np.sin(a)]) * r
            h = B.ray_cast(Vector(p + (x * u[0] + z * u[1]) * s + y * 1.5), Vector(-y), 5.5)[3]
            if h is not None:
                q_.append(u)
                h_.append((1.5 - h) / s)
    if len(h_) < 24:
        return np.array([0, 0, k, 0, k, -0.15])
    u, h = np.array(q_), np.array(h_)
    w = np.exp(-np.maximum(np.abs(h - k * (u * u).sum(1)) - 0.35, 0) * 1.5)
    X = np.stack([u[:, 0], u[:, 1], u[:, 0] ** 2, u[:, 0] * u[:, 1], u[:, 1] ** 2, 0 * w + 1], 1)
    R = np.diag([1.0, 1.0, 4, 4, 4, 0.01])
    c0 = np.array([0, 0, k, 0, k, 0])
    c = c0 + np.linalg.solve((X * w[:, None]).T @ X + R, (X * w[:, None]).T @ (h - X @ c0))
    c[:2] = np.clip(c[:2], -0.45, 0.45)
    rim = np.hypot(*u.T) > 0.8
    c[5] += np.clip(np.percentile((h - X @ c)[rim], 12) + 0.03, -0.40, 0.10)
    return c


class Planting:
    """all cups of one colony. ends: apex, axis, axial scale and width of the shaped end for every branch"""

    def __init__(s, skin, rule, points, axes, scales, widths):
        s.skin, s.rule, s.rng = skin, rule, skin.rng
        s.spacing = rule['placement']
        s.points, s.axes, s.scales, s.widths = points, axes, scales, widths
        s.cups, s.crowd = [], Crowd()
        s.refused = collections.Counter()
        s.measure_tips()
        for i in range(len(points)):
            s.plant_axial(i)
        s.plant_radials()

    def measure_tips(s):
        """for the coarse samples of the skin: how far down the branch they are, and which end is theirs"""
        P = s.skin.P[: len(s.skin.axis)]
        s.below = np.full(len(P), NO_TIP)
        s.owner = np.zeros(len(P), int)
        for i, (tip, axis) in enumerate(zip(s.points, s.axes)):
            d = P - tip
            along = -(d @ axis)
            aside = np.linalg.norm(d + along[:, None] * axis, axis=1)
            mine = (aside < 4.6 + 0.15 * along) & (along > -1.0)
            far = np.where(mine, np.hypot(np.maximum(along, 0), 0.5 * aside), NO_TIP)
            m = far < s.below
            s.below[m] = far[m]
            s.owner[m] = i
        for _ in range(4):
            s.below = np.array([s.below[m].mean() for m in s.skin.ball]) * 0.5 + s.below * 0.5
        s.coarse = kdtree(P)

    def add(s, kind, p, y, z, scale, below, foot, squeeze=1.0):
        z = unit(z - (z @ y) * y)
        s.cups.append(Cup(kind, p, np.cross(y, z) * squeeze, y, z, scale, below, foot, s.rng.random()))

    def plant_axial(s, i):
        """the axial grows straight out of the shaped end: on its axis, short, its foot on the end's own
        paraboloid"""
        rng, y, scale = s.rng, s.axes[i], s.scales[i]
        kind = 'axial-a' if rng.random() < 0.3 else 'axial-b'  # every third or so is a little taller
        z = unit(np.cross(y, rng.normal(size=3)))
        x = np.cross(y, z)
        p = settle(s.skin.bvh, s.points[i], x, y, z, scale, s.widths[i])
        foot = seat_axial(s.skin.bvh, p, x, y, z, scale, s.widths[i])
        sink = 0.12
        p = p - y * sink
        s.add(kind, p, y, z, scale, 0.0, foot + np.array([0, 0, 0, 0, 0, sink / scale]))
        M = np.stack([x, y, z], 1)
        layouts = s.rule['pieces'][kind]['whorls']
        for bud in layouts[rng.integers(len(layouts))]:  # ready-made buds on the axial, in its piece frame
            q = p + M @ (np.array(bud['at']) - [0, SKIN, 0]) * scale
            up = M @ np.array(bud['y'])
            s.add(
                bud['piece'], q, up, M @ np.array(bud['z']), bud['scale'] * scale, 0.8, np.array(bud['skin'])
            )
            s.crowd.seat(q, up)

    def foot_of(s, p, y, z, scale, reach):
        foot, why = fit_quadric(s.skin.bvh, p, np.cross(y, z), y, z, scale, reach)
        if foot is None:
            s.refused[why] += 1
        return foot

    def plant_radials(s):
        """dart throwing in a stretched metric, whorl by whorl from the tip down"""
        D, _ = s.skin.scatter(int(s.skin.areas.sum() * 5))
        near = [[j for _, j, _ in s.coarse.find_n(p, 4)] for p in D]
        below = np.array([np.mean([s.below[j] for j in js]) for js in near])
        for c in np.lexsort((s.rng.random(len(D)), np.floor(below / 1.1))):
            s.plant_radial(D[c], near[c], below[c])

    def plant_radial(s, p, near, t):
        """one radial cup at skin point p, t mm below its tip, unless the place is taken or too rough"""
        rng, sp, B = s.rng, s.spacing, s.skin.bvh
        normal = unit(s.skin.normal[near].sum(0))
        z = s.skin.axis[near[0]]
        lift = 0.0
        if t < NO_TIP - 1:  # side cups close in on the axial, smaller and more upright towards it
            i = s.owner[near[0]]
            axis = s.axes[i]
            z = unit(z + 0.6 * axis)
            q = p - s.points[i]
            clear = 0.98 * s.scales[i] if q @ axis < 0.1 else 1.6
            if q @ axis > -1.2 and np.linalg.norm(q - (q @ axis) * axis) < clear:
                return
            lift = np.exp(-t / 2.2)
        y = unit(normal - max(0, normal @ z - 0.45) * z * 0.8 + 0.30 * lift * z)
        old = smoothstep(6, 16, t)
        far = smoothstep(sp['youngWithin'], 2 * sp['youngWithin'], t)
        scale = (
            lerp(0.62, 1, 1 - np.exp(-t / 2.4))
            * lerp(1, sp['scaleOld'], old)
            * np.exp(rng.normal(0, sp['scaleJitter']))
        )
        along, around = lerp(*sp['along'], far) * scale, lerp(*sp['around'], far) * scale
        if s.crowd.is_taken(p, y, z, along, around, sp['minGap'] * scale):
            return
        if B.ray_cast(Vector(p + y * 0.4), Vector(unit(y + 0.5 * z)), 1.2)[0] is not None:
            return  # no room to open
        share = np.array(sp['mix']['young']) * (1 - old) + np.array(sp['mix']['old']) * old
        share = lerp(share, np.array([0.28, 0.06, 0.06, 0.60]), 1 - smoothstep(2.0, 5.5, t))
        kind = RADIALS[rng.choice(4, p=share / share.sum())]
        twist = np.radians(rng.normal(0, sp['twistDeg']))
        z = unit(z - (z @ y) * y)
        z = z * np.cos(twist) + np.cross(y, z) * np.sin(twist)
        y = unit(y + rng.normal(0, 0.06, 3))
        z = unit(z - (z @ y) * y)
        foot = s.foot_of(p, y, z, scale, 0.66)
        for smaller in (
            0.72,
            0.74,
        ):  # rough or narrow spot: stand on the true local normal and try two smaller buds
            if foot is not None:
                break
            y = unit(np.array(B.find_nearest(Vector(p))[1]) + 0.35 * normal)
            z = unit(z - (z @ y) * y)
            scale *= smaller
            kind = RADIALS[3 if rng.random() < 0.6 else 1]
            foot = s.foot_of(p, y, z, scale, 0.56)
        if foot is None:
            return
        stretched = np.hypot(foot[0], foot[1]) > 0.40 or np.abs(foot[2:5]).max() > 0.60
        if stretched and t < 5.5 and kind != 'radial-d':
            # a stretched foot closes the mouth of a tall cup: a round low one instead
            kind = 'radial-d'
            foot = s.foot_of(p, y, z, scale, 0.56)
            if foot is None:
                return
        s.crowd.seat(p, y)
        s.add(kind, p, y, z, scale, t, foot, rng.uniform(0.92, 1.1))
