#!/bin/zsh
# Rebuilds everything except the tentacles, in order, and stops at the first failure.
#   usage: run.sh [step...]     steps: donor skeleton disc turntable
set -e -o pipefail
cd "$(dirname "$0")"

blender=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
steps=(donor skeleton disc turntable)
[ $# -gt 0 ] && steps=("$@")

for step in $steps; do
  "$blender" -b --factory-startup --python-exit-code 1 -P "$step.py"
done
