# Caldera

[Player-height comparisons and prompts](CALDERA_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#caldera)

[Inspect cabinet details and maintenance wear](WEAR.md#caldera) · [Earlier surface pass](SURFACES.md#caldera)

A flash-steam power station carved into a ridge of columnar basalt. The paired
generators are the visual anchor. A break in the mountain roof lights their
upper drums. Each leads to a different part of the station. Blue marks the
outdoor heat exchangers, yellow the turbine hall, red the low boiler tunnel.

![Caldera routes from both intakes](caldera.svg)

## Team rooms

Each team starts together in a sheltered intake room. The eight positions
form two staggered rows of four. You face the nearer of two exits.
The blue sign points toward the cooling trench and the red sign toward
the boiler. Turn inward behind either relay bank to reach the turbines.

## Four routes

From the west intake, take the blue door for the short service tunnel
through the base of the ridge. From the east, the same blue route bends
north around an outdoor pump house. The lower red route
reverses that advantage. The east approach leads straight to the first
boiler baffle. The west approach turns south behind a full-height pump
housing and follows the steam pipes back toward the fans.

Two cold passages meet under the gallery. On the other side of the hall
two passages converge at the boiler entrance. The outer intakes connect
the routes at both ends.

| Crossing | Character | Connection |
| --- | --- | --- |
| Cold Run | A covered service tunnel west of the trench and an open cliff walk to the east | Take either blue door and follow the wall to the central passage under the gallery. |
| Gallery | A 3.6 m high metal deck with offset switchgear cabinets | Stairs at both ends lead back to the lower floor. |
| Turbines | An eight-sided hall with a skylight and two cylindrical generators | The west and east entrances pass through covered relay rooms. |
| Boiler | A deep western return, low ducts and paired extractor fans | The central red door opens onto a fork. Each branch leads to a different side of the turbine hall. |

Run `node tools/qa/map_routes.test.mjs --all-starts caldera` from the project
root to walk all four routes in both directions, cross the six connecting
doorways and four intake exits, and reach all three control areas from
each of the 16 team starts.
The test checks the upper gallery and the ground floor independently.

The boiler control area sits 3.1 m east of the centre line. Including
the central connections, the mean shortest walk to the boiler is 53.5 m
from the west and 52.6 m from the east. The cold trench favours the west
at 49.0 m against 50.4 m from the east.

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
vertical drums. Each housing sits on a concrete plinth with inspection
grilles, a cut-off wheel, a pressure dial and separate copper return lines.

The Three.js [spline example](https://threejs.org/examples/webgl_geometry_extrude_splines.html)
and [extruded shapes example](https://threejs.org/examples/webgl_geometry_extrude_shapes.html)
show how to sweep a section along a curve and bevel edges. The generator
risers and cable bundles use short swept sections. Rounded edges catch
the gallery lights on the switch cabinets. All three material batches share
the existing static scene and leave the collision surfaces unchanged.

## In-game views

These player-height views were captured in Chromium at 1088 × 612 on Medium.
Select a frame for the full image.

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
