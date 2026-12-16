# A second look at the six maps

This independent review looks beyond the landmark views in [the first review](REVIEW.md).
I used the overhead plans and a 25 cm grid to find open stretches of walkable ground,
then requested player-height views facing the edges of those spaces. Examples include
the back of a stair flight, a tram cab and the wall behind an otherwise polished market.
The purpose of the grid was to choose where to look. An open space can work well when
the floor and skyline give it scale, its exits are clear and players have a meaningful choice of path.

I withheld approval for unfinished wall faces, prominent clipping, misleading signs,
a long empty approach without breaks, or an escape from the playable area. I also checked
that detail near an opening left the entrance legible. The tests below use actual
controller movement and rendered views in Chromium. For the five new maps I also
checked a neutral material view of the same scene. This shows whether a machine,
shop or stall still has a recognizable silhouette and depth without its paint.
Transparent and cutout materials retain their original appearance in this check.
The [modeling notes](MODELING.md) link the neutral views for comparison. The verdicts
cover these browser scenes and routes. All five maps use stylized geometry. At very
close range, repeated parts and simplified silhouettes are still visible.

| Map and plan | Verdict | Area that needed another look |
| --- | --- | --- |
| [Depot](../depot-routes.svg) | **Pass** | The yard behind Dispatch and the east warehouse entrance |
| [Caldera](caldera.svg) | **Pass** | Two ends of the service corridors and the gallery underside |
| [Saffron](saffron.svg) | **Pass** | The back of the cistern sign and the eastern courtyard |
| [Tideway](tideway.svg) | **Pass** | East Hall, the tram cab and two outer gates |
| [Orchard](orchard.svg) | **Pass** | The vineyard wall, the cellar and the hedge entrances |
| [Keel](keel.svg) | **Pass** | The ice shelf, crew roofs, machine hall and gantry |

## Walking the plans

All five new maps put a raised route to the north. They still differ in pace and
where the crossings lead. Orchard's wine court takes 69.4 m to cross on the plan.
The equivalent route through Keel's offset ribs takes 103.3 m. Orchard rewards
climbing to the upper objective. Keel puts the scoring area underneath the deck.
Caldera's gallery looks straight into the central room, Saffron's tower screens the
view of the fountain, and Tideway separates its promenade from the terminal with a
second crossing along the pier. A future map could change the shared orientation.

I checked the overhead paths against the controller runs. On the five new maps the
player crossed 17 lanes, five connectors and 64 doorways in both directions. The
tests also went up and down each staircase and checked all 16 team and 16 free-for-all
starts per map. A standing capsule on a 40 cm grid found one connected area on
each ground floor and each raised floor. That test excludes sealed volumes inside
stairs. It cannot account for every possible line through a jump or a moving crowd.

| Map | Ground samples | Upper samples | Doors crossed both ways |
| --- | ---: | ---: | ---: |
| Caldera | 21,763 | 367 | 10 |
| Saffron | 21,072 | 437 | 13 |
| Tideway | 19,803 | 550 | 20 |
| Orchard | 12,283 | 694 | 3 |
| Keel | 28,585 | 880 | 18 |

I repeated the route suite with `--all-starts`. All 57 tests passed. This included
288 walks from all 16 home pads to all three rotating objectives on each of six maps.
The scoring tests check the floor as well as the horizontal distance from the marker.

