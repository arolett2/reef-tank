#!/bin/sh
# Rebuild everything except the tentacles, in order. Stops at the first failure.
set -e; cd "$(dirname "$0")"
for s in ${*:-donor skeleton disc turntable}; do /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P $s.py 2>&1 | grep -E "^(SKEL|DISC|DONOR|GLB|SHOT|Trace|  File|[A-Za-z]*Error)" ; done
