"""Contact sheet of the raw scans: size, triangle count and a neutral render of each.
Blender -b --factory-startup --python-exit-code 1 -P assets/common/contact.py -- <outdir> [name ...]"""

import bpy, sys, math, pathlib, mathutils

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets/src-cache'
args = sys.argv[sys.argv.index('--') + 1 :]
out = pathlib.Path(args[0]).resolve()
out.mkdir(parents=True, exist_ok=True)
SCANS = dict(
    hyacinthus='USNM_251-150k-4096-high.glb',
    secale='usnm_268-150k-4096-high.glb',
    macro='USNM_48086_macro-150k-4096-high.glb',
    seriatopora='p0-Part-100k-4096.glb',
    goniastrea='USNM_91201-150k-4096-high.glb',
    mussa='Mussa_cactus-150k-4096-high.glb',
    pavona='Pavona_cactus-150k-4096-high.glb',
    rock='Montipora_marshallensis-150k-4096-high.glb',
)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 24
sc.cycles.use_denoising = True
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'METAL'
p.get_devices()
[setattr(d, 'use', True) for d in p.devices]
sc.cycles.device = 'GPU'
sc.render.resolution_x = sc.render.resolution_y = 640
sc.view_settings.view_transform = 'AgX'
sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.37, 0.4, 1)
for name, f in SCANS.items():
    if args[1:] and name not in args[1:]:
        continue
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    bpy.ops.import_scene.gltf(filepath=str(SRC / f))
    ms = [o for o in sc.objects if o.type == 'MESH']
    pts = [o.matrix_world @ mathutils.Vector(c) for o in ms for c in o.bound_box]
    lo = mathutils.Vector([min(q[i] for q in pts) for i in range(3)])
    hi = mathutils.Vector([max(q[i] for q in pts) for i in range(3)])
    c = (lo + hi) / 2
    r = (hi - lo).length / 2
    tris = sum(
        len(o.data.loop_triangles) or (o.data.calc_loop_triangles() or len(o.data.loop_triangles)) for o in ms
    )
    print(
        'SCAN',
        name,
        'objects',
        len(ms),
        'tris',
        tris,
        'size',
        [round(v, 4) for v in hi - lo],
        'maps',
        sorted(
            {
                n.image.name + str(tuple(n.image.size))
                for o in ms
                for m in o.data.materials
                for n in m.node_tree.nodes
                if n.type == 'TEX_IMAGE' and n.image
            }
        ),
    )
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN'))
    sun.data.energy = 3.5
    sun.data.angle = 0.05
    sun.rotation_euler = (0.6, 0.2, 0.6)
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 60
    cam.data.clip_start = r / 100
    cam.data.clip_end = r * 100
    for tag, d in dict(a=(0.55, -1, 0.45), b=(-1, 0.35, 0.9)).items():
        v = mathutils.Vector(d).normalized()
        cam.location = c + v * r * 3.6
        cam.rotation_euler = (-v).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = str(out / f'{name}-{tag}.png')
        bpy.ops.render.render(write_still=True)
