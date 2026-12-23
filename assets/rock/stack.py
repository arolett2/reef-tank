"""Evidence: the five rocks on the sand bed, whole and leaning in -> stack.png, stack-close.png.  ... -P assets/rock/stack.py"""

import sys, pathlib, json

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

HERE = pathlib.Path(__file__).parent
wipe()
sc = cycles(64, 1100)
world(0.42)
sc.view_settings.exposure = 0.3


def load(p):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.import_scene.gltf(filepath=str(ROOT / 'public/assets' / p))
    return [o for o in bpy.context.selected_objects if o.type == 'MESH']


load('sand/sand.glb')
J = json.load(open(ROOT / 'public/assets/sand/sand.json'))
H = np.array(J['height']['values']).reshape(J['height']['nz'], J['height']['nx'])
ground = lambda x, y: H[
    int(round(np.clip(y / 0.5, 0, 1) * (H.shape[0] - 1))), int(round((x + 0.6) / 1.2 * (H.shape[1] - 1)))
]
for i, x, y, z, a in (
    (1, -0.02, 0.27, 0, 0),
    (2, 0.35, 0.25, 0, -0.35),
    (3, -0.34, 0.27, 0, 0.3),
    (4, -0.17, 0.11, 0, 0.5),
    (5, 0.17, 0.09, 0, -0.6),
):
    o = load(f'rock/rock-{i}.glb')[0]
    me = o.data
    nt = me.materials[0].node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    nd = p.inputs['Base Color'].links[0].from_node
    while nd.type != 'TEX_IMAGE':
        nd = next(
            l.from_node
            for q in nd.inputs
            for l in q.links
            if l.from_node.type not in ('VERTEX_COLOR', 'ATTRIBUTE')
        )
    nt.links.new(nd.outputs[0], p.inputs['Base Color'])
    o.rotation_mode = 'XYZ'
    o.location = (x, y, ground(x, y) - 0.010 + z)
    o.rotation_euler = (0, 0, a)
gr = sorted(load('sand/sand-grains.glb'), key=lambda o: o.name)
for r in J['lipGrains']['rows']:
    g = bpy.data.objects.new('lip', gr[r[7]].data)
    g.location = (r[0], -r[2], r[1])
    g.scale = (r[6],) * 3
    g.rotation_euler = (r[4], r[5], r[3])
    sc.collection.objects.link(g)
for g in gr:
    g.location = (9, 9, 9)
sc.render.resolution_y = 700
shot(
    HERE / 'stack.png', (0, 0.2, 0.15), (0.12, -1, 0.28), 1.55, lens=42, light=(-0.35, -0.55, 1.4), energy=3.6
)
sc.render.resolution_y = 900
shot(
    HERE / 'stack-close.png',
    (-0.12, 0.1, 0.075),
    (0.25, -1, 0.22),
    0.34,
    lens=38,
    light=(-0.35, -0.55, 1.4),
    energy=3.6,
)
