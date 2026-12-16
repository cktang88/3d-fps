#!/bin/sh
# Rebuild from the two Kenney CC0 sources already shipped with the game.
# Keep the heel transient, then let a lower steel resonance decay underneath.
set -eu
cd "$(dirname "$0")/../public/assets/audio"
for i in 000 001 002 003 004; do
  ffmpeg -loglevel error -y -i "steps/footstep_concrete_$i.ogg" -i "impacts/impact_metal_medium_$i.ogg" \
    -filter_complex '[0:a]aformat=channel_layouts=mono[boot];[1:a]aformat=channel_layouts=mono,asetrate=37926,aresample=44100,highpass=f=100,lowpass=f=5100,adelay=8,afade=t=out:st=0.075:d=0.21[plate];[boot][plate]amix=inputs=2:weights=0.88 0.49:normalize=0,alimiter=limit=0.86:level=0:latency=1' \
    -ac 1 -ar 44100 -c:a libvorbis -q:a 5 "steps/footstep_metal_$i.ogg"
done
