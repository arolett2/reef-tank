#!/bin/sh
# Tiles 4 images two by two: tools/sheet.sh out.png a.png b.png c.png d.png
F="ffmpeg"; O=$1; shift
"$F" -loglevel error -y -i "$1" -i "$2" -i "$3" -i "$4" -filter_complex "[0][1]hstack[a];[2][3]hstack[b];[a][b]vstack,scale=2560:-1" "$O"
