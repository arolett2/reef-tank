"""Step 4. Evidence: 6 views, clay above and textured below, tentacles swept from the settled chains.

  Blender -b --factory-startup --python-exit-code 1 -P assets/torch/turntable.py
  Blender -b --factory-startup --python-exit-code 1 -P assets/torch/turntable.py --
      <out.png> <view[,view]> <clay|tex|attr|base> [size] [notent|cut]

The first form writes assets/torch/turntable.png, the second one test picture; `cut` keeps only the roots of
the tentacles."""

import sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from torchlib import *
from mathutils import Vector

np.seterr(all='ignore')
args = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
S = [0, 0.05, 0.2, 0.4, 0.65, 0.84, 0.9, 0.945, 0.98, 1]
R = [1.9, 1.75, 1.85, 1.9, 1.68, 1.42, 1.5, 1.72, 1.3, 0]


def profile(x):
    s, r = np.array(S), np.array(R)
    h = np.diff(s)
    d = np.diff(r) / h
    m = np.r_[d[0], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d, d[1:])], d[-1]]
    i = np.clip(np.searchsorted(s, x, 'right') - 1, 0, len(h) - 1)
    t = (x - s[i]) / h[i]
    return np.maximum(
        (2 * t**3 - 3 * t**2 + 1) * r[i]
        + (t**3 - 2 * t**2 + t) * h[i] * m[i]
        + (3 * t**2 - 2 * t**3) * r[i + 1]
        + (t**3 - t**2) * h[i] * m[i + 1],
        0,
    )


def tentacles(sides=14):
    C, T, Ref = D['chains'][:, :, :3], D['tentacles'], D['refs']
    s = np.r_[np.linspace(0, 0.84, 26)[:-1], 0.84 + 0.16 * np.sin(np.linspace(0, 1, 13) * np.pi / 2)]
    f = s * 13
    i = np.minimum(f.astype(int), 12)
    t = (f - i)[None, :, None]
    p = [C[:, np.clip(i + o, 0, 13)] for o in (-1, 0, 1, 2)]
    c1, c2, c3 = (
        (p[2] - p[0]) / 2,
        p[0] - 2.5 * p[1] + 2 * p[2] - 0.5 * p[3],
        (p[3] - p[0]) / 2 + 1.5 * (p[1] - p[2]),
    )
    x = p[1] + t * (c1 + t * (c2 + t * c3))
    tg = unit(c1 + 2 * t * c2 + 3 * t * t * c3)
    n1 = unit(Ref[:, None, :3] - tg * (Ref[:, None, :3] * tg).sum(-1, keepdims=True))
    b = np.cross(tg, n1)
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    r = profile(s)[None] * MM * T[:, :1] / 0.0019
    v = x[:, :, None] + r[..., None, None] * (
        np.cos(a)[:, None] * n1[:, :, None] + np.sin(a)[:, None] * b[:, :, None]
    )
    M = len(s)
    q, j, k = np.meshgrid(np.arange(len(C)), np.arange(M - 1), np.arange(sides), indexing='ij')
    base = (q * M + j) * sides
    return (
        v.reshape(-1, 3),
        np.stack(
            [base + k, base + (k + 1) % sides, base + sides + (k + 1) % sides, base + sides + k], -1
        ).reshape(-1, 4),
        np.repeat(np.tile(s, len(C)), sides),
    )


sc = reset(48, (640, 640))
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'


def load_glb(f):
    bpy.ops.import_scene.gltf(filepath=str(OUT / f))
    return [o for o in bpy.context.selected_objects if o.type == 'MESH'][0]


disc, skel = load_glb('torch-disc.glb'), load_glb('torch-skeleton.glb')
yup = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
tv, tf, ts = tentacles()
tf = tf[ts[tf].max(1) < 0.22] if 'cut' in args else tf
tent = mesh('tentacles', yup(tv), tf, cols=dict(s=np.repeat(ts[:, None], 3, 1)))


