# Keel · Arctic salvage yard

[Player-height comparisons and prompts](KEEL_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#keel)

[Compare the updated environment with the earlier build](SURFACES.md#keel).

An icebreaker is being dismantled in a frozen dry dock. Its exposed red ribs frame the
central yard. The raised deck lies north against the ice and the repair hall sits south,
slightly west of center. The yard measures 90 × 68 m between its outer walls.

![Keel crossings traced on the navigation mesh](keel.svg)

## Reading the yard

| Route | Length | Choices |
| --- | ---: | --- |
| Ice ridge | 93.7 m | Take the wide stairs up to the 3.4 m deck, pass beneath it to reach the Ridge site, or go around the ice shelves. A third stair at the west rib leads directly down to the shipway. |
| Rib yard | 103.3 m | The two surviving sections of hull form opposite bends. Cross the open slipway at the point, duck behind the low trestles or take a side opening to leave the hull early. |
| Machine hall | 92.3 m | Follow the floor markings between the winches, loop through the work bays, or go outside along the south wall. Both long walls have three open doors and a low window. |

Lengths follow the west-to-east lines on the plan. The west and east crew berths each have
five gates. Staggered screens outside the gates keep the first turn short. The two cranes
are offset so the nearer crane marks the entrance on that side of the hull. The long
crossing from the ridge underpass to the machine hall goes through all three Control sites.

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
routes. Tests cross 18 doorways both ways and check 16 patrol destinations. Early
playtests found two ways to jump outside the yard, one via an ice shelf and another
over the west crew berths. Both are covered by regression tests. The ice boundary now
rises 8.7 m and the outer crew wall reaches 11 m.

`node tools/qa/spawn_sightlines.mjs 0.5 2 keel --ffa` checks long views into the team and FFA starts
and pairs of spawn positions with jitter. The half-meter scan tested 2,942,191 long
views and 27,864 spawn combinations. All 32 pads were clear beyond 45 m in this scan. These checks measure access and visibility.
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
