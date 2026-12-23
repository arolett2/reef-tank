"""Shared by assets/zoanthid and assets/mushroom: noise, height maps to normal maps, ambient occlusion, GLB
writer with COLOR_1."""

import sys, pathlib, json, struct

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'common'))
sys.dont_write_bytecode = True
from meshkit import *

MM = 1e-3


def noise(P, wave, seed, k=14):
    """Smooth random field over points of any dimension: a sum of plane waves near one wavelength. Std about
    1."""
    r = np.random.default_rng(seed)
    P = np.asarray(P, 'f8')
    d = unit(r.normal(size=(k, P.shape[-1])))
    f = 2 * np.pi / wave * r.uniform(0.6, 1.5, k)
    ph = r.uniform(0, 2 * np.pi, k)
    out = np.zeros(P.shape[:-1])
    for i in range(k):
        out += np.sin((P @ d[i]) * f[i] + ph[i])
    return out * np.sqrt(2 / k)


def rnoise(th, lo, hi, seed):
    """Periodic random function of angle using whole waves lo..hi, std about 1"""
    r = np.random.default_rng(seed)
    n = np.arange(lo, hi + 1)
    a = r.normal(size=len(n))
    b = r.normal(size=len(n))
    return sum(x * np.cos(k * th) + y * np.sin(k * th) for x, y, k in zip(a, b, n)) / np.sqrt(
        (a * a + b * b).sum() / 2 + 1e-9
    )


def grain(h, w, px, seed):
    """Tileable filtered noise with a wavelength of px texels, std 1"""
    r = np.random.default_rng(seed)
    f = np.sqrt(np.fft.fftfreq(h)[:, None] ** 2 + np.fft.rfftfreq(w)[None] ** 2) * px
    z = np.fft.irfft2(np.fft.rfft2(r.normal(size=(h, w))) * np.exp(-(((f - 1) / 0.45) ** 2)), s=(h, w))
    return z / z.std()


def height_normal(H, mmpx, gain=1.0):
    """H in mm, rows bottom-up -> encoded tangent normal, +y up"""
    gy, gx = np.gradient(H, mmpx if np.isscalar(mmpx) else mmpx[1], mmpx if np.isscalar(mmpx) else mmpx[0])
    return unit(np.stack([-gx * gain, -gy * gain, np.ones_like(H)], -1))


def ao_bake(V, F, N, reach, samples=64):
    """Cycles ambient occlusion per vertex, V in metres"""
    sc = bpy.context.scene
    o = new_object('ao', V, F, None, N)
    m = bpy.data.materials.new('ao')
    m.use_nodes = True
    o.data.materials.append(m)
    at = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    o.data.color_attributes.active_color = at
    sc.render.engine = 'CYCLES'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 6
    sc.cycles.samples = samples
    sc.world = sc.world or bpy.data.worlds.new('w')
    sc.world.light_settings.distance = reach
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='AO')
    c = np.empty(len(V) * 4, 'f4')
    o.data.color_attributes['ao'].data.foreach_get('color', c)
    bpy.data.objects.remove(o)
    return c.reshape(-1, 4)[:, 0].astype('f8')


def tangents(V, F, UV, N):
    o = new_object('t', V * 1000, F, UV, N)
    me = o.data
    me.calc_tangents()
    n = F.size
    t = np.empty(n * 3, 'f4')
    s = np.empty(n, 'f4')
    me.loops.foreach_get('tangent', t)
    me.loops.foreach_get('bitangent_sign', s)
    bpy.data.objects.remove(o)
    return t.reshape(-1, 3, 3).astype('f8'), s.reshape(-1, 3)


