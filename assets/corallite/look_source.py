"""Clay views of the source macro scan (millimetres). args: out.png width_mm samples then "x,y,z,dx,dy,dz"
views
(Blender z-up axes)"""

import bpy, sys, os
import numpy as np
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1 :]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src-cache')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(root, 'USNM_48086_macro-150k-4096-high.glb'))
o = [x for x in bpy.data.objects if x.type == 'MESH'][0]
for m in o.data.materials:
    b = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    for s in ('Base Color', 'Metallic', 'Roughness'):
        for l in list(b.inputs[s].links):
            m.node_tree.links.remove(l)
    b.inputs['Base Color'].default_value = (0.6, 0.6, 0.6, 1)
    b.inputs['Roughness'].default_value = 0.7
    b.inputs['Metallic'].default_value = 0
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = int(a[2])
s.cycles.use_denoising = True
s.render.threads_mode = 'FIXED'
s.render.threads = 6
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'METAL'
p.get_devices()
[setattr(d, 'use', True) for d in p.devices]
s.cycles.device = 'GPU'
s.view_settings.view_transform = 'Standard'
s.render.resolution_x = s.render.resolution_y = 640
s.world = bpy.data.worlds.new('w')
s.world.use_nodes = True
s.world.node_tree.nodes['Background'].inputs[0].default_value = (0.3, 0.3, 0.32, 1)
c = bpy.data.cameras.new('c')
c.type = 'ORTHO'
c.ortho_scale = float(a[1])
c.clip_end = 1000
co = bpy.data.objects.new('c', c)
s.collection.objects.link(co)
s.camera = co
l = bpy.data.lights.new('l', 'SUN')
l.energy = 3
l.angle = 0.15
lo = bpy.data.objects.new('l', l)
s.collection.objects.link(lo)
ims = []
for v in a[3:]:
    q = [float(x) for x in v.split(',')]
    d = Vector(q[3:]).normalized()
    co.location = Vector(q[:3]) + d * 200
    R = d.to_track_quat('Z', 'Y')
    co.rotation_euler = R.to_euler()
    lo.rotation_euler = (R @ Vector((-0.7, 0.8, 0.7))).to_track_quat('Z', 'Y').to_euler()
    s.render.filepath = bpy.app.tempdir + 't.png'
    bpy.ops.render.render(write_still=True)
    i = bpy.data.images.load(s.render.filepath)
    x = np.empty(640 * 640 * 4, 'f4')
    i.pixels.foreach_get(x)
    ims.append(x.reshape(640, 640, 4))
    bpy.data.images.remove(i)
S = np.concatenate(ims, 1)
i = bpy.data.images.new('s', S.shape[1], 640)
i.pixels.foreach_set(S.ravel())
i.filepath_raw = a[0]
i.file_format = 'PNG'
i.save()
