#!/bin/zsh
# Rebuild every rock from assets/src-cache. Each step takes 1 to 3 minutes on a quiet machine.  usage: build.sh [ids...]
cd "$(dirname "$0")/../.."; B=(/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P); set -e; mkdir -p assets/rock/cache
[ -f assets/rock/cache/brick_mus_side.npz ] || $B assets/rock/bricks.py
[ -f assets/rock/cache/tiles.npz ] || $B assets/rock/tiles.py
for i in ${@:-1 2 3 4 5}; do $B assets/rock/shape.py -- $i; $B assets/rock/wear.py -- $i; $B assets/rock/paint.py -- $i close; $B assets/rock/paint.py -- $i mid; $B assets/rock/data.py -- $i; $B assets/rock/view.py -- $i assets/rock/turntable-$i.png; $B assets/rock/macro.py -- $i assets/rock/macro-$i.png $([ $i = 5 ] && echo 90 || echo 130); done
$B assets/rock/finish.py; $B assets/rock/stack.py   # stack needs the sand built too
python3 -I tools/shrink-glb.py 2048 public/assets/rock/rock-4.glb public/assets/rock/rock-5.glb   # 0.12-0.18 mm per texel is enough for the two small rocks
