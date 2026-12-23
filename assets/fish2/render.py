"""Turntable of the shipped GLB. blender -b ... -P assets/fish2/render.py -- tang|chromis|tang-mid|chromis-mid <outdir> [view,view] [samples]
Views are written as single tiles; --sheet assembles turntable.png from all of them."""

import sys, os, json
import bpy, numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
a = sys.argv[sys.argv.index('--') + 1 :]
name, dst = a[0], a[1]
want = a[2].split(',') if len(a) > 2 and a[2] != 'all' else None
spp = int(a[3]) if len(a) > 3 else 96
os.makedirs(dst, exist_ok=True)
kind = name.split('-')[0]
TANG = kind == 'tang'
CLEAR = 0.30 if TANG else 0.80
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=f'{ROOT}/public/assets/fish/{name}.glb')
fish = [o for o in sc.objects if o.type == 'MESH'][0]
info = json.load(open(f'{ROOT}/public/assets/fish/{kind}.json'))
L = info['length']
S = (5.9 if TANG else 7.2) / L
fish.scale = (S,) * 3
L *= S  # every fish the same size in the frame; also safer ray offsets for .05 mm fins
fish.rotation_mode = 'XYZ'
sc.render.engine = 'CYCLES'
sc.cycles.samples = spp
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 10
sc.cycles.transparent_max_bounces = 16
sc.cycles.device = 'CPU'
sc.render.threads_mode = 'FIXED'
sc.render.threads = 6
sc.view_settings.view_transform = 'Khronos PBR Neutral'

src = fish.data.materials[0].node_tree
imgs = {n.image.name.split('.')[0]: n.image for n in src.nodes if n.type == 'TEX_IMAGE'}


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
    K.new(vc.outputs['Alpha'], mu.inputs[0])
    mu.inputs[1].default_value = 0 if clay else 0.8
    K.new(mu.outputs[0], mx.inputs[0])
    K.new(bs.outputs[0], mx.inputs[1])
    K.new(tr.outputs[0], mx.inputs[2])
    # clear membranes and the platelet sheen, with the runtime's numbers (src/fish/drawing/skin.ts)
    tp, m2 = N.new('ShaderNodeBsdfTransparent'), N.new('ShaderNodeMixShader')
    mc = N.new('ShaderNodeMath')
    mc.operation = 'MULTIPLY'
    mf = N.new('ShaderNodeMath')
    mf.operation = 'MULTIPLY'
    K.new(vc.outputs['Alpha'], mc.inputs[0])
    mc.inputs[1].default_value = 0 if clay else CLEAR
    K.new(mc.outputs[0], mf.inputs[0])
    K.new(sep.outputs[0], mf.inputs[1])
    last = mx
    if not clay:
        lw = N.new('ShaderNodeLayerWeight')
        K.new(nm.outputs[0], lw.inputs['Normal'])
        lw.inputs[0].default_value = 0.5
        rp = N.new('ShaderNodeValToRGB')
        K.new(lw.outputs['Facing'], rp.inputs[0])
        lin = lambda h, k: tuple(k * (int(h[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)
        k = 0.05 if TANG else 0.16
        e = rp.color_ramp.elements
        e[0].color = lin('fff3b0' if TANG else '6FE0C0', k)
        e[0].position = 0.1
        e[1].color = lin('fff3b0' if TANG else '9FB4BE', k)
        e[1].position = 0.95
        q = e.new(0.5)
        q.color = lin('fff3b0' if TANG else '58B8F0', k)
        gl = N.new('ShaderNodeBsdfGlossy')
        gl.inputs['Roughness'].default_value = 0.55 if TANG else 0.42
        K.new(nm.outputs[0], gl.inputs['Normal'])
        K.new(rp.outputs[0], gl.inputs['Color'])
        ne = N.new('ShaderNodeMath')
        ne.operation = 'LESS_THAN'
        K.new(sep.outputs[2], ne.inputs[0])
        ne.inputs[1].default_value = 0.97
        mu2 = N.new('ShaderNodeMixRGB')
        mu2.inputs[1].default_value = (0, 0, 0, 1)
        K.new(ne.outputs[0], mu2.inputs[0])
        K.new(rp.outputs[0], mu2.inputs[2])
        K.new(mu2.outputs[0], gl.inputs['Color'])
        ad = N.new('ShaderNodeAddShader')
        K.new(mx.outputs[0], ad.inputs[0])
        K.new(gl.outputs[0], ad.inputs[1])
        last = ad
    K.new(mf.outputs[0], m2.inputs[0])
    K.new(last.outputs[0], m2.inputs[1])
    K.new(tp.outputs[0], m2.inputs[2])
    K.new(m2.outputs[0], out.inputs[0])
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
ex, ez, ey = [S * v for v in (info['eyeR'][0], info['eyeR'][1], info['eyeR'][2])]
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
shoot('reef_face', 'tex', (L * 0.21, 0, 0.15), (D * 0.86, -D * 0.34, D * 0.12), 105, (1520, 1040), 'reef')
if not want:

    def rd(t):
        i = bpy.data.images.load(f'{dst}/{t}.png')
        w, h = i.size
        A = np.empty(w * h * 4, np.float32)
        i.pixels.foreach_get(A)
        return A.reshape(h, w, 4)[::-1]

    o = ['side', 'quarter', 'front', 'back', 'top', 'head']
    S = np.concatenate([np.concatenate([rd(f'{m}_{t}') for t in o], 1) for m in ('clay', 'tex')], 0)
    S = np.concatenate([S, np.concatenate([rd('reef_quarter'), rd('reef_head'), rd('reef_face')], 1)], 0)
    S = S[: S.shape[0] // 2 * 2, : S.shape[1] // 2 * 2]
    S = (S[::2, ::2] + S[1::2, ::2] + S[::2, 1::2] + S[1::2, 1::2]) / 4
    i = bpy.data.images.new('s', S.shape[1], S.shape[0])
    i.pixels.foreach_set(S[::-1].ravel())
    i.file_format = 'PNG'
    i.save(filepath=f'{HERE}/turntable-{name}.png')