def mat(name, col, rough=0.5, sss=0, radius=(1, 0.6, 0.3), coat=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Subsurface Weight'].default_value = sss
    b.inputs['Subsurface Radius'].default_value = radius
    b.inputs['Subsurface Scale'].default_value = 0.003
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.25
    return m


clay = mat('clay', (0.45, 0.44, 0.42), 0.65)
disc_src = disc.data.materials[0]


def link_tint(m, img, tint, lo, hi, attr=None):
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    s = nt.nodes.new('ShaderNodeVectorMath')
    s.operation = 'SCALE'
    s.inputs['Scale'].default_value = 2
    nt.links.new(t.outputs[0], s.inputs[0])
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = attr
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(a.outputs[0], sep.inputs[0])
    x = nt.nodes.new('ShaderNodeMix')
    x.data_type = 'RGBA'
    x.inputs[6].default_value = (*lo, 1)
    x.inputs[7].default_value = (*hi, 1)
    nt.links.new(sep.outputs['Green'], x.inputs['Factor'])
    y = nt.nodes.new('ShaderNodeMix')
    y.data_type = 'RGBA'
    y.inputs[7].default_value = (lo[0] * 0.55, lo[1] * 0.6, lo[2] * 0.5, 1)
    nt.links.new(x.outputs[2], y.inputs[6])
    nt.links.new(sep.outputs['Blue'], y.inputs['Factor'])
    nt.links.new(y.outputs[2], mix.inputs[6])
    nt.links.new(s.outputs[0], mix.inputs[7])
    nt.links.new(mix.outputs[2], b.inputs['Base Color'])


imgs = {n.image.name.split('.')[0]: n.image for n in disc_src.node_tree.nodes if n.type == 'TEX_IMAGE'}


def normal(m, img):
    nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    t.image.colorspace_settings.name = 'Non-Color'
    n = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(t.outputs[0], n.inputs['Color'])
    nt.links.new(n.outputs[0], nt.nodes['Principled BSDF'].inputs['Normal'])


dn, dd = [next(v for k, v in imgs.items() if w in k) for w in ('normal', 'detail')]
dd.colorspace_settings.name = 'Non-Color'
att = disc.data.color_attributes[0].name
flesh = mat('flesh', (0.4, 0.3, 0.2), 0.4, 0.7, coat=0.35)
link_tint(flesh, dd, None, (0.36, 0.27, 0.18), (0.52, 0.46, 0.33), att)
normal(flesh, dn)
clayd = mat('clayd', (0.45, 0.44, 0.42), 0.65)
normal(clayd, dn)
skel_images = {
    ('normal' if 'normal' in n.image.name else 'base'): n.image
    for n in skel.data.materials[0].node_tree.nodes
    if n.type == 'TEX_IMAGE'
}
clays = mat('clays', (0.45, 0.44, 0.42), 0.8)
normal(clays, skel_images['normal'])
skel_m = mat('skel', (0.5, 0.5, 0.5), 0.85)
normal(skel_m, skel_images['normal'])  # COLOR_0 is data, so it must not multiply the texture
bt = skel_m.node_tree.nodes.new('ShaderNodeTexImage')
bt.image = skel_images['base']
skel_m.node_tree.links.new(bt.outputs[0], skel_m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
tm = mat('tent', (0.4, 0.3, 0.2), 0.38, 0.85, (1, 0.75, 0.5), 0.35)
nt = tm.node_tree
a = nt.nodes.new('ShaderNodeVertexColor')
a.layer_name = 's'
r = nt.nodes.new('ShaderNodeValToRGB')
e = r.color_ramp.elements
e[0].color = (0.40, 0.30, 0.21, 1)
e[0].position = 0
e[1].position = 1
e[1].color = (0.55, 0.80, 0.42, 1)
x = e.new(0.6)
x.color = (0.56, 0.47, 0.37, 1)
x = e.new(0.90)
x.color = (0.52, 0.55, 0.36, 1)
nt.links.new(a.outputs[0], r.inputs[0])
nt.links.new(r.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])


def attr_mat(name, ch):
    m = bpy.data.materials.new('attr')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = name
    e = nt.nodes.new('ShaderNodeEmission')
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(e.outputs[0], o.inputs[0])
    if ch == 'a':
        nt.links.new(a.outputs['Alpha'], e.inputs[0])
    else:
        nt.links.new(a.outputs[0], e.inputs[0])
    return m


sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.43, 0.45, 1)


