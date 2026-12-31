#!/bin/sh
# Joins the recorder's video and sound into one mp4, trimming the blank first second.
# usage: tools/mux.sh <outdir>   (needs ffmpeg)
set -e
d="$1"; off=$(cat "$d/offset.txt")
ffmpeg -loglevel error -y -i "$d/video.webm" -itsoffset "$off" -i "$d/audio.webm" -map 0:v -map 1:a \
  -ss 1.2 -c:v libx264 -preset slow -crf 19 -pix_fmt yuv420p -r 30 -c:a aac -b:a 160k -af "loudnorm=I=-15:TP=-1.5" -shortest "$d/keepers-watch-gameplay.mp4"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$d/keepers-watch-gameplay.mp4"
