# How the maps sound and move

Start with [the six stereo tours](PLACE_AUDIO_REVIEW.md#stereo-tours) and [the fixed-camera pairs](MOTION_REVIEW.md).
To try both at once, set rain in **Settings → Conditions**, then start Tideway.
Stand on the upper promenade with the ferry to your left. Turn around and listen for the engine on your right.
Descend to the passage directly below. The ferry loses most of its top end and the rain softens.
Follow the platform noise to the trams. Watch the beads return to the windscreen between passes of the wipers.
On a clear day the wipers stay parked and the panes are dry.
The station clocks tick out seconds while their hour and minute hands stay fixed.

| Map | Listen for | Look for |
| --- | --- | --- |
| [Depot](life/depot.mp3) | Freight engines at opposite boundaries, warehouse ventilation, a small fan at the dispatch desk | Two open ceiling fans at different speeds and a suspended crane hook |
| [Caldera](life/caldera.mp3) | The pump in the cold run and the difference between the two sides of an extractor | Eight rotors behind fixed guards and vapour near the outlets |
| [Tideway](life/tideway.mp3) | Water, gulls and the ferry, then terminal ventilation and idling trams | Four buoys riding the water surface, twelve extractors, station clocks and wipers |
| [Keel](life/keel.mp3) | Gulls by the cliffs, generators near the towers and lower motor tones in the mill | Two suspended hooks, recessed winding drums and trolleys on the skyline cranes |
| [Orchard](life/orchard.mp3) | Birds among the trees, insects near the vines, more insects at dusk | The different responses of olive leaves, vines and flags to a shared gust |
| [Saffron](life/saffron.mp3) | The fountain, voices in the souk, cooling units and garden birds | Travelling gusts along the pennant strings, swaying fabric and palms, and spinning air conditioner blades |

## Sound

[PlaceAudio](../../src/world/ambience/PlaceAudio.js) specifies 52 positions in metres. For each in-range source the mixer projects the direction onto the listener's right, fades by distance, then tests the path against the game's collision geometry. A blocked path reduces gain to 24% and rolls off frequencies above 960 Hz. An open path across a room boundary keeps 64% and rolls off above 4.3 kHz. Those factors combine. This approximates shelter with a single direct path. It cannot follow sound around corners or model echoes from a particular room.

The mixer samples positions at most 12.5 times per second. Web Audio smooths the intervening gain and filter changes over a 95 ms time constant and pans over 40 ms. Stations sharing a recording reuse a decoded buffer with staggered offsets. Each map requests two to five of the [ten CC0 recordings](PLACE_AUDIO_SOURCES.md). A voice starts on first approach, keeps its phase when muted by distance and follows the existing sound effects bus. No extra automation is queued for stationary sources and listeners.

The [independent listening review](PLACE_AUDIO_REVIEW.md#measurements) includes ear reversal, 82 floor-checked positions and quiet areas. A separate Chromium check opened the production Tideway build, decoded five buffers, measured a nonzero ferry signal, moved from the deck to cover and suspended and resumed the audio context. The ferry kept its voice. Its target gain fell from 0.107 to 0.025. These gains describe one loop. The stereo tour includes every nearby field recording.

## Motion cost

The table counts moving meshes outside the static level, with instances expanded for triangle counts and shared arrays counted once for bytes. A mesh contributes one draw when visible in the main camera. These totals describe geometry before culling. They exclude additional views, including reflections or a second camera.

| Map | Moving draws | Triangles | Buffer bytes |
| --- | ---: | ---: | ---: |
| Depot | 2 | 1,220 | 62,844 |
| Caldera | 2 | 480 | 7,832 |
| Tideway | 4 | 5,152 | 85,768 |
| Keel | 3 | 9,520 | 188,040 |
| Saffron | 1 | 450 | 24,300 |
| Orchard | 0 | 0 | 0 |

Tideway replaces the old static water draw. Orchard bends vertices in existing batches. Saffron's 150 pennants share one moving mesh. On Depot, Saffron and Caldera the shared air conditioner shader rotates only the fan vertices. These shader changes still cost vertex work. The [profile](../../tools/qa/map_detail.mjs) checks the moving geometry at 32 times, tests culling bounds and returns to the initial pose to detect drift. Shader motion also needs [in-game review](MOTION_REVIEW.md). Software-rendered frame pairs do not measure hardware frame rate.

## Design references

* [MDN's Web Audio guide](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Web_audio_spatialization_basics) covers listener orientation and distance. See the [independent signal comparisons](PLACE_AUDIO_REVIEW.md) for natural sound references.
* [Greenheck wall fans](https://www.greenheck.com/products/fans/wall) and [Powerfoil ceiling fans](https://bigassfans.com/powerfoil-6-hvls-fan/) show the difference between a guarded extractor and a suspended rotor. [OpenStax on pendulums](https://openstax.org/books/university-physics-volume-1/pages/15-4-pendulums) gives the relationship between suspension length and period.
* [NOAA on wind waves](https://oceanservice.noaa.gov/facts/wavesinocean.html), the [deep-water dispersion relation](https://en.wikipedia.org/wiki/Wind_wave#Physics_of_waves) and [Konecranes on overhead crane movement](https://www.konecranes.com/equipment/overhead-cranes/smart-features-for-overhead-cranes) informed the harbour work.
* The [Met Office Beaufort scale](https://weather.metoffice.gov.uk/guides/coast-and-sea/beaufort-scale) relates wind to visible movement. [GPU Gems 3](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis) discusses separating broad movement from leaf motion. The [Estate lodge](https://imgs.callofduty.com/content/dam/atvi/callofduty/cod-touchui/blog/guides/mwiii/maps/estate/environmental/Estate_003_Lodge.jpg) and [Dust II street](https://cdn.akamai.steamstatic.com/apps/csgo/images/dust2/small_screens/shot21b.jpg) provided in-game scale references.

See the [replay commands](../QA_REPORT.md#replaying-map-checks) and [builder and reviewer prompts](GRAPHICS_PROMPTS.md#location-sound-and-moving-scenery).
