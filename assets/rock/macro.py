"""Close-up evidence from the exported GLB: camera a fixed distance from surface points, as a viewer
leaning in.

  Blender -b --factory-startup --python-exit-code 1 -P assets/rock/macro.py -- <1..5> <out.png>
      [distance in mm, 130] [--clay] [--n 6] [--pick x,y,z;x,y,z] (GLB metres)"""

import sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

a = sys.argv[sys.argv.index('--') + 1 :]
ID, out = a[0], a[1]
dist = float(a[2]) if len(a) > 2 and a[2][0].isdigit() else 130.0
n = int(a[a.index('--n') + 1]) if '--n' in a else 6
wipe()
sc = cycles(40, 760)
world(0.45)
sc.view_settings.exposure = 0.35
bpy.ops.import_scene.gltf(filepath=str(ROOT / f'public/assets/rock/rock-{ID}.glb'))
o = next(o for o in bpy.data.objects if o.type == 'MESH')
me = o.data
# COLOR_0 is data: keep it out of the base colour
nt = me.materials[0].node_tree
p = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
nd = p.inputs['Base Color'].links[0].from_node
while nd.type != 'TEX_IMAGE':
    nd = next(
        l.from_node
        for i in nd.inputs
        for l in i.links
        if l.from_node.type not in ('VERTEX_COLOR', 'ATTRIBUTE')
    )
nt.links.new(nd.outputs[0], p.inputs['Base Color'])
if '--clay' in a:
    [nt.links.remove(l) for l in list(p.inputs['Base Color'].links) + list(p.inputs['Normal'].links)]
    p.inputs['Base Color'].default_value = (0.5, 0.5, 0.49, 1)
P, F = from_mesh(o)
N = normals(P, F)
rng = np.random.default_rng(int(ID) * 7)
if '--pick' in a:
    C = [np.array([float(v) for v in q.split(',')]) for q in a[a.index('--pick') + 1].split(';')]
    C = [np.array([c[0], -c[2], c[1]]) for c in C]
    dirs = [np.array([0.15, -1, 0.3])] * len(C)
else:  # spots spread over the front, each seen from the front, nudged to face the camera
    ok = np.flatnonzero((N[:, 1] < -0.35) & (P[:, 2] > 0.15 * P[:, 2].max()))
    ok = ok[P[ok, 1] < np.percentile(P[ok, 1], 60)]
    pk = [ok[0]]
    while len(pk) < n:
        d = np.min([np.linalg.norm((P[ok] - P[j]) * [1, 0.3, 1], axis=1) for j in pk], 0)
        pk.append(ok[d.argmax()])
    C = [P[j] for j in pk]
    dirs = [np.array([0.1, -1, 0.25]) + 0.5 * N[j] for j in pk]
T = []
for i, (c, d) in enumerate(zip(C, dirs)):
    t = str(CACHE / f'mac_{ID}_{i}.png')
    shot(t, c, d, dist / 1000, lens=38, light=(-0.45, -0.8, 1.2))
    T.append(t)
    print('[mac', i, 'glb', round(c[0], 3), round(c[2], 3), round(-c[1], 3))
montage(T, 3, out)
