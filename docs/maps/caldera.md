# Caldera

[Player-height comparisons and prompts](CALDERA_PHOTO.md) · [Independent review](PHOTO_REVIEW.md#caldera)

[Inspect cabinet details and maintenance wear](WEAR.md#caldera) · [Earlier surface pass](SURFACES.md#caldera)

A flash-steam power station carved into a ridge of columnar basalt. The paired
generators are the visual anchor. A break in the mountain roof lights their
upper drums. Each leads to a different part of the station. Blue marks the
outdoor heat exchangers, yellow the turbine hall, red the low boiler tunnel.

![Caldera routes from both intakes](caldera.svg)

## Four routes

| Crossing | Character | Connection |
| --- | --- | --- |
| Cold Run | Open sky, damp stone, a long cooling main and staggered heat exchangers | Five passages lead beneath the gallery into the hall. |
| Gallery | A 3.6 m high metal deck with offset switchgear cabinets | Stairs at both ends lead back to the lower floor. |
| Turbines | A tall central rotunda between two cylindrical landmarks | The crossing divides around the machinery and rejoins by the control zone. |
| Boiler | Low ducts, paired extractor fans and interlocking bulkheads | The short bends open back into the hall at multiple points. |

An early traversal exposed a clear line along the full boiler tunnel. Extending
the bulkheads past the centerline makes the turns matter. A second check found
eight team starts visible from across the map. Longer intake partitions and
adjusted corner starts removed those lines in the navigation probe. The live
player test crosses all four routes in both directions and checks the ten
hall doors. Run `node tools/qa/map_routes.test.mjs caldera` from the project root.

A further scan found two Free-for-All starts visible at 58.8 m and 43.7 m
after random placement. Both starts moved half a metre. The start beside
the east cabinet now varies by up to 25 cm per axis. Others retain 75 cm.
Run `node tools/qa/spawn_sightlines.mjs 0.5 2 caldera --ffa` to scan all
32 starts. The half-metre grid covered 13,648 floor points and found no
lines beyond 42 m to the sampled positions. The separate pair check found
no direct sightline between opposing starts at any distance.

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
