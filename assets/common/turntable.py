"""Evidence sheet, rendered from the exported GLB (so it also proves the file imports):
  Blender -b --factory-startup --python-exit-code 1 -P assets/common/turntable.py -- <name> [--level mid] [--polyps] [--px 560] [--only close] [--out file.png]
Top row clay, bottom row a living-colour preview made only from COLOR_0 and the two textures; where red is 0 (dead skeleton) it shows coralline rock. Columns: front, right, back, left, top, close-up."""

import sys, json, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from meshkit import *
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1 :]
name = a[0]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
px = int(opt('--px', 560))
level = '-mid' if opt('--level') == 'mid' else ''
cfg = json.loads((ROOT / f'assets/{name}/config.json').read_text())
L = cfg['look']
D = ROOT / f'public/assets/{name}'
clear()
bpy.ops.import_scene.gltf(filepath=str(D / f'{name}{level}.glb'))
sc = bpy.context.scene
o = [o for o in sc.objects if o.type == 'MESH']
assert len(o) == 1 and len(o[0].data.materials) == 1
o = o[0]
me = o.data
me.calc_loop_triangles()
print(
    'GLB',
    name + level,
    'triangles',
    len(me.loop_triangles),
    'vertices',
    len(me.vertices),
    'attributes',
    [c.name for c in me.color_attributes],
    [u.name for u in me.uv_layers],
    'size mm',
    [round(x * 1000, 1) for x in o.dimensions],
)
mat = me.materials[0]
nt = mat.node_tree
N = nt.nodes
K = nt.links
bs = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
tex = {
    ('normal' if any(l.to_node.type == 'NORMAL_MAP' for l in n.outputs[0].links) else 'detail'): n
    for n in N
    if n.type == 'TEX_IMAGE'
}
tex['detail'].image.colorspace_settings.name = 'Non-Color'


def node(t, **k):
    n = N.new(t)
    [setattr(n, p, v) for p, v in k.items()]
    return n


def mix(f, a, b):
    m = node('ShaderNodeMix', data_type='RGBA')
    [
        K.new(x, m.inputs[i])
        if hasattr(x, 'links')
        else setattr(m.inputs[i], 'default_value', (*x, 1) if isinstance(x, (list, tuple)) else x)
        for i, x in ((0, f), (6, a), (7, b))
    ]
    return m.outputs[2]


def math_(op, a, b=0.0):
    m = node('ShaderNodeMath', operation=op, use_clamp=op != 'MULTIPLY')
    [
        K.new(x, m.inputs[i]) if hasattr(x, 'links') else setattr(m.inputs[i], 'default_value', x)
        for i, x in enumerate((a, b))
    ]
    return m.outputs[0]


at = node('ShaderNodeVertexColor', layer_name=me.color_attributes[0].name)
sep = node('ShaderNodeSeparateColor')
K.new(at.outputs[0], sep.inputs[0])
r, g, b = sep.outputs[:3]
ao = at.outputs['Alpha']
c = mix(b, L['body'], L['pit'])
c = mix(math_('MULTIPLY', g, L.get('tip_amount', 0.9)), c, L['tip'])
dv = math_('MULTIPLY', tex['detail'].outputs[0], 1.0)
dm = math_('ADD', math_('MULTIPLY', dv, L.get('detail', 0.9)), 1 - L.get('detail', 0.9) * 0.5 - 0.0)
mm = node('ShaderNodeVectorMath', operation='SCALE')
dead = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
K.new(r, dead.inputs[0])
dead.inputs[1].default_value = 0
dead.inputs[2].default_value = 0.055
dead.inputs[3].default_value = 1
dead.inputs[4].default_value = 0
c = mix(dead.outputs[0], c, L.get('rock', [0.3, 0.2, 0.22]))
K.new(c, mm.inputs[0])
mr = node('ShaderNodeMapRange')
K.new(dv, mr.inputs[0])
mr.inputs[1].default_value = 0
mr.inputs[2].default_value = 1
mr.inputs[3].default_value = 1 - L.get('detail', 0.9)
mr.inputs[4].default_value = 1 + L.get('detail', 0.9)
K.new(mr.outputs[0], mm.inputs[3])
live = mm.outputs[0]
clay = me.materials[0].copy()
clay.name = 'clay'
K.new(live, bs.inputs['Base Color'])
[K.remove(l) for l in list(bs.inputs['Alpha'].links)]
live_w = math_('SUBTRACT', 1.0, dead.outputs[0])
K.new(math_('MULTIPLY', live_w, L.get('sss', 0.6)), bs.inputs['Subsurface Weight'])
K.new(math_('ADD', math_('MULTIPLY', dead.outputs[0], 0.45), 0.38), bs.inputs['Roughness'])
bs.inputs['Subsurface Radius'].default_value = (1, 0.7, 0.5)
bs.inputs['Subsurface Scale'].default_value = L.get('sss_mm', 0.8) * 1e-3
for m in (clay,):
    q = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for s in ('Base Color', 'Alpha'):
        [m.node_tree.links.remove(l) for l in list(q.inputs[s].links)]
    q.inputs['Base Color'].default_value = (0.55, 0.55, 0.55, 1)
    q.inputs['Roughness'].default_value = 0.75
    q.inputs['Subsurface Weight'].default_value = 0
