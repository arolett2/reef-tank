"""Fetch the approved source files (assets/downloads.json) into assets/src-cache, checking size and recording SHA-256."""

import hashlib, json, pathlib, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[1]
DEST = ROOT / 'assets/src-cache'
DEST.mkdir(parents=True, exist_ok=True)
lock_file = ROOT / 'assets/downloads.lock.json'
lock = json.loads(lock_file.read_text()) if lock_file.exists() else {}


def one(r):
    name = r['url'].split('/')[-1]
    path = DEST / name
    if not (path.exists() and path.stat().st_size == r['bytes']):
        part = path.with_suffix(path.suffix + '.part')
        with (
            urllib.request.urlopen(
                urllib.request.Request(r['url'], headers={'User-Agent': 'asset-fetch/1.0'}), timeout=60
            ) as s,
            open(part, 'wb') as f,
        ):
            while b := s.read(1 << 20):
                f.write(b)
        if part.stat().st_size != r['bytes']:
            raise SystemExit(f"{name}: got {part.stat().st_size}, expected {r['bytes']}")
        part.rename(path)
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        while b := f.read(1 << 22):
            h.update(b)
    if lock.get(name, h.hexdigest()) != h.hexdigest():
        raise SystemExit(f'{name}: checksum changed')
    return name, h.hexdigest(), r['bytes']


with ThreadPoolExecutor(6) as ex:
    for n, d, b in ex.map(one, json.loads((ROOT / 'assets/downloads.json').read_text())):
        lock[n] = d
        print(f'{b / 1e6:7.1f} MB  {d[:12]}  {n}', flush=True)
lock_file.write_text(json.dumps(lock, indent=1) + '\n')
print('all verified')
