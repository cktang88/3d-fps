# Listening around the six maps

All **52 local sources** have a clear path to a standing player somewhere on
their map. That took two rounds of corrections. The most revealing comparison
is [Tideway](life/tideway.mp3). Listen to the ferry on the walkway, then to
the same engine under the deck at four seconds. The second position is only
26 cm farther from the sound origin. The deck accounts for most of the
12.9 dB drop in the harbour mix.

## Stereo tours

Each recording visits three positions for four seconds each. The examples
isolate the [field recordings](PLACE_AUDIO_SOURCES.md) and use the same
sixfold playback gain across maps. The measurements below use unity gain.

| Recording | 0–4 s | 4–8 s | 8–12 s | What to compare |
| --- | --- | --- | --- | --- |
| [Depot](life/depot.mp3) | Warehouse | Dispatch desk | Southeast yard | Two overhead fans give way to a small terminal, then rail noise on the right. |
| [Caldera](life/caldera.mp3) | Drum | North ravine | Boiler | The exposed pump is left of the camera. The boiler fan is nearly straight ahead. |
| [Saffron](life/saffron.mp3) | Stalls | West shops | North garden | Running water, market voices and high bird calls occupy different streets. |
| [Orchard](life/orchard.mp3) | East loft approach | Press front | East arbour | Birdsong shifts from right to left. The higher, steadier insects belong to the vines. |
| [Keel](life/keel.mp3) | Ice | West generator | Winch | The cliff calls recede as the motor enters. The two mill drives flank the aisle. |
| [Tideway](life/tideway.mp3) | Walkway | Underpass | Tram doors | The deck softens the engine. The tram idle comes from the left of the doors view. |

## What the first pass missed

I used the shipped map builders, collision meshes and Rapier world from
[the map fixture](../../tools/qa/depot_fixture.mjs). A one-metre grid search
near the ground navigation mesh, supplemented by the saved cameras, found
**11 sources with zero clear paths**. Even the closest listeners got a
960 Hz low-pass filter. A check at the emitter's exact coordinates would
have missed this.

* Both Orchard bird sources were in the retaining walls. Both Keel drives
  were inside the winch housings. The new positions face the path and the
  mill aisle respectively.
* Saffron's fountain emitted from inside its stone spire and both garden
  sources sat inside palm trunks. Moving above the solids restored the
  treble. At the tower camera the fountain cutoff rose from 960 Hz to
  11.7 kHz. A second pass caught two new air conditioners inside the row
  houses. Moving them from 24.04 m to 24.74 m either side of centre put them
  outside the 24.5 m façades.
* Tideway's glass windbreak extends up to 8.3 m. It blocked both moorings,
  the ferry and the gulls at every sampled position. The four origins now sit
  just inside that barrier. This approximates transmission through glass.
  The solid promenade can still occlude the engine. The ferry's shorter
  31 m radius limits spill into the terminal.

## Measurements

Each number is the RMS level in dBFS of **all local recordings together**
at that stop, averaged over both channels. More negative means quieter.
The names match the [camera and approach tests](../../tools/qa/place_audio.test.mjs).
The table includes the three tour positions, then a selection of other
approaches. The first column counts all positions checked.

| Map and stops | Tour positions in order | Other approaches |
| --- | --- | --- |
| Depot · 15 | `warehouse` −43.1, `officedesk` −53.2, `southeast` −47.3 | `upperOffice` −45.2, `outsideAC` −42.2, `pumpHouse` −42.5, `northlink` −68.6, `westRail` −43.2 |
| Caldera · 14 | `drum` −39.7, `ravine` −43.6, `boiler` −41.1 | `gallery` −46.7, `undergallery` −42.8, `innerWest` −41.1, `innerEast` −41.1, `westboiler` −76.0 |
| Saffron · 15 | `stalls` −41.4, `westShop` −45.4, `northback` −43.0 | `tower` −41.3, `souk` −48.7, `terrace` −48.2, `westAC` −45.6, `eastAC` −45.6 |
| Orchard · 10 | `eastloft` −43.0, `pressfront` −51.9, `arbourend` −50.6 | `loft` −53.6, `harvest` −53.0, `cellar` −48.3, `westCorner` −42.2, `entry` −91.4 |
| Keel · 12 | `ice` −45.4, `westPower` −40.3, `winch` −41.6 | `ridge` −50.5, `underdeck` −74.0, `eastPower` −40.2, `hall` −46.0, `northshore` −56.8 |
| Tideway · 16 | `walk` −41.6, `underpass` −54.5, `tramdoors` −41.9 | `lifeboats` −41.6, `coffee` −48.5, `clock` −54.4, `piergate` −42.3, `westPier` −37.2 |

