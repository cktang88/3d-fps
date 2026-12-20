# Orchard

[Current field notes and measured checks](ORCHARD_FIELD.md) · [Route plan](orchard.svg)

For earlier builds see the [player-height study](ORCHARD_REVIEW.md),
[reference images and prompts](ORCHARD_PHOTO.md),
[independent review](PHOTO_REVIEW.md#orchard) and
[surface study](SURFACES.md#orchard).

The outer walk climbs to the cellar loft in the north. On the west side
it runs past the tasting counter, while the east side follows the cart road
around the cooperage. Two oak tuns mark the turn at the far end of the
yard. The winery buildings enclose a smaller octagonal court around the
hand press.

Each team starts together under a timber canopy in its own courtyard.
Two carriage entrances lead around the garden walls. Follow the stone steps
to the loft or stay at ground level for the cellar. Follow the trellises
to the vines. In Rotating Control, each crossing has its own capture zone.

![Orchard routes around the wine court](orchard.svg)

| Crossing | Tested route | How it plays |
| --- | ---: | --- |
| Cellar loft | 78.9 m | Climb either staircase to the 3 m gallery. A low vaulted passage connects the barrel store beneath it to the court. |
| Wine court | 69.3 m | Round the staggered corners of the two wings and cross between the olive trees. The oak doors behind the press are closed. |
| Vine arbour | 96.0 m | Walk past the tasting counter, turn south at the grape rows and pass the oak tuns. Follow the shaded loading arcade back to the gate. |

The west vault opens beside the trellises. From the east courtyard,
the inner route through the opposite vault reaches the arbour in
40.9 m on average. Taking the cart road around the tuns instead covers
52.9 m. The longer route approaches the grape rows from the south.

In Rotating Control, the west team has the shorter walk to the loft
and the east team reaches the arbour sooner. The following distances
average the navigation paths from all eight starts on each side.

| Objective | West | East |
| --- | ---: | ---: |
| Wine Court | 33.4 m | 33.7 m |
| Cellar Loft | 38.3 m | 42.7 m |
| Vine Arbour | 44.7 m | 40.9 m |

## Design references

* [Call of Duty, Estate map guide](https://www.callofduty.com/guides/multiplayer-maps/call-of-duty-modern-warfare-iii-play-maps-core-multiplayer-map-guide-estate).
  Estate's lodge dominates the skyline, but several other points of interest
  pull players outside. Orchard pairs a visible chateau with a tasting
  counter and grape rows on the opposite edge.
* [Riot Games, The Creation of Split](https://playvalorant.com/en-us/news/dev/the-creation-of-split/).
  Riot moved overlooks away from the attacking start and connected them more
  directly to the sites. Here the loft looks into the court. The entry courts
  have their own walls, and the lower crossing stays open beneath the loft.
* [Valve, The Return of Dust II](https://www.counter-strike.net/dust2).
  Valve brought light into dark tunnels and moved distracting details outside
  the play space. Two shaded work lights hang above the handling aisles
  in the cellar. Outside, planted piers and vine canopies frame the turns.

## Traversal checks

The first vineyard wall could be cleared by a sprint jump followed by an
automatic mantle. A taller planted boundary closes that exit. Run
`node tools/qa/map_routes.test.mjs orchard --all-starts` to replay the
jump, cross all three routes and nine doorways in both directions, and walk
from every home pad to each capture zone. The plan above comes from that
same test.

## Modelling notes

* [EZ-Tree branch construction](https://github.com/dgreenheck/ez-tree/blob/main/src/lib/tree.js)
  shows how varying a branch's orientation at each section breaks up a regular
  silhouette. The olive trees here use curved limbs with smaller forks that
  terminate within the crown. The cypress crowns get tapered sprays of
  needles. Lobed grape leaves and narrow olive leaves share a cutout atlas.
* [Three.js LatheGeometry](https://github.com/mrdoob/three.js/blob/dev/src/geometries/LatheGeometry.js)
  revolves a section around its vertical axis. The tasting bottles use a
  profile through the base, shoulders, neck and lip. The paper label follows
  the curvature of the glass. The bronze fruit dish has a shallow centre
  and rolled rim. Two bunches of grapes rest on the flat base.
* [Three.js TubeGeometry](https://github.com/mrdoob/three.js/blob/dev/src/geometries/TubeGeometry.js)
  carries a ring along a curve. Each sampling tap bends down from a tun
  and vine tendrils curl away from the canes. At the press, a helical
  screw drives the oak follower. A sloping channel carries the juice
  from under the basket to a pail on the grate.

## Archived in-game views

These views predate the new gates, team courtyards and working equipment.
Signs, lighting and furniture have changed. The captures used Chromium
at 1088 × 612 on Medium. Select a frame for the full image.

| | |
| --- | --- |
| [![Wine court](orchard/chateau.webp)](orchard/chateau.webp) Wine court | [![Loft gallery](orchard/loft.webp)](orchard/loft.webp) Loft gallery |
| [![Vine arbour](orchard/arbour.webp)](orchard/arbour.webp) Vine arbour | [![Tasting bench](orchard/harvest.webp)](orchard/harvest.webp) Tasting bench |
| [![Hand press](orchard/press.webp)](orchard/press.webp) Hand press | [![Barrel cellar](orchard/cellar.webp)](orchard/cellar.webp) Barrel cellar |
| [![Estate entrance](orchard/entry.webp)](orchard/entry.webp) Estate entrance | [![East stair](orchard/eastloft.webp)](orchard/eastloft.webp) East stair |

### Checking the geometry

The second archived frame uses neutral clay shading on opaque level meshes. See
[how to repeat this comparison](MODELING.md).

| | |
| --- | --- |
| [![In game](orchard/press.webp)](orchard/press.webp) In game | [![Geometry inspection](orchard/clay.webp)](orchard/clay.webp) Geometry inspection |
