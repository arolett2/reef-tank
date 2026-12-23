"""Writes one level of a coral as a GLB file with its textures inside."""

import json, struct
from flesh import *


def corner_tangents(V, F, UV, N):
    o = new_object('t', V, F, UV, N)
    me = o.data
    me.calc_tangents()
    n = F.size
    t = np.empty(n * 3, 'f4')
    s = np.empty(n, 'f4')
    me.loops.foreach_get('tangent', t)
    me.loops.foreach_get('bitangent_sign', s)
    return t.reshape(-1, 3, 3), s.reshape(-1, 3)


def write_glb(path, name, V, F, UV, N, T, S, C, images):
    vi = F.reshape(-1)
    uv = UV.reshape(-1, 2)
    s = S.reshape(-1)
    assert uv.min() >= 0 and uv.max() <= 1
    key = np.column_stack([vi, np.round(uv * 65536 * 4).astype('i8'), s > 0])
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    n = len(first)
    vi = vi[first]
    nn = N[vi]
    t = scatter(n, inv, T.reshape(-1, 3))
    t = unit(t - (t * nn).sum(1)[:, None] * nn)
    bad = ~np.isfinite(t).all(1) | (np.linalg.norm(t, axis=1) < 0.5)
    t[bad] = frame(nn[bad])[0]
    uvo = uv[first].copy()
    uvo[:, 1] = 1 - uvo[:, 1]
    arr = [
        ('POSITION', V[vi].astype('<f4'), 5126, 'VEC3'),
        ('NORMAL', nn.astype('<f4'), 5126, 'VEC3'),
        ('TANGENT', np.column_stack([t, s[first]]).astype('<f4'), 5126, 'VEC4'),
        ('TEXCOORD_0', uvo.astype('<f4'), 5126, 'VEC2'),
        ('COLOR_0', np.round(np.clip(C[vi], 0, 1) * 255).astype('u1'), 5121, 'VEC4'),
    ]
    # vertex order that follows the index order, for the GPU's cache
    idx = inv.reshape(-1, 3)
    cen = V[F].mean(1)
    q = ((cen - cen.min(0)) / np.ptp(cen, 0).max() * 255).astype('i8')
    mort = sum(((q[:, a] >> b) & 1) << (3 * b + a) for a in range(3) for b in range(8))
    idx = idx[np.argsort(mort, kind='stable')]
    u, fi = np.unique(idx.reshape(-1), return_index=True)
    order = u[np.argsort(fi)]
    re = np.empty(n, 'i8')
    re[order] = np.arange(len(order))
    idx = re[idx].astype('<u4')
    blob = b''
    views = []
    acc = []

    def view(b, target=None):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4)
        views.append(
            dict(buffer=0, byteOffset=len(blob), byteLength=len(b), **({'target': target} if target else {}))
        )
        blob += b
        return len(views) - 1

    at = {}
    for a, x, ct, ty in arr:
        x = x[order]
        acc.append(
            dict(
                bufferView=view(x.tobytes(), 34962),
                componentType=ct,
                count=len(x),
                type=ty,
                **({'normalized': True} if ct == 5121 else {}),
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
        asset=dict(version='2.0', generator='reef-tank coral_prep'),
        scene=0,
        scenes=[dict(nodes=[0])],
        nodes=[dict(mesh=0, name=name)],
        meshes=[dict(name=name, primitives=[dict(attributes=at, indices=len(acc) - 1, material=0)])],
        materials=[
            dict(
                name=name,
                pbrMetallicRoughness=dict(
                    baseColorTexture=dict(index=tex['detail']), metallicFactor=0, roughnessFactor=0.6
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
    pathlib.Path(path).write_bytes(
        struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob))
        + struct.pack('<II', len(j), 0x4E4F534A)
        + j
        + struct.pack('<II', len(blob), 0x004E4942)
        + blob
    )
    return len(order)
