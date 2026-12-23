"""The rock and sand each coral really stands on, in that coral's own frame (mm), so that its foot can be modelled to fit.
  Blender -b --factory-startup --python-exit-code 1 -P assets/mussa/rooted/ground.py -- <name> ...      -> assets/<name>/ground.npz
pose.json holds the matrices of rocks and corals as the running app placed them (window.__reef). If a coral or a rock moves, take it again,
run this and rebuild that coral."""

import sys, json, struct, pathlib, tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'common'))
sys.dont_write_bytecode = True
from flesh import *

HERE = pathlib.Path(__file__).resolve().parent
ROCK = [1, 3, 2, 4, 5]
NAMES = ['hyacinthus', 'secale', 'seriatopora', 'goniastrea', 'pavona', 'mussa', 'zoanthid', 'mushroom']


def read_glb(p, mesh=0):
    b = pathlib.Path(p).read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20 : 20 + n])
    d = b[28 + n :]
    T = {5126: ('<f4', 4), 5121: ('u1', 1), 5125: ('<u4', 4), 5123: ('<u2', 2)}
    K = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

    def acc(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        t, z = T[a['componentType']]
        k = K[a['type']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        st = v.get('byteStride', 0)
        if st and st != z * k:
            return (
                np.lib.stride_tricks.as_strided(
                    np.frombuffer(d, 'u1', offset=o)[: st * a['count']], (a['count'], z * k), (st, 1)
                )
                .copy()
                .view(t)
                .reshape(-1, k)
            )
        x = np.frombuffer(d, t, a['count'] * k, o)
        return x.reshape(-1, k) if k > 1 else x

    pr = g['meshes'][mesh]['primitives'][0]
    return (
        g,
        d,
        {k: acc(i) for k, i in pr['attributes'].items()},
        acc(pr['indices']).reshape(-1, 3).astype('i8'),
    )


def base_map(p):
    """base colour picture of a GLB as an array, rows bottom-up, sRGB values"""
    g, d, *_ = read_glb(p)
    t = g['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']
    im = g['images'][g['textures'][t]['source']]
    v = g['bufferViews'][im['bufferView']]
    o = v.get('byteOffset', 0)
    f = pathlib.Path(tempfile.mkdtemp()) / 'b.jpg'
    f.write_bytes(d[o : o + v['byteLength']])
    i = bpy.data.images.load(str(f))
    i.colorspace_settings.name = 'Non-Color'
    return pixels(i)[..., :3]


def pose(name):
    J = json.loads((HERE / 'pose.json').read_text())
    return np.array(J['corals'][NAMES.index(name)]['m']).reshape(4, 4).T


def main(names):
    J = json.loads((HERE / 'pose.json').read_text())
    parts = []
    for r, k in zip(J['rocks'], ROCK):
        _, _, A, F = read_glb(ROOT / f'public/assets/rock/rock-{k}.glb')
        M = np.array(r['m']).reshape(4, 4).T
        assert len(F) == r['n'][0]
        parts.append(
            (
                A['POSITION'].astype('f8') @ M[:3, :3].T + M[:3, 3],
                F,
                A['TEXCOORD_0'],
                k,
                A['NORMAL'].astype('f8') @ M[:3, :3].T,
            )
        )
    _, _, A, F = read_glb(ROOT / 'public/assets/sand/sand.glb')
    parts.append(
        (
            A['POSITION'].astype('f8'),
            F,
            A['TEXCOORD_0'] if 'TEXCOORD_0' in A else np.zeros((len(A['POSITION']), 2)),
            0,
            A['NORMAL'].astype('f8'),
        )
    )
    for name in names:
        M = pose(name)
        s = np.linalg.norm(M[:3, 0])
        I = np.linalg.inv(M)
        _, _, A, _ = read_glb(ROOT / f'public/assets/{name}/{name}.glb')
        lo, hi = A['POSITION'].min(0) / MM - 26, A['POSITION'].max(0) / MM + 26
        hi[1] = min(hi[1], 75)
        lo[1] -= 20
        Vs, Fs, Us, Ks, Ns, n = [], [], [], [], [], 0
        for V, F, U, k, N in parts:
            P = (V @ I[:3, :3].T + I[:3, 3]) / MM
            Q = P[F]
            g = ((Q.max(1) > lo) & (Q.min(1) < hi)).all(1)
            if not g.any():
                continue
            u, inv = np.unique(F[g], return_inverse=True)
            Vs.append(P[u])
            Fs.append(inv.reshape(-1, 3) + n)
            Us.append(U[u])
            Ks.append(np.full(g.sum(), k))
            Ns.append(unit(N[u] @ I[:3, :3].T))
            n += len(u)
        V, F, U, K, N = map(np.concatenate, (Vs, Fs, Us, Ks, Ns))
        np.savez_compressed(
            ROOT / f'assets/{name}/ground.npz',
            V=V.astype('f4'),
            F=F.astype('i4'),
            U=U.astype('f4'),
            K=K.astype('i1'),
            N=N.astype('f4'),
            scale=s,
            up=I[:3, 1] * s,
        )
        print(
            'GROUND',
            name,
            'scale',
            round(float(s), 3),
            'triangles',
            len(F),
            'from',
            {int(k): int((K == k).sum()) for k in np.unique(K)},
            flush=True,
        )


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1 :])
