"""Fetches the source files listed in assets/downloads.json into assets/src-cache.

    python3 tools/fetch.py

Files already there are not fetched again. Sizes are checked against the list, and SHA-256 checksums against
assets/downloads.lock.json, which also records those of new files.
"""

import hashlib
import json
import pathlib
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[1]
CACHE = ROOT / 'assets/src-cache'
LOCK_FILE = ROOT / 'assets/downloads.lock.json'


def download(url, path, expected_bytes):
    """Fetch to a .part file first, so that a broken download never looks finished."""
    part = path.with_suffix(path.suffix + '.part')
    request = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
    with urllib.request.urlopen(request, timeout=60) as response, open(part, 'wb') as file:
        while block := response.read(1 << 20):
            file.write(block)
    if part.stat().st_size != expected_bytes:
        raise SystemExit(f'{path.name}: got {part.stat().st_size}, expected {expected_bytes}')
    part.rename(path)


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as file:
        while block := file.read(1 << 22):
            digest.update(block)
    return digest.hexdigest()


def fetch(entry, lock):
    """Make sure one listed file is there and unchanged. Returns its name, checksum and size."""
    name = entry['url'].split('/')[-1]
    path = CACHE / name
    if not (path.exists() and path.stat().st_size == entry['bytes']):
        download(entry['url'], path, entry['bytes'])
    checksum = sha256(path)
    if lock.get(name, checksum) != checksum:
        raise SystemExit(f'{name}: checksum changed')
    return name, checksum, entry['bytes']


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    lock = json.loads(LOCK_FILE.read_text()) if LOCK_FILE.exists() else {}
    entries = json.loads((ROOT / 'assets/downloads.json').read_text())
    with ThreadPoolExecutor(6) as pool:
        for name, checksum, size in pool.map(lambda entry: fetch(entry, lock), entries):
            lock[name] = checksum
            print(f'{size / 1e6:7.1f} MB  {checksum[:12]}  {name}', flush=True)
    LOCK_FILE.write_text(json.dumps(lock, indent=1) + '\n')
    print('all verified')


if __name__ == '__main__':
    main()
