# Keel · Arctic salvage yard

[Current field notes and measurements](KEEL_FIELD.md) · [Equipment and route checks](KEEL_FIELD.md#repeat-the-inspection)

Earlier studies include [the iceway comparison](JOINS.md#keel), [player-height views and prompts](KEEL_PHOTO.md), [the independent review](PHOTO_REVIEW.md#keel) and [the surface study](SURFACES.md#keel).

An icebreaker is being dismantled in a frozen dry dock. Its exposed red ribs frame the
central yard. The raised deck lies north against the ice and the repair hall sits south,
slightly west of center. The outer walls enclose a 90 × 68 m yard. Ice and closed
service buildings narrow the yard to 47 m beside the crew rooms. Three long routes
run parallel to the ship.

![Keel crossings traced on the navigation mesh](keel.svg)

## Reading the yard

| Route | Length | Choices |
| --- | ---: | --- |
| Ice ridge | 118.1 m | From the west, follow the cable to the light at the bend in the broken ice. Turn right and follow the gap back to the stair. On the 3.4 m deck pass north of the west drive and south of the east drive. The covered path below leads to Ridge. |
| Rib yard | 91.9 m | Follow the two bends inside the hull. Each side has two cuts between the ribs. The cuts on the north side face solid plating to the south, so crossing the shipway takes a turn. |
| Machine hall | 119.0 m | From the east, turn under the freight deck and around the transfer line. The west siding opens directly into the mill. To return to the ship, take either loading bay beside the closed central shutter. Round the east end of the red screen if you take the covered bay. |

Lengths follow the west-to-east paths on the plan. Each team starts together in an
open crew room. Two staggered rows of four face the exits. Beyond either door, turn
inward toward the ribs or outward for the ice ridge or mill. A steel screen and
canopy shield each opening from the yard and the winch shelters.

The two yellow crane towers stand just beyond the ends of the hull. Crossing from the ridge underpass
to the machine hall takes you through all three Control sites. Ridge is 2.6 m east
of the centerline and Machine Hall is 2.6 m west of it.

Across the eight starts in each room, the east team averages 54.1 m to Ridge
and the west team 61.3 m. The west team averages 52.6 m to Machine Hall and the
east team 61.2 m. Both teams average 43.1 m to Rib Yard. These distances follow
the navigation mesh to each scoring center.

## References

- [Modern Warfare III’s Sub Base guide](https://www.callofduty.com/guides/multiplayer-maps/call-of-duty-modern-warfare-iii-play-maps-core-multiplayer-map-guide-sub-base)
  contrasts the dock with the covered southern warehouse and its elevated walk.
  In the [dry dock](https://imgs.callofduty.com/content/dam/atvi/callofduty/cod-touchui/blog/guides/mwiii/maps/sub-base/environment/COD-PLAY-MAPS-CORE-SUB_BASE-001A.jpg),
  yellow crane silhouettes stand out against dark decking and pale snow.
  The [quayside](https://imgs.callofduty.com/content/dam/atvi/callofduty/cod-touchui/blog/guides/mwiii/maps/sub-base/environment/COD-PLAY-MAPS-CORE-SUB_BASE-001D.jpg)
  has several levels of industrial buildings. Keel puts its elevated path along the
  ice and uses the low, warm-lit hoists to identify the covered crossing at the other end.
- [Riot’s Icebox gallery](https://playvalorant.com/en-us/maps/#icebox) shows how
  [ice, steel and numbered portals](https://cmsassets.rgpub.io/sanity/images/dsfx7636/news/91422206c56df7177495b96a26021d6379de8079-1980x1083.jpg?accountingTag=VAL)
  divide the space into landmarks. In the
  [view from inside a loading bay](https://cmsassets.rgpub.io/sanity/images/dsfx7636/news/95764641b4f4c15ed7537302988685f18dfd03b3-1980x1083.jpg?accountingTag=VAL)
  the entrance frames an exposed route. Keel uses the mill doors and the gaps
  between the ribs to frame views of the next crossing.

## Modeling notes

The shipyard uses original geometry and one atlas for cargo codes, locker tags,
instrument faces and machine labels. The crew openings and mill entrances have bare lintels.
The beams use brushed steel under colored paint. The surviving hull sheets use the game's
weathered metal scan. Three public three.js examples informed the construction.

- The [terrain example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_terrain.html)
  combines several scales of noise. Keel builds one continuous fjord skyline and shares
  normals along the seams between its 32 sectors. Closer to the yard, the snow laps over
  an excavated rock face. Two cold freight units stand on levelled pads along the north
  cut. Their doors face the lower loading ledges, with a maintenance aisle behind each
  cooling unit. See the [angle and clearance checks](KEEL_FIELD.md#arctic-horizon-and-cold-freight).
- The [spline extrusion example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_extrude_splines.html)
  uses a tube around a curve. Each winch has a [54-turn winding](../../src/world/maps/KeelDetail.js)
  with a 52 mm pitch. The four outdoor drums are stationary. The two indoor drums
  rotate inside fixed bearing housings. The cable at the bend in the ice hangs
  between clips and terminates at the work light.
- The [shape extrusion example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_shapes.html)
  shows how bevels catch the light. The equipment panels and winch supports use
  [RoundedBoxGeometry](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/geometries/RoundedBoxGeometry.js)
  with one bevel segment. The wheel rims and bearing flanges use rings. All small fittings
  share material batches with the rest of the detail layer.

## Checks

Run `node tools/qa/map_routes.test.mjs --all-starts keel` to check the shipping bakes and walk the
routes. Tests cross 14 doorways both ways and check 16 patrol destinations. Early
playtests found two ways to jump outside the yard, one via an ice shelf and another
over the west crew berths. Both are covered by regression tests. The ice boundary now
rises 12.2 m and the outer crew wall reaches 11 m.

`node tools/qa/spawn_sightlines.mjs 0.5 2 keel` checks long views into both crew
rooms. The half-meter scan tested 931,177 long views and 5,184 pairs of starting
positions with jitter. All 16 starts were clear beyond 45 m in this scan.
Round outcomes depend on the players and chosen mode.

With the shared QA runner active, `node tools/qa/traverse.mjs keeldrive --file=tools/qa/keel_descent.json`
follows the [west drive route](../../tools/qa/keel_descent.json) around the casing,
looks down at the outer edge and turns into shelter. Append `--trace` to record
the 232 simulation frames without capturing images.

## Earlier in-game views

These Chromium captures at 1088 × 612 on Medium preserve the original yard.
The numbered route boards, warning banners and glowing stair lights in the
gallery have since been removed. Use the [current route plan](#reading-the-yard)
and [field notes](KEEL_FIELD.md) for navigation. Select a frame for the full image.

| | |
| --- | --- |
| [![Rib yard](keel/ribs.webp)](keel/ribs.webp) Rib yard | [![Ice ridge](keel/ridge.webp)](keel/ridge.webp) Ice ridge |
| [![Glacial shelf](keel/ice.webp)](keel/ice.webp) Glacial shelf | [![Under the ridge](keel/underdeck.webp)](keel/underdeck.webp) Under the ridge |
| [![Salvage winch](keel/winch.webp)](keel/winch.webp) Salvage winch | [![Machine hall](keel/hall.webp)](keel/hall.webp) Machine hall |
| [![Crew quarters](keel/crew.webp)](keel/crew.webp) Crew quarters | [![Hall exit](keel/millend.webp)](keel/millend.webp) Hall exit |

[Original ice wall from the north passage](keel/northshore.webp)

### Earlier geometry comparison

The second frame uses neutral clay shading on the original opaque level meshes. See
[how to repeat this comparison](MODELING.md).

| | |
| --- | --- |
| [![Original in-game winch](keel/winch.webp)](keel/winch.webp) Original winch | [![Original clay winch](keel/clay.webp)](keel/clay.webp) Original geometry |
