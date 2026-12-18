# Tideway · Ferry terminal

[Player-height comparisons and prompts](TIDEWAY_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#tideway)

[Compare the updated environment with the earlier build](SURFACES.md#tideway).

A late sailing boards in the rain. The ferry and gantry cranes mark the north shore, the two
stopped trams mark the south, and the split-flap board hangs above the Control zone. The
playable area is 82 × 52 m. The ship, skyline and cranes sit outside the playable boundary.

![Tideway crossings traced on the navigation mesh](tideway.svg)

Each team starts together inside its own ticket lobby. All eight players face one of
two doorways. Neutral white strip lights lead to the waterfront and warm white ones to
the trams. Both doors lead to the forecourt, where players can turn into the concourse.

## The four crossings

| Route | Length | What to look for |
| --- | ---: | --- |
| Promenade | 90.7 m | Take either staircase to the upper deck. The lift housing divides the landing and gaps in the parapet let players drop to ground level. |
| Quayside | 91.7 m | From the west, take the shortcut past the ticket windows and out to Pier 06. From the east, round the baggage building and turn inland beside the stairs. |
| Concourse | 92.1 m | Follow the angled storefronts under each station clock. The ticket gates lead diagonally across the point, between the café and the ticket booth. |
| Tram lane | 94.0 m | Pass behind the west tram, cross the tracks between the two cabs, then continue along the terminal side of the east tram. |

Lengths come from the west-to-east paths on the plan. Two diagonals meet under the departure
board. The route through the clock rooms runs northwest to southeast across the point. The
other diagonal connects the covered quay entrance to the tram stop. These gates sit 6.2 m
apart along the east–west axis. Tall timetable cases behind the seats screen the approach to
each one. The only other connections between the platforms are at the ends of the terminal.

## Approaches to the rotating objectives

The west ticket office opens onto the quay behind the first service bay. The east team
has a shorter approach to the tram stop because it can stay on the platform side of the
tracks. These distances average the routes from each team's eight starts to the center
of each objective.

| Objective | West | East |
| --- | ---: | ---: |
| Concourse | 45.3 m | 45.3 m |
| Quayside | 43.6 m | 49.4 m |
| Tram lane | 51.8 m | 45.6 m |

## References and decisions

- [Modern Warfare III’s Terminal guide](https://www.callofduty.com/guides/multiplayer-maps/call-of-duty-modern-warfare-iii-play-maps-core-multiplayer-map-guide-terminal)
  describes an indoor shopping area, an outdoor apron and a covered connection with another route on top.
  Compare the [spacious central lounge](https://imgs.callofduty.com/content/dam/atvi/callofduty/cod-touchui/blog/guides/mwiii/maps/terminal/environment/COD-PLAY-MAPS-CORE-TERMINAL-001A.jpg)
  and [shops and gate signs](https://imgs.callofduty.com/content/dam/atvi/callofduty/cod-touchui/blog/guides/mwiii/maps/terminal/environment/COD-PLAY-MAPS-CORE-TERMINAL-001C.jpg).
  Tideway places the elevated crossing outside the Control zone. Players can move between the
  two exterior routes without taking either staircase. The cafe and travel displays identify
  the west end of the hall and the ticket counter marks the east.
- [Riot’s design history of Ascent](https://playvalorant.com/en-us/news/dev/the-birth-of-ascent/)
  shows how the designers tested openings, route connections and views during the
  [playable blockout](https://cmsassets.rgpub.io/sanity/images/dsfx7636/news_live/8199f052dd49a158797675d18e435f263a402cd3-1920x1080.jpg).
  Here, the large departure board sits above the playable openings. Color and travel information
  repeat at the exits to help players navigate. The pier uses neutral white light and the tram stop
  uses warm white. Brand colour stays in the printed signs, as in a real terminal.

The signs share one original canvas texture. The screens, tram bodies, passenger ship,
gantries, shelter, kiosks, benches and cup details are built from geometry at level load.

## Tram street

The street south of the platform is a working city street, not a corridor between
walls. The two streetcars stand on one embedded track that ends at buffer stops in
front of brick end terraces. The south side is a row of six buildings: Washhouse,
Harbour Mart, Nami Noodle Bar, a shuttered pharmacy with an ATM, an electrical
substation behind a palisade fence, and Pier Grill. Their ground floors have lit,
modelled interiors behind real glass. A 2.7 m sett footway with a granite kerb,
bollards, bins and catenary poles runs in front of them. One contact wire zigzags
above the track.

The streetcars follow the proportions of a 15.1 m single-section low-floor car.
Players can board them:

- the west car opens on both sides;
- the east car opens towards the platform only;
- a 1.3 m aisle between single seats keeps bot paths open;
- the windows work as firing ports above a solid lower body;
- each cab has a glazed bulkhead, a dim driver console, a 7° raked windscreen and
  wipers that park upright beside the pillars;
- the paint is a clear-coated enamel without scan blotches;
- the destination displays are amber dot-matrix panels.

Wet reflections of the shop windows, fascias, car windows, headlamps and tail lamps
are drawn analytically in the platform, road and footway shaders. They use no extra
render pass.

References used for the street:
the [VarioLF](https://cs.wikipedia.org/wiki/VarioLF) and other
[low-floor trams](https://en.wikipedia.org/wiki/Low-floor_tram) for the proportions
and cab, and [buffer stops](https://en.wikipedia.org/wiki/Buffer_stop) for the end
of the track. The night lighting follows real terminals: neutral and warm
white linear fittings in 1.25 m runs, and the brand colour only in printed signs.

## Night lighting

Tideway is always a wet night. [Conditions](../../src/world/Conditions.js) fixes the
time and weather for this map, so a match cannot roll a dry dusk. Only a few point
lights can be live at once, so the map relies on three load-time techniques. Each
was written for this engine and runs before the first frame.

- **Lamp irradiance bake** ([LampBake.js](../../src/world/LampBake.js)).
  [Emitters.js](../../src/world/Emitters.js) gathers every point light and every
  emissive triangle into about 9,700 virtual point lights, or lamps. It sums them
  into a 1 × 0.5 × 1 m grid. Each cell stores the first two spherical-harmonic bands
  of the light arriving there (an L1 irradiance volume, as in
  [Ramamoorthi and Hanrahan](https://cseweb.ucsd.edu/~ravir/papers/envmap/envmap.pdf)).
  Every lit material samples the grid as indirect diffuse. Light stays on its own side
  of the interior volumes. Live copies of the baked lamps add only their highlight, so
  no surface is lit twice. The bake takes about 0.3 s at load.
- **Reflection probes** ([SceneProbes.js](../../src/render/SceneProbes.js)). After the
  shaders compile, the game renders ten cube maps of the finished level from the
  street, harbour, forecourts, lobbies, hall and the two tram saloons. It lights each
  face with the nearest lamps and stores the prefiltered results in one atlas.
  Materials blend the probes with box projection
  ([Lagarde and Zanuttini](https://seblagarde.wordpress.com/2012/09/29/image-based-lighting-approaches-and-parallax-corrected-cubemap/)),
  so wet paving and polished floors reflect the real shop fronts and fittings instead
  of the sky. The two saloon probes count only while the camera is inside a tram, so
  the cars' paint outside still reflects the street. On glossy floors facing up, the
  lookup takes three taps spread vertically, which stretches each lamp into the
  streak that wet tarmac gives. A probe holds the light at one point, the same
  across its room. In the hall, the lobbies and the trams, its diffuse light and
  its rough reflections are scaled down where the bake at the surface is below the
  room's median bake (to 0.3 at most), so corners and the space between fittings
  fall darker. This is a lightmap-normalised probe. The street and harbour probes
  keep their capture.
- **Soft lamp highlights** ([Materials.js](../../src/world/Materials.js)). The live
  copies of the baked lamps carry their fitting's size. The shader widens the
  roughness by that size over distance, the sphere-light approximation from
  [Karis](https://blog.selfshadow.com/publications/s2013-shading-course/karis/s2013_pbs_epic_notes_v2.pdf),
  so a lantern on wet stone gives a soft pool instead of a pinpoint.
- **Glass** ([Materials.js](../../src/world/Materials.js)). Transparent glass keeps its
  full reflection instead of fading it with the pane's opacity, so shop and tram
  windows mirror the street the way real glass does at night.
- **Exposure meter** ([Level.js](../../src/world/Level.js)). Instead of averaging the
  frame, the camera reads the bake's irradiance around the player, the way an
  incident-light meter would. It adapts within a clamped range. Stepping from the hall
  into the street darkens the view for a moment and then settles; looking at a lamp
  does not. The same meter thins the fog inside the hall, lobbies and trams, where
  there is no rain haze. A move of more than 1.5 m in one frame counts as a cut, and
  the exposure and fog snap to it. Inside a room the meter reads that room only.
  Pale walls and ceilings send back most of a room's light, so a camera metering
  it exposes lower than the incident light suggests: by 0.8 in a tram saloon and
  0.9 in the hall and lobbies.
- **Tone curve** ([Level.js](../../src/world/Level.js), the grade in
  [CameraGrade.js](../../src/render/CameraGrade.js),
  [Renderer.js](../../src/render/Renderer.js)). At night the meter's exposure is
  applied before ACES (`renderer.hdrExposure`, the tone mapper's exposure), not
  after it. A grade after ACES can never go above its own exposure, so before this
  change no lamp reached white. The grade's exposure (1.22) is now the white point:
  an ACES output of 0.82 or more shows as white, so lamp glass and tubes clip as
  they do in a night photograph. There is no lift, so black is black, and a light
  toe (gamma 1.06) with contrast 0.42 keeps shadow detail in lit areas.
  Saturation is 1.0 instead of 0.83. Once the probes have captured, the lamp glass
  and tubes (`detail-light`) show at 2.5 times their level value, since in a night
  photograph they sit far above the lit walls. The bake, the halos and the probes
  keep the level's own values. Bloom takes only radiance over 1.0 (lamp glass and
  tubes), at strength 0.35 and radius 0.5, so the glow stays tight and lays no
  veil over the dark.
- **Sky and haze** ([Level.js](../../src/world/Level.js) `NIGHT_SKY`,
  [Conditions.js](../../src/world/Conditions.js) `NIGHT`,
  [LevelEnv.js](../../src/world/LevelEnv.js)). The sky is overcast, orange-grey and
  brightest at the horizon, darkening to the zenith. Its cloud base is a plane
  about half a kilometre up, drifting. Cloud masses a few hundred metres across
  with ragged edges are lit from below, and darker gaps show between them. The haze
  is 0.013 per metre near the ground and thins with height. Within 40 m the
  lamp bake lights it, with a forward lobe, so a lamp seen through the rain wears a
  glow. Beyond that the haze holds the skyglow alone, the colour of the sky's
  horizon, so far towers keep dark silhouettes with lit windows against the sky.
  The hemisphere fill is skyglow at a few per cent of the lamps' irradiance (0.6).

[LampHalos.js](../../src/render/LampHalos.js) adds the glow that rain and haze give
outdoor lamps: a scattered halo round each lamp head, a cone of lit rain beneath
it, and a low band of splash spray over its pool. A lamp inside a still-air room
(`level.clearAir`: the tram saloons and the hall) has no halo, since there is no
mist there to glow.

Rain at night ([Weather.js](../../src/world/ambience/Weather.js)) follows night
street photographs of rain from the pakutaso free stock library:

- A drop is lit by the lamp bake where it falls: about the light on it over π. Rain
  shows under canopies, by lit windows and in lamp light, and is almost black
  against the sky, so looking up no longer shows streaks radiating like stars.
  The bake's L1 band says where its light comes from. A drop between the eye and
  a lamp or a bright sign glints, since water bends light from behind it on
  toward the eye.
- Each drop is a 1/30 s streak a few millimetres wide and about 30 cm long, in
  varied sizes. It is never drawn thinner than a pixel. A widened streak keeps its
  energy, so distant rain thins to a haze instead of long white lines. A gain of
  2.5 lifts it over what film would hold, so rain still reads at game resolution.
- The rain box is 28 × 18 × 28 m and sits 8 m ahead of the eye. The drops lie on
  a fixed lattice, so moving the box with the view changes only which copy is
  drawn. Splashes do the same 5 m ahead and stay put while they live.
- The eight lamps nearest the view hold slots. Each lights a cloud of streaks
  round its head, brightest when it stands behind the drops, and crowns of
  splashes in its pool. A lamp is weighted by how much of its column stands under
  open sky, and the column is centred on that part, so a canopy light lights the
  rain past the canopy's edge. Slots fade in and out over 0.35 s, so the drops
  never jump.
- Drips fall from canopy edges: the shelters' edges below 4.6 m and the level's
  `dripLines` (`[x0, z0, x1, z1, y]`). Each point lets a drop go every second or
  two. It falls under gravity and splashes where it lands. In heavier rain about
  one point in ten runs as a steady strand: a drop every 0.08 to 0.2 s, drawn whole
  from the lip to the ground, with each drop's streak placed by the fragment shader.
- Splashes land on a half-metre height map of the ground, so they sit on the
  platform and pavement.

Rays only hit colliders after the first physics step, so the lamp tests, the
ground map and the drip points are built on the first frame.

Overhead wires use [WireAA.js](../../src/render/WireAA.js), the phone-wire
technique from Persson (Humus): a wire is never drawn thinner than 0.8 pixels, and
its opacity falls by the ratio it was widened by. A far wire stays a continuous
faint line and does not break into dashes. The DetailLayer `wire` finish applies it.

[RainGlass.js](../../src/render/RainGlass.js) puts beads of rain and a few running
drops on a glass material: `rainGlass(material)`, or `rainGlass(material, { drops,
runs })` to scale them. Beads are 2 to 6 mm across, with a finer scatter of 1 to
3 mm. Each is a soft-edged lens that tilts most part-way out and lies flat again
at the rim, so it shows as a point of light in the pane's reflection, never as a
dark ring. Runs have a head about a centimetre long. Beads smaller than a pixel,
from about 2 m away, only roughen the pane a little. Weather sets the amount, so
the glass is clean when the rain stops.

The lighting work borrows ideas from the AstraLex shader pack (wet specular, soft lamp
glow, a toe in the night grade and screen-space reflections), not its code. The
[reflection pass](../../src/render/Ssr.js) marches the depth buffer at half resolution on
Medium and High and falls back to the nearest reflection probe where a ray leaves the screen.
Only materials that opt in with `ssrSurface` reflect: Tideway's wet paving, puddles, hall floor
and harbour water. Glass uses `probeGlass` from [SceneProbes](../../src/render/SceneProbes.js) instead.

## Procedural modeling references

- The [Three.js shapes example](https://threejs.org/examples/#webgl_geometry_shapes) and its [source](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_shapes.html) show how quadratic corners close a flat outline. The streetcars use two such outlines per side window for the rubber seal and tinted pane. A graded strip behind the existing wipers suggests the station lights reflected in the cab.
- The [Three.js lathe implementation](https://github.com/mrdoob/three.js/blob/dev/src/geometries/LatheGeometry.js) revolves a profile around a vertical axis. I drew separate sections for the café pendants, grinder and stacked cups. Stretching the hull and canopy profiles along the pier gives each rescue boat a shallow keel and a broad bow.
- The [rounded box implementation](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/geometries/RoundedBoxGeometry.js) limits the edge radius to fit the shortest dimension. I reserved those extra faces for visible turns such as the tram crowns, espresso machine and overhead extractor casings.

The [detail layer](../../src/world/maps/TidewayDetail.js) batches about 1.22 million triangles by finish into 12 tiled meshes. Each frame draws only the visible tile runs, and tiles beyond about 16 m draw a simplified copy instead (see [PERF.md](../PERF.md)). The clocks, extractor blades, conduit clips, lifeboats and café fittings use the existing navigation and collision layout. The digital departure board and analog clocks both show 19:42.

## Verification

Run `node tools/qa/map_routes.test.mjs tideway --all-starts` for spawns, routes, doors, stairs and asset checks.
The walkthrough crosses 12 doorways in both directions and checks 18 patrol positions.
It also walks from all 16 team starting positions to each of the three rotating objectives.
The two ranks of four start within 5.3 m of each other, behind the solid section of wall
between the exits. The 8.3 m windbreak keeps sprint jumps from clearing the edge of the deck.
Run `node tools/qa/map_views.mjs tideway` against
the shared Chromium runner for the concourse, ferry, upper walk, tram, kiosk and underpass.

In the original 1088 × 612 Medium review (capture `1797404731600_maps_tideway`), the six static
views used 77–109 draws. The subsequent Control round loaded both bakes. At the 15-second
sample both teams had reached the point. A single scripted round checks access and does
not establish team balance.

The painted metal uses Rob Tuytel’s [Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate)
(CC0), packed by [Super Shot](https://github.com/cktang88/super-shot/blob/f311312f3ef49bd9c01f3293ad11dccc538d7304/docs/textures.md).
One texture sample varies the paint and the width of its reflections over a 2.5 m repeat. Only
Tideway loads this texture.

## Night views, December 2026

These player-height views show the map as it ships: wet night, rain, open trams and
screen-space reflections. They were captured in Chromium at 1088 × 612 on Medium.
Select a frame for the full image.

| | |
| --- | --- |
| [![Tram platform](tideway/night/tramX.webp)](tideway/night/tramX.webp) Tram platform | [![Tram shelter](tideway/night/shelter.webp)](tideway/night/shelter.webp) Tram shelter |
| [![East forecourt](tideway/night/foreE.webp)](tideway/night/foreE.webp) East forecourt | [![Footway beside the tram](tideway/night/footway.webp)](tideway/night/footway.webp) Footway beside the tram |
| [![Inside the tram](tideway/night/inTram.webp)](tideway/night/inTram.webp) Inside the tram | [![Quay and curtain wall](tideway/night/quay.webp)](tideway/night/quay.webp) Quay and curtain wall |
| [![Promenade](tideway/night/prom.webp)](tideway/night/prom.webp) Promenade | [![Ferry berth](tideway/night/bollard.webp)](tideway/night/bollard.webp) Ferry berth |
| [![Concourse](tideway/night/concourse.webp)](tideway/night/concourse.webp) Concourse | [![West hall](tideway/night/concW.webp)](tideway/night/concW.webp) West hall |

## In-game views

These player-height views show the original terminal before the diagonal interchange.
They were captured in Chromium at 1088 × 612 on Medium.
Select a frame for the full image.

| | |
| --- | --- |
| [![Pier stairs](tideway/ferry.webp)](tideway/ferry.webp) Pier stairs | [![Departures hall](tideway/hall.webp)](tideway/hall.webp) Departures hall |
| [![Upper promenade](tideway/walk.webp)](tideway/walk.webp) Upper promenade | [![Tram street](tideway/tram.webp)](tideway/tram.webp) Tram street |
| [![Concourse café](tideway/kiosk.webp)](tideway/kiosk.webp) Concourse café | [![Lower promenade](tideway/underpass.webp)](tideway/underpass.webp) Lower promenade |
| [![Coffee counter](tideway/coffee.webp)](tideway/coffee.webp) Coffee counter | [![Tram platform](tideway/tramdoors.webp)](tideway/tramdoors.webp) Tram platform |
| [![East hall](tideway/eastlink.webp)](tideway/eastlink.webp) East hall | [![Tram cab](tideway/outertram.webp)](tideway/outertram.webp) Tram cab |
| [![Terminal clock](tideway/clock.webp)](tideway/clock.webp) Terminal clock | [![Upper pier](tideway/lifeboats.webp)](tideway/lifeboats.webp) Upper pier |

### Checking the geometry

The second frame uses neutral clay shading on opaque level meshes. See
[how to repeat this comparison](MODELING.md).

| | |
| --- | --- |
| [![In game](tideway/kiosk.webp)](tideway/kiosk.webp) In game | [![Geometry inspection](tideway/clay.webp)](tideway/clay.webp) Geometry inspection |
