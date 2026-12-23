"""Evidence for the built soft corals, rendered from the exported GLB.

Blender -b --factory-startup --python-exit-code 1 -P assets/zoanthid/softrender.py --
    <zoanthid|mushroom> <turntable|closeup> [--level mid] [--at x,y,z (mm)] [--dir x,y,z]
    [--w mm] [--px n] [--samples n] [--out file.png]"""

import sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from softlib import *
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1 :]
name, mode = a[:2]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
lev = '-mid' if opt('--level') == 'mid' else ''
clear()
bpy.ops.import_scene.gltf(filepath=str(ROOT / f'public/assets/{name}/{name}{lev}.glb'))
sc = bpy.context.scene
o = next(o for o in sc.objects if o.type == 'MESH')
me = o.data
me.calc_loop_triangles()
print(
    'IMPORTED',
    name + lev,
    len(me.loop_triangles),
    [c.name for c in me.color_attributes],
    [round(x * 1000, 1) for x in o.dimensions],
    flush=True,
)
mat = me.materials[0]
nt = mat.node_tree
bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
tx = {
    ('normal' if any(l.to_node.type == 'NORMAL_MAP' for l in n.outputs[0].links) else 'detail'): n
    for n in nt.nodes
    if n.type == 'TEX_IMAGE'
}
tx['detail'].image.colorspace_settings.name = 'Non-Color'


def node(t, **k):
    n = nt.nodes.new(t)
    [setattr(n, p, v) for p, v in k.items()]
    return n


def link(x, s):
    if hasattr(x, 'links'):
        nt.links.new(x, s)
    else:
        s.default_value = (*x, 1) if isinstance(x, tuple) else x


def mix(f, p, q):
    m = node('ShaderNodeMix', data_type='RGBA')
    [link(x, m.inputs[i]) for i, x in ((0, f), (6, p), (7, q))]
    return m.outputs[2]


def mth(op, p, q=0.0, c=0.0, clamp=False):
    m = node('ShaderNodeMath', operation=op, use_clamp=clamp)
    [link(x, m.inputs[i]) for i, x in enumerate((p, q, c))]
    return m.outputs[0]


def step(lo, hi, x):
    m = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    [link(v, m.inputs[i]) for i, v in enumerate((x, lo, hi, 0.0, 1.0))]
    return m.outputs[0]


def attr(k):
    n = node('ShaderNodeVertexColor', layer_name=me.color_attributes[k].name)
    s = node('ShaderNodeSeparateColor')
    nt.links.new(n.outputs[0], s.inputs[0])
    return (*s.outputs[:3], n.outputs[1])


thick, tip, pit, ao = attr(0)
rnd, rad, sway, top = attr(1)
det = tx['detail'].outputs[0]
bw = mth('SUBTRACT', det, 0.5)
r2 = mth('FRACT', mth('MULTIPLY', rnd, 7.31))
r3 = mth('FRACT', mth('MULTIPLY', rnd, 17.7))
wv = lambda gain: mth('MULTIPLY_ADD', bw, gain, rad)
if name == 'zoanthid':
    R = mth('ADD', wv(0.24), mth('MULTIPLY_ADD', r2, 0.05, -0.025))
    side = mix(step(0.0, 0.7, rad), (0.10, 0.075, 0.085), (0.20, 0.13, 0.14))
    disc = mix(r2, (0.86, 0.20, 0.07), (0.76, 0.13, 0.16))
    c = mix(step(0.05, 0.20, R), (0.90, 0.60, 0.22), disc)
    c = mix(step(0.41, 0.50, R), c, (0.050, 0.012, 0.036))
    c = mix(step(0.555, 0.615, R), c, (0.035, 0.32, 0.060))
    hue = step(-0.16, 0.16, bw)
    fresh = mix(
        r3,
        mix(hue, (0.022, 0.36, 0.070), (0.12, 0.64, 0.09)),
        mix(hue, (0.045, 0.40, 0.045), (0.24, 0.68, 0.08)),
    )
    c = mix(step(0.66, 0.80, wv(0.12)), c, fresh)
    c = mix(mth('MULTIPLY', tip, 0.38), c, (0.34, 0.80, 0.20))
    c = mix(mth('MULTIPLY', pit, 0.75), c, (0.42, 0.13, 0.06))
    col = mix(step(0.2, 0.75, top), side, c)
    gain = 2.0
    ss = 2.8
