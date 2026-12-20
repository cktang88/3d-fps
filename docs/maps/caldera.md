# Caldera

[Station details and field checks](CALDERA_FIELD.md) · [Earlier player-height comparisons](CALDERA_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#caldera)

[Inspect cabinet details and maintenance wear](WEAR.md#caldera) · [Earlier surface pass](SURFACES.md#caldera)

A break in the basalt ridge lets daylight into this flash-steam station.
The twin blue generators stand below the skylight. The gallery overlooks
both drums from the north. The low boiler tunnel runs to the south.

![Caldera routes from both intakes](caldera.svg)

## Team rooms

Each team starts in a sheltered intake room in two staggered rows of four.
You face the nearer of two exits. Find the grille on the wall between
them. A control panel sits on one side and a round pressure gauge on
the other. Turn when you reach the cabinets just outside your exit.

| Exit | West team | East team |
| --- | --- | --- |
| Beside the control panel | Left for the gallery and Cold Run, right for the turbines | Right for the gallery and Cold Run, left for the turbines |
| Beside the pressure gauge | Right for the boiler, left for the turbines | Left for the boiler, right for the turbines |

## Four routes

On the way to Cold Run, the first gap in the cabinets leads to the
gallery stairs. Keep going past that gap for the cooling trench. From
the west, a short service tunnel cuts through the ridge. From the east,
the path bends north around an outdoor pump house.

On the way to the boiler, take the first gap for a shortcut under the
low ducts. Pass the pressure door to the turbines and follow the bend
to the central opening into the boiler tunnel. The second gap takes you
around the outside. From the east it leads straight to the first baffle.
From the west it turns south behind a full-height pump housing and
follows the steam pipes back toward the fans.

| Plan | Character | Connection |
| --- | --- | --- |
| A · Cold Run | Service tunnel, cooling trench and open cliff walk | Both openings in the south wall of the trench lead under the gallery. The passages meet at a single door into the hall. |
| B · High gallery | A 3.6 m high metal deck with offset switchgear cabinets | Two flights at each end lead back to the floor. Cross between the handrails on the level stretch halfway down. The turbine door is beneath the deck. |
| C · Turbine hall | An eight-sided hall with a skylight and two cylindrical generators | The wide openings with sloping upper corners lead to the relay rooms. The small plates on the pressure doors name the cooling bay and boiler house. |
| D · Boiler tunnel | A deep western return, low ducts and paired extractor fans | The opening in the north wall leads to a fork. Each branch reaches a different side of the turbine hall. |

Run `node tools/qa/map_routes.test.mjs --all-starts caldera` from the project
root to walk all four routes in both directions, cross the six connecting
doorways and four intake exits, and reach all three control areas from
each of the 16 team starts.
The test checks the ground floor, both [mid-level landings](CALDERA_FIELD.md#gallery-stairs-and-cooling-aisle) and the upper gallery independently.

The boiler control area sits 3.1 m east of the centre line. Including
the central connections, the mean shortest walk to the boiler is 53.5 m
from the west and 52.4 m from the east. The cold trench favours the west
at 49.1 m against 50.4 m from the east.

The earlier layout allowed a straight walk between all three control areas.
In `node tools/qa/lane_access.mjs caldera`, 22 of 138 probes can still change
lanes while moving at most two metres to either side, down from 89. All
remaining short links are at the outer intakes.

## Design references

- [EA’s Hagental Base overview in update 1.2.2.0](https://www.ea.com/games/battlefield/battlefield-6/news/battlefield-6-game-update-1-2-2-0)
  describes a close-quarters network below ground where passages can open up.
  Caldera uses permanent side links and changing ceiling heights so players
  can find a way out of the narrow sections without learning destructible walls.
- [Valve’s Nuke redesign](https://www.counter-strike.net/reintroducing_nuke)
  considers control of the rafters and the timing of movement between floors.
  Here the gallery has two ends, offset sight breaks and a route underneath.
- [Riot’s account of Ascent](https://playvalorant.com/en-us/news/dev/the-birth-of-ascent/)
  follows a three-lane plan through repeated tests of encounter distance,
  opening width and connections. The fourth route here overlaps another in
  plan view. Replay tests exercise the elevated and ground crossings separately.

The geometry, route plan and graphics are original. The small props and surface
textures use the existing [Ironline asset library](../ASSET_SOURCES.md).

## Machinery references

The [steam turbine generator photograph](https://commons.wikimedia.org/wiki/File:Modern_Steam_Turbine_Generator.jpg)
shows the scale of the casing beside a person, the rows of exposed fasteners
and the ribs around its bearing housing. Caldera uses those details on its
vertical drums. The inward faces carry one guarded cooling fan and one
operator panel each. From the outer aisle, look for the red-brown cable
bends and the locked ladder. The [generator hall study](CALDERA_FIELD.md#generator-hall-connections)
traces the connections and access route from the concrete plinth to
the inspection platform.

The Three.js [spline example](https://threejs.org/examples/webgl_geometry_extrude_splines.html)
and [extruded shapes example](https://threejs.org/examples/webgl_geometry_extrude_shapes.html)
show how to sweep a section along a curve and bevel edges. The generator
risers and cable bundles use short swept sections. Rounded edges catch
the gallery lights on the switch cabinets. The outer steel shield takes
impacts at the face of the plinth. The floor routes are unchanged.

## Earlier in-game views

These player-height views record an earlier build at 1088 × 612 on Medium
in Chromium. The large route signs, arrows and striped panels visible here
have since been removed. The two generator housings in these frames
also predate the new cooling guards and electrical terminals.
See the [field review](CALDERA_FIELD.md#installed-scale-and-purpose)
for current fittings and the [native resolution inspection](CALDERA_FIELD.md#what-emerged-at-native-resolution)
for measurements at eye level. Select a frame for the full image.

| | |
| --- | --- |
| [![High gallery](caldera/gallery.webp)](caldera/gallery.webp) High gallery | [![Turbine hall](caldera/turbines.webp)](caldera/turbines.webp) Turbine hall |
| [![West entrance](caldera/entry.webp)](caldera/entry.webp) West entrance | [![Basalt ravine](caldera/ravine.webp)](caldera/ravine.webp) Basalt ravine |
| [![Boiler tunnel](caldera/boiler.webp)](caldera/boiler.webp) Boiler tunnel | [![Generator drum](caldera/drum.webp)](caldera/drum.webp) Generator drum |
| [![Heat exchangers](caldera/eastcold.webp)](caldera/eastcold.webp) Heat exchangers | [![West boiler bend](caldera/westboiler.webp)](caldera/westboiler.webp) West boiler bend |
| [![Gallery underside](caldera/undergallery.webp)](caldera/undergallery.webp) Gallery underside | [![South passage](caldera/backhall.webp)](caldera/backhall.webp) South passage |

### Checking the geometry

The second frame uses neutral clay shading on opaque level meshes. See
[how to repeat this comparison](MODELING.md).

| | |
| --- | --- |
| [![In game](caldera/drum.webp)](caldera/drum.webp) In game | [![Geometry inspection](caldera/clay.webp)](caldera/clay.webp) Geometry inspection |
