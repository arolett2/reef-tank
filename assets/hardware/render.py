"""Evidence, rendered from the exported GLBs.

  Blender -b --factory-startup --python-exit-code 1 -P assets/hardware/render.py --
      [--only name] [--px 600] [--mode sheet|look] [--out file.png]

sheet: one row per asset = view A clay, view A growth mask, view B clay, view B growth mask.
look: the GLB material, two views."""

import bpy, sys, pathlib, numpy as np
from mathutils import Vector

HERE = pathlib.Path(__file__).resolve().parent
D = HERE.parents[1] / 'public/assets/hardware'
a = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
px = int(opt('--px', 600))
mode = opt('--mode', 'sheet')
only = opt('--only')
# per asset: two (direction in glTF axes, zoom, aim offset)
VIEWS = dict(
    wavemaker=[((0.3, 0.18, 1), 0.9), ((1, 0.25, 0.12), 1.0)],
    nozzle=[((1, 0.25, 0.35), 1.0), ((-0.45, 0.65, 1), 1.0)],
    weir=[((0.12, 0.12, 1), 0.95), ((0.8, 0.45, 0.55), 0.55)],
    probe=[((0.7, 0.25, 1), 1.0), ((1, 0.1, -0.12), 1.0)],
)
CLOSE = dict(weir={1: (-0.055, -0.022, 0.002)})
names = [only] if only else list(VIEWS)
rows = []
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(D / f'{name}.glb'))
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    obs = [o for o in sc.objects if o.type == 'MESH']

    def mat(kind):
        m = bpy.data.materials.new(kind)
        m.use_nodes = True
        nt = m.node_tree
        bs = nt.nodes['Principled BSDF']
        if kind == 'clay':
            bs.inputs['Base Color'].default_value = (0.45, 0.45, 0.45, 1)
            bs.inputs['Roughness'].default_value = 0.55
        else:
            at = nt.nodes.new('ShaderNodeVertexColor')
            at.layer_name = obs[0].data.color_attributes[0].name
            s = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(at.outputs[0], s.inputs[0])
            mx = nt.nodes.new('ShaderNodeMix')
            mx.data_type = 'RGBA'
            nt.links.new(s.outputs[1], mx.inputs[0])
            mx.inputs[6].default_value = (0.035, 0.035, 0.04, 1)
            mx.inputs[7].default_value = (0.55, 0.09, 0.32, 1)
            mu = nt.nodes.new('ShaderNodeVectorMath')
            mu.operation = 'SCALE'
            nt.links.new(mx.outputs[2], mu.inputs[0])
            nt.links.new(s.outputs[0], mu.inputs[3])
            nt.links.new(mu.outputs[0], bs.inputs['Base Color'])
            bs.inputs['Roughness'].default_value = 0.5
        return m

    orig = obs[0].data.materials[0]
    for l in list(orig.node_tree.nodes['Principled BSDF'].inputs['Base Color'].links):
        tex = next(
            n
            for n in orig.node_tree.nodes
            if n.type == 'TEX_IMAGE' and n.image.colorspace_settings.name == 'sRGB'
        )
        orig.node_tree.links.new(tex.outputs[0], l.to_socket)  # COLOR_0 is data, never a tint
    clay, mask = mat('clay'), mat('mask')
    pts = [o.matrix_world @ Vector(c) for o in obs if o.name != 'cable' for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    C = (lo + hi) / 2
    R = (hi - lo).length / 2
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 40
    sc.cycles.use_denoising = True
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 6
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'METAL'
    p.get_devices()
    [setattr(d, 'use', True) for d in p.devices]
    sc.cycles.device = 'GPU'
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.view_settings.view_transform = 'Standard'
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.24, 0.24, 0.24, 1)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 100
    cam.data.clip_start = 0.005
    suns = []
    for e, ang in ((3.2, 0.2), (1.2, 0.6), (2.0, 0.1)):
        k = bpy.data.objects.new('k', bpy.data.lights.new('k', 'SUN'))
        k.data.energy = e
        k.data.angle = ang
        sc.collection.objects.link(k)
        suns.append(k)
    row = []
    for vi, (d, zoom) in enumerate(VIEWS[name]):
        v = Vector((d[0], -d[2], d[1])).normalized()
        side = v.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(v).normalized()
        if up.z < 0:
            up = -up
        right = (-v).cross(up)
        aim = C
        if vi in CLOSE.get(name, {}):
            q = CLOSE[name][vi]
            aim = Vector((q[0], -q[2], q[1]))
        w = R * 2.08 * zoom if not (vi in CLOSE.get(name, {})) else R * 0.85
        cam.location = aim + v * (w * 100 / 36)
        cam.rotation_euler = (-v).to_track_quat('-Z', 'Y').to_euler()
        for k, dirn in zip(
            suns,
            (v * 0.45 - right * 0.6 + up * 0.75, v * 0.7 + right * 0.8, -v * 0.6 + right * 0.3 + up * 0.7),
        ):
            k.rotation_euler = dirn.normalized().to_track_quat('Z', 'Y').to_euler()
        for m in [clay, mask] if mode == 'sheet' else [orig]:
            for o in obs:
                o.data.materials[0] = m
            sc.render.filepath = bpy.app.tempdir + 'v.png'
            bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(sc.render.filepath)
            q = np.empty(px * px * 4, 'f4')
            im.pixels.foreach_get(q)
            row.append(q.reshape(px, px, 4))
            bpy.data.images.remove(im)
    rows.append(np.concatenate(row, 1))
S = np.concatenate(rows[::-1], 0)
I = bpy.data.images.new('s', S.shape[1], S.shape[0])
I.pixels.foreach_set(S.ravel())
I.filepath_raw = opt('--out', str(HERE / 'turntable.png'))
I.file_format = 'PNG'
I.save()
print('SHEET', I.filepath_raw)
