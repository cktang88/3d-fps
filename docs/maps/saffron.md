# Saffron · Old town

[Player-height comparisons and prompts](SAFFRON_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#saffron)

[Compare the updated environment with the earlier build](SURFACES.md#saffron).

Three winding streets cross an 84 × 62 m hillside market. Each follows a different series of
S bends around projecting houses and into small plazas. The bell tower marks the central
fountain court. The upper windows above its double arches face the pottery alleys.

![Saffron routes from the navigation mesh](saffron.svg)

## Why these routes play differently

| Route | Crossing | How to read the street |
| --- | ---: | --- |
| Cistern walk | 119.3 m | Turn around the bath house and climb 2.8 m. The keeper’s house at the east end bends the street the other way. At the midpoint the bell stair descends to a tiled porch. |
| Fountain court | 111.7 m | The west gate turns north and the east gate turns south. Follow the lanterns under the upper flats, round the fruit stalls and take the double arches into the court. |
| Silk souk | 116.0 m | The west arcade sits three metres south of the east arcade. Cross the palm court between them or turn under the dye house to reach the fountain. |

Lengths are measured from one team courtyard to the other. Each team starts together under
a timber roof in two rows of four. The middle arch leads into the pottery lane. Signs above
the side arches point to the cistern and the market. Each side street turns behind a house
before joining the rest of town.

Beyond the courtyards there are two places to change streets. The bell stair meets the square east
of the tower, and the weaving room opens west of the fountain. The spice shops on either side
have recessed entrances and a solid party wall between the counters. The weavers’ delivery
court beyond the palms has a single entrance.

## References and decisions

- [Valve’s Dust II remaster](https://www.counter-strike.net/dust2/) discusses keeping character
  silhouettes legible, clearing corners and bringing daylight into tunnels. Compare the
  [courtyard](https://cdn.akamai.steamstatic.com/apps/csgo/images/dust2/small_screens/shot10b.jpg)
  with the [street approach](https://cdn.akamai.steamstatic.com/apps/csgo/images/dust2/small_screens/shot21b.jpg).
  In Saffron the strongest ornaments sit on upper storeys. Skylight gaps separate the two covered
  halls, and each walkable arch uses the curved underside of its visible mesh for collision.
- [Riot’s map gallery](https://playvalorant.com/en-us/maps/) describes Pearl’s compact center and
  longer wings, Ascent’s open contest for space and Split’s change of level. The raised
  route sits on the north side to free up the fountain loop and let the south use a closer
  series of turns.
- Riot used a tower and a basilica to orient players in
  [The Birth of Ascent](https://playvalorant.com/en-us/news/dev/the-birth-of-ascent/).
  [The Creation of Split](https://playvalorant.com/en-us/news/dev/the-creation-of-split/)
  describes an early tower that drew too much action away from the objectives. Saffron’s bell
  chamber is purely a landmark. The stair connects to the lower, exposed cistern walk.
- [Valve’s Nuke redesign](https://www.counter-strike.net/reintroducing_nuke) explains the effect of
  routes between floors and the area visible from an upper platform. The bell stair is a third way
  off the walk. The tower interrupts the direct view from its landing into the square.

## Procedural modelling references

- The [Three.js lathe example](https://github.com/mrdoob/three.js/blob/dev/src/geometries/LatheGeometry.js)
  shows how a radial profile produces a turned form. The workshop jugs have an outer profile,
  a rolled rim and an inner wall. The same technique shapes the limestone bowl and brass rings
  above the octagonal fountain.
- The [Three.js spline editor](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_spline_editor.html)
  demonstrates Catmull–Rom curves. The jug handles follow three points between the neck and shoulder.
  The water streams use points sampled from a falling arc and terminate at concentric ripples.
- [EZ-Tree’s procedural tree generator](https://github.com/dgreenheck/ez-tree/blob/main/src/lib/tree.js)
  separates branches from foliage and controls their detail independently. The palms use broad
  mature fronds with narrow folded leaves around each crown. Smaller sprays break up the lower
  planting and vary the outline from planter to planter.

The [town generator](../../src/world/maps/saffron.js), [adjoining houses](../../src/world/maps/SaffronQuarter.js) and
[detail meshes](../../src/world/maps/SaffronDetail.js) share the level’s surface scans.
One atlas holds the patterns for the rugs, shade cloth and merchant signs. The small reliefs,
earthenware and plants use six shared material batches. The game includes no downloaded
reference images or models from these projects.

## Checks

Run `node tools/qa/map_routes.test.mjs --all-starts saffron` to check both directions on
every route, the two turns between streets, and walks from all 16 team starts to each of
the three objectives. It also checks spawn clearance, sightlines, navigation, visibility
data and the overhead plan.

## In-game views

These player-height views show the earlier layout, captured in Chromium at 1088 × 612 on Medium.
Select a frame for the full image.

| | |
| --- | --- |
| [![Market arcade](saffron/arcade.webp)](saffron/arcade.webp) Market arcade | [![Bell tower](saffron/tower.webp)](saffron/tower.webp) Bell tower |
| [![Fountain court](saffron/stalls.webp)](saffron/stalls.webp) Fountain court | [![Market entrance](saffron/souk.webp)](saffron/souk.webp) Market entrance |
| [![Cistern terrace](saffron/terrace.webp)](saffron/terrace.webp) Cistern terrace | [![Eastern shops](saffron/eastcourt.webp)](saffron/eastcourt.webp) Eastern shops |
| [![North court](saffron/northback.webp)](saffron/northback.webp) North court | [![Bell stair](saffron/towerrear.webp)](saffron/towerrear.webp) Bell stair |

### Checking the geometry

The second frame uses neutral clay shading on opaque level meshes. See
[how to repeat this comparison](MODELING.md).

| | |
| --- | --- |
| [![In game](saffron/stalls.webp)](saffron/stalls.webp) In game | [![Geometry inspection](saffron/clay.webp)](saffron/clay.webp) Geometry inspection |

## Market walls

In the west alley, crossing the edge of a visibility cell used to hide the whole plaster wall behind the shutter. The east alley had the same problem behind the hanging rugs. Each pair below uses the same camera position before and after the repair.

| Before at `21699ef` | After |
| --- | --- |
| ![West shutter suspended in the alley](saffron/west-wall-before.webp) | ![West shutter and rugs on complete walls](saffron/west-wall-after.webp) |
| ![Rugs and lamps in front of a missing wall](saffron/east-wall-before.webp) | ![Rugs and lamps on the red wall](saffron/east-wall-after.webp) |

The renderer now checks these facades against the camera’s view without hiding entire streets based on a few sample points. The [regression test](../../tools/qa/saffron_visibility.test.mjs) crosses four cell boundaries in both directions and checks that the nearest wall or tile surface stays visible.
