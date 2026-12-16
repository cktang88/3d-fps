# Orchard

[Player-height comparisons and prompts](ORCHARD_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#orchard)

[Compare the current game, earlier frames and photographic targets](ORCHARD_REVIEW.md).
[Open the reference images and prompts](ORCHARD_PHOTO.md) or [see the earlier surface pass](SURFACES.md#orchard).

An outer walk circles the hilltop winery, climbing the stairs to the cellar
loft in the north and winding between the grape rows in the south. The
estate buildings enclose a smaller octagonal court around the hand press.
Each team starts together under a timber canopy in its own courtyard.
Two carriage entrances lead around the garden walls. Green boards point to
the cellar and red boards to the vines. In Control, each crossing has its
own capture zone.

![Orchard routes around the wine court](orchard.svg)

| Crossing | Tested route | How it plays |
| --- | ---: | --- |
| Cellar loft | 78.9 m | Climb either staircase to the 3 m gallery. A low vaulted passage connects the barrel store beneath it to the court. |
| Wine court | 69.3 m | Round the staggered corners of the two wings and cross between the olive trees. The oak doors behind the press are closed. |
| Vine arbour | 78.0 m | Follow the trellises past the tasting counter. Two vaulted passages lead back toward the court on either side of the press. |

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
  the play space. The cellar uses a pair of hanging lanterns to light its
  back wall. Raised plantings and flags mark the turns above eye level.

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
  the curvature of the glass. The copper fruit dish has a shallow centre
  and rolled rim. Two bunches of grapes taper along separate stems.
* [Three.js TubeGeometry](https://github.com/mrdoob/three.js/blob/dev/src/geometries/TubeGeometry.js)
  carries a ring along a curve. The press thread follows a continuous helix,
  the tap bends down from the basket and the vine tendrils curl around their
  supports. The detail layer combines these parts by surface for rendering.

## In-game views

These earlier views show the original winery before the new gates and
team courtyards. They were captured in Chromium at 1088 × 612 on Medium.
Select a frame for the full image.

| | |
| --- | --- |
| [![Wine court](orchard/chateau.webp)](orchard/chateau.webp) Wine court | [![Loft gallery](orchard/loft.webp)](orchard/loft.webp) Loft gallery |
| [![Vine arbour](orchard/arbour.webp)](orchard/arbour.webp) Vine arbour | [![Tasting bench](orchard/harvest.webp)](orchard/harvest.webp) Tasting bench |
| [![Hand press](orchard/press.webp)](orchard/press.webp) Hand press | [![Barrel cellar](orchard/cellar.webp)](orchard/cellar.webp) Barrel cellar |
| [![Estate entrance](orchard/entry.webp)](orchard/entry.webp) Estate entrance | [![East stair](orchard/eastloft.webp)](orchard/eastloft.webp) East stair |

### Checking the geometry

The second frame uses neutral clay shading on opaque level meshes. See
[how to repeat this comparison](MODELING.md).

| | |
| --- | --- |
| [![In game](orchard/press.webp)](orchard/press.webp) In game | [![Geometry inspection](orchard/clay.webp)](orchard/clay.webp) Geometry inspection |
