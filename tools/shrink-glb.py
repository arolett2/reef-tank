"""Scales down the images inside a GLB: python3 -I tools/shrink-glb.py <max px> file.glb ...   Images already small enough are left alone."""

import sys, struct, json, subprocess, os, tempfile

FF = os.path.expanduser('ffmpeg')
top = int(sys.argv[1])


def size(b):
    if b[:4] == b'\x89PNG':
        return max(struct.unpack('>II', b[16:24]))
    i = 2
    while True:
        m = b[i + 1]
        n = struct.unpack('>H', b[i + 2 : i + 4])[0]
        if m in (0xC0, 0xC1, 0xC2):
            return max(struct.unpack('>HH', b[i + 5 : i + 9]))
        i += 2 + n


for f in sys.argv[2:]:
    b = open(f, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20 : 20 + n])
    B = b[28 + n :]
    mine = {im['bufferView']: im for im in j.get('images', []) if 'bufferView' in im}
    out = bytearray()
    hit = 0
    for k, v in enumerate(j['bufferViews']):
        o = v.get('byteOffset', 0)
        d = B[o : o + v['byteLength']]
        if k in mine and size(d) > top:
            ext = 'png' if d[:4] == b'\x89PNG' else 'jpg'
            with tempfile.TemporaryDirectory() as t:
                open(f'{t}/a.{ext}', 'wb').write(d)
                subprocess.run(
                    [
                        FF,
                        '-loglevel',
                        'error',
                        '-i',
                        f'{t}/a.{ext}',
                        '-vf',
                        f'scale={top}:{top}:flags=area',
                        '-pix_fmt',
                        'yuvj444p' if ext == 'jpg' else 'rgb24',
                        '-q:v',
                        '2',
                        f'{t}/b.{ext}',
                    ],
                    check=True,
                )
                d = open(f'{t}/b.{ext}', 'rb').read()
                hit += 1
        out += b'\0' * (-len(out) % 4)
        v['byteOffset'] = len(out)
        v['byteLength'] = len(d)
        out += d
    out += b'\0' * (-len(out) % 4)
    j['buffers'][0]['byteLength'] = len(out)
    s = json.dumps(j, separators=(',', ':')).encode()
    s += b' ' * (-len(s) % 4)
    open(f, 'wb').write(
        struct.pack('<4sIIII', b'glTF', 2, 28 + len(s) + len(out), len(s), 0x4E4F534A)
        + s
        + struct.pack('<II', len(out), 0x4E4942)
        + bytes(out)
    )
    print(f, 'images scaled', hit, len(b), '->', os.path.getsize(f))
