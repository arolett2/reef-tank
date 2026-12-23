#!/bin/zsh
# Rebuilds the rocks from assets/src-cache and stops at the first failure.
# Each step takes 1 to 3 minutes on a quiet machine.
#   usage: build.sh [rock number...]     without numbers: all five
set -e
cd "$(dirname "$0")/../.."

blender=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
ids=(1 2 3 4 5)
[ $# -gt 0 ] && ids=("$@")

step() {
  local script=$1
  shift
  "$blender" -b --factory-startup --python-exit-code 1 -P "assets/rock/$script.py" ${1:+--} "$@"
}

[ -f assets/rock/cache/brick_mus_side.npz ] || step bricks
[ -f assets/rock/cache/tiles.npz ] || step tiles

for id in $ids; do
  step shape $id
  step wear $id
  step paint $id close
  step paint $id mid
  step data $id
  step view $id assets/rock/turntable-$id.png
  macro_mm=130
  [ $id = 5 ] && macro_mm=90
  step macro $id assets/rock/macro-$id.png $macro_mm
done

step finish
step stack # needs the sand built too

# 0.12-0.18 mm per texel is enough for the two small rocks.
python3 -I tools/shrink-glb.py 2048 public/assets/rock/rock-4.glb public/assets/rock/rock-5.glb
