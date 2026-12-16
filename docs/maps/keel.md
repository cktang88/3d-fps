# Keel · Arctic salvage yard

[Iceway before and after](JOINS.md#keel) · [Player-height comparisons and prompts](KEEL_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#keel)

[Compare the updated environment with the earlier build](SURFACES.md#keel).

An icebreaker is being dismantled in a frozen dry dock. Its exposed red ribs frame the
central yard. The raised deck lies north against the ice and the repair hall sits south,
slightly west of center. The outer walls enclose a 90 × 68 m yard. Ice and closed
service buildings narrow the yard to 47 m beside the crew rooms. Three long routes
run parallel to the ship.

![Keel crossings traced on the navigation mesh](keel.svg)

## Reading the yard

| Route | Length | Choices |
| --- | ---: | --- |
| Ice ridge | 118.1 m | From the west, follow the orange markers around the broken ice. The east stair has a clear approach. Cross the 3.4 m deck between the lift housings, or go underneath to score at Ridge. |
| Rib yard | 91.9 m | Follow the two bends inside the hull. Each side has two cuts between the ribs. The cuts on the north side face solid plating to the south, so crossing the shipway takes a turn. |
| Machine hall | 119.0 m | From the east, turn under the freight deck and around the transfer line. The west siding opens directly into the mill. Two loading bays lead back to the ship. |

Lengths follow the west-to-east paths on the plan. Each team starts together in an
open crew room. Two staggered rows of four face the exits. Beyond either door, turn
inward toward the ribs or outward for the ice ridge or mill. A steel screen and
canopy shield each opening from the yard and the winch shelters.

The nearest crane marks the end of the hull. Crossing from the ridge underpass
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

The shipyard uses original geometry and a shared atlas for door numbers and machine labels.
The beams use brushed steel under colored paint. The surviving hull sheets use the game's
weathered metal scan. Three public three.js examples informed the construction.

- The [terrain example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_terrain.html)
  combines several scales of noise. Keel subdivides the mountain triangles and samples noise in
  world coordinates to sculpt the slopes. Shared vertices smooth out the surface within each
  elevation band. The cliff combines inclined melt channels with horizontal layers of ice.
  The relief narrows above both climbable shelves to leave space for jumping.
- The [spline extrusion example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_extrude_splines.html)
  uses a tube around a curve. The winch cable follows a continuous 20-turn helix around the
  drum. The two indoor winches use more segments for close views. The cables on the deck
  and interior hook blocks curve through individual control points.
- The [shape extrusion example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_shapes.html)
  shows how bevels catch the light. The equipment panels and winch supports use
  [RoundedBoxGeometry](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/geometries/RoundedBoxGeometry.js)
  with one bevel segment. The wheel rims and bearing flanges use rings. All small fittings
  share material batches with the rest of the detail layer.

## Checks

Run `node tools/qa/map_routes.test.mjs keel` to check the shipping bakes and walk the
routes. Tests cross 14 doorways both ways and check 16 patrol destinations. Early
playtests found two ways to jump outside the yard, one via an ice shelf and another
over the west crew berths. Both are covered by regression tests. The ice boundary now
rises 12.2 m and the outer crew wall reaches 11 m.

`node tools/qa/spawn_sightlines.mjs 0.5 2 keel` checks long views into both crew
rooms. The half-meter scan tested 931,177 long views and 5,184 pairs of starting
positions with jitter. All 16 starts were clear beyond 45 m in this scan.
Round outcomes depend on the players and chosen mode.

## In-game views

These player-height views were captured in Chromium at 1088 × 612 on Medium.
Select a frame for the full image.

| | |
| --- | --- |
| [![Rib yard](keel/ribs.webp)](keel/ribs.webp) Rib yard | [![Ice ridge](keel/ridge.webp)](keel/ridge.webp) Ice ridge |
| [![Glacial shelf](keel/ice.webp)](keel/ice.webp) Glacial shelf | [![Under the ridge](keel/underdeck.webp)](keel/underdeck.webp) Under the ridge |
| [![Salvage winch](keel/winch.webp)](keel/winch.webp) Salvage winch | [![Machine hall](keel/hall.webp)](keel/hall.webp) Machine hall |
| [![Crew quarters](keel/crew.webp)](keel/crew.webp) Crew quarters | [![Hall exit](keel/millend.webp)](keel/millend.webp) Hall exit |

[View the ice wall from the north passage](keel/northshore.webp)

### Checking the geometry

The second frame uses neutral clay shading on opaque level meshes. See
[how to repeat this comparison](MODELING.md).

| | |
| --- | --- |
| [![In game](keel/winch.webp)](keel/winch.webp) In game | [![Geometry inspection](keel/clay.webp)](keel/clay.webp) Geometry inspection |