I also reviewed two [135-second bot circuits](rotation.md#paired-opening-review)
on each map with the teams swapping starts. Both teams entered all 18 scoring areas
in both runs. Some openings were lopsided. At Tideway's quayside one team entered
after 3.6 seconds and the other after 33 seconds. Saffron's west start led twice
on seed 39478 and trailed twice on seed 41515. These are early contact and access
checks. Human play and longer matches are still needed to judge balance.

## Depot

The largest gap in the initial scan was in the northwest. The longer problem was behind
the office. Looking west from (14, 50) revealed an uninterrupted expanse of wet asphalt
between the perimeter fence and the brick office for more than 30 m. The first art revision
put maintenance shutters, awnings, pipe supports and a drain there. It left the entire
crossing open. It also put the same Dispatch sign above the office and the warehouse,
despite the two being separate objectives.

The northwest pipe run and painted loading bays give the broad approach a purpose.
The broken brickwork and lamp beside the southwest opening stand out against the sun.
Inside, the desks and yard plan distinguish the office from the high warehouse aisles.
I could see both the stair entrance and usable doorways from the desk.

On the final build the cargo skid sits inside a marked bay in the middle of that
long crossing. I ran the controller toward it from both ends. Both direct runs
stopped at the cargo and all 14 runs to either side cleared it. The warehouse
now reads **07 Receiving**. The ground plan still has an open northwest corner
with roughly 8 m of clearance. Its pipes and markings distinguish it from the
back lane. The loose bricks in the southwest ruins could use more size variation.

Depot passed 309 traversal checks at 60 Hz, including 33 doors, six stair or ramp
round trips and 22 window exits. All 32 spawn volumes were clear. The separate
lane runs passed 270 times across 30, 60, 120, 144 and 240 Hz. Reviewed local
capture sets `1797405743543_maps_depot` and `1797406069575_maps_depotrear`.

## Caldera

The elevated route sits beside the turbines and restricts the view through the hall.
But at ground level the end of the stairs was a solid black rectangle. Both the cold
run and boiler bends ended in an expanse of bare corrugated metal. The side openings
were easy to miss next to it. The initial inspection also showed pipe ends without supports.

A first fix repeated the same panel on every end wall. These looked like bright false
doors. In the final view, the Chiller and Condensate cabinets have vents, small gauges,
guarded lights, bent wiring and distinct diagrams. Pipes now terminate against gland
plates. A cable tray follows the underside of the gallery to the stair. I could see the
opening beside it from the lower floor. From above, the two turbines are distinct from
the panel banks, with a railing around each upper drum and louvers beneath.

Close to the blue drum, I checked the fan guard, instrument housing and separate pipe
collars in both the [lit](caldera/drum.webp) and [neutral](caldera/clay.webp) views.
Each casts a distinct silhouette. The two drum assemblies still look very similar.
The thin strip near the upper rim can break into bright pixels at low angles. The
last revision cleared the speckling above the boiler pipes and lit the extractor
and valve more evenly. Reviewed eight views and the neutral drum in
`1797406653007_maps_caldera`, then three retakes in `1797407412507_maps_caldera`.

## Saffron

The tiered market, narrow lanes and third stair give this map a different route back to the
center. The lower stair approach exposed a mirrored copy of the cistern sign behind the
front face. The eastern court had balconies dressed with rugs, but almost no detail at
eye height. The west side of the covered market and the approach by the parked car had
long stretches of blank painted plaster.

The revised northern court has lower wall lamps, woven panels and flowering planters.
The eastern roof tiles have a rounded lip where the earlier version showed spikes.
At the tower the cistern name now reads correctly from the stair. Pottery sits on
the ledge below it, clear of the path. In the covered rear market, an awning, lamps,
fruit stand and a painted shop sign frame the opening. The new close views revealed
two strips of wood cutting through the hanging rugs and visible facets on the pears.

The final [arcade](saffron/arcade.webp) has three uninterrupted panels of cloth.
The awning fringe hangs from the fabric in both the [market view](saffron/stalls.webp)
and the [neutral view](saffron/clay.webp). The fruit in the foreground has a smoother
profile and the carved arch and tower rosette retain their depth without color.
The star tiles repeat frequently and palm leaves still have sharp geometric edges.
Reviewed eight views and a neutral pass in `1797406631050_maps_saffron`, then
the corrected arcade, stalls and neutral pass in `1797407263910_maps_saffron`.

## Tideway

There are real choices between the waterfront deck, the crossing underneath and the
tram street. Facing east from the end of the terminal, however, most of the frame was
nearly black wall. The front of the tram looked like a dark rectangle between the number
and the lights. The west passage and the pier sign also needed more detail up close.

In the second version a strip ran across the T on the west gate and three adjacent
posters repeated the same timetable. The final west gate has a legible sign and a
lit poster visible through the opening. At East Hall, two illustrated adverts flank
the route diagram below a bank of extractor fans. Wipers sit on sloping reflections
in the cab glass. From the side, the step, vents and handles distinguish the doors.
The side windows are still very dark and the cab profile is square.

I checked the [café](tideway/coffee.webp), clock and lifeboats at close range.
The grinder, pendant lights, coffee machine and slatted counter stand out even with
[neutral materials](tideway/clay.webp). From the pier stairs, the illuminated ferry
and bent supports over the lifeboat establish which way leads to the water.
Clock and departures board agree to within a minute. I could
also follow the floor lights through the underpass without losing the side exits.
Reviewed all 12 views and the neutral café in `1797406591590_maps_tideway`. A final
check in `1797406950161_maps_coffee` confirmed the paper cups no longer protrude
through their sleeves.

## Orchard

The short crossing through the wine court competes with a loft that has two end stairs.
Rotating Control scores upstairs. The lower passage remains open beneath it. The arbor
offers a third crossing among the vines. The initial close views showed horizontal planes
poking out of the cypresses, faceted grapes, and six identical barrels in a dark row
under the loft. From one starting position I saw plain plaster and a single shuttered window.

A running jump from (8, 19) toward the southern wall, holding jump at z = 21,
triggered an automatic climb and then a fall below the map. Starting on the vine bed also
worked. After the wall was raised, the same 49 runs across seven starting conditions
produced no escapes. The route suite now exercises both ground and vine starts.

The loft now has fluted columns, individual arch stones and better spacing between
the shutters. Both the cellar underpass and the route across the top are visible
from the wine court. The east stairs read as a single ramp near the top when viewed
straight on, though I could see the treads from the side. The press has a continuous
spiral, braces and a fastened wooden basket. Its neutral material view also exposed
a stave running directly through the **Orchard** sign. The tasting counter had the
same problem with its wooden trim.

On reinspection both signs are clear on the [press](orchard/press.webp), its
[neutral view](orchard/clay.webp) and the [tasting counter](orchard/harvest.webp).
The counter has bottles with narrow necks, curved labels and a shallow dish of two
kinds of grapes. The lanterns under the loft separate the barrels from the wall.
The two racks now have different stock. The vineyard keeps the crossing clear
and the greenery over the entry
wall no longer forms a horizontal shelf. Some leaf clusters still look flat and
repeat at grazing angles by the outer trellis. Reviewed nine views and the neutral
press in `1797406811844_maps_orchard`.

## Keel

The offset openings split the central crossing diagonally. A third staircase on one
side of the ridge shortens the return to the hull, and the moving objective below it
gives players a reason to use the lower passage. The machine hall is closed on top and
has several ways in. The first winch close-up showed an unbroken red plate and a blank
pedestal. The suspended hoist, bright stair strips and repeating angular ice also needed work.

I could run from either end of the deck onto the ice shelf, then climb the northern wall.
All 24 initial variants escaped. The revised wall kept all 24 inside. The decorative
ice blocks on top of the shelf originally allowed players to pass through them, so the
builder moved them beyond the boundary. A separate test chained jumps from machinery onto
a divider and over the western crew quarters. None of the ten timings I tried after
the wall change escaped.

The [winch](keel/winch.webp) shows the cable wrapped around the drum, projecting
fasteners at the bearing and separate lips around the base. I checked the same
profile [without its paint](keel/clay.webp). The machine hall has distinct wheel tracks leading
between the two winches, and the yellow edge strips and lit stair treads stand out
against the snow. At the mill entrance the suspended hoist briefly obscures part of
the far sign from one angle. The other end is clear and the lower foreground remains
quiet. From the ridge, two bright triangles still appeared detached from the snowy
skyline in this version. I requested another pass on the peaks and the footprints.

The revised [ridge](keel/ridge.webp) has continuous snow cover over the shoulders of
the peaks. I checked this from the bridge and the shore. Under the deck I could see
the heel and sole of each footprint trailing through the snow. Reviewed eight views
and a neutral winch in `1797406631219_maps_keel`, then four retakes in
`1797407309285_maps_keel`. In the last five checks in `1797407574171_maps_keel`
the ice face had deep blue seams and an uneven overhang above the plinth.
The north shore still has smooth snow and the mountains have broad angular
silhouettes, but the wall has visible depth all the way to the bend. I repeated
the 288 objective walks on this revision. All passed.

## Reproducing the review

* With the [shared QA runner](../../tools/README.md), use
  `node tools/qa/map_views.mjs --detail depot` for ten views including the office and warehouse.
  Use `node tools/qa/map_views.mjs --full orchard keel` for both sets of views and a Control
  opening. Substitute any of the other three new map names for the same treatment.
  `node tools/qa/map_views.mjs --review --clay tideway` captures the closer views and
  repeats the first angle with neutral opaque surfaces. This skips the Control script.
* Run `node tools/qa/map_routes.test.mjs --all-starts` for all 288 objective walks, including the
  orchard, promenade and shipyard boundary regressions. This also checks the shipping
  navigation and visibility files against the live geometry.
* For Depot run `node tools/qa/building_traversal.mjs 60`, `node tools/qa/depot_lanes.mjs`,
  `node tools/qa/spawn_clearance.mjs`, `node --test tools/qa/depot_bakes.mjs` and
  `node tools/qa/depot_space.mjs`. The spacing scan measures obstacles 0.75–1.72 m above
  the ground. I used the same method within each map's playable footprint to choose cameras.
* [Rotating Control](rotation.md) describes the six-map circuit and the scoring checks on
  the upper and lower floors. [The bot playtest](PLAYTEST.md) covers crowd movement and
  the limits of short simulated rounds.
