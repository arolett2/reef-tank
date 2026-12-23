#!/bin/sh
# Day, evening and moonlight side by side, for each view:
#   tools/modes.sh [views, separated by commas] [output prefix]
cd "$(dirname "$0")/.." || exit 1
views=${1:-wide}
out=${2:-artifacts/modes}

# ffmpeg: $FFMPEG, else the first line of .ffmpeg-path, else the PATH (as in ffmpeg.mjs)
[ -n "$FFMPEG" ] || { [ -f .ffmpeg-path ] && read -r FFMPEG <.ffmpeg-path; }
ffmpeg=${FFMPEG:-ffmpeg}
"$ffmpeg" -version >/dev/null 2>&1 || { echo "modes: cannot run ffmpeg ($ffmpeg)" >&2; exit 1; }

for mode in day evening moon; do
  node tools/shoot.mjs --views "$views" --size 1280x720 --out "$out-$mode" --settle 1.5 \
    --q "t=3&light=$mode" 2>&1 | cut -c1-400 | head -8 &
done
wait

for view in $(echo "$views" | tr , ' '); do
  "$ffmpeg" -loglevel error -y \
    -i "$out-day/$view.png" -i "$out-evening/$view.png" -i "$out-moon/$view.png" \
    -filter_complex "[0][1][2]hstack=3,scale=1920:-1" "$out-$view.png"
done
