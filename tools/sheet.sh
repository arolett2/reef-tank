#!/bin/sh
# Tiles four images of the same size two by two:
#   tools/sheet.sh out.png a.png b.png c.png d.png
out=$1
shift

# ffmpeg: $FFMPEG, else the first line of .ffmpeg-path, else the PATH (as in ffmpeg.mjs)
path_file="$(dirname "$0")/../.ffmpeg-path"
[ -n "$FFMPEG" ] || { [ -f "$path_file" ] && read -r FFMPEG <"$path_file"; }
ffmpeg=${FFMPEG:-ffmpeg}
"$ffmpeg" -version >/dev/null 2>&1 || { echo "sheet: cannot run ffmpeg ($ffmpeg)" >&2; exit 1; }

"$ffmpeg" -loglevel error -y -i "$1" -i "$2" -i "$3" -i "$4" \
  -filter_complex "[0][1]hstack[a];[2][3]hstack[b];[a][b]vstack,scale=2560:-1" "$out"