def light(loc, e, size):
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA'))
    l.data.energy = e
    l.data.size = size
    l.location = loc
    l.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(l)


light((-0.35, -0.35, 0.75), 9, 0.18)
light((0.6, -0.2, 0.25), 2.2, 0.4)
light((0.1, 0.7, 0.4), 3, 0.3)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.clip_start = 0.002
Yz = lambda v: Vector((v[0], -v[2], v[1]))
VIEWS = dict(
    front=((0, 0.012, 0), (0, 0.16, 1), 0.56, 70),
    right=((0, 0.012, 0), (1, 0.16, 0), 0.56, 70),
    back=((0, 0.012, 0), (0, 0.16, -1), 0.56, 70),
    left=((0, 0.012, 0), (-1, 0.16, 0), 0.56, 70),
    top=((0, 0.03, 0), (0.02, 1, 0.12), 0.56, 70),
    close=((0.004, 0.062, 0.03), (0.05, 0.30, 1), 0.20, 70),
    stalks=((0, -0.035, 0), (0.3, -0.05, 1), 0.36, 70),
    base=((0.0, -0.075, 0.02), (-0.3, 0.1, 1), 0.17, 70),
    disc=(tuple(HEADS[3, :3]), (0.15, 0.9, 1), 0.105, 70),
    lip=(tuple(HEADS[3, :3] + [0, -0.007, 0]), (0.4, -0.02, 1), 0.11, 70),
    mouth=(tuple(HEADS[5, :3]), (0.1, 1.4, 0.8), 0.05, 70),
    under=((0, -0.01, 0), (0.4, -0.28, 1), 0.40, 70),
    photo=((0, 0.058, 0), (0.1, 0.30, 1), 0.50, 75),
)


def shot(view, mode, size=640, tents=True, out=None):
    c, d, dist, lens = VIEWS[view]
    c, d = Yz(c), Yz(d).normalized()
    cam.location = c + d * dist
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    tent.hide_render = not tents
    sc.render.resolution_x = sc.render.resolution_y = size
    ms = dict(
        clay=(clayd, clays, clay),
        tex=(flesh, skel_m, tm),
        attr=(attr_mat(att, 'c'), attr_mat(skel.data.color_attributes[0].name, 'c'), clay),
        ao=(attr_mat(att, 'a'), attr_mat(skel.data.color_attributes[0].name, 'a'), clay),
    )[mode]
    for o, m in zip((disc, skel, tent), ms):
        o.data.materials.clear()
        o.data.materials.append(m)
    sc.view_settings.view_transform = 'Raw' if mode in ('attr', 'ao') else 'AgX'
    sc.view_settings.look = 'None' if mode in ('attr', 'ao') else 'AgX - Medium High Contrast'
    f = pathlib.Path(bpy.app.tempdir) / 'shot.png'
    sc.render.filepath = str(f)
    bpy.ops.render.render(write_still=True)
    return read_image(f)


if args:
    size = int(args[3]) if len(args) > 3 else 700
    tents = 'notent' not in args
    ims = [
        np.concatenate([shot(v, m, size, tents) for v in args[1].split(',')], 1) for m in args[2].split(',')
    ]
    write_png(pathlib.Path(args[0]), np.concatenate(ims, 0))
else:
    six = [('front', 1), ('right', 1), ('back', 1), ('left', 0), ('top', 1), ('close', 1)]
    write_png(
        ART / 'turntable.png',
        np.concatenate(
            [np.concatenate([shot(v, m, 560, bool(t)) for v, t in six], 1) for m in ('clay', 'tex')], 0
        ),
    )
print('SHOT done')
