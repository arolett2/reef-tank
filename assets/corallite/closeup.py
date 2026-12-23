"""Close-up of a planted colony, living colours left, clay right: the skin with the cups and polyps of its
cups.bin (colony.py) set on it by the vertex rule of corallite.json, as the app does.

  Blender -b --factory-startup --python-exit-code 1 -P assets/corallite/closeup.py -- [hyacinthus]
      [--out closeup.png] [--low] [--px 1000] [--samples 160]
      [--view x,y,z,dx,dy,dz] (glTF axes, m) [--width 45] (mm across the picture)"""

import sys, json, pathlib

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'common'))
from meshkit import *
from studio import *
from ground import read_glb
from mathutils import Vector

PIECES = ROOT / 'public/assets/corallite'
RULE = json.loads((PIECES / 'corallite.json').read_text())
KINDS = ['radial-a', 'radial-b', 'radial-c', 'radial-d', 'axial-a', 'axial-b']
SKIN = RULE['skinY'] * 1e3
BODY, TIP = (0.38, 0.43, 0.17), (0.33, 0.20, 0.58)
PIT, PALE = (0.20, 0.25, 0.08), (0.80, 0.80, 0.78)

args = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []


def option(key, default):
    return type(default)(args[args.index(key) + 1]) if key in args else default


def to_blender(v):
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def piece(name):
    """points (mm), normals, texture coordinates (v up), colours 0-1, triangles"""
    _, _, a, F = read_glb(PIECES / f'{name}.glb')
    uv = a['TEXCOORD_0'] * [1, -1] + [0, 1]
    return a['POSITION'] * 1e3, a['NORMAL'].astype('f8'), uv, a['COLOR_0'] / 65535, F


def bend(P, N, axial, foot):
    """fits the foot of a cup to the skin under it, whose height over the foot plane is the quadric `foot`
    (a..f)"""
    a, b, c, d, e, f = foot
    x, y, z = P.T
    k = 1 / (2 * RULE['conform']['axialRadius' if axial else 'radialRadius'])
    modelled = -k * (x * x + z * z * axial)
    above = y - SKIN - modelled
    near = 1 - smoothstep(0, 0.5, above)
    lift = a * x + b * z + c * x * x + d * x * z + e * z * z + f - modelled
    slope_x = a + 2 * c * x + d * z
    slope_z = b + d * x + 2 * e * z
    N = N - np.stack([slope_x + 2 * k * x, 0 * x, slope_z + 2 * k * z * axial], 1) * (N[:, 1] * near)[:, None]
    skin = unit(np.stack([-slope_x, 0 * x + 1, -slope_z], 1))
    return np.stack([x, y + near * lift - SKIN, z], 1), unit(
        lerp(unit(N), skin, 1 - smoothstep(0, 0.2, above)[:, None])
    )


class Batch:
    """many placed pieces as one mesh, with two values per piece for its material: the tip colour, and a
    random number"""

    def __init__(s):
        s.rows, s.count = [], 0

    def add(s, P, N, uv, C, F, tip, seed):
        s.rows.append((P, N, uv, C, F + s.count, np.full(len(P), tip), np.full(len(P), seed)))
        s.count += len(P)

    def mesh(s, name):
        P, N, uv, C, F, tip, seed = (np.concatenate(c) for c in zip(*s.rows))
        o = new_object(name, to_blender(P), F, uv[F], to_blender(N))
        for key, values in (('tip', tip), ('seed', seed)):
            o.data.attributes.new(key, 'FLOAT', 'POINT').data.foreach_set('value', values.astype('f4'))
        colours = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        colours.data.foreach_set('color', C.astype('f4').ravel())
        o.data.materials.append(None)
        print(name, len(s.rows), 'pieces', len(F), 'triangles')
        return o


