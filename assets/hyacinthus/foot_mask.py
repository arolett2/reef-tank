"""Makes the stem of the table coral cleanly dead below the first branches, in the exported files:
  Blender -b --factory-startup --python-exit-code 1 -P assets/hyacinthus/foot_mask.py
Rewrites COLOR_0 r, g, b of hyacinthus.glb and hyacinthus-mid.glb in place, gives the dead skin a rock-like grain in the two textures (once; marked in asset.extras), and drops the polyp rows that stood on it. Positions and vertex order stay.
Run it after coral_prep.py and before assets/corallite/colony.py, which leaves out cups on dead skin. It only takes tissue away: to move the line up or down again, rebuild first."""

import sys, json, struct, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'common'))
from flesh import *

HIGH, LOW, SPAN, FRONT, SOFT = (
    29.0,
    13.0,
    (-25, 20),
    36.5,
    3.0,
)  # mm: the stem ends at y = HIGH on the left (x < SPAN[0], where a stump sticks out) and at LOW on the right; in front of z = FRONT the first branches begin
for lv in ('', '-mid'):
    p = ROOT / f'public/assets/hyacinthus/hyacinthus{lv}.glb'
    b = bytearray(p.read_bytes())
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20 : 20 + n])
    at = g['meshes'][0]['primitives'][0]['attributes']
    if g['asset'].get('extras', {}).get('foot'):
        print('FOOT already done', p.name)
        continue

    def view(name, dt, k):
        a = g['accessors'][at[name]]
        return np.frombuffer(
            b,
            dt,
            a['count'] * k,
            28 + n + g['bufferViews'][a['bufferView']]['byteOffset'] + a.get('byteOffset', 0),
        ).reshape(-1, k)

    X = view('POSITION', '<f4', 3).astype('f8') / MM
    C = view('COLOR_0', 'u1', 4)
    top = X[:, 1] - lerp(HIGH, LOW, smoothstep(*SPAN, X[:, 0]))
    out = X[:, 2] - FRONT
    k = 5.0
    m = np.maximum(k - np.abs(top - out), 0) / k
    h = np.maximum(top, out) + m * m * k / 4 + 1.2 * waves(X.T, 14, 61, 24)
    live = smoothstep(-SOFT, SOFT, h)
    old = (C[:, 0] > 0).mean()
    r = np.where(h > SOFT, np.maximum(C[:, 0], 16), np.minimum(np.maximum(C[:, 0], 16), 140) * live)
    C[:, 0] = np.round(r)
    C[:, 1:3] = np.round(C[:, 1:3] * live[:, None])
    p.write_bytes(b)
    print(
        'FOOT', p.name, 'living vertices', round(float(old), 3), '->', round(float((C[:, 0] > 0).mean()), 3)
    )

# ---- rock grain on the dead skin, in both textures
import tempfile
from coral_prep import Grain

BANDS = ((5.0, 0.13, 0.28), (1.8, 0.08, 0.12), (0.7, 0.05, 0.035))  # wave mm, tone, height mm
for lv in ('', '-mid'):
    p = ROOT / f'public/assets/hyacinthus/hyacinthus{lv}.glb'
    b = p.read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20 : 20 + n])
    D = b[28 + n :]
    if g['asset'].get('extras', {}).get('foot'):
        print('GRAIN already there', p.name)
        continue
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
    new = {}
    dead = 1 - np.clip(A['COLOR_0'][:, 0] / 255 / 0.12, 0, 1)
    hit = dead[F].max(1) > 0
    for im in g['images']:
        v = g['bufferViews'][im['bufferView']]
        t = pathlib.Path(tempfile.mkdtemp()) / 't.jpg'
        t.write_bytes(D[v['byteOffset'] : v['byteOffset'] + v['byteLength']])
        I = bpy.data.images.load(str(t))
        I.colorspace_settings.name = 'Non-Color'
        a = pixels(I)[..., :3].copy()
        S = len(a)
        x, fi, w = raster(UV[hit], S)
        f = F[hit][fi]
        mix3 = lambda q: np.einsum('ij,ijk->ik', w, q[f].astype('f4'))
        X = mix3(A['POSITION']) / MM
        k = mix3(dead[:, None])[:, 0]
        a = a.reshape(-1, 3)
        gr = [
            (tone, h, *Grain(wave, int(wave * 10) + 400).at(X))
            for wave, tone, h in BANDS
            if wave / (np.ptp(X) / S) > 3
        ]
        if im['name'] == 'detail':
            d = sum(tone * v for tone, h, v, s in gr)
            d = (d - np.average(d, weights=k + 1e-6)) * k
            a[x] = np.clip(a[x] + d[:, None], 0.04, 0.96)
        else:
            N = unit(mix3(A['NORMAL']))
            T = mix3(A['TANGENT'][:, :3])
            B = np.cross(N, T) * A['TANGENT'][f[:, 0], 3:]
            s = sum(h * s for tone, h, v, s in gr) * k[:, None]
            e = a[x] * 2 - 1
            e[:, 0] -= (s * T).sum(1)
            e[:, 1] -= (s * B).sum(1)
            a[x] = unit(e) * 0.5 + 0.5
        save_image(t, a.reshape(S, S, 3), 94)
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
    g['asset']['extras'] = dict(foot=1)
    j = json.dumps(g, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    p.write_bytes(
        struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(out))
        + struct.pack('<II', len(j), 0x4E4F534A)
        + j
        + struct.pack('<II', len(out), 0x004E4942)
        + out
    )
    print('GRAIN', p.name, 'dead faces', round(float(hit.mean()), 3))
    # ---- polyp rows on dead skin go
    if not lv:
        q = ROOT / 'public/assets/hyacinthus'
        J = json.loads((q / 'hyacinthus.json').read_text())
        P = np.frombuffer((q / 'hyacinthus.bin').read_bytes(), '<f4').reshape(-1, 8)
        kd = mathutils.kdtree.KDTree(len(dead))
        [kd.insert(v, i) for i, v in enumerate(A['POSITION'].tolist())]
        kd.balance()
        ok = np.array(
            [np.mean([A['COLOR_0'][i, 0] for _, i, _ in kd.find_n(r[:3].tolist(), 4)]) > 7 for r in P]
        )
        (q / 'hyacinthus.bin').write_bytes(P[ok].tobytes())
        J['layout']['polyps']['shape'] = [int(ok.sum()), 8]
        (q / 'hyacinthus.json').write_text(json.dumps(J))
        print('POLYPS', len(P), '->', int(ok.sum()))
