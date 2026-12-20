# Tideway · Ferry terminal

[Terminal and departures](TIDEWAY_FIELD.md) · [Harbour and trams](TIDEWAY_HARBOUR_FIELD.md) · [Street and shops](TIDEWAY_STREET_FIELD.md)

[Earlier player-height comparisons](TIDEWAY_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#tideway) · [Surface studies](SURFACES.md#tideway)

At 20:12, Stella Nord is still alongside Pier 06 in the rain. The 20:15 sailing for
Dune Pier is delayed until 20:40 and the boarding doors are shut. The ferry and cranes
mark the north shore. Two stopped trams mark the south. The split-flap departures board
hangs over the central Control zone. The playable area is 82 × 52 m. The ship, covered
passenger link, skyline and cranes sit outside the playable boundary.

![Tideway crossings traced on the navigation mesh](tideway.svg)

North is up on the plan. In world coordinates east is increasing x and north is
decreasing z. Each team starts in a lobby with two doors onto the forecourt. Choose
the cooler light at the north end for the quay or the warmer light at the south end
for the trams. For the main concourse, leave the west lobby by its south door or
the east lobby by its north door. After the forecourt, follow the
[ribbed floor inlay](TIDEWAY_FIELD.md#tactile-joints) from the entrance mat through
the clock room. The studded squares mark turns and the ends of the inlay.

## The four crossings

| Route | Length | What to look for |
| --- | ---: | --- |
| Promenade | 90.7 m | Take either staircase to the upper deck. Pass the lift housing on its landward side. The quay remains accessible underneath. |
| Quayside | 91.7 m | From the west, turn through the old ticket office and out to the pier. From the east, follow the water past the baggage annex, then turn inland toward the covered walk. |
| Concourse | 92.1 m | Follow the angled shopfronts through the clock rooms. Cross diagonally beneath the departures board between the café and the ticket booth. |
| Tram lane | 94.0 m | From the west, take the shop side of the west car. Cross between the inward-facing cabs with red tail lamps, then follow the platform side of the east car. |

Lengths refer to the west-to-east paths drawn on the plan. Two diagonals meet under
the board. The central stretch between the clock rooms runs northwest to southeast.
The other diagonal connects the covered quay entrance at x 3.1 to the tram exit at
x −3.1. The glazed information desk screens the northern approach. The ticket
machines and bench screen the southern one. To change platforms outside, go round
either end of the terminal.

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
  two exterior routes without taking either staircase. The café identifies the west
  half of the concourse. The three sales windows mark the east.
- [Riot’s design history of Ascent](https://playvalorant.com/en-us/news/dev/the-birth-of-ascent/)
  shows how the designers tested openings, route connections and views during the
  [playable blockout](https://cmsassets.rgpub.io/sanity/images/dsfx7636/news_live/8199f052dd49a158797675d18e435f263a402cd3-1920x1080.jpg).
  The hall board hangs from the centre truss with its lower edge 3.07 m above the floor.
  The building's orientation, the floor inlay and the different light at each end of
  the lobbies help players navigate. Look for service information at the counter,
  machines, boarding doors and stop.

The hall, tram and ferry share [one timetable](../../src/world/maps/TidewayService.js).
Prints and displays use packed textures. The ship's name follows its curved hull in
geometry. The opening hours, ticket prices and service notices have separate jobs.
The sales windows and café closed at 20:00. The machines remain lit.

## Tram street

The two cars stand on one embedded track. At each end a recessed buffer stop
guards a pair of folding rail doors in the brick terrace. The contact wire
passes through the centre seal. Both ends stay closed during play. Walk along
the south footway past the laundry, Harbour Mart, the noodle bar, the shuttered
pharmacy and its ATM, the fenced substation and Pier Grill. The track runs
between the shops and the raised platform.

At the 20:12 bulletin, the east car, 2741 on platform A, is boarding for
Junction via Palace and Victoria at 20:14. The west car, 2716 on B, is due to
leave for Old Port via East Bank at 20:21. Headlights face the outer rail
doors. The two cabs facing the centre of the street show red tail lamps.

Board either 15.10 m car through one of its three 1.30 m platform doors. The
west car also opens onto the raised pavement. The street side of the east
car stays closed beside the fence. The aisles run between single seats.
Side windows give firing positions above the solid lower body. One two-sided
stop display hangs in each car, with a route diagram beside each cab.

Wet reflections of the shop windows, fascias, car windows, headlamps and tail lamps
are drawn analytically in the platform, road and footway shaders. They use no extra
render pass.

The [VarioLF](https://cs.wikipedia.org/wiki/VarioLF) and other
[low-floor trams](https://en.wikipedia.org/wiki/Low-floor_tram) informed the
proportions and cab. See the [vehicle notes](TIDEWAY_HARBOUR_FIELD.md#follow-the-night-line)
for the rail doors, [buffer stops](https://en.wikipedia.org/wiki/Buffer_stop),
contact wire and differences from the reference cars.

## Night lighting

Tideway is always a wet night. [Conditions](../../src/world/Conditions.js) fixes the
time and weather for this map. Only a few point lights can be live at once.
The engine combines stored lamp light with probes and a camera meter.

- **Lamp irradiance bake** ([LampBake.js](../../src/world/LampBake.js)).
  [Emitters.js](../../src/world/Emitters.js) gathers static light sources into
  virtual point lights, or lamps. The bake sums them into a 1 × 0.5 × 1 m grid.
  Each cell stores the first two spherical-harmonic bands
  of the light arriving there (an L1 irradiance volume, as in
  [Ramamoorthi and Hanrahan](https://cseweb.ucsd.edu/~ravir/papers/envmap/envmap.pdf)).
  Every lit material samples the grid as indirect diffuse. Light stays on its own side
  of the interior volumes. Live copies of the baked lamps add only their highlight, so
  no surface is lit twice. The cache can reuse a bake when its inputs match.
- **Reflection probes** ([SceneProbes.js](../../src/render/SceneProbes.js)). After the
  shaders compile, eight cube maps cover nine regions of the finished level.
  The street, harbour, two forecourts, two lobbies and hall each have a separate
  capture. Both saloons use the west car's capture, mirrored for the east car.
  The engine lights each face with the nearest lamps and stores the prefiltered
  results in one atlas.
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
- **Exposure meter** ([Level.js](../../src/world/Level.js)). The meter samples the
  lamp grid 40 cm below the eye and at four more points 2.5 m out. In a room
  it clamps those points to the walls. Turning toward a lamp leaves the
  reading unchanged. Stepping into the street changes it gradually. The low
  pale saloons use 0.8 times the indoor base exposure, the lobbies use 0.9 and
  the high hall uses 1.0. The camera also eases the fog density to 30% indoors.
  A jump of more than 1.5 m in a frame snaps both settings to their new targets.
- **Tone curve** ([Level.js](../../src/world/Level.js), the grade in
  [CameraGrade.js](../../src/render/CameraGrade.js),
  [Renderer.js](../../src/render/Renderer.js)). The night profile multiplies
  the meter's scene exposure by 10.56 before developing the linear image.
  The white scale is 1.064. The response leaves black at zero and compresses
  the color vector near the display limit to retain detail in saturated
  paint and signs. See [the measurements and LUT](../CAMERA_COLOR.md).
  Once the probes have captured, the lamp glass
  and tubes (`detail-light`) show at 2.5 times their level value, since in a night
  photograph they sit far above the lit walls. The bake, the halos and the probes
  keep the level's own values. Bloom takes only radiance over 1.6 (lamp glass and
  tubes), at strength 0.3 and radius 0.45, so the glow stays tight and lays no
  veil over the dark.
- **Sky and haze** ([Level.js](../../src/world/Level.js) `NIGHT_SKY`,
  [Conditions.js](../../src/world/Conditions.js) `NIGHT`,
  [LevelEnv.js](../../src/world/LevelEnv.js)). The sky is overcast, orange-grey and
  brightest at the horizon, darkening to the zenith. Its cloud base is a plane
  about half a kilometre up, drifting. Cloud masses a few hundred metres across
  with ragged edges are lit from below, and darker gaps show between them. The haze
  is 0.01 per metre near the ground and thins with height. Within 40 m the
  lamp bake lights it, with a forward lobe, so a lamp seen through the rain wears a
  glow. Beyond that the haze holds the skyglow alone, the colour of the sky's
  horizon, so far towers keep dark silhouettes with lit windows against the sky.
  The hemisphere fill is skyglow at a few per cent of the lamps' irradiance (0.6).

[LampHalos.js](../../src/render/LampHalos.js) draws scattered light around
outdoor lamp heads, cones of lit rain beneath them and splash spray over the
pavement. A roof reduces the glow. Indoor lamps and the still air of the
saloon and hall are excluded from the rain effects.

The rain in [Weather.js](../../src/world/ambience/Weather.js) follows night
street photographs from the pakutaso free stock library.

- An overhead depth pass samples rain cover every 12.5 cm across the bake.
  It includes glass canopies, tram roofs and lamp shades, even outside the
  camera's visible area. Invisible light volumes let the rain through.
- Lamp irradiance at the drop, divided by π, sets its basic brightness. Rain
  stands out near windows and just beyond the lit edges of the canopies. The
  directional part of the bake gives a glint when the eye sees a drop against a
  lamp. Drops against the night sky stay dark.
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
- Drips fall from canopy edges below 4.6 m and along the level's
  `dripLines` (`[x0, z0, x1, z1, y]`). Each point lets a drop go every second or
  two. It falls under gravity and splashes where it lands. In heavier rain about
  one point in ten forms a steady strand with a drop every 0.08 to 0.2 s, drawn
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

The [detail layer](../../src/world/maps/TidewayDetail.js) batches geometry by
finish. Visibility and distance determine which tiles to draw and where to use
simpler geometry (see [PERF.md](../PERF.md)). The clock hands advance from 20:12
as the match runs. The departure board retains 20:12 as its last update time.

## Verification

Run `node tools/qa/map_routes.test.mjs tideway --all-starts` for spawns, routes, doors, stairs and asset checks.
The walkthrough crosses 12 doorways in both directions and checks 18 patrol positions.
It also walks from all 16 team starting positions to each of the three rotating objectives.
The two ranks of four start within 5.3 m of each other, behind the solid section of wall
between the exits. A 1.10 m galvanised rail marks the quay edge. The movement
boundary behind it extends to 8.3 m to contain sprint jumps from the promenade.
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

## Earlier night views, December 2026

These archived player-height views predate the current service, smaller lettering,
rail doors and equipment. Several large arrows, advertisements and repeated
direction signs in these frames have since been removed. For current checks use
the [harbour poses](TIDEWAY_HARBOUR_FIELD.md#reproduce-the-checks) and
[street poses](TIDEWAY_STREET_FIELD.md#repeating-the-street-inspection).
The archive was captured in Chromium at 1088 × 612 on Medium.

| | |
| --- | --- |
| [![Tram platform](tideway/night/tramX.webp)](tideway/night/tramX.webp) Tram platform | [![Tram shelter](tideway/night/shelter.webp)](tideway/night/shelter.webp) Tram shelter |
| [![East forecourt](tideway/night/foreE.webp)](tideway/night/foreE.webp) East forecourt | [![Footway beside the tram](tideway/night/footway.webp)](tideway/night/footway.webp) Footway beside the tram |
| [![Inside the tram](tideway/night/inTram.webp)](tideway/night/inTram.webp) Inside the tram | [![Quay and curtain wall](tideway/night/quay.webp)](tideway/night/quay.webp) Quay and curtain wall |
| [![Promenade](tideway/night/prom.webp)](tideway/night/prom.webp) Promenade | [![Ferry berth](tideway/night/bollard.webp)](tideway/night/bollard.webp) Ferry berth |
| [![Concourse](tideway/night/concourse.webp)](tideway/night/concourse.webp) Concourse | [![West hall](tideway/night/concW.webp)](tideway/night/concW.webp) West hall |

## Original terminal archive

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
