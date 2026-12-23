"""Turntable of the shipped GLB. blender -b ... -P assets/fish/render.py -- clownfish <outdir> [view,view] [samples]
Views are written as single tiles; --sheet assembles turntable.png from all of them."""

import sys, os, math, json
import bpy, numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
a = sys.argv[sys.argv.index('--') + 1 :]
name, dst = a[0], a[1]
want = a[2].split(',') if len(a) > 2 and a[2] != 'all' else None
spp = int(a[3]) if len(a) > 3 else 48
os.makedirs(dst, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=f'{ROOT}/public/assets/fish/{name}.glb')
fish = [o for o in sc.objects if o.type == 'MESH'][0]
info = json.load(open(f'{ROOT}/public/assets/fish/{name}.json'))
L = info['length']
fish.scale = (100,) * 3
L *= 100  # centimetres as units: safer ray offsets for .05 mm fins
fish.rotation_mode = 'XYZ'
sc.render.engine = 'CYCLES'
sc.cycles.samples = spp
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 10
sc.cycles.transparent_max_bounces = 16
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'METAL'
p.get_devices()
for d in p.devices:
    d.use = True
sc.cycles.device = 'GPU'
sc.view_settings.view_transform = 'Khronos PBR Neutral'

src = fish.data.materials[0].node_tree
imgs = {n.image.name.split('.')[0]: n.image for n in src.nodes if n.type == 'TEX_IMAGE'}
MASK = '--vertex-alpha' not in a  # fins: per-texel mask (arm blue), or COLOR_0 alpha alone


def material(clay):
    m = bpy.data.materials.new('clay' if clay else 'tex')
    m.use_nodes = True
    T = m.node_tree
    N, K = T.nodes, T.links
    N.clear()
    out, bs, tr, mx = (
        N.new('ShaderNodeOutputMaterial'),
        N.new('ShaderNodeBsdfPrincipled'),
        N.new('ShaderNodeBsdfTranslucent'),
        N.new('ShaderNodeMixShader'),
    )

    def tex(k):
        t = N.new('ShaderNodeTexImage')
        t.image = imgs[k]
        t.image.colorspace_settings.name = 'sRGB' if k == 'base' else 'Non-Color'
        return t

    nm = N.new('ShaderNodeNormalMap')
    K.new(tex('normal').outputs[0], nm.inputs['Color'])
    K.new(nm.outputs[0], bs.inputs['Normal'])
    vc = N.new('ShaderNodeVertexColor')
    vc.layer_name = fish.data.color_attributes[0].name
    sep = N.new('ShaderNodeSeparateColor')
    K.new(vc.outputs[0], sep.inputs[0])
    arm = N.new('ShaderNodeSeparateColor')
    K.new(tex('arm').outputs[0], arm.inputs[0])
    K.new(arm.outputs[1], bs.inputs['Roughness'])
    bs.inputs['IOR'].default_value = 1.33
    if clay:
        bs.inputs['Base Color'].default_value = tr.inputs[0].default_value = (0.42, 0.42, 0.42, 1)
        bs.inputs['Roughness'].default_value = 0.6
        [K.remove(l) for l in list(T.links) if l.to_socket == bs.inputs['Roughness']]
    else:
        b = tex('base')
        K.new(b.outputs[0], bs.inputs['Base Color'])
        K.new(b.outputs[0], tr.inputs[0])
        bs.inputs['Subsurface Weight'].default_value = 0.18
        bs.inputs['Subsurface Radius'].default_value = (1, 0.45, 0.25)
        bs.inputs['Subsurface Scale'].default_value = 0.035
    mu = N.new('ShaderNodeMath')
    mu.operation = 'MULTIPLY'
    mu.inputs[1].default_value = 0 if clay else 0.8
    K.new(mu.outputs[0], mx.inputs[0])
    K.new(bs.outputs[0], mx.inputs[1])
    K.new(tr.outputs[0], mx.inputs[2])
    cl, mc = N.new('ShaderNodeBsdfTransparent'), N.new('ShaderNodeMixShader')
    m2 = N.new('ShaderNodeMath')
    m2.operation = 'MULTIPLY'
    m2.inputs[1].default_value = 0 if clay else 0.35  # the runtime's `clear`
    fm = N.new('ShaderNodeMath')
    fm.operation = 'MULTIPLY'
    K.new(sep.outputs[0], fm.inputs[1])
    K.new(arm.outputs[2] if MASK else vc.outputs['Alpha'], fm.inputs[0])
    [K.new(fm.outputs[0], q.inputs[0]) for q in (mu, m2)]
    K.new(m2.outputs[0], mc.inputs[0])
    K.new(mx.outputs[0], mc.inputs[1])
    K.new(cl.outputs[0], mc.inputs[2])
    K.new(mc.outputs[0], out.inputs[0])
    return m