Six stops were outside every local radius. These were Depot's `northwest`,
`eastcourt`, `southwest`, `rear` and `office` approaches, plus Keel's
`millend`. The game still plays wind there. Orchard's `entry` has only a
very faint, obstructed insect layer. In a separate eight-second render
of the clear-weather wind alone, the ordinary open-air level was about
−45 dBFS, a covered walkway −49, a room −58 and exposed Keel −42.
Expect wind to dominate at the quiet approaches. These are digital signal
levels. Perceived loudness also depends on frequency, playback equipment
and the other sounds playing during a round.

## How I checked

* The [saved views](../../src/world/MapViews.js) and [inspection cameras](../../tools/qa/map_inspection.mjs)
  supplied 62 usable positions. Two framing shots, Orchard `press` and
  Tideway `ferry`, intersect a standing player's capsule. I excluded those
  and added 20 approaches. At each of the 82 stops I checked floor support,
  capsule clearance, visibility, room membership and a 180° turn.
* Each source needed at least one clear approach above 20% of its own peak
  gain. At 20 landmarks the tests also check which recording receives
  the most gain. I compared 63 obstructed paths and three open paths across an
  indoor boundary to the same positions in open air. Each lost both level
  and high frequencies. At Orchard the tests also check the change from
  daylight birds to dusk insects and the reduction in rain.
* In Chromium 156, I replayed the fixture's room and visibility results
  through [PlaceAudio](../../src/world/ambience/PlaceAudio.js) with the ten
  decoded mono files. I started a fresh stereo OfflineAudioContext per
  heading at 44.1 kHz in clear daytime conditions. After 0.5 s for fade-in
  I measured eight seconds at the effects bus, excluding wind, weather,
  master processing and other effects. Across 164 renders, the left and
  right RMS levels swapped within 0.001 dB after turning. The highest
  sample peak was −17.7 dBFS at `westPier`. This checks stereo direction
  and headroom in isolation. It cannot establish front/back localization
  or guarantee that every sound is audible in a busy round.

Run `node --test tools/qa/place_audio.test.mjs tools/qa/place_lifecycle.test.mjs`
for the geometry, mix, shelter and playback checks. Run `node tools/qa/place_tour.mjs --audit`
to repeat all 164 stereo renders and log the levels and reversal errors. To rebuild the 18-stop
tour subset with Chromium and FFmpeg, run `node tools/qa/place_tour.mjs`.
The tours use continuous playback at 32 kHz, so their loop phases and
measurement windows differ from the independent renders.

## Reference checks

[Valve's Steam Audio guide](https://valvesoftware.github.io/steam-audio/doc/unity/guide.html#model-occlusion-by-geometry)
explains the single-point assumption behind raycast occlusion.
[Epic's attenuation guide](https://dev.epicgames.com/documentation/en-us/unreal-engine/sound-attenuation-in-unreal-engine#occlusionlowpassfilterfrequency)
describes separate controls for occluded volume, low-pass filtering and
interpolation. These informed the blocked-path and near-source checks.
The [Web Audio stereo panning algorithm](https://www.w3.org/TR/webaudio-1.0/#stereopanner-algorithm)
gives complementary left and right gains for a mono source. That makes
the heading reversal a useful independent test. [MDN's timing guide](https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/setTargetAtTime#description)
explains the exponential approach to a target. Half a second covers more
than five of the local gain's 95 ms time constants.

I also checked independent recordings from the US National Park Service.
I decoded the clips and the game loops to mono at 24 kHz and estimated
power spectra with 2,048-sample Hann windows and 50% overlap.

* The [Bryce Canyon dawn chorus](https://www.nps.gov/subjects/sound/sounds-dawnchorus_bryce.htm)
  carries 72% of its power between 2 and 8 kHz. Ironline's bird loop has
  81% there. A permanent 960 Hz cutoff would remove much of its character.
* The [Olympic coast](https://www.nps.gov/subjects/sound/sounds-ocean.htm)
  has roughly half its power below 200 Hz. Tideway's close lapping water
  has under 1% there, closer to the [stream](https://www.nps.gov/subjects/sound/sounds-stream.htm).
  The low end at the pier comes mostly from the ferry. Its loop has 82%
  below 200 Hz, compared with 54% for the [motorboat](https://www.nps.gov/subjects/sound/sounds-motorboat.htm).

The park clips served only as comparisons. The [recording credits and edit
notes](PLACE_AUDIO_SOURCES.md) identify the actual in-game sources.