sc.render.engine = 'CYCLES'
sc.cycles.samples = int(opt('--samples', 64))
sc.cycles.use_denoising = True
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'METAL'
p.get_devices()
[setattr(d, 'use', True) for d in p.devices]
sc.cycles.device = 'GPU'
sc.render.resolution_x = sc.render.resolution_y = px
sc.view_settings.view_transform = 'Standard'
sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.32, 0.32, 0.32, 1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.8
if '--polyps' in a or '--dots' in a:
    J = json.loads((D / f'{name}.json').read_text())
    n = J['layout']['polyps']['shape'][0]
    P = np.frombuffer((D / f'{name}.bin').read_bytes(), '<f4', n * 8).reshape(n, 8)
    th = np.arange(8) * np.pi / 4
    t, bb = frame(P[:, 4:7].astype('f8'))
    ring = (
        P[:, None, :3]
        + P[:, None, 4:7] * (2e-4 + 0.45 * P[:, None, 3:4] * (P[:, None, 3:4] > 1e-3))
        + P[:, None, 3:4]
        * 0.7
        * (np.cos(th)[None, :, None] * t[:, None] + np.sin(th)[None, :, None] * bb[:, None])
    )
    V = ring.reshape(-1, 3) @ np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]])
    i = np.arange(n)[:, None, None] * 8
    F = (i + np.array([[0, k, k + 1] for k in range(1, 7)])[None]).reshape(-1, 3)
    d = new_object('dots', V, F)
    m = bpy.data.materials.new('dot')
    m.use_nodes = True
    q = m.node_tree.nodes['Principled BSDF']
    q.inputs['Emission Color'].default_value = (1, 0.05, 0.02, 1)
    q.inputs['Emission Strength'].default_value = 1.0
    d.data.materials.append(m)
pts = [o.matrix_world @ Vector(q) for q in o.bound_box]
lo = Vector([min(q[i] for q in pts) for i in range(3)])
hi = Vector([max(q[i] for q in pts) for i in range(3)])
c = (lo + hi) / 2
R = (hi - lo).length / 2
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.clip_start = R / 200
cam.data.clip_end = R * 50
key = bpy.data.objects.new('k', bpy.data.lights.new('k', 'SUN'))
key.data.energy = 3
key.data.angle = 0.12
sc.collection.objects.link(key)


def yup(d):
    return Vector((d[0], -d[2], d[1])).normalized()


views = [
    ('front', (0, 0.3, 1)),
    ('right', (1, 0.3, 0)),
    ('back', (0, 0.3, -1)),
    ('left', (-1, 0.3, 0)),
    ('top', (0, 1, 0.02)),
    ('close', L.get('close_dir', (0.25, 0.5, 1))),
    ('low', (-0.35, -0.12, 1)),
]
only = opt('--only')
views = [v for v in views if (v[0] != 'low' if not only else v[0] in only.split(','))]
out = pathlib.Path(opt('--out', ROOT / f'assets/{name}/turntable{level}.png'))
sheet = np.zeros((2 * px, len(views) * px, 4), 'f4')
tmp = pathlib.Path(bpy.app.tempdir) / 'v.png'
dg = bpy.context.evaluated_depsgraph_get()
for i, (tag, d) in enumerate(views):
    v = yup(d)
    at = c
    w = R * 1.9
    cam.data.lens = 70
    if tag == 'close':
        w = float(opt('--w', L.get('close_mm', 40))) * 1e-3
        aim = yup(L['aim']) if 'aim' in L else None
        s = c + Vector((L.get('aim_x', 0) * R, 0, L.get('aim_y', 0.2) * R))
        h = sc.ray_cast(dg, s + v * R * 4, -v)
        at = (
            (h[1] if h[0] else c)
            if '--at' not in a
            else Vector([float(opt('--at').split(',')[k]) * g * 1e-3 for k, g in ((0, 1), (2, -1), (1, 1))])
        )
        cam.data.dof.use_dof = False
    cam.location = at + v * (w * 70 / 36)
    cam.rotation_euler = (-v).to_track_quat('-Z', 'Y').to_euler()
    s = v.cross(Vector((0, 0, 1))) if tag != 'top' else Vector((-1, 0, 0))
    kd = v * 0.55 - s.normalized() * 0.55 + Vector((0, 0, 0.9))
    key.rotation_euler = kd.to_track_quat('Z', 'Y').to_euler()
    for row, mt in ((1, clay), (0, mat)):
        me.materials[0] = mt
        sc.render.filepath = str(tmp)
        bpy.ops.render.render(write_still=True)
        I = bpy.data.images.load(str(tmp))
        q = pixels(I)
        sheet[row * px : (row + 1) * px, i * px : (i + 1) * px] = q
        bpy.data.images.remove(I)
I = bpy.data.images.new('s', sheet.shape[1], 2 * px)
I.pixels.foreach_set(sheet.ravel())
I.filepath_raw = str(out)
I.file_format = 'PNG'
I.save()
print('SHEET', out)