else:
    base = mix(rnd, (0.012, 0.17, 0.24), (0.02, 0.27, 0.20))
    c = mix(mth('MULTIPLY', step(0.48, 0.78, det), 0.75), base, (0.16, 0.62, 0.58))
    c = mix(mth('MULTIPLY', tip, 0.7), c, (0.10, 0.45, 0.62))
    c = mix(mth('MULTIPLY', pit, 0.6), c, (0.008, 0.05, 0.10))
    c = mix(mth('MULTIPLY', step(0.12, 0.02, rad), 0.6), c, (0.30, 0.75, 0.55))
    col = mix(step(0.2, 0.75, top), (0.045, 0.15, 0.19), c)
    gain = 1.1
    ss = 1.4
g = node('ShaderNodeVectorMath', operation='SCALE')
link(col, g.inputs[0])
link(mth('MULTIPLY_ADD', bw, gain, 1.0), g.inputs[3])
clay = mat.copy()
clay.name = 'clay'
[nt.links.remove(l) for l in list(bs.inputs['Alpha'].links)]
nt.links.new(g.outputs[0], bs.inputs['Base Color'])
I = bs.inputs
I['Subsurface Weight'].default_value = 1.0
I['Subsurface Radius'].default_value = (1, 0.85, 0.5)
link(
    mth(
        'MULTIPLY',
        mth('MULTIPLY', mth('MINIMUM', thick, 0.25), ss * 4e-3),
        mth('MULTIPLY_ADD', top, 0.85, 0.15),
    ),
    I['Subsurface Scale'],
)
link(mth('MULTIPLY_ADD', top, -0.24, 0.6), I['Roughness'])
I['Specular IOR Level'].default_value = 0.12
bs.subsurface_method = 'RANDOM_WALK'
# grain finer than the atlas: the tileable micro normal, one tile = 2 mm, added to the atlas normal
mic = node(
    'ShaderNodeTexImage',
    image=bpy.data.images.load(str(ROOT / f'public/assets/{name}/{name}-micro-normal.jpg')),
)
mic.image.colorspace_settings.name = 'Non-Color'
uvn = node('ShaderNodeUVMap', uv_map=me.uv_layers[0].name)
sc_ = node('ShaderNodeVectorMath', operation='SCALE')
sc_.inputs[3].default_value = 36 if name == 'zoanthid' else 90
nt.links.new(uvn.outputs[0], sc_.inputs[0])
nt.links.new(sc_.outputs[0], mic.inputs[0])
nm2 = node('ShaderNodeNormalMap')
nm2.inputs[0].default_value = 0.5 if name == 'zoanthid' else 0.28
nt.links.new(mic.outputs[0], nm2.inputs[1])
nm1 = next(n for n in nt.nodes if n.type == 'NORMAL_MAP' and n != nm2)
geo = node('ShaderNodeNewGeometry')
ad = node('ShaderNodeVectorMath', operation='ADD')
sb = node('ShaderNodeVectorMath', operation='SUBTRACT')
nz = node('ShaderNodeVectorMath', operation='NORMALIZE')
nt.links.new(nm1.outputs[0], ad.inputs[0])
nt.links.new(nm2.outputs[0], ad.inputs[1])
nt.links.new(ad.outputs[0], sb.inputs[0])
nt.links.new(geo.outputs['Normal'], sb.inputs[1])
nt.links.new(sb.outputs[0], nz.inputs[0])
nt.links.new(nz.outputs[0], I['Normal'])
q = next(n for n in clay.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
for s in ('Base Color', 'Alpha'):
    [clay.node_tree.links.remove(l) for l in list(q.inputs[s].links)]
q.inputs['Base Color'].default_value = (0.5, 0.5, 0.5, 1)
q.inputs['Roughness'].default_value = 0.7
sc.render.engine = 'CYCLES'
sc.cycles.use_denoising = True
sc.render.threads_mode = 'FIXED'
sc.render.threads = 6
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'METAL'
p.get_devices()
[setattr(d, 'use', d.type == 'METAL') for d in p.devices]
sc.cycles.device = 'GPU'
sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
bg = sc.world.node_tree.nodes['Background'].inputs
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.clip_start = 0.001
Y = lambda v: Vector((v[0], -v[2], v[1]))
pts = [o.matrix_world @ Vector(q) for q in o.bound_box]
lo = Vector([min(q[i] for q in pts) for i in range(3)])
hi = Vector([max(q[i] for q in pts) for i in range(3)])
mid = (lo + hi) / 2
Rr = (hi - lo).length / 2
dg = bpy.context.evaluated_depsgraph_get()
vec = lambda s: [float(x) for x in s.split(',')]
tmp = str(pathlib.Path(bpy.app.tempdir) / 'v.png')


def aim(at, d, w, lens):
    v = Y(d).normalized()
    cam.data.lens = lens
    cam.location = at + v * (w * lens / 36)
    cam.rotation_euler = (-v).to_track_quat('-Z', 'Y').to_euler()
    return v


def lamp(kind, d, e, size, colr=(1, 1, 1), at=mid):
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', kind))
    l.data.energy = e
    l.data.color = colr
    v = Y(d).normalized()
    l.location = at + v * 0.3
    l.rotation_euler = v.to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(l)
    setattr(l.data, 'angle' if kind == 'SUN' else 'size', size)
    return l


def shot(path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


D = dict(zoanthid=((8, 14, 26), (0.25, 0.95, 1), 44), mushroom=((8, 20, 30), (0.2, 0.8, 1), 80))[name]
at = Vector(Y([x * MM for x in (vec(opt('--at')) if opt('--at') else D[0])]))
cd = vec(opt('--dir')) if opt('--dir') else D[1]
cw = float(opt('--w', D[2])) * MM
h = sc.ray_cast(dg, at + Y(cd).normalized() * 0.2, -Y(cd).normalized())
at = h[1] if h[0] else at
if '--clay' in a:
    me.materials[0] = clay
if mode == 'closeup':
    # a dark rough stand-in rock, in this picture only
    if name == 'mushroom':
        u = np.linspace(-0.16, 0.16, 321)
        gx, gy = np.meshgrid(u, u)
        h_ = (
            sum(
                a_ * noise(np.stack([gx, gy], -1), w_, 31 + k_)
                for k_, (a_, w_) in enumerate(((0.0015, 0.03), (0.0008, 0.009), (0.0004, 0.003)))
            )
            - 0.0035
        )
        i_, j_ = np.meshgrid(np.arange(320), np.arange(320), indexing='ij')
        q_ = (i_ * 321 + j_).ravel()
        G = new_object(
            'rock',
            np.stack([gx, gy, h_], -1).reshape(-1, 3),
            np.concatenate([np.stack([q_, q_ + 1, q_ + 322], 1), np.stack([q_, q_ + 322, q_ + 321], 1)]),
        )
        gm = bpy.data.materials.new('rock')
        gm.use_nodes = True
        gb = gm.node_tree.nodes['Principled BSDF'].inputs
        gb['Base Color'].default_value = (0.05, 0.035, 0.05, 1)
        gb['Roughness'].default_value = 0.85
        G.data.materials.append(gm)
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.cycles.samples = int(opt('--samples', 256))
    px = int(opt('--px', 1500))
    sc.render.resolution_x = px
    sc.render.resolution_y = px * 2 // 3
    bg[0].default_value = (0.10, 0.28, 0.75, 1)
    bg[1].default_value = 0.22
    lamp('AREA', (-0.35, 1, 0.25), 0.95 * float(opt('--light', 1)), 0.07, (0.72, 0.86, 1), at)
    lamp('AREA', (0.7, 0.8, -0.6), 0.42, 0.10, (0.35, 0.55, 1), at)
    v = aim(at, cd, cw, 100)
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = (cam.location - at).length
    cam.data.dof.aperture_fstop = float(opt('--f', 14))
    out = opt('--out', str(ROOT / f'assets/{name}/closeup{lev}.png'))
    shot(out)
    print('SHOT', out)
else:
    px = int(opt('--px', 560))
    sc.cycles.samples = int(opt('--samples', 48))
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.view_settings.view_transform = 'Standard'
    bg[0].default_value = (0.32, 0.32, 0.32, 1)
    bg[1].default_value = 0.9
    key = lamp('SUN', (-0.4, 1, 0.5), 2.6, 0.15)
    views = [
        ('front', (0, 0.45, 1)),
        ('right', (1, 0.45, 0)),
        ('back', (0, 0.45, -1)),
        ('left', (-1, 0.45, 0)),
        ('top', (0, 1, 0.01)),
        ('close', cd),
    ]
    sheet = np.zeros((2 * px, 6 * px, 4), 'f4')
    for i, (t, d) in enumerate(views):
        v = aim(at if t == 'close' else mid, d, cw if t == 'close' else Rr * 1.75, 80)
        s = v.cross(Vector((0, 0, 1))) if t != 'top' else Vector((-1, 0, 0))
        key.rotation_euler = (
            (v * 0.5 + s.normalized() * 0.6 + Vector((0, 0, 0.8))).to_track_quat('Z', 'Y').to_euler()
        )
        for row, m in ((1, clay), (0, mat)):
            me.materials[0] = m
            shot(tmp)
            J = bpy.data.images.load(tmp)
            sheet[row * px : (row + 1) * px, i * px : (i + 1) * px] = pixels(J)
            bpy.data.images.remove(J)
    out = opt('--out', str(ROOT / f'assets/{name}/turntable{lev}.png'))
    J = bpy.data.images.new('s', 6 * px, 2 * px)
    J.pixels.foreach_set(sheet.ravel())
    J.filepath_raw = out
    J.file_format = 'PNG'
    J.save()
    print('SHEET', out)