def plant(folder, at, reach, level):
    """the cups and the polyps within `reach` mm of `at`"""
    layout = json.loads((folder / 'cups.json').read_text())['layout']
    raw = (folder / 'cups.bin').read_bytes()

    def rows(part):
        shape = layout[part]['shape']
        r = np.frombuffer(raw, '<f4', shape[0] * shape[1], layout[part]['offset']).reshape(shape).astype('f8')
        return r[np.linalg.norm(r[:, :3] * 1e3 - at, axis=1) < reach]

    library = {k: piece(k + level) for k in KINDS}
    cups, polyps = Batch(), Batch()
    for r in rows('cups'):
        kind = KINDS[int(r[7])]
        P, N, uv, C, F = library[kind]
        P, N = bend(P, N, kind.startswith('axial'), r[12:18])
        y, z = r[4:7], r[8:11]
        M = np.stack([np.cross(y, z) * (r[19] % 1 * 2), y, z], 1)
        cups.add(r[:3] * 1e3 + (P * r[3]) @ M.T, unit(N @ M.T), uv, C, F, r[18] // 1 / 255, r[18] % 1)
    P, N, uv, C, F = piece('polyp-a' + level)
    x, z = frame(np.array([r[4:7] for r in rows('polyps')]))
    for r, x, z in zip(rows('polyps'), x, z):
        M = np.stack([x, r[4:7], z], 1)
        size = r[3] * 1e3 / 0.24
        polyps.add(r[:3] * 1e3 + (P * size) @ M.T, N @ M.T, uv, C, F, 0, r[7])
    return cups.mesh('cups'), polyps.mesh('polyps')


def living(name, tip, normal_map):
    """body colour to tip colour by `tip`, darker in the pits; the crowns of polyps are pale"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, link = m.node_tree.nodes, m.node_tree.links.new
    shader = nodes['Principled BSDF']

    def mix(amount, a, b):
        n = nodes.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        link(amount, n.inputs[0])
        for value, socket in ((a, n.inputs[6]), (b, n.inputs[7])):
            if isinstance(value, tuple):
                socket.default_value = (*value, 1)
            else:
                link(value, socket)
        return n.outputs[2]

    colour = nodes.new('ShaderNodeVertexColor')
    split = nodes.new('ShaderNodeSeparateColor')
    link(colour.outputs[0], split.inputs[0])
    if tip == 'attribute':
        value = nodes.new('ShaderNodeAttribute')
        value.attribute_name = 'tip'
        value = value.outputs['Fac']
    else:
        value = split.outputs[1]
    base = mix(value, BODY, TIP)
    if name == 'polyps':
        base = mix(split.outputs[1], base, PALE)
        shader.inputs['Transmission Weight'].default_value = 0.45
    else:
        weak = nodes.new('ShaderNodeMath')
        weak.operation = 'MULTIPLY'
        weak.inputs[1].default_value = 0.3
        link(split.outputs[2], weak.inputs[0])
        base = mix(weak.outputs[0], base, PIT)
    link(base, shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = 0.38
    shader.inputs['Coat Weight'].default_value = 0.22
    shader.inputs['Subsurface Weight'].default_value = 0.8
    shader.inputs['Subsurface Radius'].default_value = (1.0, 0.8, 0.7)
    shader.inputs['Subsurface Scale'].default_value = 0.35
    if normal_map:
        bumps(m, normal_map)
    return m


def bumps(material, image):
    nodes, link = material.node_tree.nodes, material.node_tree.links.new
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    normal = nodes.new('ShaderNodeNormalMap')
    link(texture.outputs[0], normal.inputs['Color'])
    link(normal.outputs[0], nodes['Principled BSDF'].inputs['Normal'])


def clay(normal_map):
    m = bpy.data.materials.new('clay')
    m.use_nodes = True
    shader = m.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = (0.55, 0.55, 0.55, 1)
    shader.inputs['Roughness'].default_value = 0.7
    if normal_map:
        bumps(m, normal_map)
    return m


def area_light(scene, at, direction, size):
    light = bpy.data.lights.new('light', 'AREA')
    light.size = size
    o = bpy.data.objects.new('light', light)
    o.location = Vector(at) + Vector(direction).normalized() * 400
    o.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(o)
    return light


def camera(scene, at, direction, width):
    data = bpy.data.cameras.new('camera')
    data.lens = 90
    data.clip_start, data.clip_end = 1, 2000
    o = bpy.data.objects.new('camera', data)
    distance = width * data.lens / data.sensor_width
    o.location = Vector(at) + Vector(direction) * distance
    o.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler()
    data.dof.use_dof = True
    data.dof.focus_distance = distance - 2
    data.dof.aperture_fstop = 0.04  # lengths are mm here, so this is f/40 on a real lens
    scene.collection.objects.link(o)
    scene.camera = o


def normal_map_of(material):
    images = [n for n in material.node_tree.nodes if n.type == 'TEX_IMAGE']
    return next(n.image for n in images if any(l.to_node.type == 'NORMAL_MAP' for l in n.outputs[0].links))


name = args[0] if args and args[0][0] != '-' else 'hyacinthus'
folder = ROOT / 'public/assets' / name
view = np.array([float(x) for x in option('--view', '0.028,0.088,-0.004,0.25,0.75,0.9').split(',')])
width = option('--width', 45.0)
clear()
bpy.ops.import_scene.gltf(filepath=str(folder / f'{name}.glb'))
skin = next(o for o in bpy.data.objects if o.type == 'MESH')
skin.scale = (1e3,) * 3
cups, polyps = plant(folder, view[:3] * 1e3, width * 0.9, '-low' if '--low' in args else '')
cup_map = bpy.data.images.load(str(PIECES / 'corallite-normal.png'))
cup_map.colorspace_settings.name = 'Non-Color'
skin_map = normal_map_of(skin.data.materials[0])
living_set = [(skin, living('skin', 'colour', skin_map)), (cups, living('cups', 'attribute', cup_map))]
living_set.append((polyps, living('polyps', 'attribute', None)))
clay_set = [(skin, clay(skin_map)), (cups, clay(cup_map)), (polyps, clay(None))]

scene = bpy.context.scene
px = option('--px', 1000)
use_cycles(scene, option('--samples', 160), px, px * 2 // 3)
at = to_blender(view[:3]) * 1e3
camera(scene, at, unit(to_blender(view[3:])), width)
key = area_light(scene, at, (-0.35, 0.1, 1), 45)
fill = area_light(scene, at, (0.9, -0.6, 0.5), 200)


def shoot(materials, sky, key_light, fill_light, transform):
    for o, material in materials:
        o.data.materials[0] = material
    set_sky(scene, sky, 0.6)
    key.color, key.energy = key_light
    fill.color, fill.energy = fill_light
    scene.view_settings.view_transform = transform
    return still(scene)


blue = shoot(living_set, (0.02, 0.05, 0.12), ((0.72, 0.84, 1), 6e6), ((0.35, 0.5, 1), 1.1e6), 'AgX')
grey = shoot(clay_set, (0.35, 0.35, 0.35), ((1, 1, 1), 1.7e6), ((1, 1, 1), 5e5), 'Standard')
save_png(np.concatenate([blue, grey], 1), option('--out', str(HERE / 'closeup.png')))
