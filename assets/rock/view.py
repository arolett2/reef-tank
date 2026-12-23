"""Evidence: loads the exported GLB back and renders it (clay above, textured below).  ... -P assets/rock/view.py -- <1..5> <out.png> [--mid] [--ledges]"""

import sys, pathlib, json

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *

a = sys.argv[sys.argv.index('--') + 1 :]
ID, out = a[0], a[1]
wipe()
sc = cycles(48, 800)
world(0.4)
sc.view_settings.exposure = 0.2
bpy.ops.import_scene.gltf(
    filepath=str(ROOT / f"public/assets/rock/rock-{ID}{'-mid' if '--mid' in a else ''}.glb")
)
o = next(o for o in bpy.data.objects if o.type == 'MESH')
me = o.data
print(
    '[chk',
    [x.name + ':' + x.data_type for x in me.color_attributes],
    len(me.polygons),
    [round(v, 4) for v in o.dimensions],
    [tuple(n.image.size) for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE'],
)
ca = np.empty(len(me.color_attributes[0].data) * 4, np.float32)
me.color_attributes[0].data.foreach_get('color', ca)
print(
    '[chk COLOR_0 mean',
    ca.reshape(-1, 4).mean(0).round(3),
    'min',
    ca.reshape(-1, 4).min(0).round(2),
    'max',
    ca.reshape(-1, 4).max(0).round(2),
)
nt = me.materials[0].node_tree
p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
nd = p.inputs['Base Color'].links[0].from_node
while nd.type != 'TEX_IMAGE':
    nd = next(
        l.from_node
        for i in nd.inputs
        for l in i.links
        if l.from_node.type != 'VERTEX_COLOR' and l.from_node.type != 'ATTRIBUTE'
    )
base = nd.outputs[0]
pts = [o.matrix_world @ mathutils.Vector(c) for c in o.bound_box]
hi = np.max(pts, 0)
lo = np.min(pts, 0)
c = (hi + lo) / 2
r = np.linalg.norm(hi - lo) / 2
if '--ledges' in a:
    m = bpy.data.materials.new('r')
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (1, 0.1, 0, 1)
    for l in json.load(open(pathlib.Path(__file__).parent / f'cache/rock-{ID}.json'))['ledges']:
        q = mathutils.Vector((l[0], -l[2], l[1]))
        nn = mathutils.Vector((l[3], -l[5], l[4]))
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.010,
            depth=0.0012,
            vertices=48,
            location=q + nn * 0.0014,
            rotation=nn.to_track_quat('Z', 'Y').to_euler(),
        )
        bpy.context.object.data.materials.append(m)  # a 20 mm coral base
V = [
    ((0.2, -1, 0.28), 2.75),
    ((-1, -0.25, 0.3), 2.75),
    ((-0.2, 1, 0.3), 2.75),
    ((1, -0.35, 0.3), 2.75),
    ((0.05, -0.45, 1), 2.75),
    ((0.3, -1, 0.4), 1.05),
]
tmp = []
for clay in (1, 0):
    if '--ledges' in a and clay:
        continue
    if clay:
        for l in list(p.inputs['Base Color'].links):
            nt.links.remove(l)
        p.inputs['Base Color'].default_value = (0.5, 0.5, 0.49, 1)
    else:
        nt.links.new(base, p.inputs['Base Color'])
    for i, (d, z) in enumerate(V):
        t = str(pathlib.Path(__file__).parent / f'cache/view_{ID}_{clay}{i}.png')
        shot(t, c + (np.array([0.12, -0.3, 0.1]) * r if i == 5 else 0), d, r * z, light=(-0.45, -0.7, 1.3))
        tmp.append(t)
montage(tmp, 6 if '--ledges' not in a else 3, out)
montage([tmp[-6], tmp[-1]], 2, out.replace('.png', '-big.png')) if 'scratchpad' in out else None
