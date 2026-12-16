# Location recordings

The ten loops in `public/assets/audio/places/` use Freesound field recordings dedicated to the public domain under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). Each recording page links to that dedication. The credits below preserve the provenance. Attribution is optional.

The checked-in Ogg Vorbis files are mono at 32 kHz and total 970,421 bytes. The game can play the whole decoded buffer on repeat. No external audio requests or loop markers are required.

| Loop | Recording and uploader | Input | Seconds | RMS, dBFS | True peak estimate, dBTP |
| --- | --- | --- | ---: | ---: | ---: |
| `fan.ogg` | [room tone large industrial ventilation fan like inflated building.flac](https://freesound.org/people/kyles/sounds/453546/) by kyles | [HQ Ogg](https://cdn.freesound.org/previews/453/453546_612689-hq.ogg) | 7.87 | -20.03 | -8.13 |
| `generator.ogg` | [large diesel emergency generator is running](https://freesound.org/people/Garuda1982/sounds/606933/) by Garuda1982 | [HQ Ogg](https://cdn.freesound.org/previews/606/606933_2061858-hq.ogg) | 9.07 | -20.01 | -8.77 |
| `rail.ogg` | [Engine Train Idle](https://freesound.org/people/Wakerone/sounds/417553/) by Wakerone | [HQ Ogg](https://cdn.freesound.org/previews/417/417553_7399650-hq.ogg) | 10.16 | -20.00 | -7.84 |
| `ferry.ogg` | [170722_MediumFerry_BelowDeck_R.wav](https://freesound.org/people/blaukreuz/sounds/398851/) by blaukreuz | [HQ Ogg](https://cdn.freesound.org/previews/398/398851_623488-hq.ogg) | 9.87 | -20.02 | -8.76 |
| `water.ogg` | [Water lapping on lake Pukaki,South Island,New Zealand.mp3](https://freesound.org/people/laughatlantic/sounds/528067/) by laughatlantic | [HQ Ogg](https://cdn.freesound.org/previews/528/528067_3713344-hq.ogg) | 15.78 | -20.09 | -2.08 |
| `fountain.ogg` | [S22-02 Water fountain; decorative; courtyard.wav](https://freesound.org/people/craigsmith/sounds/675569/) by craigsmith | [HQ Ogg](https://cdn.freesound.org/previews/675/675569_2524442-hq.ogg) | 11.05 | -20.01 | -4.41 |
| `market.ogg` | [2022-11-12-binaural-london-market-ambience.wav](https://freesound.org/people/ilmari_freesound/sounds/659634/) by ilmari_freesound | [HQ Ogg](https://cdn.freesound.org/previews/659/659634_12458758-hq.ogg) | 16.99 | -20.02 | -4.42 |
| `birds.ogg` | [forest-birds3a.WAV](https://freesound.org/people/pborel/sounds/474342/) by pborel | [HQ Ogg](https://cdn.freesound.org/previews/474/474342_9461190-hq.ogg) | 19.23 | -20.04 | -3.51 |
| `insects.ogg` | [Southern Summer Evening Ambience with Crickets 5](https://freesound.org/people/RyanKingArt/sounds/746366/) by RyanKingArt | [HQ Ogg](https://cdn.freesound.org/previews/746/746366_11069322-hq.ogg) | 10.98 | -20.01 | -7.55 |
| `gulls.ogg` | [surf waves seagulls australia](https://freesound.org/people/moto_harmony/sounds/201284/) by moto_harmony | [HQ Ogg](https://cdn.freesound.org/previews/201/201284_3734677-hq.ogg) | 14.17 | -20.01 | -6.17 |

## Editing and checks

The train extract ends before the change in engine level. The lake extract starts after the early loud splash. The two coastal textures have different uses. The lake recording gives close water movement, while the gulls recording includes Australian surf. The London market contains crowd voices and has a 3.6 kHz low-pass filter for distance.

The edit splits each extract near its middle and puts the later half first. The original end and beginning overlap inside the file for 1 to 2 seconds. The generator uses a linear crossfade because its engine pulses correlate strongly. The other clips use equal-power crossfades. A 64-sample taper on each side of the playback boundary limits clicks. Gain and soft clipping control isolated peaks.

After Vorbis decoding, all loops measured within 0.1 dB of −20 dBFS RMS. The largest first-to-last sample difference was −54.27 dBFS. Peak estimates above use fourfold polyphase oversampling with a Kaiser window (β = 8.6). Each decoded sample count matched the trimmed length minus the overlap.

## Rebuild with FFmpeg

Save the linked HQ Ogg inputs under their original CDN filenames in a scratch directory. Run this Bash block there with FFmpeg 7.1.5 and libvorbis. The source links point to the exact preview encodes used. All sample positions refer to the mono 32 kHz signal. The ending position is exclusive.

```bash
set -euo pipefail
mkdir -p loops
while read -r name source start split end overlap highpass lowpass curve gain quality
do
  fade_out=$((end - start - overlap - 64))
  base="aformat=sample_fmts=fltp:channel_layouts=mono:sample_rates=32000,highpass=f=$highpass,lowpass=f=$lowpass"
  late="[0:a]${base},atrim=start_sample=${split}:end_sample=${end},asetpts=PTS-STARTPTS[late]"
  early="[1:a]${base},atrim=start_sample=${start}:end_sample=${split},asetpts=PTS-STARTPTS[early]"
  join="[late][early]acrossfade=ns=${overlap}:c1=${curve}:c2=${curve}"
  edges="afade=t=in:ss=0:ns=64,afade=t=out:ss=${fade_out}:ns=64"
  level="volume=${gain}dB,asoftclip=type=tanh:threshold=0.62"
  ffmpeg -nostdin -v error -i "$source" -i "$source" \
    -filter_complex "$late;$early;$join,$edges,$level" \
    -map_metadata -1 -c:a libvorbis -q:a "$quality" "loops/$name.ogg"
done <<'EDITS'
fan 453546_612689-hq.ogg 224000 363065 507975 32000 55 6600 qsin 6.901 2
generator 606933_2061858-hq.ogg 288000 443197 610156 32000 67 7000 tri 6.892 2
rail 417553_7399650-hq.ogg 352000 528755 709052 32000 58 6200 qsin 9.558 2
ferry 398851_623488-hq.ogg 1088000 1259978 1435869 32000 54 6100 qsin 0.811 2
water 528067_3713344-hq.ogg 124800 404614 680957 51200 110 10000 qsin 14.296 2.5
fountain 675569_2524442-hq.ogg 64000 256402 449740 32000 115 9400 qsin 6.708 2.5
market 659634_12458758-hq.ogg 864000 1171961 1471677 64000 140 3600 qsin 13.980 2
birds 474342_9461190-hq.ogg 928000 1259618 1600913 57600 170 11000 qsin 31.114 2.5
insects 746366_11069322-hq.ogg 352000 549372 751460 48000 230 10200 qsin 10.200 2.5
gulls 201284_3734677-hq.ogg 224000 471899 728738 51200 250 8200 qsin -2.551 2
EDITS
```
