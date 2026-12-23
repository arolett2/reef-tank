"""Checks the exported files against docs/ASSETS.md by reading the GLB bytes and importing them back:
Blender -b --factory-startup --python-exit-code 1 -P assets/common/check.py -- <name> [<name> ...]"""

import sys, json, struct, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from flesh import *


def read(p):
    b = p.read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20 : 20 + n])
    d = b[28 + n :]
    T = {5126: ('<f4', 4), 5121: ('u1', 1), 5125: ('<u4', 4)}
    K = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

    def acc(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        t, _ = T[a['componentType']]
        k = K[a['type']]
        x = np.frombuffer(d, t, a['count'] * k, v['byteOffset'])
        return x.reshape(-1, k) if k > 1 else x

    pr = g['meshes'][0]['primitives'][0]
    return g, {k: acc(i) for k, i in pr['attributes'].items()}, acc(pr['indices']).reshape(-1, 3).astype('i8')


bad = 0
for name in sys.argv[sys.argv.index('--') + 1 :]:
    D = ROOT / f'public/assets/{name}'
    J = json.loads((D / f'{name}.json').read_text())
    n = J['layout']['polyps']['shape'][0]
    P = np.frombuffer((D / f'{name}.bin').read_bytes(), '<f4').reshape(-1, 8)
    out = {}
    for lv, lo, hi in (('', 90000, 150000), ('-mid', 20000, 35000)):
        g, A, F = read(D / f'{name}{lv}.glb')
        V = A['POSITION'].astype('f8')
        _, inv = np.unique(np.round(V * 1e8).astype('i8'), axis=0, return_inverse=True)
        W = inv.reshape(-1)[F]
        W = W[(W[:, 0] != W[:, 1]) & (W[:, 1] != W[:, 2]) & (W[:, 0] != W[:, 2])]
        c = edges(W)[2]
        uv = A['TEXCOORD_0']
        fn = face_normals(V, F)
        vn = A['NORMAL'][F].mean(1)
        C = A['COLOR_0'] / 255.0
        clear()
        bpy.ops.import_scene.gltf(filepath=str(D / f'{name}{lv}.glb'))
        o = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        ims = {}
        for nd in o[0].data.materials[0].node_tree.nodes:
            if nd.type == 'TEX_IMAGE':
                nd.image.colorspace_settings.name = 'Non-Color'
                ims[
                    'normal' if any(l.to_node.type == 'NORMAL_MAP' for l in nd.outputs[0].links) else 'detail'
                ] = pixels(nd.image)[..., :3]
        S = len(ims['detail'])
        m = np.zeros(S * S, bool)
        m[raster(np.stack([uv[:, 0], 1 - uv[:, 1]], 1)[F].astype('f8'), S)[0]] = True
        m = m.reshape(S, S)
        d = ims['detail'].mean(2)
        s16 = d.reshape(S // 16, 16, S // 16, 16).mean((1, 3))
        m16 = m.reshape(S // 16, 16, S // 16, 16).any((1, 3))
        test = dict(
            one_mesh=len(o) == 1
            and len(o[0].data.polygons) == len(F)
            and len(g['meshes'][0]['primitives']) == 1,
            no_parents='children' not in g['nodes'][0] and 'matrix' not in g['nodes'][0],
            triangles=lo <= len(F) <= hi,
            attributes=set(A) == {'POSITION', 'NORMAL', 'TANGENT', 'TEXCOORD_0', 'COLOR_0'},
            finite=all(np.isfinite(x).all() for x in A.values()),
            unit=bool(
                np.abs(np.linalg.norm(A['NORMAL'], axis=1) - 1).max() < 1e-3
                and np.abs(np.linalg.norm(A['TANGENT'][:, :3], axis=1) - 1).max() < 1e-3
            ),
            outward=bool(volume(V, F) > 0),
            closed=int((c == 1).sum()) == 0,
            uv=bool(uv.min() >= 0 and uv.max() <= 1),
            detail_neutral=abs(d[m].mean() - 0.5) < 0.015
            and abs(d[~m].mean() - 0.5) < 0.015
            and abs(s16[m16].mean() - 0.5) < 0.015,
        )
        out[lv or '-close'] = dict(
            tri=len(F),
            verts=len(V),
            crowded_edges=int((c > 2).sum()),
            against=round(float(((fn * vn).sum(1) < 0).mean()), 5),
            dead_verts=round(float((C[:, 0] == 0).mean()), 3),
            detail=[round(float(x), 3) for x in (d[m].mean(), d[~m].mean(), s16[m16].mean())],
            fails=[k for k, v in test.items() if not v],
        )
        bad += len(out[lv or '-close']['fails'])
        if not lv:
            V0, F0 = V, F
    T = bvh(V0, F0)
    inside = 0
    for r in P:
        h = T.ray_cast((r[:3].astype('f8') + r[4:7] * 4e-4).tolist(), r[4:7].tolist())
        inside += h[0] is not None and h[1].dot(r[4:7].tolist()) > 0
    out['polyps'] = dict(
        n=n,
        rows_match=len(P) == n,
        buried=inside,
        off_surface_mm=round(max(T.find_nearest(r[:3].tolist())[3] for r in P) * 1e3, 3),
        radius_mm=[round(float(x) * 1e3, 2) for x in (P[:, 3].min(), P[:, 3].max())],
        spheres=len(J['spheres']),
    )
    bad += inside + (len(P) != n)
    print('CHECK', name, json.dumps(out))
print('CHECK failures:', bad)
assert not bad
