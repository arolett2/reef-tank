#!/bin/sh
# Day, evening and moonlight side by side: tools/modes.sh <views> <out>
cd "$(dirname "$0")/.." || exit 1
F="ffmpeg"; V=${1:-wide}; O=${2:-artifacts/modes}
for m in day evening moon; do node tools/shoot.mjs --views "$V" --size 1280x720 --out "$O-$m" --settle 1.5 --q "t=3&light=$m" 2>&1 | cut -c1-400 | head -8 & done; wait
for v in $(echo "$V" | tr , ' '); do "$F" -loglevel error -y -i "$O-day/$v.png" -i "$O-evening/$v.png" -i "$O-moon/$v.png" -filter_complex "[0][1][2]hstack=3,scale=1920:-1" "$O-$v.png"; done
