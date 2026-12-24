"""Fetches the source files listed in assets/downloads.json into assets/src-cache.

    python3 tools/fetch.py

Files already there are not fetched again. Sizes are checked against the list, and SHA-256 checksums against
assets/downloads.lock.json. A file gets its name only after both checks. One that the lock does not know yet is
marked as new, and its checksum is recorded.
"""

import hashlib
import json
import pathlib
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[1]
CACHE = ROOT / 'assets/src-cache'
LOCK_FILE = ROOT / 'assets/downloads.lock.json'


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as file:
        while block := file.read(1 << 22):
            digest.update(block)
    return digest.hexdigest()


def check(path, name, expected_bytes, expected_checksum):
    """Stop unless this is the file the lists describe. Returns its checksum.

    `expected_checksum` is None for a file that the lock does not know yet: then only the size is checked.
    """
    size = path.stat().st_size
    if size != expected_bytes:
        raise SystemExit(f'{name}: got {size} bytes, expected {expected_bytes}')
    checksum = sha256(path)
    if expected_checksum not in (None, checksum):
        raise SystemExit(f'{name}: checksum changed; the file is at {path}')
    return checksum


def download(url, path, expected_bytes, expected_checksum):
    """Fetch to a .part file, so that a broken or changed download never looks finished."""
    part = path.with_suffix(path.suffix + '.part')
    request = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
    with urllib.request.urlopen(request, timeout=60) as response, open(part, 'wb') as file:
        while block := response.read(1 << 20):
            file.write(block)
    checksum = check(part, path.name, expected_bytes, expected_checksum)
    part.rename(path)
    return checksum


def fetch(entry, lock):
    """Make sure one listed file is there and unchanged. Returns its name, checksum and size."""
    url, size = entry['url'], entry['bytes']
    name = url.split('/')[-1]
    path = CACHE / name
    expected = lock.get(name)
    if path.exists() and path.stat().st_size == size:
        checksum = check(path, name, size, expected)
    else:
        checksum = download(url, path, size, expected)
    return name, checksum, size


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    lock = json.loads(LOCK_FILE.read_text()) if LOCK_FILE.exists() else {}
    entries = json.loads((ROOT / 'assets/downloads.json').read_text())
    new = 0
    with ThreadPoolExecutor(6) as pool:
        for name, checksum, size in pool.map(lambda entry: fetch(entry, lock), entries):
            is_new = name not in lock
            note = '  new, not checked: no checksum was recorded for it' if is_new else ''
            new += is_new
            lock[name] = checksum
            print(f'{size / 1e6:7.1f} MB  {checksum[:12]}  {name}{note}', flush=True)
    LOCK_FILE.write_text(json.dumps(lock, indent=1) + '\n')
    print(f'{len(entries) - new} verified, {new} new' if new else 'all verified')


if __name__ == '__main__':
    main()
