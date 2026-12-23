"""The render set-up every evidence picture shares: Cycles on the GPU, one still as an array, a sheet of
stills to a PNG file."""

import bpy, pathlib
from meshkit import pixels


def use_cycles(scene, samples, width, height):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.device = 'GPU'
    scene.render.resolution_x, scene.render.resolution_y = width, height
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for device in prefs.devices:
        device.use = True


def set_sky(scene, colour, strength=1.0):
    scene.world = scene.world or bpy.data.worlds.new('sky')
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes['Background']
    background.inputs['Color'].default_value = (*colour, 1)
    background.inputs['Strength'].default_value = strength


def still(scene):
    """renders the scene; height x width x 4, rows bottom-up"""
    path = pathlib.Path(bpy.app.tempdir) / 'still.png'
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(path))
    array = pixels(image)
    bpy.data.images.remove(image)
    return array


def save_png(array, path):
    image = bpy.data.images.new('sheet', array.shape[1], array.shape[0])
    image.pixels.foreach_set(array.ravel())
    image.filepath_raw = str(path)
    image.file_format = 'PNG'
    image.save()
