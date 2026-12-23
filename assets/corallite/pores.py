"""Fine porous tissue between the cups, in the two textures of the close level. Run once after colony.py on a fresh coral_prep build (marked in asset.extras.pores; geometry and masks stay):
  Blender -b --factory-startup --python-exit-code 1 -P assets/corallite/pores.py -- <name>
Pits about 0.35 mm apart at the finest wave a 4096 map can hold (0.1 mm a texel), with softer swells under them. Nothing on dead rock."""

import sys, json, struct, pathlib, tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'common'))
from flesh import *
from coral_prep import Grain

name = sys.argv[sys.argv.index('--') + 1]
p = ROOT / f'public/assets/{name}/{name}.glb'
b = p.read_bytes()
n = struct.unpack('<I', b[12:16])[0]
g = json.loads(b[20 : 20 + n])
D = b[28 + n :]
if g['asset'].get('extras', {}).get('pores'):
    print('PORES already there')
    sys.exit(0)
at = g['meshes'][0]['primitives'][0]


def acc(i):
    a = g['accessors'][i]
    v = g['bufferViews'][a['bufferView']]
    k = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)[a['type']]
    return np.frombuffer(
        D, {5126: '<f4', 5121: 'u1', 5125: '<u4'}[a['componentType']], a['count'] * k, v['byteOffset']
    ).reshape(-1, k)


A = {k: acc(i) for k, i in at['attributes'].items()}
F = acc(at['indices']).reshape(-1, 3).astype('i8')
uv = A['TEXCOORD_0'].astype('f8')
UV = np.stack([uv[:, 0], 1 - uv[:, 1]], 1)[F]
live = smoothstep(0.02, 0.10, A['COLOR_0'][:, 0] / 255.0)[:, None]
pit, swell = Grain(0.40, 901), Grain(0.95, 902)
PIT, SWELL, TONE = 0.055, 0.030, 0.075
new = {}
c = ROOT / f'public/assets/{name}'
m = json.loads((c / 'cups.json').read_text())['layout']['cups']['shape']
cups = np.frombuffer((c / 'cups.bin').read_bytes(), '<f4', m[0] * m[1]).reshape(m)
ends = cups[cups[:, 7] > 3.5][:, :3].astype('f8')
near = np.full(len(A['POSITION']), 9.0)
for e in ends:
    near = np.minimum(near, np.linalg.norm(A['POSITION'] - e, axis=1) / MM)
calm = (1 - 0.85 * smoothstep(4.0, 1.6, near))[
    :, None
]  # the scan's own lumps fade out where the skin runs up into an axial


def pattern(X):
    v, s = pit.at(X)
    w, t = swell.at(X)
    e = np.exp(np.clip(-(v + 0.35) * 4, -30, 30))
    dep = np.log1p(e) / 4
    return -dep * PIT + w * SWELL * 0.5, s * (e / (1 + e))[:, None] * PIT + t * SWELL * 0.5, dep


for im in g['images']:
    v = g['bufferViews'][im['bufferView']]
    t = pathlib.Path(tempfile.mkdtemp()) / 't.jpg'
    t.write_bytes(D[v['byteOffset'] : v['byteOffset'] + v['byteLength']])
    I = bpy.data.images.load(str(t))
    I.colorspace_settings.name = 'Non-Color'
    a = pixels(I)[..., :3].copy()
    S = len(a)
    x, fi, w = raster(UV, S)
    a = a.reshape(-1, 3)
    dm = []
    for q in range(0, len(x), 1500000):
        xx, f, ww = x[q : q + 1500000], F[fi[q : q + 1500000]], w[q : q + 1500000]
        mix3 = lambda y: np.einsum('ij,ijk->ik', ww, y[f].astype('f4'))
        h, s, dep = pattern(mix3(A['POSITION']) / MM)
        k = mix3(live)
        if im['name'] == 'detail':
            d = (0.17 - dep) * TONE / 0.17 * k[:, 0]
            dm.append(d)
            a[xx] = np.clip(a[xx] + d[:, None], 0.04, 0.96)
        else:
            N = unit(mix3(A['NORMAL']))
            T = mix3(A['TANGENT'][:, :3])
            B = np.cross(N, T) * A['TANGENT'][f[:, 0], 3:]
            e = a[xx] * 2 - 1
            e[:, :2] *= mix3(calm)
            e[:, 0] -= (s * T).sum(1) * k[:, 0]
            e[:, 1] -= (s * B).sum(1) * k[:, 0]
            a[xx] = unit(e) * 0.5 + 0.5
    if dm:
        m = np.concatenate(dm).mean()
        a[x] = np.clip(a[x] - m, 0, 1)
        print('PORES tone mean taken out', round(float(m), 4))
    save_image(t, a.reshape(S, S, 3), 92)
    new[im['bufferView']] = t.read_bytes()
out = b''
for i, v in enumerate(g['bufferViews']):
    q = new.get(i, D[v['byteOffset'] : v['byteOffset'] + v['byteLength']])
    out += b'\0' * (-len(out) % 4)
    v['byteOffset'] = len(out)
    v['byteLength'] = len(q)
    out += q
out += b'\0' * (-len(out) % 4)
g['buffers'] = [dict(byteLength=len(out))]
g['asset'].setdefault('extras', {})['pores'] = 1
j = json.dumps(g, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
p.write_bytes(
    struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(out))
    + struct.pack('<II', len(j), 0x4E4F534A)
    + j
    + struct.pack('<II', len(out), 0x004E4942)
    + out
)
print('PORES', name, 'bytes', len(b), '->', p.stat().st_size)
