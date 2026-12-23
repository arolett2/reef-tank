"""Scales down the images inside GLB files, in place.

    python3 -I tools/shrink-glb.py <max pixels> file.glb ...

Images already small enough are left alone. The images must be square: larger ones become max x max.
"""

import json
import os
import pathlib
import struct
import subprocess
import sys
import tempfile

PNG_MAGIC = b'\x89PNG'
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x4E4942


def find_ffmpeg():
    """$FFMPEG, else the first line of .ffmpeg-path in the repo root, else the PATH (as in ffmpeg.mjs)."""
    path_file = pathlib.Path(__file__).resolve().parents[1] / '.ffmpeg-path'
    from_file = path_file.read_text().split('\n')[0].strip() if path_file.exists() else ''
    return os.environ.get('FFMPEG') or from_file or 'ffmpeg'


def longest_side(image):
    """Width or height of a PNG or JPEG, whichever is larger."""
    if image[:4] == PNG_MAGIC:
        return max(struct.unpack('>II', image[16:24]))
    # walk the JPEG's segments to its frame header (SOF0 to SOF2)
    i = 2
    while True:
        marker = image[i + 1]
        length = struct.unpack('>H', image[i + 2 : i + 4])[0]
        if marker in (0xC0, 0xC1, 0xC2):
            return max(struct.unpack('>HH', image[i + 5 : i + 9]))
        i += 2 + length


def scale_image(ffmpeg, image, pixels):
    """The image at pixels x pixels, in its own format."""
    is_png = image[:4] == PNG_MAGIC
    ext = 'png' if is_png else 'jpg'
    pixel_format = 'rgb24' if is_png else 'yuvj444p'
    with tempfile.TemporaryDirectory() as folder:
        source = pathlib.Path(folder, f'a.{ext}')
        target = pathlib.Path(folder, f'b.{ext}')
        source.write_bytes(image)
        command = [ffmpeg, '-loglevel', 'error', '-i', str(source)]
        command += ['-vf', f'scale={pixels}:{pixels}:flags=area', '-pix_fmt', pixel_format]
        command += ['-q:v', '2', str(target)]
        subprocess.run(command, check=True)
        return target.read_bytes()


def shrink(ffmpeg, path, max_pixels):
    data = pathlib.Path(path).read_bytes()
    json_length = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20 : 20 + json_length])
    old_bin = data[28 + json_length :]
    image_views = {image['bufferView'] for image in gltf.get('images', []) if 'bufferView' in image}

    new_bin = bytearray()
    scaled = 0
    for index, view in enumerate(gltf['bufferViews']):
        offset = view.get('byteOffset', 0)
        content = old_bin[offset : offset + view['byteLength']]
        if index in image_views and longest_side(content) > max_pixels:
            content = scale_image(ffmpeg, content, max_pixels)
            scaled += 1
        new_bin += b'\0' * (-len(new_bin) % 4)  # every view starts at a multiple of 4 bytes
        view['byteOffset'] = len(new_bin)
        view['byteLength'] = len(content)
        new_bin += content
    new_bin += b'\0' * (-len(new_bin) % 4)
    gltf['buffers'][0]['byteLength'] = len(new_bin)

    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    total = 28 + len(text) + len(new_bin)
    header = struct.pack('<4sIIII', b'glTF', 2, total, len(text), CHUNK_JSON)
    bin_header = struct.pack('<II', len(new_bin), CHUNK_BIN)
    pathlib.Path(path).write_bytes(header + text + bin_header + bytes(new_bin))
    print(path, 'images scaled', scaled, len(data), '->', os.path.getsize(path))


def main():
    ffmpeg = find_ffmpeg()
    max_pixels = int(sys.argv[1])
    for path in sys.argv[2:]:
        shrink(ffmpeg, path, max_pixels)


if __name__ == '__main__':
    main()
