# Independent map review

The reviewer did not build these maps. The standard is [Ironline's quality bar](../QUALITY_BAR.md).
A map needs evidence for every row below. A strong central landmark cannot compensate for a blocked
exit or an unfinished side street.

| Review | Evidence required | Reason to withhold approval |
| --- | --- | --- |
| Layout | Overhead plan and actual paths from both team starts | The routes merge before the first real choice, one side has no exit alternative, or opposing starts have an unobstructed view of each other. |
| Movement | Spawn clearance including free-for-all, navigation to the objective, and in-engine traversal | Stranded starts, false doors, blocked stairs, unreachable playable decks, or a recurring snag along a key route. |
| Match variety | Side-by-side comparison of the three plans and their player views | The same movement decisions recur on all three maps with only a change of palette or props. |
| Orientation | At least four separate in-game views per map, including a connector and a close inspection | An important entrance disappears into a dark surface or clutter, the scenery misrepresents playable space, or different areas are hard to tell apart. |
| Finish | Shared Chromium runner captures at player height | Prominent floating or overlapping objects, repetitive blank walls, raw primitives, lighting artifacts, or detail limited to one showcase view. |

## Design references

* [Valve’s Dust II revision](https://www.counter-strike.net/dust2) documents widened openings, fewer obstructions around corners, clearer backgrounds and light entering the tunnels. Check movement and the readability of the same opening together.
* [Riot’s Ascent process](https://playvalorant.com/en-us/news/dev/the-birth-of-ascent/) shows how landmarks give direction and how a visually quieter band behind characters improves readability. The screenshot of the shopfront puts most ornament above the playable opening.
* [Riot’s Split history](https://playvalorant.com/en-us/news/dev/the-creation-of-split/) explains how a single dominant tower diverted play away from the objective. A deck should change route choices without nullifying the ground floor.
* [Battlefield 6 Season 2](https://www.ea.com/games/battlefield/battlefield-6/seasons/bf6-season-2) distinguishes Hagental Base through close quarters. The [map catalogue](https://www.ea.com/games/battlefield/battlefield-6/features/maps) describes Empire State’s street, alley and rooftop connections. Check whether the scale of the playable space changes as the player moves.
* [Modern Warfare III’s Terminal guide](https://www.callofduty.com/guides/multiplayer-maps/call-of-duty-modern-warfare-iii-play-maps-core-multiplayer-map-guide-terminal) contrasts the enclosed terminal with the exposed apron. Compare how the choices on either side of a threshold change.

## Decisions

| Map | Verdict | Review status |
| --- | --- | --- |
| Caldera | **Pass** | Verified both gallery rails, revised starts and boiler lighting |
| Saffron | **Pass** | Verified on the revised market and cistern walk |
| Tideway | **Pass** | Verified the promenade boundary, pier lighting and terminal |

### How the maps differ

The plans share east and west team starts, a central Control objective and a raised route
to the north. Those similarities make it important to test what each detour actually does.
In Caldera a raised crossing sits beside the objective and looks directly into the hall.
In Saffron a T-shaped walkway brings players down behind the tower. The tower interrupts
the view of the fountain, and the opposite side offers an uninterrupted sequence of market
arches. Tideway stacks a promenade over an underpass, separated from the objective by
the quayside and the terminal façade. Its tram platform has several independent entrances
back to the concourse. These are three distinct choices even though the maps share a compass orientation.

### How movement was judged

I checked all three overhead plans alongside [the route suite](../../tools/qa/map_routes.test.mjs).
The tests use the player controller in both directions along the colored lines, across the
objective, through the registered doors and on each staircase. They check jittered spawn
clearance, sightlines between teams and between free-for-all starts, and routes from
starting positions to every lane. The standing capsule grid samples ground and upper storeys
at 40 cm spacing. Each floor must form one connected region and each point must be near
a navigation surface connected to the objective. Stair interiors are solid.

I independently scanned ground-level capsule clearance at 12.5 cm spacing at standing and
prone heights. The only disconnected samples were outside the perimeter or entirely inside
the closed collision shells under stairs. I also tried to jump out of the playable area.
These checks cover authored floors and passages. They do not demonstrate that every possible
jump or moving crowd is free of snags. The 20-second Control runs below check initial movement
and contact. They cannot determine long-term win rates.

To reproduce, run `node --test tools/qa/map_routes.test.mjs` from the project root.
The final run passed all 30 checks, including the baked geometry checks.
For new captures, start the [shared QA runner](../../tools/README.md) and run
`node tools/qa/map_views.mjs`. Each map gets six views and a scripted Control opener
with nine bots and an idle player. The capture IDs below refer to local runner results.

### Caldera · Pass

[Overhead plan](caldera.svg) · [Design notes](caldera.md)

* **Layout and movement.** All four crossings, the link through the point, 10 doors and
  two stairs passed in both directions. The ground had 21,763 connected standing samples,
  the 3.6 m gallery 367. The twin turbines split the floor into two approaches and restrict
  how much of it the balcony can see. The low boiler bends change direction more often
  than the outdoor ravine. Both offer multiple exits into the hall.
* **First review.** The intake was dim, a pipe vanished into the ravine wall and
  the boiler corridor looked like a row of cabinets. The initial drum camera was inside
  geometry. The gallery rails looked solid but let a player walk through them.
* **Recheck.** The new entry lamps, chevrons and valve panels frame the route out. Outside,
  clamps and supports carry the lines along the rock. The reshot drum view shows ribbed
  metal and an indicator panel. From upstairs, the drums stand out against the skylight.
  The boiler fan is outlined by an amber arc, with an overhead lamp picking out the turn
  toward the hall. I ran against the rails from five positions on each side. All ten runs
  stopped on the correct stair or deck. Moving exposed free-for-all starts closed the
  sightlines from the outer team start positions.
* **Match evidence.** The revised Control run registered both teams inside the point by
  15 seconds. The score was 2–0 then and 7–0 at 20 seconds. Navigation and visibility
  loaded from the baked files and the browser reported no errors. Review capture
  `1797404974959_maps_caldera`.

### Saffron · Pass

[Overhead plan](saffron.svg) · [Design notes](saffron.md)

* **Layout and movement.** All three east–west routes, the linked north–south crossing,
  13 doorways and three stairs passed in both directions. The grid found 21,072 ground
  samples and 437 on the cistern walk. The screened starts led to walkable routes on
  both sides. A second check at head height caught one exposed free-for-all start.
  Moving it 25 cm back blocked the sightline. The southern arcade offers a direct
  alternative to winding between stalls. Keeping the central tower solid makes the third stair matter.
* **First review.** The terrace had an unexplained block at eye level. Fruit looked like
  angular stones, the two palms looked stamped from the same flat shape, and the initial
  tower capture was obstructed by hanging rugs.
* **Recheck.** The terrace has tile courses, a rug and a lantern under a striped canopy.
  The revised fruit, individual palm leaflets and flowering planters now hold up in the
  stall, souk and alley views. Warm light along the arcade distinguishes the shaded lane.
  From the fountain, the tower and upper windows mark the route back across town.
  Repetition of the diamond motif is strongest in the market and helps connect its side streets.
* **Match evidence.** The first test saw both teams enter the point by 20 seconds.
  In the revision, both squads had left the starting courts at 5 seconds and the first
  uncontested score reached 0–3 at 20 seconds. The run loaded both baked navigation and
  visibility without browser errors. Review capture `1797404670831_maps_saffron`.

### Tideway · Pass

[Overhead plan](tideway.svg) · [Design notes](tideway.md)

* **Layout and movement.** The four crossings, through route from quay to tram, 20 doors
  and two staircases worked in both directions. The ground formed a single region with
  19,803 standing samples. The promenade had 550. Its view into the concourse breaks at
  the wall between the doors. The route underneath offers a shortcut through the columns.
  On the tram side the windows let players see into the hall before choosing an entrance.
* **First review.** A running jump from the upper deck cleared the glass and landed outside
  the pier at z = −28 m. The flight of stairs was hard to see, the upper landing looked
  unfinished, and the underside felt empty. Repeated posters and paired copies of the same
  menu diluted the impact of the signs.
* **Recheck.** After the visible glass was raised, all my repeat jumps landed inside.
  The route suite now guards this case. Light strips pick out stair edges against the ferry.
  The route board on the landing, ceiling fixtures and pipe runs below it, and the cyan
  quayside signs give the two levels distinct silhouettes. The hall has a clear visual
  center in the departure board. Alternating platform posters, a café menu and banded cups
  hold up closer to the tram lane. The repeated line numbers remain prominent in the hall.
* **Match evidence.** The revised Control run registered both teams at the point by
  15 seconds, with the score reaching 0–5 at 20 seconds. Both bakes loaded and the browser
  reported no errors. Review capture `1797404731600_maps_tideway`.
