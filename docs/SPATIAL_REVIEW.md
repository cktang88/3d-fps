# Hearing a player move around you

[Play the 18-second stereo comparison](spatial.mp3). Use headphones at a comfortable volume.
The sample repeats cues for comparison. A match spaces calls much farther apart.

| Time | What to listen for |
| --- | --- |
| 0–4 s | Eight concrete footsteps, one every half second. Rear left, left, front, back, rear right and right are all 4 m away. The last two are 12 m to the right, first in the open and then behind a wall. |
| 4–12 s | Eight distant-player shot sounds in the same order, one per second. Listen for the change in tone between 6 and 7 s, then the step down in level at 10 s. |
| 12–14 s | The speaker stays put as the listener turns 180°. “Good work, soldier” starts on the right and ends on the left. |
| 14–18 s | “We're under attack!” from 12 m to the right. The second take puts a wall between the same two positions. |

VoiceBosch (SoundBiter) performed both lines for [Announcer Pack – Radio Soldier](https://freesound.org/people/SoundBiterSFX/sounds/730464/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The comparison uses
[trimmed excerpts](VOICE_SOURCES.md) 13 and 25, spatialized in game, faded at the cuts
and encoded in stereo. The footstep comes from Kenney's [Impact Sounds](https://kenney.nl/assets/impact-sounds), CC0.

## What changed

In the previous mix the louder ear led by about 3 dB on a close side shot or footstep.
The new mix more than doubles that difference. A shot 12 m to the right used to be just
2 dB quieter than one at 4 m. The same change now costs 5.5 dB. That gives a listener
more information about distance without moving the source off its world position.

The table uses the louder ear's advantage at 4 m, then the stereo RMS level in dBFS
at three distances to the right. More negative levels mean quieter audio. The wall
column compares two takes at 12 m. Compare distances within each row.

| Cue | Right | Rear right | 4 m | 12 m | Far | Wall loss |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Concrete step | 6.3 dB | 4.2 dB | −37.5 | −44.8 | −57.6 at 24 m | 6.1 dB |
| Shot | 6.6 dB | 4.9 dB | −29.8 | −35.2 | −40.8 at 24 m | 6.3 dB |
| “Good work, soldier” | 9.8 dB | 10.0 dB | −26.3 | −34.6 | −37.8 at 18 m | 5.9 dB |

A source straight ahead or behind stays centred. The browser's binaural filters change its
tone. This was easiest to measure on shots, weakest on the concrete step. How well a
listener can tell front from back depends on the headphones and the listener.
In two separate renders of a continuous phrase, turning in place and moving the speaker
around a stationary camera both reversed a 9.0 dB right advantage into a 9.8 dB left advantage.

## Repeat the check

Run `node tools/qa/spatial_audit.mjs` from the project root. Add `--listen` to rebuild the
comparison with FFmpeg. Set `QA_CHROMIUM` to select a browser executable.

The [audit](../tools/qa/spatial_audit.mjs) uses Chromium 156, 48 kHz stereo and the game's
default 80% master volume. It reads the game and squad sample lists, decodes the shipped
files and builds the production audio graph in an offline context. Each take gets the same
random seed and half a second of silence to settle the compressor. A solid 20 cm Rapier
wall supplies the blocked path. The camera is 1.6 m above ground and footsteps are at 10 cm.
Distances are horizontal. The test measures the final destination for one second per step
or shot and two seconds per call, before MP3 encoding.

The run passed 85 measurement windows including all 27 calls, four step surfaces and
11 shot profiles at two close bearings. The highest isolated sample peak was −1.1 dBFS.
These are individual cues without wind or competing sounds. They cannot establish
whether a particular line will be intelligible in a busy match. The [bot event checks](../tools/qa/bot_sound.test.mjs)
and [audio graph tests](../tools/qa/positional_mix.test.mjs) cover ground contact,
first-person routing, moving emitters and the fallback used when the binaural slots fill up.