def write_glb(path, V, F, UV, N, C0, C1, images, rough=0.45, TS=None):
    """images: ordered dict detail, normal -> jpg path. Colours are stored as normalised uint16."""
    name = path.stem
    T, S = TS or tangents(V, F, UV, N)
    vi = F.reshape(-1)
    uv = UV.reshape(-1, 2)
    s = S.reshape(-1)
    key = np.column_stack([vi, np.round(uv * 65536 * 4).astype('i8'), s > 0])
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    n = len(first)
    vi = vi[first]
    nn = N[vi]
    t = scatter(n, inv, T.reshape(-1, 3))
    t = unit(t - (t * nn).sum(1)[:, None] * nn)
    bad = np.linalg.norm(t, axis=1) < 0.5
    t[bad] = frame(nn[bad])[0]
    uvo = uv[first].copy()
    uvo[:, 1] = 1 - uvo[:, 1]
    u16 = lambda c: np.round(np.clip(c[vi], 0, 1) * 65535).astype('<u2')
    arr = [
        ('POSITION', V[vi].astype('<f4'), 5126, 'VEC3'),
        ('NORMAL', nn.astype('<f4'), 5126, 'VEC3'),
        ('TANGENT', np.column_stack([t, np.where(s[first] > 0, 1, -1)]).astype('<f4'), 5126, 'VEC4'),
        ('TEXCOORD_0', uvo.astype('<f4'), 5126, 'VEC2'),
        ('COLOR_0', u16(C0), 5123, 'VEC4'),
        ('COLOR_1', u16(C1), 5123, 'VEC4'),
    ]
    idx = inv.reshape(-1, 3)
    u, fi = np.unique(idx.reshape(-1), return_index=True)
    order = u[np.argsort(fi)]
    re = np.empty(n, 'i8')
    re[order] = np.arange(n)
    idx = re[idx].astype('<u4')
    blob = b''
    views = []
    acc = []
    at = {}

    def view(b, target=None):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4)
        views.append(
            dict(buffer=0, byteOffset=len(blob), byteLength=len(b), **({'target': target} if target else {}))
        )
        blob += b
        return len(views) - 1

    for a, x, ct, ty in arr:
        x = x[order]
        acc.append(
            dict(
                bufferView=view(x.tobytes(), 34962),
                componentType=ct,
                count=n,
                type=ty,
                **({'normalized': True} if ct == 5123 else {}),
                **({'min': x.min(0).tolist(), 'max': x.max(0).tolist()} if a == 'POSITION' else {}),
            )
        )
        at[a] = len(acc) - 1
    acc.append(dict(bufferView=view(idx.tobytes(), 34963), componentType=5125, count=idx.size, type='SCALAR'))
    im = [
        dict(name=k, mimeType='image/jpeg', bufferView=view(pathlib.Path(p).read_bytes()))
        for k, p in images.items()
    ]
    tex = {k: i for i, k in enumerate(images)}
    g = dict(
        asset=dict(version='2.0', generator='reef-tank softlib'),
        scene=0,
        scenes=[dict(nodes=[0])],
        nodes=[dict(mesh=0, name=name)],
        meshes=[dict(name=name, primitives=[dict(attributes=at, indices=len(acc) - 1, material=0)])],
        materials=[
            dict(
                name=name,
                pbrMetallicRoughness=dict(
                    baseColorTexture=dict(index=tex['detail']), metallicFactor=0, roughnessFactor=rough
                ),
                normalTexture=dict(index=tex['normal']),
            )
        ],
        textures=[dict(source=i, sampler=0) for i in range(len(im))],
        samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)],
        images=im,
        accessors=acc,
        bufferViews=views,
    )
    blob += b'\0' * (-len(blob) % 4)
    g['buffers'] = [dict(byteLength=len(blob))]
    j = json.dumps(g, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    path.write_bytes(
        struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob))
        + struct.pack('<II', len(j), 0x4E4F534A)
        + j
        + struct.pack('<II', len(blob), 0x004E4942)
        + blob
    )
    print(
        'GLB',
        path.name,
        'tris',
        len(idx),
        'verts',
        n,
        'MB',
        round(path.stat().st_size / 1e6, 2),
        'flipped',
        int((face_dot(V, F, N) < 0).sum()),
        flush=True,
    )


def face_dot(V, F, N):
    return (unit(face_normals(V, F)) * unit(N[F].mean(1))).sum(1)


def write_layout(d, name, P, R, N, seed, V, source, extra):
    rows = np.column_stack([P, R, N, seed]).astype('<f4')
    (d / f'{name}.bin').write_bytes(rows.tobytes())
    rng = np.random.default_rng(2)
    Q = V[rng.choice(len(V), 9000)]
    c = Q[:36]
    for _ in range(20):
        a = ((Q[:, None] - c[None]) ** 2).sum(2).argmin(1)
        c = np.array([Q[a == i].mean(0) if (a == i).any() else c[i] for i in range(len(c))])
    sp = [
        [*c[i], np.percentile(np.linalg.norm(Q[a == i] - c[i], axis=1), 90)]
        for i in range(len(c))
        if (a == i).sum() > 5
    ]
    (d / f'{name}.json').write_text(
        json.dumps(
            dict(
                layout=dict(polyps=dict(offset=0, shape=[len(rows), 8])),
                spheres=[[round(float(x), 5) for x in s] for s in sp],
                size=[round(float(x), 5) for x in np.ptp(V, 0)],
                source=source,
                **extra,
            )
        )
    )
