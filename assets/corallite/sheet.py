"""Piece sheet (turntable.png) from the exported GLBs, clay. Columns: pieces. Rows: close 3/4 with normal map, into the opening, side (tip to the right), low level, COLOR_0 as tip/pit/ao"""

import sys, pathlib

H = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(H.parent / 'common'))
from meshkit import *
from mathutils import Vector

OUT = ROOT / 'public/assets/corallite'
a = sys.argv[sys.argv.index('--') + 1 :]
out = a[0] if a else str(H / 'turntable.png')
px = 300
names = ['radial-a', 'radial-b', 'radial-c', 'radial-d', 'axial-a', 'axial-b', 'polyp-a', 'polyp-b']
clear()
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 40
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
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.3, 0.3, 0.32, 1)
c = bpy.data.cameras.new('c')
c.type = 'ORTHO'
c.clip_start = 0.01
co = bpy.data.objects.new('c', c)
sc.collection.objects.link(co)
sc.camera = co
l = bpy.data.lights.new('l', 'SUN')
l.energy = 3
l.angle = 0.15
lo = bpy.data.objects.new('l', l)
sc.collection.objects.link(lo)
nim = bpy.data.images.load(str(OUT / 'corallite-normal.png'))
nim.colorspace_settings.name = 'Non-Color'


def mat(nm, vc):
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.6, 0.6, 0.6, 1)
    b.inputs['Roughness'].default_value = 0.6
    if nm:
        i = t.nodes.new('ShaderNodeTexImage')
        i.image = nim
        n = t.nodes.new('ShaderNodeNormalMap')
        t.links.new(i.outputs[0], n.inputs[1])
        t.links.new(n.outputs[0], b.inputs['Normal'])
    if vc:
        v = t.nodes.new('ShaderNodeVertexColor')
        v.layer_name = vc
        e = t.nodes.new('ShaderNodeEmission')
        q = t.nodes.new('ShaderNodeSeparateColor')
        k = t.nodes.new('ShaderNodeCombineColor')
        t.links.new(v.outputs[0], q.inputs[0])
        t.links.new(q.outputs[1], k.inputs[0])
        t.links.new(q.outputs[2], k.inputs[1])
        t.links.new(v.outputs[1], k.inputs[2])
        t.links.new(k.outputs[0], e.inputs[0])
        t.links.new(e.outputs[0], t.nodes['Material Output'].inputs[0])
    return m


S = np.zeros((5 * px, len(names) * px, 4), 'f4')
for ci, n in enumerate(names):
    for ri, (tag, d) in enumerate(
        (
            ('', (0.7, 0.9, 0.5)),
            ('', (0, 0.85, 0.55)),
            ('', (1, 0.12, 0)),
            ('-low', (0.7, 0.9, 0.5)),
            ('', (0.7, 0.9, 0.5)),
        )
    ):
        [bpy.data.objects.remove(o) for o in list(sc.objects) if o.type == 'MESH']
        bpy.ops.import_scene.gltf(filepath=str(OUT / f'{n}{tag}.glb'))
        o = [o for o in sc.objects if o.type == 'MESH'][0]
        o.scale = (1000,) * 3
        if n[0] == 'a' and ri == 1:
            d = (0, 1, 0.02)
        o.data.materials[0] = mat(
            n[0] != 'p' and ri != 3, o.data.color_attributes[0].name if ri == 4 else None
        )
        v = Vector((d[0], -d[2], d[1])).normalized()
        h = 0.3 if n[0] == 'p' else 1.2 if n[0] == 'a' else 0.6
        c.ortho_scale = 1.5 if n[0] == 'p' else 3.9 if n[0] == 'a' else 2.4
        co.location = Vector((0, 0, h)) + v * 20
        R = v.to_track_quat('Z', 'Y')
        co.rotation_euler = R.to_euler()
        lo.rotation_euler = (R @ Vector((-0.7, 0.8, 0.6))).to_track_quat('Z', 'Y').to_euler()
        sc.render.filepath = bpy.app.tempdir + 't.png'
        bpy.ops.render.render(write_still=True)
        i = bpy.data.images.load(sc.render.filepath)
        S[(4 - ri) * px : (5 - ri) * px, ci * px : (ci + 1) * px] = pixels(i)
        bpy.data.images.remove(i)
i = bpy.data.images.new('s', S.shape[1], S.shape[0])
i.pixels.foreach_set(S.ravel())
i.filepath_raw = out
i.file_format = 'PNG'
i.save()
