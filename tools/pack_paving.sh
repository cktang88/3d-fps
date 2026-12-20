#!/bin/sh
# Input is the extracted CC0 PavingStones138_2K-JPG archive from ambientCG.
# Retain the colour, normal and texel density of the original game material.
# The green channel remains a standard glTF / Three roughness map.
set -eu
src=${1:?Pass the directory with the extracted source maps}/PavingStones138_2K-JPG
output=${2:-public/assets/textures/PavingStones138/Roughness.webp}
convert "$src"_Displacement.jpg "$src"_Roughness.jpg "$src"_AmbientOcclusion.jpg \
  -filter Mitchell -resize 512x1024 -channel RGB -combine -set colorspace sRGB \
  -quality 95 -define webp:method=6 "$output"
