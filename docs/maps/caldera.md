# Caldera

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

## In-game views

These are player-height views captured in Chromium at 1088 × 612 on Medium.
Select a frame for the full image.

| | |
| --- | --- |
| [![High gallery](caldera/gallery.webp)](caldera/gallery.webp) High gallery | [![Turbine hall](caldera/turbines.webp)](caldera/turbines.webp) Turbine hall |
| [![West entrance](caldera/entry.webp)](caldera/entry.webp) West entrance | [![Basalt ravine](caldera/ravine.webp)](caldera/ravine.webp) Basalt ravine |
| [![Boiler tunnel](caldera/boiler.webp)](caldera/boiler.webp) Boiler tunnel | [![Generator drum](caldera/drum.webp)](caldera/drum.webp) Generator drum |
