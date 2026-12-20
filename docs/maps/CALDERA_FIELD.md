# Caldera field review

Review the [station](caldera.md) as a working facility from the position of
an operator walking between the intake rooms, turbine floor, high gallery,
cooling trench and boiler. The same openings carry combat traffic.

Start with [gallery access](#gallery-stairs-and-cooling-aisle),
the [generator hall](#generator-hall-connections),
[installed scale and purpose](#installed-scale-and-purpose),
[the 1080p inspection](#what-emerged-at-native-resolution) or
[cost and replay](#cost-and-replay). The [first build](#first-build-notes)
and the [camera log](#camera-log) include intermediate signs and
fixtures removed in the scale pass.

## Checklist

- [x] Trace both intake decisions and the gallery, cold, turbine and boiler routes in plan.
- [x] Check lamps, structural support, cable paths, drains and finishes against photographs of working plants.
- [x] Follow the recorded west walk and inspect the existing reverse views.
- [x] Inspect the starts, inside turns, control labels, casings, rear valves and the gallery in the original field views.
- [x] Check the installed faces against solid structures including the inclined walls, overhead trays and bolt-on covers.
- [x] Inspect the four revised approaches, cross passages and return paths in game.
- [x] Read the signs as a visitor. Trace each arrow to the actual destination and review scale, clearance and lighting at the decision.
- [x] Read the equipment as a technician. Check each cabinet against the equipment or service it controls.
- [x] Resolve the largest contradictions and check approach, close-up, side, reverse and neutral material views.
- [x] Revisit the entrance glare, gallery turn, cabinet finish and the floor below the return lights.
- [x] Shoot the clerestory glass, verify opening and reset, and inspect contact at the drain from prone.
- [x] Cast standing eye rays to the equipment, directions and top of the gallery lock plate.
- [x] Fit a player body at each control and shoot through each pane from the playable floors.
- [x] Look for unsupported lamps and fixtures, coplanar faces and floor paint with raised edges.
- [x] Trace the bearing faces of the steam hangers and boiler mains beyond the bounds checks.
- [x] Inspect the repaired crossbars and shoes from the high deck and the boiler aisle.
- [x] Inspect intake light positions on the exposed surfaces in mist and rain after removing the signs.
- [x] Repeat the doorway comparison with the light source inside the diffuser.
- [x] Compare visual and physics rays after a shot. Open the wall behind the high windows and verify both sides.
- [x] Replay the same shot from the upper gallery and cooling trench in game, including the return view.
- [x] Check impact events for the glass, its hidden wall collider, the frame and exposed concrete.
- [x] Repeat the two-way shots on camera after suppressing impacts on the hidden face.
- [x] Inspect the tray repair, round controls, cable glands and discharge clamp again in the live build.
- [x] Compare the two adjacent arrow plates and the caution tape after repacking the atlas.
- [x] Validate geometry, panel data and all-start traversal. Record costs, sources, limitations and repeatable checks.

### Second inspection for scale

- [x] Inventory object heights, widths, industrial fixtures, controls, doorways and portable equipment.
- [x] Compare plant photos, sign sizes and real sight distances with the game cameras.
- [x] Measure printed area and projected widths separately for routes, machine names, controls and hazard marks.
- [x] Remove location labels inside their own rooms and unnecessary copies of service names.
- [x] Fit sign carriers, lugs, floor bands and warnings to the scale of the object or hazard.
- [x] Recheck direction, clearance, hardware seating and projected size through the turn.
- [x] Repeat all 274 shot volleys and check all 746,851 spawn sight pairs before removing the route boards.

### Remove the game signage and check thin profiles

- [x] Start again with bare circulation paths. Identify only essential room, machine and safety information.
- [x] Take down the direction boards, projecting arrows, oversized heads, repeated labels and their supports.
- [x] Check steel, grips, guards, ladders, light housings and control furniture against working dimensions.
- [x] Check all approaches and contact points after narrowing the hardware.
- [x] Check the installed metal against the actual scanned surfaces, including all eight condenser feet.
- [x] Recheck traversal with the updated visibility data.
- [x] Compare close and distant views in the running game.
- [x] Inspect the A4 sheet, guard tubes, room plate and meters at native 1920 × 1080.
- [x] Check each gallery support, bolt spacing, deck opening and lamp position against the installed structure.
- [x] Check whether a visitor at the bottom of the flight can pick out each tread.
- [x] Compare the grip and the concrete behind it with installed access stairs, then check the same rail without the artificial highlight.
- [x] Repeat the gallery, stair and pressure lock views at 1920 × 1080 after the lighting refresh.
- [x] Recheck the five panel joints from the same gallery eye in `1797754776932_maps_calderaPhoto1080` after refreshing daylight and contact data for the darker iron finish.
- [x] Confirm the 279-frame gallery walk in the running game.
- [x] Check the visibility table in both directions at every eye position on the walk.
- [x] Follow the [team room directions](caldera.md#team-rooms) from both sides. Check the first turn, the next gap, both choices at the low service passage and the walk back.

### Close inspection at 3840 × 2160

- [x] Inspect the fan controller and west stair in the native 4K capture. Measure the display, indicator, guard and riser in source pixels.
- [x] Compare scan brightness and the manufacturer's operator drawings with the mechanisms in the game.
- [x] Revise the tread finish, confirm the texture offsets and check the new material on the intact ramp.
- [x] Fit a matching family of indicators, push buttons and selectors. Check the cutouts, shoulders and inset caps in profile.
- [x] Check the pipe penetrations, bends and cabinet fixings beside the controls. Trace the ambiguous projections seen from the stair.
- [x] Repeat the fixture, fit and approach checks.
- [x] Compare `controller` and `galleryStairs` in `1797757820914_maps_calderaPhoto2160` after refreshing the light and visibility data.
- [x] Locate the abrupt end of the scratch on the large return pipe and compare it to the projected change in texture direction.

### Generator hall

- [x] Trace the generator approach, gallery overlook, inward aisle, opposing intake paths and both return passages.
- [x] Compare the mechanical layout to photographs and manufacturer drawings. Check the cable count at the original image resolution.
- [x] Fit the electrical terminations, cooling banks and access platform. Keep the two inward fan shafts at their sound sources.
- [x] Check the six lead paths per machine, the support under the cable entry, fan seating, step height, upper gate, lock collision and headroom.
- [x] Compare the navigation input, all 22 local bot journeys, edge contacts and two control approaches.
- [ ] Recheck the in-game entrance, gallery, inward fan, terminal and ladder once lighting and visibility have caught up with the machinery.

## Gallery stairs and cooling aisle

A plain stair to the high deck once had an awkwardly long stride. The
rear guard on the landing also ran through a wall. The two ends now
share the following arrangement over the cold return. The [4K stair
measurements](#fan-controls-and-stair-materials-at-4k) below describe
the earlier single flight.

| Dimension | Single flight | Installed access |
| --- | --- | --- |
| Width, lift and overall length | 3.4 × 3.6 × 8 m | Unchanged |
| Steps from the floor | 18 at 200 × 444 mm | Two runs of 10 at 180 × 280 mm |
| Pitch and twice the rise plus going | 24.2°, 844 mm | 32.7°, 640 mm |
| Level rest | None | Full width for 2.4 m at 1.8 m height |
| Clearance behind wall grip | 18.8 mm | 88.8 mm |
| Usable width between grips | One undivided span | 1,560 and 1,558 mm, lanes meet on the rest |

In the [turbine room photograph](https://commons.wikimedia.org/wiki/File:Modern_Steam_Turbine_Generator.jpg)
compare the small silver access stair to the casing and people alongside.
At [Murray 1](https://commons.wikimedia.org/wiki/File:Snowy_hydro_murray_1_machine_hall_floor.jpg)
the painted guard picks out the actual drop. The [utility stair](https://commons.wikimedia.org/wiki/File:Laufgitter_Treppe_und_Laufgitter-Gang_P4420737-HDR.jpg)
shows how small the individual connections look from the next flight.
Use these relationships for placement and the following references for
scale. They do not establish structural or code compliance.

- [OSHA 1910.25(b) and (c)](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.25)
  specify uniform steps, a 30–50° pitch, 2.03 m head clearance, at least
  240 mm going and at most 240 mm rise. The landing is at least as wide as
  the flight and at least 760 mm deep. [Approved Document K](https://assets.publishing.service.gov.uk/media/60d5bdcde90e07716f516cfd/Approved_Document_K.pdf)
  gives a separate stride check of 550–700 mm in Table 1.1 and 16 risers
  per utility flight in paragraph 1.18. Twenty rises over the full 8 m
  would still give a 760 mm stride. Two 3.2 m runs would pitch at 29.4°.
- [Table D-2](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.28)
  calls for an intermediate grip above 2.2 m width. The 42.4 mm steel
  centre rail returns into the first and last treads of each run, leaving
  the rest free for crossing. On the open edge a separate grip sits
  75.6 mm clear of the painted guard. Along the pitch line, nominal grip
  and guard tops sit 939 and 1,074 mm above the noses. Check
  [1910.29(f)](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.29)
  for the 760–970 mm grip, 57 mm finger clearance and 1.07 m guard.
  The rear duct encloses the top deck. The exposed edge keeps 16 bolted
  sockets, steel seats, a toe plate and a knee rail.

The wall grille stops 364 mm before the first step to leave room for
the turned grip. The plenum has one louvred opening on its exposed face
and a pair of lift-off panels with 45 mm clear behind the pulls. Check
from the working aisle opposite the controls. There is no second grille
opening into the concrete. Wall plates and welded saddles carry the
grips independently of the hot pipes. Each 78 mm threshold is secured on
the tread side and laps the next deck, allowing relative movement. The
simulation does not model thermal expansion.

A dark 31 mm abrasive strip fits inside a folded 56 mm nosing with a
15 mm return. There are 40 individual cuts of a lighter, lower gloss
version of the existing steel scan. The finish changes only the access
and plinth. The same metal sound and impact material remain. The tube
sweeps in `BentStock.js` keep a circular centre-line bend at each corner,
rotate each ring with its tangent and unwrap the inside and outside of
each turn at their respective lengths. The stock widths come from
`RoundStock.js`.

### Checks on this revision

- [x] `node tools/qa/bent_stock.test.mjs` checks ring fit, stock gauge,
  seam placement, normal direction and UV scale. Short and reversing
  sections fail before geometry is submitted.
- [x] `node tools/qa/caldera_field.test.mjs` checks headroom over every
  nose in both lanes, separate wear rows, rail strikes through the body
  clips, free space for shots, the open rest, and standing at all 55 controls.
  A separate vertical probe of 300 points on the rendered approach,
  noses and landings found no opaque geometry within the required 2.03 m.
  A shallow threshold screw tested as a solid could deflect a runner
  by 401 mm. The countersinks now stay in the finish.
- [x] An additional 60 Hz walk from (−21, 0.02, −10.82) caught a
  triangle seam at the start of the upper pitch. After ten idle ticks,
  the controller reported a third surface normal (−0.780, 0.531, −0.330)
  at tick 111. This turned a straight climb 228 mm sideways. Enabling
  Rapier's internal-edge correction did not fix the sweep. The same eight
  corners now define one convex wedge for each closed flight. Across
  the two sides, two directions, two lanes, five starting offsets and
  separate walk and sprint trials at 24, 60 and 120 Hz, all 88 trips
  finish with at most 2.53 mm lateral drift. Four crossings run between
  the centre grips. The original 279 input frames from `intake` reach
  (−11.074, 3.620, −10.362) in the headless controller.
- [x] `node tools/qa/stair_collision.test.mjs` checks the unchanged
  navigation faces, impacts, reflection field and body support. A round
  with 2.5 penetration clears the 58.6 mm end of the wedge and stops
  in a 341 mm section. A 920 mm section exposed a difference. The
  previous triangle skin yielded two false 20 mm exits beyond the
  600 mm reverse probe. The closed return now stops the round at the
  first metal impact. The gaps between tubes remain open to fire.
- [x] The source route trial used a scratch plan and both landing
  seeds. It passed all 48 objective walks and the four routes in both
  directions. It found 82 standing samples at 1.8 m and 365 on the deck.
  A separate Detour Crowd replay made 22 journeys at each of 30, 60
  and 120 Hz. These included both lanes, lateral changes on the rest
  and a through walk. The 309-eye overlap audit found no visible pairs
  after refitting the folded lips, toe returns and pulls.
- [ ] Recheck the current `galleryStairs`, `galleryEntry` and `gallery`
  frames in game with refreshed contact, daylight and visibility data.
  The early first-person comparisons use real geometry and UVs with
  approximate lighting. Check the rail silhouette from (−21.2, 1.67,
  −9.72), the hood and pulls from (10.9, 1.67, −12.45), and the
  descent from (−11.29, 5.27, −10.72). Compare individual edges in
  motion before judging the contrast of the lighter finish.

### Character contact at the handrail

The controller, shots and fallen characters need different information
from this assembly. The controller uses narrow barriers against the drop
and between lanes. A bullet ignores those barriers and tests the actual
merged tube triangles. Those triangles describe many separate objects.
Treating every triangle as the face of a single convex solid rejected
contacts against projecting grips. In a test at the first flight, a
particle of radius 100 mm went 59 mm into the open-side grip. On the
wall side a second test gave 51 mm. Both now stop at the steel.

`RailContacts.js` reads the transformed side rings before assembly and
groups the resulting short spans by position. This is an explicit
option for stationary rail batches. Supply the parts in world space
at their final size. Caldera and Keel pass `fallRails: railContacts(parts)`
with the shot collider. Orchard's `solidParts` accepts `{rail:true}` for
the same purpose. `FallContacts.js` keeps the nearby groups, solves the
main structure and guards first, then checks limb spheres against the
closest span of each nearby rod. A missed bound skips a whole group of
up to ten rods. A separate correction passes the three numeric Rapier
coordinates to Three.js when building the bounds of a box. The previous
object overload silently produced non-finite bounds.

These tests concern the visual fall. Tube ends are rounded and a square
picket uses a circular section. Small foot plates and screws shorter than
40 mm contribute no separate limb contact. Movement clips can still hold
a limb in a visible opening. The solver checks joint spheres rather than
every skinned vertex, so a sleeve or clothing between joints can still
pass through the edge. It does not add actors or change a bullet query.

- [x] `node tools/qa/rail_contacts.test.mjs` checks a bent return, a
  knee rail, a curved pipe, rotated square pickets, shot gaps, the clip
  and a remote snapshot. `node tools/qa/fall_contacts.test.mjs` also checks
  ordinary box, ramp, sensor and moving-body cases.
- [x] `node tools/qa/rail_falls.mjs caldera keel` starts the shipped
  skeleton from the wall, edge and both sides of a centre grip. The
  comparison toggles only the optional contact data and measures the
  greatest overlap between a limb sphere and the reference stock at
  every 90 Hz physics step. Reported spans exceed 60 mm and pass within
  3.5 m of the starting point. The earlier Orchard tests used the
  original iron spindles before the stair rebuild.

| Pose or CPU sample | Mesh only | Rail spans |
| --- | --- | --- |
| Caldera west rest toward the wall, toward the drop | 120.21 and 80.31 mm | Both under 0.01 mm |
| Caldera lower divider, both directions | 0.16 and 0 mm | Both under 0.01 mm |
| Keel boarding rest, both directions | Under 0.01 mm | Under 0.01 mm |
| Keel lower divider, both directions | 51.07 and 56.67 mm | Both under 0.01 mm |
| Caldera nearby snapshot, then 72 sample contacts | 2,217 µs and 30 µs | 334 µs and 51 µs |
| Keel nearby snapshot, then 72 sample contacts | 2,537 µs and 18 µs | 42 µs and 23 µs |

These are medians of nine CPU samples on one low-priority Linux core,
with the 72 contact figure scaled from 720 checks per sample. The near
snapshots retain eight Caldera groups or four Keel groups. The separate
probe at (0, 0, 28) retains none in either case. Preparing a nearby fall
became cheaper, while checking actual rod contact adds some work each tick.
These timings vary under concurrent load and exclude skinning and rendering.
For the original Orchard stair, two pre-integration trials at x = 15,
z = −14.35 and −11.65 found peaks of 2.2 and 8.4 mm. Both fell below
0.1 mm in the grouped prototype. Recheck the positions after layout changes.

## Generator hall connections

From the west entrance, the old pair showed the same silver disk,
white rotor and yellow hub twice. The gallery showed two more.
The old 1.252 m cooling assemblies projected to about 129 × 113 and
38 × 48 px in the 1088 × 612 `turbines` view. In the 1920 × 1080
`gallery` frame the two circles projected to 129 × 125 and 93 × 89 px.
The bands above them occupied rectangles of 464 × 168 and 308 × 117 px.
Those sizes come from projecting the original rims and vane banks
with the saved eyes and lenses. Rails hide parts of both machines.

### Which parts should repeat

The [Hoover hall](https://commons.wikimedia.org/wiki/File:Hoover_Dam_Main_Turbine_Hall.jpg)
and [Murray 1 hall](https://commons.wikimedia.org/wiki/File:Snowy_hydro_murray_1_machine_hall_floor.jpg)
both repeat large painted shells. The bright areas are broad reflections
and guarded walkways. At [Säckingen](https://commons.wikimedia.org/wiki/File:Schluchseewerk_Saeckingen_Generator.jpg)
a continuous highlight crosses several panels, interrupted by narrow
folded joints. In the [Wendefurth turbine room](https://commons.wikimedia.org/wiki/File:Pumpspeicherwerk_Wendefurth_Turbinenhalle_1.JPG)
the flange fasteners take the local paint. On each Caldera machine,
four inset banks of blades now interrupt an upper cover. These replace
eleven bright horizontal vanes around the entire drum. Eight folded
seams with 28 mm fixings replace sixteen rows of 174 mm gold nuts.
Unrolling the lower scan around each housing keeps the wear direction
continuous, with a different starting cut per unit.

These are stylized generator enclosures for a flash-steam station.
[Voith’s vertical unit](https://www.voith.com/corp-en/Voith_Small_Hydro_Generator.pdf#page=2)
shows an asymmetric arrangement of controls, cooler housings and
lines entering a trench. The vertical layout borrows from hydro plants.
[The geothermal turbine section from Mitsubishi Power](https://power.mhi.com/products/geothermal)
and [Toshiba’s air-cooled generator, pp. 16–17](https://www.global.toshiba/content/dam/toshiba/ww/products-solutions/renewable-energy/products-technical-services/geothermal-power/Small_geothermal_TM_2604.pdf#page=9)
show a horizontal steam train. The latter provides a check on cabinet
placement and on the relative size of the terminal housing.

### What to compare in the paint

In the original ELIN image the shadow side of the upper blue case
at (779, 198), 66 × 91 px, has median sRGB luma 52. A 70 × 59 px
patch on its lit side at (987, 226) measures 142. The smaller
cabinet door at (700, 519), 79 × 74 px, measures 53. Its reflection
at (699, 417), 81 × 35 px, reaches 228. The paint is fairly smooth
on each face. Lighting makes the large change in value. Compare
the casing in the earlier `drum` frame from
`1797745512635_maps_calderaPhoto1080`. At (790, 249), 89 × 163 px,
the middle 90% spans 112–171. At (1020, 306), 69 × 84 px, it
spans 91–155. Check if narrow streaks still dominate the surface
after the change. These are display samples, so compare the
distribution of large highlights and small marks across the two
scenes. Exposure and camera response differ.

### Where the current goes

The [ELIN photograph](https://commons.wikimedia.org/wiki/File:Dampfturbine_5_MW_mit_ELIN_Generator.jpg)
shows six reddish leads. Check the 350 × 400 crop at (731, 292) of
the 1320 × 938 original. The two staggered rows partly merge at
screen size. The cable glands sit in the side of a blue case, set
back from the projecting front lid. In Caldera, the outboard corner
of each plinth now has this connection. A 26 mm thick plate seats
7 mm into the cabinet wall. Each compression fitting enters the plate
by 4 mm. The black boots overlap the nut and the jacket by 3 mm.
Six 32 mm conductors follow quarter circles of 395–790 mm radius
through two cleats into a gland bar on the concrete, with 16 mm left
to the closest edge. The four smaller control wires on the inward
side are separate. They sit in a saddle below the casing joint.
Only the inward operating panel remains on each machine.

The fans face the central aisle. Their centers in metres remain
(2.873, 2.263, 4.127) and (−2.873, 2.263, −4.127). The moving
blades clear the throat by 20 mm. The bottom blade tip passes
1.81 m above the floor. Compare [the 12.7 mm guard-opening limit
for low fan blades](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.212).
The fixed screen uses 2.6 mm wires on 14.8 mm centers, about
12.2 mm clear. It sits 66 mm ahead of the rotor center plane inside
the rolled lip. At `drum` the rim now projects to 291 × 399 px,
down from 336 × 460 px. At `gallery` the projected pitch is about
1.06 px, one wire only 0.19 px. In an idealized 12 × 12 px test
patch shifted through 64 phases, apparent coverage ranged from
0–56% with point samples and 31–34% with pixel-area filtering.
These are sampling estimates. The installed screen uses a mipmapped
patch of the existing maintenance atlas, with 40 texels of repeated
mesh around each edge. A local canvas raster gave 32.87% mean alpha
on the repeating patch. A first test exposed tiny changes of color
at crossings. Painting one direction before the other gives identical
RGBA values at six offsets of one or two pitches. The tiled surface
ends at radii of 475.1–533.7 mm, inside the lip at 474.5–542.8 mm.
Check for shimmer during the gallery walk.

### Where a technician would stand

The old ladder started 1.354 m above the floor, clear of the plinth
edge. The nominal balcony had only 379 mm of clear width beside a
120 mm step and passed under a steam pipe at 1.29 m headroom.
An early alternative put the ladder lock 280 mm into the ground
route. That left only 90 mm to a player's center at the old movement
limit. Recess the ladder into the outer face instead.

The new lock is a solid steel shield, 578 mm wide, flush with the
old concrete face. Both ladders are locked scenery. Their 22 rungs
are on 285.5 mm centers from the ground to 6.28 m. The minimum
measured clearance behind a rung center is 205 mm. The two stiles
flare into the railing posts. At the top, a 199 mm step across takes
the worker to a steel threshold. The rails either side of the notch
turn in to a hinged gate above the threshold. Its two bars meet the
return posts at 6.806 and 7.341 m. Checking the implied inward swing
through 90° in 0.1° increments leaves 29 mm at the closest collar.
The platform sits flush with the flange to within 4 mm. Railings
return to the housing before the low pipe on each branch. Compare
[fixed ladder dimensions in 1910.23](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.23).
The lock and gate model closed equipment. Neither opens during play.

The shield changes the material from concrete to metal on the recess.
Above the base, shots on the shield now stop 260–303 mm sooner at
the visible steel. The old collision stopped at the cylindrical body
behind a decorative panel. The 203 navigation inputs retained the
shipped mesh signature `2cafb6a5`. A local before-and-after check
compared 22 Detour crowd journeys in both directions. Waypoint
positions and arrival ticks matched. The nearest sampled bot center
was 551 mm from the lock face. At 2,430 capsule samples along the
two edges, all standing, crouching, prone, sliding and bot probes
agreed with the retained footprint. The fixture test probes both
sides of the player contact limit and each rung from three points. It
checks 33 stations on each deck for a landing and 2.1 m headroom.

The entrance and service-side comparisons use `turbines`, `gallery`,
`drum`, `ladder` and `terminal`. The last eye is (10.24, 1.69, −2.1) looking at
(6.6, 2, 0) with a 64° horizontal lens for the east terminal.
The earlier game frames in this review predate the changes to the drums.

### Installed cost and checks

All 23 fixture, signage and fan tests passed. The geometry check covered
92 fronts against 4,321 upright boxes. All 55 operating panels have
a standing position within reach and clear views from two distances.
The bounds test joined 8,823 opaque parts and prop instances to the floor.
The separate 309-eye overlap audit found 104 pairs of triangles
where the yellow toe board overlapped the rim by 1 mm and 54 at
the cable cleats. The toe board now starts at the rim edge. A 31 mm
end link sits between the 39 mm cleat bars, recessed by 4 mm on
each face. The repeat found no visible coplanar overlaps.

| Caldera profile | Before the generator revision | Revised |
| --- | ---: | ---: |
| Static meshes | 83 | 83 |
| Static triangles | 322,047 | 316,813 |
| Detail batches | 4 | 4 |
| Detail triangles | 152,004 | 148,156 |
| Detail geometry bytes | 9,580,408 | 9,116,802 |
| Moving meshes | 2 | 2 |
| Moving triangles | 480 | 368 |
| Canvas pixels | 4,665,344 | 4,665,344 |

The fallback visibility check submitted 1,825,294 detail triangles
across 20 camera and lens combinations. It independently checked
1,137,826 rejected triangles. No zero-length normals were detected.
The revised geometry buffers take 17,100,392 bytes. These counts
measure geometry and memory. GPU frame time and temporal image
quality require a live run.

## Installed scale and purpose

There is no directional signage in the intake or either service aisle.
In the first revision someone entering the relay room met a directory,
two projecting arrows and a large wall plate before reaching a stair.
The machinery and the wall already explain which side is cooling and
which carries the return. The north junction reveals the foot of the
stairs after the right turn from the west. From the east the turn is
left. Both routes around switchgear lead to the same hall. None of
these decisions needs a named game objective on a prop.

At the three pressure locks a worker crossing a pressure boundary
needs to know which room is beyond the raised leaf. Each head carries
a single 320 × 76 mm off-white plate, reading TURBINE HALL on the way
in, COOLING BAY or BOILER HOUSE on the way out. Letters are about
28 mm high. Approach the door to read them. There are no color tiles,
route letters, arrows, billboard names or rows of warning stripes.
A machine ID belongs at its service face. Isolation and hot-return tags
sit by the relevant plumbing. Only the electrical doors carry the
small voltage warnings. The player route map remains available.

### Direct checks against working plants

- In the [5 MW generator photo](https://commons.wikimedia.org/wiki/File:Dampfturbine_5_MW_mit_ELIN_Generator.jpg)
  the original crop resolves six power leads. At 730 px wide the
  lead thickness is about 4–5 px against a 136 px cabinet height.
  The earlier count of four missed the staggered fittings. The new
  32 mm power cables run from a 1,195 mm case. Four smaller 28 mm
  control lines enter a separate 914 mm housing. The thickness
  ratio is about 3% on each. A continuous pull closes into
  two ears on the opposite side from the hinges.
- In [Industrial switchgear](https://commons.wikimedia.org/wiki/File:IndustrialSwitchgear.JPG)
  at 720 px wide, the warning by the left isolator takes about 29 px
  of a 245 px door. The new 91 × 71 mm sticker spans 11% of the 805 mm
  leaf. The [outdoor chiller](https://commons.wikimedia.org/wiki/File:Air_Cooled_Liquid_Chiller.jpg)
  at 760 px has a 28 px midrail tag on a roughly 395 px face. The
  [air handler](https://commons.wikimedia.org/wiki/File:Air_handling_unit.JPG)
  has a larger paper sheet spanning about 31 px of a 140 px leaf.
  Caldera's CH serial tags are 122 × 68 mm on a 2.82 m enclosure.
  These are local image ratios. The photos do not give absolute
  measurements or the distance to the camera.
- [HSE L64](https://www.hse.gov.uk/pubns/priced/l64.pdf) paragraphs
  37–40 cover sizing by viewing distance, avoiding clutter and removing
  redundant warnings. Compare [large danger signs](https://www.safetysign.com/danger-signs)
  with [adhesive high-voltage labels](https://www.safetysign.com/products/6550/danger-high-voltage-label)
  on equipment. The obstructions alongside the aisle already have
  painted steel protection. Four marked work bays use 51 mm corner
  strokes, 1.1 m deep, in place of 32 hatch marks. Compare a
  [2-inch stock floor strip](https://www.creativesafetysupply.com/hazard-floor-marking-tape/).
  The return cart lane has two 64 mm edges through the full bend.

### Hardware and clearances

| Place | Earlier | Installed | Physical check |
| --- | --- | --- | --- |
| Gallery and stair | 75 mm square bars, 105 mm posts, 78 mm deck grips | 42.4 mm round grip and posts, 33.7 mm knee rail | [Galvanized tube sizes 7 and 6](https://www.simplifiedbuilding.co.uk/tube/steel-tube). The later [access pass](#gallery-stairs-and-cooling-aisle) separates the wall grips and edge guards. Shot surfaces follow the individual tubes. |
| Gallery connections | 149 × 64 × 93 mm top block, 212 × 192 × 34 mm base | Round tee 55 mm along the grip, 60 mm to the bottom of the socket. Oval foot 75 × 140 × 10 mm with 102 mm anchor centers | [Kee Klamp 10-7](https://cdn.simplifiedbuilding.co.uk/downloads/catalogues/Kee-Components-Catalogue-2019.pdf#page=7) and [62-7](https://cdn.simplifiedbuilding.co.uk/downloads/catalogues/Kee-Components-Catalogue-2019.pdf#page=16). Two set screws face the aisle. Both anchors bear on an 85 × 155 × 12 mm welded seat across the 65 mm stringer. |
| Upper deck and access covers | Holes about 139 × 29.5 mm in the tread, 42 mm lid slots and 52 mm square fasteners | 82 × 17.5 mm holes, 18 mm lid slots with a 6 mm lip and 22 mm fasteners | [Lionweld Kennedy Safegrid](https://lk-uk.com/data-downloads/steel/safegrid/) distinguishes regular traffic below a walkway from occasional access by the size of sphere retained, 20 versus 35 mm. The lower aisle carries regular traffic. The model retains a solid backing. |
| Drum inspection platform | 80 mm rails, 74 mm supports | 42.4 mm grip and posts, 33.7 mm lower bar and gate | Top edge about 1.08 m above deck. Compare [guard heights](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.29). |
| Inspection ladder | 55 × 84 mm uprights, 31 × 44 mm square-edged steps | 31 × 49 mm side channels and 25.4 mm round rungs | 461 mm clear opening and 285.5 mm between rungs. Compare [fixed ladder spacing and width](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.23). |
| Gallery log | Two oversized copies with 321 × 440 mm sheets | One [A4 sheet](https://www.adobe.com/uk/creativecloud/design/discover/a4-format.html) on a 234 × 321 mm backer | 210 × 297 mm paper, 7 mm pencil and hangers, 11 mm cable. Removed floating scrape decals when the grip radius shrank. |
| Relay lights | 1,590 × 268 × 147 mm boxes | 1,224 × 112 × 69 mm bodies with a separate diffuser | Two angle brackets and a 12 mm feed. [Philips CoreLine Waterproof](https://www.lighting.philips.com/prof/indoor-luminaires/waterproof-and-cleanroom/waterproof-luminaires/philips-coreline-waterproof/LP_CF_WT120C_EU/family) lists 1,200 and 1,500 mm industrial fittings. |
| Relay doors | 987 × 2,437 mm leaves | 805 × 2,052 mm, bottom 441 mm above floor | Handle at 1.27 m. 16 mm grip, shortened hinges, narrow grille blades, branch lines reduced from 78 to 32 mm. |
| Drum station | 1,210 × 1,340 mm insert, center 2.04 m high | 356 × 468 mm insert, center 1.566 m high | 144 mm meter bezels match the width in [Crompton's analogue range](https://www.crompton-instruments.com/downloads/2026/TE-Energy-Analogue-Brochure-UK-2026-LR.pdf). The switches, latch, lamps and glands moved with the insert. |
| Local controls | 820 mm or wider cases and varying disconnect sizes | 420 × 460 mm control inserts, 226 × 153 mm disconnects | The [800FP operator](https://www.rockwellautomation.com/en-us/products/details.800FP-F3.html) mounts in a 22.5 mm hole. Model a 29.6 mm collar with the 22 mm push surface inside it. The disconnect handle projects 42 mm. |
| Valves and pressure gauges | 586 and 712 mm handwheels, 229–393 mm dial faces | 366 and 400 mm handwheels with round grips and 155–160 mm dials | [WIKA gauge sizes](https://www.wika.com/media/Data-sheets/Pressure/Pressure-gauges/ds_pm0202_en_co.pdf) include 160 mm. Trace the new impulse tube to the manifold and the work ticket tie to the grip. |
| Exhaust guards and roof trusses | 48 mm bars, 160 mm webs and 4 m luminous strips | 12 mm bars and 16 mm rings inside a stouter hoop, 86 × 87 mm webs and 1.495 m fittings | Keep the main chords, legs, collars and loaded shoes heavier. Their ends overlap. |
| Cart and pressure openings | 3.10 × 3.73 m and 3.14 × 2.69 m | Retained above the traffic routes | Cargo clearances and the gallery floor at 3.6 m set the scale. |
| Heavy equipment | 4.6 m drums and 2.82 m chiller bodies | Retained on 5.3 m and 3.05 × 3.54 m bases | The footprint stays fixed. The recessed steel shield now takes hits at the outer plinth face. |

These dimensions guide the art. The fictional machinery and guards have
not been evaluated for safe operation in a real plant.

The consumables beside the switch room and boiler include three barrel
meshes 488–634 mm across and 879–930 mm tall, cartons 385 × 339 × 516 mm
and 337 × 553 × 337 mm cylinders. Cooling trench equipment includes
360 × 498 × 171 mm cans, 529 × 464 × 1,163 mm cases and 1,544 × 830 × 639 mm
barriers. Utility boxes are
about 1.12 m high and 520 or 920 mm wide. The portable generator housing
is 817 × 575 × 557 mm. These are retained mesh bounds.

### How much printed surface remains

The first four vertices of each atlas front give the usable flat area,
excluding pressed edges, mounting plates, floor paint and the separate
maintenance decals. A count includes each operator surface as one face.
The first reduction made the labels smaller while keeping most of
them. The installed version removes all the directional boards and
the separate hazard film.

| Family | Before · count / m² | First reduction | Installed |
| --- | ---: | ---: | ---: |
| Directions and room names | 79 / 62.123 | 72 / 11.187 | 6 / 0.146 |
| Machine names and numbers | 41 / 62.315 | 15 / 1.573 | 4 / 0.033 |
| Controls and instruments | 57 / 35.674 | 57 / 16.779 | 55 / 6.501 |
| Notices and pipe tags | 48 / 8.130 | 41 / 1.220 | 27 / 0.175 |
| Corner tape | 47 / 13.318 | 8 / 0.166 | 0 / 0 |
| Total from unrounded values | 272 / 181.561 | 193 / 30.925 | 92 / 6.855 |

That removes 180 printed faces and 96.2% of the earlier area. Controls
account for 95% of what remains. Removing the direction signs took
the atlas from 1792 × 1344 to 1280 × 1344. The [4K inspection](#fan-controls-and-stair-materials-at-4k)
led to a second layout at 2048 × 1764. The meters keep their original
resolution. The local stations now have 672 × 736 usable texels each.
Printed stock now has 0.76 roughness and 0.035 emission. The warm and
cool lamps use near-white light. Each intake has a source inside the
doorway strip and a second below the ceiling fitting.

### Projected size at eye level

Project the actual front corners with the saved field cameras. Measure
width and height from their bounding rectangle and frame share from the
projected polygon. The projections include perspective and require a
clear center ray. They do not measure actual lit pixels or subtract any
partial occlusion. Cameras are 1088 × 612 at 95° horizontal except
`intake` and `boilerReturn` at 832 × 468 and `controller` at 64°.

| View and face | Eye distance | Earlier px | Installed px | Earlier frame | Installed frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| intake · west room ID | 5.87 m | 163 × 39 | removed | 1.615% | 0 |
| intake · A door | 8.49 m | 153 × 35 | removed | 1.329% | 0 |
| westSpawn · A door oblique | 7.33 m | 124 × 83 | removed | 0.777% | 0 |
| westCold · gallery row | 5.21 m | 134 × 33 | removed | 0.648% | 0 |
| galleryLock · room name | 2.28 m | 453 × 75 | 71 × 14 | 4.842% | 0.145% |
| gallery · flash unit 2 | 10.16 m | 177 × 68 | removed | 1.049% | 0 |
| eastcold · supply name | 5.78 m | 296 × 95 | removed | 3.203% | 0 |
| boilerReturn · condensate name | 7.65 m | 111 × 108 | removed | 1.574% | 0 |
| drum · instrument cluster | 2.75 m | 200 × 272 | 59 × 93 | 6.986% | 0.732% |
| controller · fan station | 1.86 m | 370 × 440 | 185 × 212 | 23.388% | 5.774% |

The arm's-length view of the wall at `westBranch` now has zero printed
panels. On the `westCold` approach a voltage warning and disconnect
occupy a combined 0.061% of the frame. The earlier labels and hardware
occupied 2.774%. A visitor at this turn sees a corrugated service wall
between two relay doors. To inspect the applied labels walk up to a
door. For the worker's sheet look from (5.79, 5.27, −9.68) towards
(5.96, 4.46, −8.34). See `galleryStairs`, `relayEdge`, `galleryLock`,
`drum`, `controller` and `cooler` for the other profiles.

### What the checks caught

Removing the large back plates left twelve unsupported trim blocks.
Thinning a roof cap left four condensers in air. The electrical labels
and two disconnect seats also needed depth corrections. Remove the
obsolete trim, add two isolating feet per condenser and set the decals
and collars into their respective covers. The prone view caught
coplanar surfaces under all four vestibule lights. Lowering the diffuser
15 mm cleared them.

The bounds check missed a gap visible from (3, 1.67, −16),
(−16.5, 1.67, −25) and (−26, 1.67, −24). The lowest vertex of each
condenser belongs to the drain hose. The steel mounting angles start
320 mm higher. Lower the model 321 mm to run the drain into the housing,
set the two isolators under the offset brackets and check nine upward
rays per isolator. All 72 hit the actual angles within 3 mm of the
pad tops. Restoring the original model height alone fails the test.

In a separate check before the static merge, intersect individual
triangle edges and test vertex distances to neighboring triangles.
Allow 9 mm between parts for proud overlays. The first pass found
39 groups. The four condenser cases, four light inserts and drum
trim needed work. Add a sheet spanning each set of fluorescent side
channels, return the drum bands to the shaft and seat the flange bolts.
The first repeat joined all 8,637 pieces to the slab. Reducing the allowance
to 1 mm also caught small gaps at the cable hook, valve tag, latch
bases and gauge pivots. After correction the only remaining offsets
at 1 mm were paper, paint, grating overlays and printed faces.

At this stage all 17 fixture and signage tests passed. They included six lock names
viewed from both sides of each passage, 94 printed fronts checked
against 4,417 upright boxes, all 57 controls with standing room, and
8,805 opaque pieces and prop instances connected by the bounds test.
All 32 tee and anchor sets have a seat on the landing. Restoring
the previous joints and deck makes both new tests fail. That
triangle pass joins the same 8,805 pieces at a 9 mm allowance.
There are no detected coplanar conflicts in 309 views. The 274 glass
volleys still return 548 glass contacts and 274 openings without extra
concrete hits. All 16 pads pass the 746,851-pair spawn check.

The early intake walk in `1797740030129_graphics_intakeWalk` covered
162 inputs. After the rail changes all nine variations of the player
controller replay reach the raised deck without blocked frames.
`1797745513270_graphics_intakeWalk` then followed the entire route in
the running game. The 279 updates at 24 Hz cover 41.97 m horizontally
and end at (−10.174, 3.619, −9.658). Every foot position matches the
reference. All updates report standing and grounded, no mantle, no
blocked forward input and no errors. The feet rise past 100 mm on
frame 203 and come within 100 mm of the landing on frame 251. The
eye follows on frames 204 and 253. The largest eye rise in a frame
is 85 mm. This is a simulation trace with rendering skipped. The
camera runs and photos are separate.

After fitting the sockets and recessing the pressure lights the contact
and daylight data carry `262c7ac0330601969644e0e7eb8cb94b` and
`0c30ae6a7bcd655c36c5e665d2515674`. Visibility `46a5950f` covers
102 targets in 390 distinct rows. All 10 route tests passed with
these data, including 10 doorways in both directions, every stair,
51 patrol positions and the four full lane crossings. Lane lengths were
125.1 m for Cold Run, 87.1 m for High gallery, 91.3 m for Turbine hall
and 121.2 m for Boiler tunnel.

To verify the [new directions](caldera.md#team-rooms) independently of
the map's route colors, use the front corner starts at |x| = 38.44 m
and z = ±3.10 m. Walk through the nearer threshold at |x| = 35 m to
|x| = 32.5 m, both at z = ±5.65 m. The north exit is beside the
control panel and the south one beside the pressure gauge. On each
side take the three routes from the north exit, then the four from
the south one. The first turn reverses in the east.

| Exit and destination | First turn west / east | z at x = −30 / +30 m | Distance out west / east |
| --- | --- | --- | --- |
| Panel to the cooling trench | Left / right | −23.76 / −23.74 | 57.9 / 69.8 m |
| Panel to the top of the gallery | Left / right | −11.72 / −11.77 | 44.7 / 44.9 m |
| Panel to the turbines | Right / left | 0.02 / 0.02 | 46.7 / 46.7 m |
| Gauge to the turbines | Left / right | 2.00 / 2.00 | 46.3 / 46.3 m |
| Gauge to the turbines via the low ducts | Right / left | 11.91 / 12.03 | 49.5 / 51.0 m |
| Gauge to the boiler via the low ducts | Right / left | 11.91 / 12.03 | 53.7 / 53.9 m |
| Gauge to the boiler around the outside | Right / left | 23.91 / 23.91 | 69.4 / 56.7 m |

These are lengths of paths through the chosen gaps. The game's
shortest paths from the whole team use different starts. Use the
lane waypoints up to each midpoint in `tools/qa/map_routes.test.mjs`.
For the gallery add (±11, 3.6, −10) just beyond the stairs. For
both paths under the ducts take (±24.61, 0, 12.32), then either
(±10, 0, 7.85) to the hall or (0, 0, 14) to the boiler. Interpolate
where each route crosses the relay wall at |x| = 30 m. In a separate
check the test's player controller completed all 14 paths and their
returns at 60 Hz, covering 1,472.4 m of planned path. The floor plan
check still found 22 local changes in 138 probes and all ten full
crossings at the outer intakes.

Check the visibility table along the same 279 positions. The route
crosses 13 visibility cells, including the upper floor transition at
frame 228. At each eye point, test 192 × 108 rays over a 95° horizontal
field using the scripted yaw and pitch. Repeat looking back with the
pitch reversed. An independent [Embree](https://www.embree.org/) ray
test in the static scene compares each nearest surface to the active
visibility bit for its batch or prop.

| Ray test | Eligible targets | Forward hits on targets | Reverse hits on targets | Nearest hits culled |
| --- | ---: | ---: | ---: | ---: |
| Opaque geometry only | 89 | 4,423,916 | 3,308,552 | 0 |
| Include the full silhouettes of cutouts, glass and decals | 102 | 4,678,557 | 3,921,468 | 0 |

Each pass sends 5,785,344 rays in each direction. Some rays miss the
station or hit geometry outside the table. These are samples of the
static models at full detail. They skip animation, weapon sway,
subpixel coverage and fractional transparency.

### Matched views after removing the signs

All 13 views in `1797744288330_maps_calderaSize` matched the earlier
camera positions, angles, field of view and capture dimensions. All
allowed standing. All 38 expected contact meshes were present.

- At `westSpawn` the lamp is a single strip in the recess. The white
  cabinet beside the opening and the blue controls in the intake now
  read as equipment. At `westCold` a small electrical warning and a
  rotary disconnect distinguish the two doors. At `westBranch` the
  camera facing the old arrows now sees the ribbed metal sheet.
  `relayEdge` shows the side of the lamp and end of the handle.
- At `galleryEntry` the lined edges of the stair stand out against the
  dark treads. At `turbineTurn` there is a clear way around either side
  of the pair of vents. In `gallery` the two sets of generator louvers
  remain visible through the round bars. From `drum` the instrument
  housing fits between the vertical stays with clear space overhead
  for the power leads. It takes a closer approach to read the meters.
- In `boiler` the red headers and the spinning extract fan identify
  the return side. At `controller` the display reads 42.0 Hz and
  16.2 A, with the green FAN lamp lit. Both reads survive the smaller
  face at 1088 × 612. At `ravine` the cooler valve clears the grille
  and the water channel remains open. At `eastcold` the service
  opening exposes six conductors next to the closed cover.
- At `galleryLock` the small TURBINE HALL plate clears the underside
  of the tray. The steel behind the white diffuser is also very
  bright. The [isolated comparison](#recessed-door-lamps)
  led to the recessed source.

The boiler changed from 85 to 97 median luma. Median saturation fell
from 26.5 to 19.6%, close to the 20% boiler-room reference. The two
images still differ in shadow depth and color. The gallery is cooler
and busier than the peppermint power plant even though their median
luma values are both about 100. Its bright pixels have a median R − B of
−4 versus +26, and the median fine residual is 3.6 versus 2.3.
Use the measures in **Color and texture check** below. Renderer and
scene changes both contribute to these comparisons.

### What emerged at native resolution

In `1797745512635_maps_calderaPhoto1080`, all seven cameras report
standing room and both render targets are 1920 × 1080 at scale one.
There were no logged errors. Project the corners of the working faces
as above, in clear daylight. At `operator` (64°) the sheet spans
220 × 263 px. The last row reads 16:00, 10.6 bar, 86 °C and RV.
The return-line note is due at 18:00. The loop of cable projects to
294 × 320 px. At `controller` (65°) the fan panel spans 335 × 383 px.
The green FAN lens and AUTO setting agree with the live readout. At
95° the exciter at `drum` spans 110 × 171 px, the room plate at
`galleryLock` 124 × 24 px and the disconnect at `westCold` 46 × 29 px.
The small warning on the other leaf takes 12 × 11 px. Its triangle
is visible across the aisle. Approach it to read the voltage.

Four details broke the sense of scale on this route.

- In `operator` a square connector was over three times as wide as the
  rail. In `gallery` each outer post stood on two stacked blocks with
  both bolts toward the aisle. The new round sockets put the bolts
  on opposite sides of the post, along the direction of the load.
- Inspect the lower right 520 × 550 px in `gallery`. Scraps of paint
  crossed the holes and bright joints showed through the grate.
  Remove those 168 scraps and put the seams in the six solid sheets
  between the grated sections. Tighten the footprint of dirt around
  each bolt. The 1,024 px MetalWalkway013 alpha mask has 240 complete
  holes of 94 × 20 px at the halfway threshold. Use a repeat of
  896 mm in place of 1,510 mm. The narrower holes still share a dark
  backing with the rest of the upper deck.
- From (−24.82, 1.67, −11.43) the first seven steel treads show their
  top faces, but the next ten risers merge into a black slope. Compare
  the welded sight bars on [Safegrid stair treads](https://lk-uk.com/products/steel/safegrid-treads/).
  Fold bare steel 50 mm back onto each tread, 4 mm over the edge and
  18 mm down the vertical face. Stop short of the post welds. The
  collision ramp and foot contacts stay in place.
- From (0, 1.67, −10.49), a bright patch between the two diffusers
  suggests a third lamp where there is solid metal. On the steel alone
  at (784, 688, 352, 79), median luma is 155 and 5.6% of pixels reach
  247. The shared source sat 326 mm below that steel.

For the 1920 × 1080 stair check, project 48 points across the central
1.6 m of each lip. At each X take the brightest of six adjacent pixels
from two rows above its projected center to three rows below. Subtract
the luma at the same world X and Z, 91 mm below tread level. Take the
median by step, then across steps 8–17. The old edge exceeds its riser
by only 1.37 sRGB luma levels. The folded face projects to about
1.9 px there. Exclude the last step where the camera sees the wall.

At each pressure lock move the source 3 mm above the soffit. Model the
two opal faces of 1.18 × 0.09 m as a sphere of equal emitting area for
the contact shadow sampler, giving a radius of 130 mm. A separate
estimate traced 16 directions per sample against triangles near the
door. Use the endpoint and spread from `tools/lighting/contact.cpp`,
the live 1.7 falloff exponent and the 0.83 shadow weight. At 25 points
on the soffit this light's mean contribution falls from 36.64 to zero.
At 35 floor points it drops from 2.68 to 2.17 at the gallery lock,
from 3.04 to 2.47 at the west boiler door and from 2.98 to 2.42 at
the east one. Leaving the default radius would reduce those floor
values to 1.58, 1.77 and 1.74. The estimate isolates the point source.
It excludes the other lights, surface response and exposure.

### Gallery walk after the repairs

The three stills in `1797750930833_maps_calderaPhoto1080` show
the stairs from (−24.82, 1.67, −11.43), the deck from (8, 5.27, −10)
and the pressure lock from (0, 1.67, −10.49) in clear daylight at
95° on High. All three positions have
standing clearance, 1920 × 1080 render and output, and no logged
errors. Draw calls match the first inspection at 91 for `gallery`,
109 for `galleryStairs` and 83 for `galleryLock`. The retake specifies
Mirrorless. The earlier job had no camera profile setting. These
frames include lighting and renderer changes between builds. The
controlled lamp and paint comparisons isolate individual changes.

- The upper stair edges now read as separate treads. Using the method
  above, the median difference between edge and riser increased from
  1.37 to 44.61. Across all 480 samples the tenth percentile rose
  from 0 to 35.28. The lower treads show progressively more of their
  upper surfaces.
- The two lamps remain white and the steel between them reads as a
  single dark panel. In the same 352 × 79 px steel sample, median luma
  fell from 155.3 to 48.3. Only 6 of 27,808 pixels reach 247, down
  from 1,561. On the diffuser at (735, 643, 450, 27), median luma
  stayed at 255. All four plate fixings and the room name are visible.
- In the 640 × 360 px crop starting at (801, 514), the top rail
  continues through the round tee. The two set screws face the deck.
  The nearest complete foot has an anchor on either side of the post.
  In the bottom right 640 × 360 px the old rectangular scraps no longer
  cross the slots in the grate.

The same view revealed rows of bright dots on the solid panel
joints. At z = −10 m the five 8 mm edges span only 0.15–0.56 px
perpendicular to the line of the seam. Inspect the one at x = 1.365 m.
Project (1.374, 3.602, −8.55) and (1.374, 3.602, −11.45) and sample
the nearest pixel in each column from 1,568 through 1,729. Compare
with the mean two rows above and two below. In 54 of 162 columns the
edge exceeds the deck by over 40 luma levels. Peak luma is 160 on a
sheet with median 80. The 10 mm recess stays dark. Match the rolled
8 mm return to the iron trim, reducing the vertex color's linear
luminance from 0.279 to 0.057. The lighting inputs change on exactly
ten triangles. The same 102 targets retain visibility hash `46a5950f`.

The 1080p retake `1797754776932_maps_calderaPhoto1080` matches the
earlier gallery pose, conditions and 91 draws. The lips still show
faint dashes when enlarged four times. At x = 1.365 m the peak
fell to 115 and none of the 162 columns exceeded the surrounding
deck by 40. For all five joints, repeat the projection at x offsets
of −2.730, −1.365, 0, 1.365 and 2.730 m. Start eight columns inside
the rounded left endpoint and stop at column 1,729. Of 612 columns,
196 exceeded the threshold before the finish change and one after.

### Fan controls and stair materials at 4K

In `1797752403393_maps_calderaPhoto2160`, both views report 3840 × 2160
at scale one, standing clearance and no logged errors. The camera is
Mirrorless on High in clear daylight. Check the source pixels before
reducing the images. The fan controller looks legible at a third of
the output width. At native size its digits are soft, the pilots look
polygonal and the lower controls have oversized collars.

At `controller` use (9.201, 1.67, 24.31) and 65°. The front corners
at x = 7.389, y = 1.526 ± 0.23, z = 24.69 ± 0.21 project to a box
670 × 766 px. This stretched 252 × 276 texels across the door. The
repacked station now has 1.6 texels per mm, close to one per pixel.
It shares an atlas with the four instrument doors. The denser sheet costs
9.63 MiB more at RGBA8 with mipmaps. The number of signs and
materials stays fixed.

Compare [industrial switchgear](https://commons.wikimedia.org/wiki/File:IndustrialSwitchgear.JPG)
with the [800F drawings](https://literature.rockwellautomation.com/idc/groups/literature/documents/td/800-td008_-en-p.pdf)
on pages 9, 11 and 16. Measure the mounting hole and the shoulder
separately. The old start collar was 53.3 mm across and projected to
about 83 px. A flush operator is 29.6 × 10 mm and projects to about
46 px at the same location. The push surface rests 1.5 mm below the
rim. The pilot projects 11 mm. The selector is 29.8 × 27.9 mm with
a raised grip turned 45° toward AUTO. The green FAN light agrees with
the drive at 42.0 Hz and motor at 16.2 A. The display is fixed.
At 1.7 px/mm, the worst gap between the start collar and a true arc
drops from 1.54 px with 12 sides to 0.31 px with 20. Check the
profile, normals and printed alignment on the other two stations.

Look right of the controller. The old rail under each pair of pipes
stopped 35 mm short of the concrete. All eight rails now enter the
concrete by 4 mm and the two clamps by 7 mm. Follow the same metal
around each bend into its bolted wall plate. On the left, the three
520 mm mains enter stepped sleeves on both sides of the baffle.
At `galleryStairs` trace the four yellow blocks visible left of the
flight. They belonged to the pressure openings, below the guide ends.
Remove all twelve blocks and put two 24 mm fasteners through each
guide flange.

At `galleryStairs` use (−24.82, 1.67, −11.43) and 95°. Project 512
columns over the middle 2.74 m of each step. On each of the 18
risers, take 26 samples down each column from 33 to 185 mm below the
top. On the first five treads repeat from 70 to 406 mm behind the
edge. Take 0.2126 R + 0.7152 G + 0.0722 B on the containing sRGB pixel. The
original 10th, 50th and 90th percentiles were 7.86, 12.93 and 17.72
on the risers and 48.99, 65.79 and 77.72 on the treads.

At a 200 mm rise and one texture repeat per meter, the old mapping
returned to the same row of wear every fifth step. The closed-flight
mapping in `Level.stairs` now varies the starting row and column while
keeping the scale. The test finds 18 different rows on each flight
and 36 distinct cuts across both. Caldera uses painted steel for the
steps and retains the bare folded edges. To compare materials, decode
each 1024² color scan and its tint from sRGB. Take the luminance of
their product, clamp to 0.022–0.70 and average. Multiplying by one
minus metalness gives a diffuse input of 0.0033 for Metal046B, 0.0178
for Metal063 and 0.0172 for Metal055A. The painted Metal063 retains
the contrast with the more reflective bare edges. These numbers
precede weathering and lighting.

At the stair revision all 19 fixture and signage tests passed, covering 94 printed fronts
against 4,407 upright boxes. At 9 mm the triangle check joins all 8,879
parts. At 1 mm the remaining offsets are the printed faces, grate
overlays and paint. No coplanar conflicts appeared at 309 eyes.
The 28 approach and return walks still cover 1,472.4 m. Nine variations
of the stair climb reached the deck with zero blocked inputs. At
279 frames the original path ends at (−10.174, 3.619, −9.658).
The local profile reports 83 level meshes with 322,047 triangles
and four detail batches with 152,004 triangles and no zero normals.

#### Matched 4K retake

In `1797757820914_maps_calderaPhoto2160` the camera poses, clear
daylight, Mirrorless profile, High quality, scale and render device
match the first 4K pair. Both positions allow standing and there
are no logged errors. Draws remain 72 at the fan and 109 at the
stairs. The refreshed contact and daylight records are
`b3308ddfc5eca64a2803f43ff24bc396` and `0e229d7f7d98f1791d25b45b079c2896`.
Visibility `cb6763e1` covers 102 targets in 393 distinct rows. All
ten route tests passed. The two captures span renderer changes.

- In the **fan control** crop at (1516, 873), 814 × 858 px, the
  screw slots, AUTO pointer and separate pilot rims now read clearly.
  The fittings sit in fields of plain enamel like those in the
  switchgear photo. The real selectors cast longer shadows and the
  running lamps have brighter cores. On the left edge of the H in Hz,
  measure columns 2066–2077 on rows 1126–1154. Interpolate the first
  10% and 90% crossings between luma 38 and 221. The median transition
  narrows from 3.68 to 1.96 px. The display background stays near 38.
- On the **stair**, riser luma measures 11.65, 19.51 and 25.43 at the
  same percentiles. The first five tops reach 59.43, 78.72 and 92.65.
  The lower faces are still dark. The upper lips remain distinct at
  all 480 points using the six-row check above. Median edge contrast
  across the ten steps falls from 49.18 to 42.75. The grated stair
  photograph below shows through to the floor. Caldera has solid
  risers, so compare the separation of the leading edges.
- The **wear pattern** comes partly from the base steel and partly
  from the separate world-space scratch mask.
  On each 26 × 512 riser sample subtract a Gaussian blur with standard
  deviations 1.5 rows and 2.8 columns. The median Pearson correlation
  for the same step before and after is 0.973. Across all 153 different
  step pairs it is −0.002 in each image. Scratches generally stay in
  place when the base scan changes. Their locations vary between steps.

The most visible remaining surface defect is on the 520 mm pipe left
of the fan. The right-hand pipe now sweeps through its elbow to the
bolted plate. On the left, a dark streak stops abruptly above
(300, 1440). Luma drops from 36 to 26 in one row. At the point where
`Materials.js` changes the wear projection from XY to XZ, the normal's
vertical component is 0.5001. On the 32-sided pipe this gives
y = 1.47947 and z = 25.42581. At column center 300.5 that projects to
row 1439.3. Check this spot first when testing continuous wear across
curved surfaces. Keep the plate edge and sleeve joint crisp.

### Handrail light and scale

On the [Stoke Gifford access walk](https://lk-uk.com/case-studies/stoke-gifford-rail-depot/),
inspect the [1,300 × 500 photograph](https://lk-uk.com/wp-content/uploads/2022/02/Stoke-Gifford-Rail-Depot.jpg)
around (186, 432). There is a single small bright spot on the socket.
At (160, 451) the dull tube is about 25 px across, measured at right
angles to its axis. The gripping surface continues through the joint.
At x = 5.25 in Caldera's `gallery` view, the tube projects to
11.8 px across. The old square block projects to 46 × 27 px. The new
round socket spans 15.3 px across on that tube.

Compare the light on yellow paint to the visible concrete in the same
view. The [grated walk](https://commons.wikimedia.org/wiki/File:Laufgitter_Treppe_und_Laufgitter-Gang_P4420737-HDR.jpg)
has a dark worn lip, a thin strip of light and a large area of saturated
paint. The [control room](https://commons.wikimedia.org/wiki/File:Leitwarte_in_Industriehalle_P1020980.JPG)
has a broad highlight on the facing edge, a darker side below, and the
strongest wear at the first turn. These references have flat-sided
rails and different exposures. Use them to compare separation from
the floor and concentration of the highlight.

Sample 151 columns from 2 to 98% along the rail and ten rows from 5
to 95% across it. Interpolate all three sRGB channels bilinearly, then
take luma percentiles. For the photos the four points describe the
rail in the original image. In game use x = 2.428–3.615 for `gallery`
and 5.98–6.258 for `operator`. At each end project the full cross
section at (x, 4.62, −8.3) and take the two limits perpendicular to
the projected grip. The floor coordinates are (left, top, right,
bottom) in pixels.

| Source | Rail corners or pose | Floor | Rail p10 / median / p90 | Median floor | Difference |
| --- | --- | --- | ---: | ---: | ---: |
| Grated walk | 1320,589 · 1800,596 · 1800,668 · 1320,642 | 1280,721,1570,850 | 84 / 142 / 147 | 135 | 6.9 |
| Control room | 1220,1512 · 1316,1391 · 1316,1409 · 1220,1531 | 1295,1843,1495,1896 | 135 / 161 / 211 | 138 | 22.6 |
| First native | `gallery` | 1062,771,1128,795 | 194 / 210 / 230 | 124 | 85.7 |
| First native | `operator` | 675,270,810,333 | 185 / 202 / 237 | 114 | 88.4 |
| Native retake | `gallery` | 1062,771,1128,795 | 158 / 173 / 192 | 126 | 46.9 |
| Controlled trial · original | `grip0` | 225,90,270,111 | 186 / 203 / 237 | 111 | 92.1 |
| Controlled trial · remove emission | `grip1` | 225,90,270,111 | 173 / 193 / 202 | 111 | 81.7 |
| Controlled trial · installed finish | `grip2` | 225,90,270,111 | 138 / 163 / 179 | 111 | 52.5 |

The original finish adds emitted light along the crown and another
highlight toward the camera. For the controlled trial keep the wear
and roughness, turn off the emitted light, then try a darker pigment.
The existing texture's median is RGB (253, 197, 2). Scaling by 0.66 in
linear light places its red and green channels near (210, 164), the
screen preview for [golden yellow](https://www.ralcolorchart.com/ral-classic/ral-1004-golden-yellow).
That is a viewing reference. Neither a screen preview nor a
photograph measures the reflectance of a paint sample.

In `1797747170021_maps_calderaLampSeat`, all three `grip` frames
use the `operator` eye, 64° field of view, 640 × 360 output, clear
daylight and 56 draws. The first has a broad near-white edge along
both bars. Removing the artificial highlight exposes the wear at the
top but the upright is still pale. Keep the third finish. Median
color shifts from (228, 203, 125) to (191, 164, 75), close to the
control-room sample of (198, 159, 71). The difference from the
floor drops by 39.6 luma levels. The floor still reads darker than
either photographed floor. The projected rail is rounder and
the two cast sockets remain a slightly different color. The final
fragment shader matched the third trial byte for byte in the map
fixture. Its regression test checks that the grip adds no light.

The camera diaries below record the work in chronological order.
Earlier dimensions, the lettered directions and their atlas layouts
are historical.


## Baseline

The starting map code was on `4bba614`. Shared lighting was under active
development. The captures below identify the snapshots used for each
comparison. Earlier photos are listed in the [cooling trench study](studies/caldera/README.md)
and [controls inspection](WEAR_REVIEW.md). The study's generated target
remains separate from the working plant photographs.

| Check | Finding |
| --- | --- |
| West door walk | Frames 0045, 0075 and 0104 from `1797730530346_graphics_intakeWalk` move from the blue door to a corrugated wall. The two illuminated arrows have equal weight and no names. The entrance faces east, so north is to the player's left. The same decision faces west on the other team. |
| Floor plan | Both galleries start at x = ±20, z = −10. The first northbound opening at z ≈ −13 leads to the gallery stairs. Continue to z ≈ −24 for Cold Run. The central opening at z = 0 and the south service passage at z ≈ 13 both lead to the turbine floor. The opening at z ≈ 24 enters the boiler. |
| Plant floor | `1797728076434_maps_calderaPhoto` · The two drums have a strong silhouette. The lower generator and the boiler extractor both carry the same exciter diagram. Two unrelated walls say 07 CONDENSATE with the same barcode. The 3.1 m wide intake exits each have a head light, colored strips and more lights behind them. |
| Return paths | `1797729629151_maps_calderaPhoto` · In the narrow return passage and under the gallery, a light faces a light across every bay even beside a ceiling fitting. Twin service pipes in front of the boiler fan end in mid-air. |
| Current graphics | `1797730658738_maps_calderaJoins` · Check **D** on the boiler sign. This supersedes the older **C**. Additional shading brings out the cable saddles. A wall and a label on both sides of the spawn still repeat W INTAKE. The cabinet on the west return shows excitation instead of condensate service. |
| Eye level | `1797732552371_maps_calderaField` · All 18 field shots reported a standable location in clear daylight. At the central turn a flat poured block carries the identical switchgear plaque from the relay wall. Both its sides lead to the same door. The near chiller has a second control face buried against concrete. Looking down from the gallery, two upper decks have continuous rails but no way to reach them. |

## Field references

These are observations from the photos. No reference photography is included as game art.

- The [5 MW ELIN machine](https://commons.wikimedia.org/wiki/File:Dampfturbine_5_MW_mit_ELIN_Generator.jpg)
  has small equipment labels on large clean surfaces, notched mounting
  rails, groups of cables feeding a terminal and an operator facing a small
  control station at standing height. Preserve the clear working apron.
- The [air handling unit](https://commons.wikimedia.org/wiki/File:Air_handling_unit.JPG)
  has a drain trap dropping at the equipment toe. Follow the mechanical path
  to the gutter. The [outdoor chiller](https://commons.wikimedia.org/wiki/File:Air_Cooled_Liquid_Chiller.jpg)
  has a tall clean enclosure, mesh below, a deep plinth and rust biased to
  the upper edges. Keep the controls on the side a worker can reach.
- The [engine control room](https://commons.wikimedia.org/wiki/File:Engine_control_room_on_oil_tanker.jpg)
  shows a few arrays of instruments separated by quiet panel doors. The
  changing heights distinguish the standing and seated work.
- [Industrial switchgear](https://commons.wikimedia.org/wiki/File:IndustrialSwitchgear.JPG)
  has a different handle, breaker or dial pattern on each bay. Tall,
  closely spaced doors and a continuous dark base make the whole bank
  read as one machine. [Industrial PID controllers](https://commons.wikimedia.org/wiki/File:Industrial_PID_controllers_-_front_display.jpg)
  show concise paired readings. The [Tyssedal room](https://commons.wikimedia.org/wiki/File:Kontrollrom_Tyssedal.jpg)
  distinguishes a manned control wall from the local instrument stations.
- The [800T flush button](https://www.rockwellautomation.com/en-us/products/details.800T-A1A.html)
  has a 30 mm operator cap inside the fitting. The [pilot light](https://www.rockwellautomation.com/en-us/products/details.800T-P16G.html)
  has a lens, gasket and metal collar. Compare the visible cap with the
  part a finger touches, then check the outside diameter of the guard.
- [Visual character height, table 703.5.5](https://www.access-board.gov/ada/chapter/ch07/#70355-character-height)
  relates the cap height of a sign to the baseline and viewing distance.
  Use that relationship as a scale check for the longest clear line to
  a directory. The code measures distance from an obstruction limiting
  approach. The game also needs the sign readable across an entire
  intake room. The comparison does not establish code compliance.
- The [Puhagan plant](https://commons.wikimedia.org/wiki/File:Puhagan_geothermal_plant.jpg)
  and [Krafla](https://commons.wikimedia.org/wiki/File:Krafla_geothermal_power_station_wiki.jpg)
  put the heat exchanger and steam systems on a site much larger than
  the turbine hall. At Caldera the story continues through the roof and
  behind the pressure walls. The plant's footprint and pipe arrangement
  remain fictional.
- Poly Haven's [boiler room](https://polyhaven.com/a/boiler_room) has painted
  service lines at the edges, lighter floors and broad daylight from one
  wall. In the [power plant](https://polyhaven.com/a/peppermint_powerplant),
  corrosion concentrates on the leaky casing and its seams. The cleaner
  enclosure beside it has long patches of uninterrupted paint.
- The [distribution board room](https://polyhaven.com/a/distribution_board)
  has bright glazing set well back from the tiled face, with a deep sill
  and appreciable shadow under the head of each window. The high lights in
  the [empty warehouse](https://polyhaven.com/a/empty_warehouse_01) have
  a narrow steel division and sit below deeper load-bearing members.
  Daylight remains visible all the way up to the frame. At Caldera the
  heavy concrete reveal now occludes more sky when viewed obliquely.
- [Winter Mail's surface shader](https://github.com/gokayfem/winter-mail/blob/d69ae2a968ba5ac9646994427cbccb9962e386ec/winter-mail.glsl#L1022-L1036)
  locates oily streaks from the actual sleeve pitch and treats raised metal
  separately. Caldera measures distance to its own 200 mm main collars and
  218 mm bypass collars at 3 m intervals. A broken trail follows the lower
  paint near a seal and changes gloss there. The steel fittings keep their
  own material. The shader reuses the existing noise samples.
- The [HSE lighting guide](https://www.hse.gov.uk/humanfactors/topics/lighting.htm)
  distinguishes work lighting and walkway illumination. Equipment shadows
  matter. [OSHA 1910.303](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.303)
  addresses marking the purpose of disconnects and lighting the space in
  front of them. A nearby fitting can already cover this. These references
  informed the visual design only.

## Cost and replay

The table below records the earlier work through the signage pass.
See [installed cost and checks](#installed-cost-and-checks) for the current
machines. Before editing, `node tools/qa/map_detail.mjs --profile caldera` measured
85 static meshes, 276,863 triangles, 16,862,674 bytes in geometry buffers
and 3,117,056 canvas pixels. Two more animated meshes use 480 triangles.
A plain sweep submits 1,603,810 detail triangles across the 20 cameras.
These counts are independent of GPU frame time.

| Static inventory | Baseline | First revised build | Revised cabinets | Framed windows and controls | Pipe bearings | First reduction | Signage pass |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Meshes | 85 | 83 | 84 | 84 | 84 | 84 | 83 |
| Triangles | 276,863 | 262,853 | 265,525 | 277,101 | 277,485 | 276,515 | 284,251 |
| Geometry bytes | 16,862,674 | 16,070,634 | 16,117,226 | 16,424,978 | 16,458,770 | 16,380,610 | 16,556,914 |
| Canvas pixels | 3,117,056 | 3,461,120 | 3,461,120 | 3,461,120 | 3,461,120 | 3,461,120 | 2,772,992 |
| Detail triangles submitted in 20 fallback views | 1,603,810 | 1,633,648 | 1,657,820 | 1,690,548 | 1,695,204 | 1,690,656 | 1,779,702 |

At this point the local controls used the last 256 px of the smaller
atlas. The animated fans occupied two meshes and 480 triangles. Moving 16.58 m conduit
runs into the existing structural steel batches saved 99,470 submissions
in a 20-view **detail-only** fallback sweep. Their bounds had included
distant small hardware within the same draw range. Rolled door edges and
smooth powder coat cost a separate detail batch. With window reveals,
mullions, raised buttons, pipe bearings, tray fittings, post sockets
and nosings, the fallback detail count increased 11.0%. Static
triangles rose 2.67%. Geometry memory fell 1.8%. Canvas area fell
11.0%. The aperture treatment reuses the original ridge texture.

Run these from the project root. The photo commands use the
already-running QA runner and print queued job identifiers. The glass
sequence adds a shot from each side of a clerestory window. The final
command waits for a coverage report from the same runner.

```sh
node --test tools/qa/caldera_field.test.mjs tools/qa/signage.test.mjs tools/qa/fan_bank.test.mjs
node --test tools/qa/glass_impacts.test.mjs tools/qa/glass_break.test.mjs tools/qa/rain_glass.test.mjs tools/qa/spawn_protection.test.mjs
node tools/qa/map_detail.mjs --profile caldera
node tools/qa/map_overlap.mjs --extended --check caldera
node tools/qa/map_routes.test.mjs --all-starts caldera
node tools/qa/spawn_sightlines.mjs 0.5 2 caldera --ffa
node tools/qa/caldera_field.mjs --clay
node tools/qa/caldera_field.mjs --service --clay
node tools/qa/caldera_field.mjs steamHangers boilerShoes
node tools/qa/caldera_field.mjs terminal ladder highGrating --native=1080
node tools/qa/caldera_field.mjs --glass
node tools/qa/map_photo.mjs caldera
node tools/qa/map_photo.mjs caldera --study
node tools/qa/map_photo.mjs caldera gallery galleryLock westCold operator controller galleryStairs drum --native=1080 --poses=tools/qa/scale_views.json
node tools/qa/map_photo.mjs caldera turbines gallery drum --native=1080 --camera=mirrorless
node tools/qa/map_photo.mjs caldera controller galleryStairs --native=2160 --camera=mirrorless --poses=tools/qa/scale_views.json
node tools/qa/traverse.mjs intake --time=day --weather=clear --trace
node tools/qa/traverse.mjs intake --stride=15 --width=768
node tools/qa/glass_coverage.mjs caldera
```

## First build notes

These notes describe the first working solution before removing the
route boards. Use [Installed scale and purpose](#installed-scale-and-purpose)
for the current design.

| Place | Decision and measurement | Verify in the renderer |
| --- | --- | --- |
| Intake | Place the wall directory at eye level, center 1.903 m. Each 1.86 m rail carries one destination and a single arrow at the travel end. The first field board at z = −11.19 identifies the crossing before the turn. All projecting boards have at least 2.90 m of clearance. | Four thresholds and both directions of the aisle. Check lettering against cabinet edges, color and the actual openings. |
| Relay rooms | Clear the double yellow arrows on the two walls people walk parallel to. Only the inner two banks directly face the exits. Use the outer two walls to bring supply and return down to the floor. One bracketed light covers each bank. Reserve the equipment apron for a rotary isolator, louvered door and mechanical latch. | Check the task light from behind. Inspect a door side and its shadow. |
| Turbine turn | The block at x = ±24 houses a four-bay switch room. Two rear grilles take in cooling air. The hall side has lockable meter, feeder and service doors. The marker on the rear gives both ways to C. The labeled switch room is the destination from the opposite direction. | Check the printed arrows against both side openings and inspect operator height from the hall. |
| Upper access | Add a guarded ladder with 283 mm rung spacing to the service side of each drum and replace a section of fixed rail with a gate. Close the stack opening with a sleeve. The first truss center moved to x = ±6.384. At the widest flange the steel faces now clear one another by 64 mm in plan. | Check from above and below the deck. The locked ladders are scenery. Walking space is unchanged. |
| High windows | Five banks of eight on each side, aligned to the truss bays. Put each light in the middle of the 800 mm wall section at z = ±14. The steel sill runs from outside to inside. Use angle-dependent reflection over the opening. | Inspect the gap before and after shattering a pane. Check the same opening from the outside. |
| Machinery | Keep excitation and synchronization on the generator housings. Use pump duty, level and return temperature on condensate panels. The extractor displays drive frequency and current. The cooling controller has supply and return temperatures. No live telemetry is implied. | Verify captions, signal states and display hardware at arm's length. |
| Cooling trench | Identify CH01 through CH04 from west to east. The control, cable and discharge share the exposed side. Leave the opposite side free for the riser. Each 62 mm outlet drops through a trap and ends 87 mm above a slotted drain pot. | Check the gap at ground level, cabling, controller clearance, streaking below the seams and wetness along the channel. |
| Boiler | The pair of 132 mm return pipes turns back into the casing through wall unions. A pressure gauge sits above each isolation valve. Offset the two extraction ducts away from the steam mains. | Look under and behind the paired pipes. Check direction of exhaust, support, forecourt lighting and duct clearance. |
| Covered passages | Rely on the overhead fixtures in the narrow returns. Run conduit to the junction boxes on one side. Keep the high-window reflection on concrete that can actually see the turbine roof. Reduce lime and rainfall streaks in shelter. | Compare the covered returns with the outdoor trench and open turbine floor at grazing angles. |

## Instruments and measurements

- A first pass over `Level.box` found 26 signs partly or fully buried in
  the surrounding structure. The two low gallery shutters were covered by
  angled walls. The west chiller feed box disappeared into a riser. Both
  inner Cold Run signs were above the service ceiling. Shallow registers,
  handles and controllers now face real working space.
- The follow-up check projects each front rectangle and upright box onto
  both sets of horizontal axes and their common vertical. This also caught
  tray crossbars cutting through the north turbine sign and two stiles
  overlapping the guard tape. With the tray moved and the tape shortened,
  272 printed faces cleared 4,548 boxes. Cylinders, sight lines, color
  and text contrast still require camera checks.
- The first route replay passed 48 objective walks, 16,124 ground and
  367 upper standing samples, all 51 patrol positions and all ten doors.
  The initial visibility mismatch cleared after the first rebuild with
  visibility hash `a285f31c` and navigation `2cafb6a5`.
  The second all-start replay passed all 11 tests. The second sightline
  sweep reported 16/16 pads clear past 42 m in 746,851 pairs.
- A positive clearance test alone allows a sign to float. The second pass
  checks that the back is close to steel or concrete. It caught 22 lengths
  of hazard film sitting 14–28 mm off the wall and four high rack panels
  backed only by diagonal truss webs. Reuse the steel from the old strip
  housings as a folded sheet and seat the film against the steel face. The
  seven checks at that point covered 272 faces against 4,568 upright boxes, controller
  states, UVs, shader composition and routes indicated from either side.
- After opening the clerestory, the visibility hash was `9d08244a` for
  103 targets. Navigation remains `2cafb6a5`. All 11 route checks passed
  again. The spawn sweep still covers 746,851 pairs and all 16 pads clear
  42 m. The eight fixture and signage tests cover 272 faces against
  4,696 upright boxes, plus direct sight lines to controls, directions,
  the turbine lock, and the glass interaction below. Restoring the old
  tray position in a temporary fixture caused the expected upper letter
  obstruction to fail the test.
- A 309-eye overlap check found 18 hinge barrels sharing a plane with
  the folded cabinet door. Advancing the barrels 8 mm cleared all 18.
  The support check found four fluorescent strips 165 mm below the
  ceiling, eight chiller rain caps 20 mm above their skirts and gaps
  at the relay lamps and louvres. Seat the strips and lamps against
  their supports and extend the backing steel. Lane paint now follows
  the top of each threshold. The printed planes rise 3–5 mm off the
  slab and have no vertical sides to catch light at a low angle.
- Check the bounding boxes of opaque geometry and individual prop
  instances before batching, allowing 18 mm for printed detail and
  fasteners. All 8,928 parts joined one group connected to the floor.
  This catches detached groups. Rotated parts and hollow shells may
  still touch only in bounds, so inspect the joints in the field views.
- The framed window contact record `7f3e7695075c546fd49db7c124638ca3` and daylight
  grid `4f03551ae26caa9f6793599a6f369936` passed their input checks.
  Visibility `dc33d7ae` covers 103 targets. Navigation remains
  `2cafb6a5`. All 11 checks passed with shipping data, including 48
  controller walks, 16,124 ground and 367 upper standing positions,
  10 doorways in both directions and 51 patrol positions. The final
  spawn survey found all 16 pads clear past 42 m in 746,851 pairs.

### Camera log

Use `node tools/qa/check_photos.mjs --strict <before> <after>` with locally
available capture jobs. The IDs identify local review captures.
Shared rendering changes occurred between captures.

| Pass | Before | After | Matched views |
| --- | --- | --- | ---: |
| Thresholds, controls and return paths | `1797732552371_maps_calderaField` | `1797733483222_maps_calderaField` | 18 |
| Spawn and route views | `1797728076434_maps_calderaPhoto` | `1797733483386_maps_calderaPhoto` | 8 |
| Gallery and boiler reverse | `1797729629151_maps_calderaPhoto` | `1797733483612_maps_calderaPhoto` | 4 |
| Trench, intake, crossing, boiler return | `1797730658738_maps_calderaJoins` | `1797733483509_maps_calderaJoins` | 4 |
| Spawn and route views with new bakes | `1797728076434_maps_calderaPhoto` | `1797737689372_maps_calderaPhoto` | 8 |
| Crossings with new bakes | `1797730658738_maps_calderaJoins` | `1797737689666_maps_calderaJoins` | 4 |

All 12 views in the last two rows matched under the strict check after
rebaking daylight, contact and visibility. Draw calls across the eight
route views fell from 751 to 642 and the four crossing views from 401
to 362. Together that is 12.8% fewer submissions with the new map and
shared renderer. Frame time depends on the device and pass costs.

The earlier `1797728363266_maps_calderaJoins` had a browser 404. Its image
illustrates the original color cast and was excluded from the strict
comparison. The four later pairs passed with matching renderer, device,
resolution, setup, eye position, posture clearance and camera sequence.
The neutral material frame shows the supports and rail relief. It is
excluded from standing image counts.

The second pass included the following checks before the final daylight,
contact and visibility records were ready. Use these images to inspect
geometry and lettering. Visibility culling was unavailable, so the draw
counts in this pass do not measure final performance.

- `1797735529787_maps_calderaField` matched eight of the initial views
  and added `galleryEntry` and `galleryStairs`. Both were clear for a
  standing player. The neutral frame shows the stiles bridging the
  corrugations and the small return where the cable turns into the wall.
- `1797735530167_maps_calderaJoins` matched all four views in
  `1797730658738_maps_calderaJoins` under the strict comparison. The
  dark slashes under the boiler return lamps in the previous build
  disappeared. Floor markings now turn around the equipment apron. On
  the opposite side the gutter continues along the row of coolers.

After the lighting rebuild, `1797735728628_maps_calderaSlab` repeated
`boilerReturn`, then looked down from (−23.43, 1.67, 28.02) and across
from (−24.22, 1.67, 30.12). All three positions had standing clearance.
The worn white marking stops beside the cabinet footing and turns
left around the equipment. Between the two lines, the rectangle at
(365, 422), 113 × 23 pixels in an 832 × 468 frame, contained 30 pixels
below 90 in the first revised view and none in the two later passes.
Median luma there changed from 159 to 167. The marks were absent in
the neutral-material view too.

### Walking the intake

The `intake` replay in `tools/qa/traverse.mjs` begins at
(−41.33, 0.02, 0), facing −31° with 5° pitch. It uses a fixed
camera start in the west intake, between the normal team pads.
The first 104-frame input trace in `1797735743776_graphics_intakeWalk`
reached the directory. A turn after frame 63 left the player against
the west wall at (−33.313, 0.02, −7.76). An independent controller
replay reproduced all 104 feet positions. Eleven frames had forward
input with less than 12 mm displacement. Delaying the turn by eight
frames put the player in the northbound aisle. At 24 Hz and 768 × 432,
the projected main lettering grows from about 7 px at frame 45 to
12 px at frame 60. All three labels and arrows are in view there.

The corrected 162-frame controller run reaches (−27.077, 0.019, −12.691)
on the right turn towards B. It has no blocked frames by the same
criterion. To continue upstairs from there, walk 9 frames turning to
−112° with 10° pitch, then another 32 at −112° with 17° pitch. Ease
back to −90° over 11 frames with 19° pitch, walk straight for 45 frames
lowering pitch to 6°, and release forward while looking to −172° with
−11° pitch over 20 frames. The 279-frame replay reaches the 3.6 m
deck at (−10.174, 3.619, −9.658) with clear passage throughout.

On the west cold approach, A and B point left. C points right. Across the
map the order is unchanged and directions reverse. The hot vestibules have
two rows because only C and D lead directly from that decision. The camera
exactly under the gallery blade sees the right-hand jamb, so inspect again
after travelling another 1.74 m in `galleryEntry`. On the other side of
the turbine switch room both routes turn into the hall. Both arrows belong
to C. Looking back under the gallery now reveals the A plate under the
deck and a conduit entering a junction box on its approach.

At x = ±41.6 and z = ±4.2, a standing player has clear rays to all the
legend and arrow centers in the corresponding directory. The horizontal
distances span 11.12–11.43 m. The 353 mm plate uses 124 vertical texels
inside its bleed. A 66 px bold Liberation Sans capital I rises 46 texels,
about 131 mm on the plate. For comparison, at the upper rows the visual
character table gives about 123 mm if read from 11.43 m. Small service
captions are intended for a reader already in the relay aisle.

The old cool-blue indicator on each intake jamb and the small warm lights
on every boiler post are gone. The condensate cabinet reads 62% and
77 °C in the close view. The fan panel reads 42.0 Hz and 16.2 A. The
rear pressure gauge remains readable beyond the red handwheel. A gap
behind the chiller lets a technician see the riser at the end of the
trench. There is now a gate at the top of the generator ladder.

### Service inspection

The 12 additional clear-day views in `1797733920967_maps_calderaField`
reported standable positions, including two at prone height (0.54 m).
All 40 expected contact records installed. The west return points
left to the gallery and the two outer crossings point right to A and D on
their respective approaches. The upper camera shows the support entering
the roof and the handrail gate at the top of the ladder. At ground level,
a straight view along the extractor pipes shows both elbows seated. It
also exposes square relief behind round switches. The east chiller has
a bright rail where the wiring enters the case. At the drain the pipe
breaks through its dark clamp. The same orange oil spots used near the
valves look too bright against the water outlet.

Center rays from the operating aisles reached all 57 projecting control
faces. Additional off-center rays caught a partial obstruction at the
under-gallery pressure lock. From (0, 1.67, −10.49), the upper text near
(±0.55, 3.065, −8.651) fell behind a tray lip. Route the tray 343 mm
farther north and 36 mm higher, suspend it from the deck and connect
both ends to the feeds. The regression includes both high rays and 20
through the four vestibule doors, in addition to the panel center rays.

The service revision gives each running pilot and switch a circular guard
and rounded shoulder. A selector has a finger grip and an isolator stands
74 mm proud of its mounting. The small 645 × 435 mm relay isolator now
fits its cabinet. Each terminal wire enters a gland on a powder-coated
bar. The extractor returns have seven segments around each bend. The
drain tube now runs straight through the strap, with 32 intervals along
its length. The valve oil decal was removed from the water outlet.

The nine revised fixture and signage tests checked 272 printed faces
against 4,594 upright boxes. All 57 projecting controls have clear
sight lines from the aisle and 460 mm in front of the cabinet. At the
closer position a standing player capsule fits on the floor, with
both collision and visible geometry clear to the middle of the control.
The panels are scenery. Their legends describe the machine state
and do not operate the equipment.

The first colored button spanned 24 of 252 usable atlas texels. On an
820 mm wide enclosure that gave a 78 mm cap, larger than the entire
operator in the reference. The revised artwork uses 9.3 texels for
the colored cap, or 30.3 mm on the same box. Retain the deep guard,
show a narrow collar around the lens, place each function legend on
a dark insert and separate the two LCD readings with a dim rule.

`1797736869683_maps_calderaField` matched six earlier cameras and added
a view along the feeder handle and one looking up under the gallery.
All eight positions supported a standing player, with two rendered at
the 0.54 m prone eye height. The browser reported 40 of 40 contact
records installed and no diagnostics.

- In the matched `controller` views, isolate green or red pixels that
  exceed the other channel by 22 in the cap area. The green start
  button spans 14 pixels across, previously 43. The stop button spans
  15, previously 46. Both labels, the 42.0 Hz drive frequency and the
  16.2 A current remain legible at 1088 × 612.
- `obliqueFeeder` shows the short cylindrical guard and the raised
  red grip. `openRelay` shows the eight conductor entries above six
  exposed terminals, with the two leftmost terminals behind the cover.
  The bright ventilation strip that used to cross the wires is gone.
- In `galleryLock` about 35 pixels of dark steel separate the cable
  tray from the top of the plate. The complete C and TURBINES text are
  visible. In `returnSeat` both lines enter collars in the wall.
- In `drainPot` the strap runs across the straight section and the
  outlet stops over a grate. No tube projects through the strap. At
  this magnification the segmented outline of the bend remains visible.

### Steam supports

Looking up from the gallery at the two steam lines, the lower collar
seemed to float above its hanger. A triangle ray 8 mm off centre met
the crossbar at y = 7.339 and the collar at y = 7.392, leaving 53 mm
of air. The hanger rods passed beside the upper collar. Four separate
stations had the same problem. In the boiler aisle the top of each
crossbar at 4.120 sat 88 mm below the underside of the main at 4.208.
The roof braces cut through both the outer rods and a steam line.
Both ends of a pipe already meet walls, so a test that joins connected
parts alone cannot detect this.

The raised lower bar bears against the collar at y = 7.401. A pair
of lugs carries the upper collar on the same rods. In the boiler aisle
each line has a sliding shoe spanning y = 4.108 to 4.224. The diagonal
braces meet the header at z = 15.74 and 24.26, clear of the pipe rack.
Cast from the pipe towards the support and back from the bearing
towards the pipe. The two distances must add up to at most the
separation plus 1 mm. Check four lower collars, eight upper lugs and
24 sliding shoes. The original lower bar failed at (−5, 7.31, −6.1).
The corrected geometry passed all 36 contacts, 309 eye samples with
zero visible coplanar pairs and all ten Caldera and signage tests.
The extra fittings take the connected group to 8,960 parts and the
panel checks to 272 faces against 4,626 upright boxes.

Rebaking with the revised hangers gave contact
`20c28766beac0a7c306c52e2e02fb6c5` and daylight
`df4e0db6b5188c23e1bb1f719c78a9bf`. Visibility and navigation
stayed at `dc33d7ae` and `2cafb6a5`. All 11 route checks passed
and the repeated spawn check cleared 42 m for all 16 pads.

In `1797742437877_maps_calderaField` check the revised supports after
the scale changes. Both views returned standing positions at 64°
horizontal FOV. From (−8.6, 5.27, −9.67) the collar of the lower
steam line meets the crossbar near the middle of the frame. The
upper lug touches its rod. The bright skylight makes any gap here
conspicuous. From (8.57, 1.67, 20) both copper-colored shoes are
visible against the dark crossbar and the knee brace is behind the
hangers. The straight facets of the white bands remain visible at
this magnification.

### Window interaction

The first in-game glass coverage script in `1797733921021_maps_calderaGlass`
hit, shattered and collapsed all 80 panes mounted in solid walls. Every
follow-up shot and sight ray passed through the opening to the room
behind. All 80 panes reset, with no residual openings or wall cuts.
The 32 high and 48 narrow openings still keep bodies out. The wall
colliders handle these panes directly. The test covers bullets and
visibility through the wall. No walk or vault fits here.

The next check exposed a problem from a player's position. At
(−8.60, 5.27, −9.67) a ray aimed at (−9.597, 9.435, −13.439) hit the
painted mountain view after 5.705 m. With the pane broken the ray hit
the dark steel backing after 5.771 m, then concrete at 5.949 m. The
backing started 43.5 mm behind the pane along the wall normal. The view
changed from mountains to blank steel.

Open the visible wall above the two cold doors and one boiler door.
The original wall colliders remain in place so the glass system can
open a single pane to shots and sound. Individual mullions replace the
continuous backing plate, and a light tint covers the real opening.
In the fixture, cast from 640 mm on each side of every pane. Both
directions must give a clear path through the frame, hit the wall
collider with the glazing intact, admit shots and sight when broken
and meet the wall again after reset. All 160 checks passed. The paired
camera views in `--glass` use the same pane at (8.791, 9.315, −14)
from the high gallery and the eastern open section of the trench.

In the projectile simulation the gallery shot reduces the pane from 80
to 50 health. The third shot opens it, and the return view from Cold Run
has both projectile and sight clearance. A reset restores the original
obstruction. Three shots from Cold Run open the same pane to the gallery.

An additional shot survey used the player capsule on the 0 and 3.6 m
storeys, within 1.3 m of the navigation mesh. Start with a 400 mm
grid and refine to 200 mm around the western bays. Test for a clear
rendered opening, then fire three 30-damage shots at 900 m/s. Check
that exactly the targeted light broke, sight and projectile paths
opened through the wall, and reset before the next position. All 80
lights admitted a shot from somewhere inside the station. A difficult
angle was the southwest bay at (−19.5, 9.315, 14) from (−29.2, 1.67,
5). The outside search found 34 shots from the trench. The main
boiler aisle and part of Cold Run have roofs below the windows. A
clear path across the glass itself does not guarantee a ground view
from that side.

### Impact and reset

With framed openings, `1797737360916_maps_calderaGlass` passed all 80
in-game break, sight, follow-up shot and reset checks. Rays beyond 56
openings met a backstop. The others had no solid within 12 m. All host
walls remained enabled and no residual cuts remained after reset.

In `1797737360801_maps_calderaField`, aim from (8.6, 5.27, −9.67) in
the gallery at (8.791, 9.315, −14). Check the view from (9, 1.67, −23)
in the trench after the third shot, reset and repeat in reverse. All
seven camera positions allowed standing. The sight and shot paths were
closed after one round and open on both sides after three in each run.
The first shot left a radial crack at image center and a separate puff
of concrete dust above it.

Replaying the same shots with the Caldera colliders logged both a glass
impact at (8.791, 9.314, −14) and a concrete impact at (8.773, 8.940,
−13.6). Even the third shot kicked up concrete. From the trench the
extra impact moved to z = −14.4, the opposite face of the wall collider.
The wall still stops rounds while the glass holds. The effect check
now skips an entry or exit mark only where the hit is inside the matched
glazing. The two replays went from six extra concrete hits to zero.
The four glass crack effects and both third-round breaks remained.
The three new impact tests reproduced the duplicate events before the
change and pass with the fix, including exposed wall and oblique shots.

After the fix, `1797741774574_maps_calderaField` matched the seven
standing shots and reproduced the same sight and projectile results
before and after reset. The first shot left a radial crack at (544, 308)
and a few bright glass flecks. The separate dust cloud above it was
gone. Compare each run's first hit with its own intact view. In the
92 × 44 pixel patch starting at (500, 229), median absolute luma change
on the 0–255 scale fell from 33.84 to 1.07. Pixels changing by at
least 40 levels fell from 1,559 to 9. Within the central 480 × 660 mm
of the shot pane, 64% of pixels changed by at least four RGB levels
on opening, averaged across channels. In both neighboring panes under
0.1% changed that much. The view from the trench showed fragments
breaking from the same light.

Repeat the three-shot volley on each of the 80 inside and 34 outside
lines found above and along both normals 640 mm from each of the 80
panes. All 274 volleys gave two glass hits and one break, with no
extra impacts. Each broke only the aimed pane and opened both sight
and projectile paths. Reset before each volley.

### Color and texture check

Use 832 by 468 sRGB frames, luminance proxy 0.2126 R + 0.7152 G + 0.0722 B,
median (max RGB − min RGB) / (max RGB + 16), and median red minus blue
among the brightest 30% of pixels. Fine detail is the median absolute
residual after a 1.1 px Gaussian. The exposures and subjects differ.
These values flag cast and contrast problems for inspection.

| Image | Luma 5 / 50 / 95 | Saturation | Bright R − B | Fine residual |
| --- | --- | --- | --- | --- |
| Poly Haven boiler room, rectilinear 95° view | 35 / 124 / 208 | 20.0% | 18 | 1.7 |
| Poly Haven peppermint power plant, 95° | 16 / 100 / 187 | 16.0% | 26 | 2.3 |
| Old boiler return, `1797728363266_maps_calderaJoins` | 11 / 74 / 158 | 42.5% | 83 | 2.9 |
| Before changing lamp color, `1797733217871_graphics_calderaFrequency`, base | 10 / 76 / 184 | 38.2% | 91 | 1.8 |
| First revised boiler return, `1797733483509_maps_calderaJoins` | 16 / 83 / 195 | 25.0% | 59 | 1.9 |
| Second boiler return, `1797735530167_maps_calderaJoins` | 15 / 85 / 199 | 21.6% | 51 | 1.9 |
| Rebaked boiler return, `1797737689666_maps_calderaJoins` | 15 / 85 / 199 | 21.6% | 51 | 1.9 |

The old orange ceiling lights tinted the concrete almost as strongly as
the red lines above it. Warm-white aisle lights now use a lower intensity,
with amber for the local fan fittings. A warmer return than the cooling
side of the plant still helps orientation.

For lettering, use the original 1088 by 612 `westCold` view. Compare the
90th minus 20th percentile of sRGB luma on the main words. The sampling
boxes are A (548, 258, 90, 15), B (549, 295, 78, 15) and C (511, 336,
89, 16) in left, top, width, height order. The first pass gave 42, 83
and 105. The nearest light washed out A. Raise the source 107 mm, move
it 90 mm toward the wall and use 10 instead of 24 candela over the sign.
Use a rougher enamel to spread highlights and a smooth powder finish on
the pressed doors. The original ribbed texture made the doors look like
pieces of the corrugated wall.

In `1797735529787_maps_calderaField`, the three measured contrasts rose to
106, 125 and 133 respectively. The wall sample at (524, 164, 58, 48)
fell from median 229 to 208. Changes to renderer exposure also affected
the result. All four entrances show their complete directories. After
turning left from A and B, the next plate points into the passage on
the right. Looking back after the turn, B sits beside the real stairs.

The 64° close view of the two left arrows in `westBranch` showed a
repeated long scratch and screw stain. Each arrow now has 96 × 96 texels
instead of 64 × 64. The second plate samples the opposite arrow in
reverse horizontally, keeping both directions correct and staining
below the fasteners. The smaller electrical caution decal uses 64 × 100
texels to make room. Tests compare each printed arrow's final UV
direction with the route plan.

### Intake in rain and mist

All seven cameras in `1797738049090_color_calderaLinear` reported a
standing position and a valid linear frame. In the 640 × 360 output
at dusk with rain, the BOILER plate still reads over the near door,
but the bright strip below it veils the printing. In daytime mist
both side labels look pale beside the central INTAKE sign.

Use the same 90th minus 20th percentile of output luma as for the
directory. At dusk the two samples in `entry` give 66 for BOILER
(314, 58, 39, 22) and 106 for COOLING MAIN (543, 127, 67, 13).
In `intake` the values are 44 for COLD RUN (19, 85, 80, 16), 44
for BOILER (565, 85, 57, 16) and 137 for INTAKE (287, 165, 63, 17).
No pixel in these samples exceeds 247. The labels lose local contrast
before the lettering reaches white.

With the labels removed, `1797742599816_maps_calderaLamp` isolates
the two lights at each doorway. Change the small source from
(−35.672, 3.251, ±5.65) to (−35.081, 3.548, ±5.65). Separately raise
the overhead source from 5.6 to 6.596 m. At 640 × 360 in daytime mist
the four variants gave these results. A bright pixel has sRGB luma
of at least 247. Use (21, 106, 72, 31) for the north door, (547, 106,
72, 31) for the south and (12, 285, 616, 73) for the floor.

| Source moved | North bright | South bright | Median floor | Median frame |
| --- | ---: | ---: | ---: | ---: |
| Neither | 7.0% | 6.8% | 154 | 140 |
| Door | 13.0% | 13.0% | 152 | 138 |
| Ceiling | 7.0% | 6.8% | 144 | 128 |
| Both | 13.0% | 13.0% | 142 | 125 |

The elevated ceiling light reduces the broad wash on the concrete.
The door source lit up the underside of its own housing above the
diffuser. In rain at dusk the corresponding bright fraction in
(288, 87, 64, 20) rose from 8.6% to 15.6%. The effect did not carry
round the corner. In clear daylight facing the relay at
(−35.75, 1.67, −5.63), both frames had median luma 94. Seat the point
within the 39 mm opal strip at (±35, 3.736, ±5.65), 3 mm above the
underside of the lintel. Check that each strip contains one source.

### Recessed door lamps

In `1797747170021_maps_calderaLampSeat` keep the ceiling lights at
6.596 m. Compare the same door and floor rectangles as in **Intake
in rain and mist**. Each of the four daytime mist captures uses the
same 16-unit source, player position and 640 × 360 frame.

| Intake source x, y in m | North at 247 or higher | South at 247 or higher | Floor median |
| --- | ---: | ---: | ---: |
| −35.081, 3.548 | 13.4% | 13.4% | 138 |
| −35, 3.716 | 10.8% | 10.8% | 137 |
| −35, 3.772 | 6.9% | 6.8% | 137 |
| −35, 3.736 | 6.9% | 6.8% | 137 |

The first two light up the steel above the luminous strip. The third
puts the light inside the beam. The last keeps the same clean edge and
seats it in the diffuser. In rain at dusk the bright fraction in the
door patch falls from 16.3% to 8.4% while the floor median changes
from 150 to 148. At `westCold` the relay sample (313, 142, 76, 78)
stays at 118, both frames at median 86.

At `galleryLock` compare the shared source at heights 2.364 and
2.693 m. The steel at (261, 229, 117, 26) drops from median 177
to 80 and from 6.5% bright pixels to zero. The diffuser at
(245, 214, 150, 9) stays at median 255 in both. The room plate
clears the tray and the glowing patch directly under it has gone.
Both captures had 79 draws. These comparisons move the dynamic
source only. They share one set of baked contact shadows.

### Daylight at the glass

Compare industrial interiors at 95° horizontal field of view, 832 × 468
pixels, pitched 9° upward. The first number is the center of the
rectilinear projection as a fraction of panorama width. Use the same
sRGB luma calculation as above. For each photograph take the median in
the glazing rectangle, then in the adjacent shaded wall rectangle.
The values depend heavily on subject, exposure and camera position.
Use them to check the relative brightness of the two surfaces.

| View | Glazing and wall in x, y, width, height | Glass | Wall | Difference |
| --- | --- | ---: | ---: | ---: |
| 0.47 · Distribution board | 156,185,166,179 and 578,120,157,145 | 252 | 137 | 115 |
| 0.449 · Empty warehouse | 351,215,129,30 and 293,216,38,53 | 252 | 107 | 145 |
| 0.77 · Peppermint power plant | 42,96,141,159 and 5,302,161,69 | 253 | 123 | 130 |
| Gallery before, `1797728076434_maps_calderaPhoto` | Projected opening and concrete | 102 | 61 | 40 |
| First revised gallery, `1797733483386_maps_calderaPhoto` | Projected opening and concrete | 145 | 78 | 66 |
| Gallery with apertures, `1797737689372_maps_calderaPhoto` | Projected opening and concrete | 219 | 85 | 134 |
| Gallery after the scale pass, `1797744288330_maps_calderaSize` | Projected opening and concrete | 238 | 96 | 141 |

For the 1088 × 612 gallery views, intersect each camera ray with the
south window plane, originally z = 13.439 and now z = 14. Use the bay
centered on x = −10. Stay within 3.14 m of center, sample the middle
68% of each 806 mm light at y = 9.13–9.744, and compare with the wall
at y = 7.74–8.16. Round the two medians and their difference separately.

### Clear the switch room approaches

A previous pass kept a 300 × 630 × 359 mm folding sign beside each
switch room at (±22, 0, 2.63). The same warning appeared on opposite
sides of a dry service loop in every condition. Neither location has
an entrance mat, a wash down, an active spill or a crew at work.
Both stands and their solid and navigation proxies are gone. Keep the
small voltage notices at the actual cabinets. Compare the approach from
the intake with the reverse from the generator hall and check both
routes when rounding the corner into the aisle.

The new navigation key is `6fbc91ed` and the visibility key is
`f3118006`. The generated [floor plan](caldera.svg) and both lighting
files were rebuilt. All 11 checks on plan generation passed, including
48 player walks to the three objectives, 16,132 standing points at
ground level and 367 on the gallery. Run the additional asset check
on the saved files with `node tools/qa/map_routes.test.mjs caldera`.

## Reading a bend in the return line

At the fan controller, the paired 132 mm zinc pipes meet sleeves, a 90° bend and a bolted end flange. On the old sweep the interpolated centreline briefly bent tighter than 66 mm. Across sixteen returns, 96 triangles turned inwards. Each new [elbow](../../src/world/maps/CalderaDetail.js) has a centre radius of 86 mm, 20 mm on the inside, followed by a 14 mm straight seated in the flange. The fabrication dimensions are estimates. The inspection uses the same fixture from either plant room.

- [x] Verify all sixteen fittings, surface direction, endpoints, bend radius and projected area of every triangle within one percent.
- [x] Unroll the finish of straight, tapered and bent tubes. Put the seam underneath, match image scale around and along the pipe and preserve the silhouette. Keep six-sided bolt heads on planar faces.
- [x] Inspect the controller at 3840 × 2160, using a 576 × 426 crop starting at 2844,1566. Compare captures 1797760985337 and 1797772309291. Check that the cut along the straight section disappears.
- [x] Investigate the wedge that remained in the highlight. Projecting the mesh onto the crop showed it crossed triangle edges. In 1797773808891 the edge disappeared with [reflection occlusion](../../src/render/OccField.js) disabled. The mask exposing its slope threshold traced the same curve. The old material applied the whole effect as soon as the vertical component of the surface normal passed 0.55. Fade it from 0.55 to 0.84, keeping the original strength on flat ground.
- [ ] Reinspect the complete view with the new transition on the shipping material. Inspect bends from the floor and the opposite side.

The diagnostic used an off-axis 1024 × 576 tile of the 4K view starting at 2672,1496. In the original crop take columns 68–297, find the first masked pixel from row 150 below the threshold, and discard rows outside 155–254. Compare luma two pixels above that crossing with one below it. Use 0.2126 R + 0.7152 G + 0.0722 B in display values. Across 221 usable columns the **mean signed step** was +9.34 levels, −0.17 in the soft trial, +0.12 with occlusion off. Natural variation remains. The neighbouring straight pipe changed by 0.18 levels on this measure across 147 columns.

The continuous shader regression interpolates a quarter turn through 131,072 samples under a fully obstructed reflection. It also varies vertex normal length, which changes with interpolation between sparse rings. The maximum error against the intended response was 0.00000082. The largest adjacent step was 0.00936 on a scale of 0–1. This test isolates the response and leaves the room, roughness and colour variation to the camera retake.

```sh
node --test tools/qa/round_stock.test.mjs tools/qa/caldera_field.test.mjs tools/qa/occ_field.test.mjs
node tools/qa/weather_gl.mjs
node tools/qa/caldera_field.mjs controller returnSeat --native=2160 --camera=mirrorless
```
