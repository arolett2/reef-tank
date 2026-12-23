"""python3 -I assets/fish2/check.py : GLB attributes against docs/ASSETS.md. Standard library only."""

import json, os, struct, sys

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/assets/fish/')
bad = 0
WANT = {
    'clownfish': (15000, 30000),
    'clownfish-cornea': (1, 3000),
    'tang': (15000, 30000),
    'chromis': (15000, 30000),
    'tang-mid': (6500, 9500),
    'chromis-mid': (4800, 7200),
    'tang-cornea': (1, 3000),
    'chromis-cornea': (1, 3000),
}
for n, (lo, hi) in WANT.items():
    b = open(f'{D}{n}.glb', 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20 : 20 + jl])
    o = 28 + jl

    def arr(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        f = 'f' if a['componentType'] == 5126 else 'I'
        x = struct.unpack_from(f'<{a["count"] * k}{f}', b, o + v['byteOffset'])
        return [x[j : j + k] for j in range(0, len(x), k)]

    P = g['meshes'][0]['primitives'][0]
    A = {k: arr(i) for k, i in P['attributes'].items()}
    I = [i[0] for i in arr(P['indices'])]
    e = []

    def t(ok, m):
        if not ok:
            e.append(m)

    t(set(A) == {'POSITION', 'NORMAL', 'TANGENT', 'TEXCOORD_0', 'COLOR_0'}, 'attributes')
    t(
        len(g['meshes']) == 1
        and len(g['meshes'][0]['primitives']) == 1
        and len(g['nodes']) == 1
        and len(g['materials']) == 1,
        'one mesh, node, material',
    )
    t(not set(g['nodes'][0]) & {'matrix', 'rotation', 'scale', 'translation'}, 'transform')
    t(lo <= len(I) // 3 <= hi, f'triangles {len(I) // 3}')
    t(max(I) < len(A['POSITION']), 'index')
    ln = lambda v: sum(x * x for x in v[:3]) ** 0.5
    t(all(abs(ln(v) - 1) < 1e-3 for v in A['NORMAL']), 'normal length')
    t(all(abs(ln(v) - 1) < 1e-3 and abs(v[3]) == 1 for v in A['TANGENT']), 'tangent')
    t(all(x == x for k in A for v in A[k] for x in v), 'nan')
    t(
        all(abs(sum(p * q for p, q in zip(v, w))) < 1e-2 for v, w in zip(A['NORMAL'], A['TANGENT'])),
        'tangent not square to normal',
    )
    t(all(0 <= x <= 1 for k in ('TEXCOORD_0', 'COLOR_0') for v in A[k] for x in v), 'uv/colour range')
    ps, C = A['POSITION'], A['COLOR_0']
    ids = {}
    for p, c in zip(ps, C):
        if n == 'clownfish' and c[2] == 0:
            c = (0, *c[1:])  # its tail base ramps r on the body, see assets/fish/SOURCE.md
        ids.setdefault((round(c[0], 2), round(c[2] * 7, 2)), []).append((p, c))
    size = [max(p[k] for p in ps) - min(p[k] for p in ps) for k in range(3)]
    if 'cornea' not in n:
        ids.pop((1, 0), None)
        [
            ids.pop(k) for k in list(ids) if 0 < k[0] < 1 and k[1] == 0
        ]  # skin under a long fin, lit as fin (join_sails)
        t(set(ids) == {(0, 0), (0, 7)} | {(1, k) for k in range(1, 7)}, f'part ids {sorted(ids)}')
        for (r, k), v in ids.items():
            if r:
                f = [c[1] for _, c in v]
                t(min(f) < 0.005 and max(f) > 0.99, f'flex of fin {k}')
        mx = lambda k: sum(p[0] for p, _ in ids[k]) / len(ids[k])
        t(mx((0, 7)) > 0.15 * size[0] and mx((1, 3)) < -0.3 * size[0], 'nose is not +x')
        t(
            sum(p[1] for p, _ in ids[(1, 1)]) / len(ids[(1, 1)])
            > 0
            > sum(p[1] for p, _ in ids[(1, 2)]) / len(ids[(1, 2)]),
            'y is not up',
        )
        t(
            max(p[2] for p, _ in ids[(1, 4)]) < 0 < min(p[2] for p, _ in ids[(1, 5)]),
            'left pectoral must be -z',
        )
        t(len(g['images']) == 3, 'images')
        m = json.load(open(f'{D}{n.split("-")[0]}.json'))
        t(
            abs(m['length'] - size[0]) < 0.002 and {'length', 'height', 'pivots', 'eye', 'mouth'} <= set(m),
            'json',
        )
        # triangle winding against the stored normals
        s = 0
        for q in range(0, len(I), 3):
            a, b_, c = (ps[i] for i in I[q : q + 3])
            u = [b_[k] - a[k] for k in range(3)]
            w = [c[k] - a[k] for k in range(3)]
            x = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
            s += sum(x[k] * A['NORMAL'][I[q]][k] for k in range(3)) < 0
        t(s < 0.01 * len(I) / 3, f'{s} triangles face against their normal')
    print(
        n,
        'tris',
        len(I) // 3,
        'verts',
        len(ps),
        'size mm',
        [round(1000 * x, 1) for x in size],
        'alpha',
        [round(f(c[3] for c in C), 2) for f in (min, max)],
        'MB',
        round(len(b) / 1e6, 2),
        'OK' if not e else 'FAIL ' + '; '.join(e),
    )
    bad += bool(e)
sys.exit(bad > 0)
