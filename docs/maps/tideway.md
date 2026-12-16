# Tideway · Ferry terminal

[Player-height comparisons and prompts](TIDEWAY_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#tideway)

[Compare the updated environment with the earlier build](SURFACES.md#tideway).

A late sailing boards in the rain. The ferry and gantry cranes mark the north shore, the two
stopped trams mark the south, and the split-flap board hangs above the Control zone. The
playable area is 82 × 52 m. The ship, skyline and cranes sit outside the playable boundary.

![Tideway crossings traced on the navigation mesh](tideway.svg)

## The four crossings

| Route | Length | Choice at the midpoint |
| --- | ---: | --- |
| Promenade | 88.2 m | Take either staircase to the upper deck. The lift housing divides the landing and gaps in the parapet let players drop to ground level. |
| Quayside | 81.9 m | Follow the open terrace or cut through the covered space under the promenade. The terminal offers three doors and two low windows on this side. |
| Concourse | 88.0 m | Pass the coffee stand and ticket booth to reach the point. Staggered counter islands break the view between the end doors. |
| Tram lane | 86.2 m | Cross the glass shelter, take the platform beside the terminal or use the gap between the trams to reach the outer walkway. |

Lengths come from the west-to-east paths on the plan. The upper and lower paths share a footprint
along the water. The crossover beneath the deck continues through the center of the concourse
to the tram stop. The ends of the halls have staggered gates and banks of lockers to keep the
opening views short.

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
  repeat at the exits to help players navigate. The pier uses cyan light and the tram stop uses pink.

The signs share one original canvas texture. The screens, tram bodies, passenger ship,
gantries, shelter, kiosks, benches and cup details are built from geometry at level load.

## Procedural modeling references

- The [Three.js shapes example](https://threejs.org/examples/#webgl_geometry_shapes) and its [source](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_shapes.html) show how quadratic corners close a flat outline. The streetcars use two such outlines per side window for the rubber seal and tinted pane. A graded strip behind the existing wipers suggests the station lights reflected in the cab.
- The [Three.js lathe implementation](https://github.com/mrdoob/three.js/blob/dev/src/geometries/LatheGeometry.js) revolves a profile around a vertical axis. I drew separate sections for the café pendants, grinder and stacked cups. Stretching the hull and canopy profiles along the pier gives each rescue boat a shallow keel and a broad bow.
- The [rounded box implementation](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/geometries/RoundedBoxGeometry.js) limits the edge radius to fit the shortest dimension. I reserved those extra faces for visible turns such as the tram crowns, espresso machine and overhead extractor casings.

The [detail layer](../../src/world/maps/TidewayDetail.js) batches 62,332 triangles by finish into five meshes. The clocks, extractor blades, conduit clips, lifeboats and café fittings use the existing navigation and collision layout. The digital departure board and analog clocks both show 19:42.

## Verification

Run `node tools/qa/map_routes.test.mjs tideway` for spawns, routes, doors, stairs and asset checks.
The walkthrough crosses 20 doorways in both directions and checks 18 patrol positions.
The first pass exposed diagonal views into the outer gates and a jump over the glass from
the deck. The current layout extends the locker banks, shifts the outside starting positions
and raises the visible windbreak to 8.3 m. Run `node tools/qa/map_views.mjs tideway` against
the shared Chromium runner for the concourse, ferry, upper walk, tram, kiosk and underpass.

In the 1088 × 612 Medium review (capture `1797404731600_maps_tideway`), the six static
views used 77–109 draws. The subsequent Control round loaded both bakes. At the 15-second
sample both teams had reached the point. A single scripted round checks access and does
not establish team balance.

The painted metal uses Rob Tuytel’s [Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate)
(CC0), packed by [Super Shot](https://github.com/cktang88/super-shot/blob/f311312f3ef49bd9c01f3293ad11dccc538d7304/docs/textures.md).
One texture sample varies the paint and the width of its reflections over a 2.5 m repeat. Only
Tideway loads this texture.

## In-game views

These player-height views were captured in Chromium at 1088 × 612 on Medium.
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