mats = dict(clay=material(True), tex=material(False))

W = bpy.data.worlds.new('w')
sc.world = W
W.use_nodes = True
bg = W.node_tree.nodes['Background']


def light(loc, size, power, col):
    d = bpy.data.lights.new('l', 'AREA')
    d.size = size
    d.energy = power
    d.color = col
    o = bpy.data.objects.new('l', d)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


studio = [
    light((8, -14, 14), 7, 3000, (1, 0.98, 0.95)),
    light((-14, -10, 3), 10, 1000, (0.9, 0.95, 1)),
    light((0, 14, 8), 8, 1400, (1, 1, 1)),
]
reef = [
    light((3, -4, 16), 2.2, 5200, (0.66, 0.82, 1)),
    light((-9, 5, 13), 2.5, 2600, (0.50, 0.70, 1)),
    light((2, -6, -12), 14, 700, (0.75, 0.86, 1)),
]  # last: bounce off pale sand
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam


def shoot(tag, mat, look, frm, lens, res, mode='studio'):
    if want and tag not in want:
        return
    fish.data.materials[0] = mats[mat]
    for o in studio:
        o.hide_render = mode != 'studio'
    for o in reef:
        o.hide_render = mode != 'reef'
    bg.inputs[0].default_value = (0.30, 0.30, 0.30, 1) if mode == 'studio' else (0.010, 0.035, 0.075, 1)
    bg.inputs[1].default_value = 0.9 if mode == 'studio' else 1.6
    look, frm = Vector(look), Vector(frm)
    cam.location = frm
    cam.rotation_euler = (look - frm).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    cam.data.clip_start = 0.05
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = f'{dst}/{tag}.png'
    sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)


# import turns y-up into z-up: nose +x, up +z, fish right = -y
c = Vector((0, 0, 0.1))
R = (760, 560)
ex, ez, ey = [100 * v for v in (info['eyeR'][0], info['eyeR'][1], info['eyeR'][2])]
D = 21
V = dict(
    side=(0, -D, 0),
    quarter=(D * 0.70, -D * 0.68, D * 0.20),
    front=(D, 0, 0.5),
    back=(-D * 0.72, -D * 0.62, D * 0.30),
    top=(0, -0.01, D),
)
for m in ('clay', 'tex'):
    for t, o in V.items():
        shoot(f'{m}_{t}', m, c, c + Vector(o), 98, R)
    shoot(f'{m}_head', m, (ex - 0.15, 0, ez - 0.35), (ex + 4.2, -8.5, ez + 1.2), 88, R)
shoot('reef_quarter', 'tex', (0, 0, 0.1), (D * 0.62, -D * 0.75, D * 0.10), 74, (1520, 1040), 'reef')
shoot('reef_head', 'tex', (ex - 0.35, 0, ez - 0.35), (ex + 3.6, -8.8, ez + 0.9), 92, (1520, 1040), 'reef')
shoot('silhouette', 'clay', (3.0, 0, 0.3), (3.0, -22, 0.3), 190, (1000, 1000))
shoot('tail', 'tex', (-2.4, 0, 0), (-3.6, -9, 1.2), 88, (1520, 1040), 'reef')
shoot('fins_backlit', 'tex', (-1.2, 0, 0.6), (-2.5, -10, -3.2), 62, (1520, 1040), 'reef')
shoot('mouth', 'tex', (3.3, 0, 0.2), (8.5, -4.5, 0.3), 95, (1520, 1040), 'reef')
shoot('distance', 'tex', (0, 0, 0), (12, -58, 5), 98, (760, 560), 'reef')
shoot('under', 'tex', (1.4, 0, -0.6), (6, -9, -8), 78, (1520, 1040), 'reef')
shoot('reef_face', 'tex', (1.6, 0, 0.15), (D * 0.86, -D * 0.34, D * 0.12), 105, (1520, 1040), 'reef')
if not want and MASK:

    def rd(t):
        i = bpy.data.images.load(f'{dst}/{t}.png')
        w, h = i.size
        A = np.empty(w * h * 4, np.float32)
        i.pixels.foreach_get(A)
        return A.reshape(h, w, 4)[::-1]

    o = ['side', 'quarter', 'front', 'back', 'top', 'head']
    S = np.concatenate([np.concatenate([rd(f'{m}_{t}') for t in o], 1) for m in ('clay', 'tex')], 0)
    S = np.concatenate(
        [
            S,
            np.concatenate([rd('reef_quarter'), rd('reef_head'), rd('reef_face')], 1),
            np.concatenate([rd('tail'), rd('fins_backlit'), rd('under')], 1),
        ],
        0,
    )
    i = bpy.data.images.new('s', S.shape[1], S.shape[0])
    i.pixels.foreach_set(S[::-1].ravel())
    i.file_format = 'PNG'
    i.save(filepath=f'{HERE}/turntable.png')
