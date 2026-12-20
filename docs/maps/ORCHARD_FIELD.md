# Orchard estate field notes

The approach should make sense to a worker in the vineyard and to someone
arriving at the gate for the first time. The cellar, loading court and
vineyards share a production story. Gameplay still depends on clear through
lanes, climbable barrel groups and the long view into the central square.

## Checklist

- [x] Compare each gate, press and cellar from the lane and the working side.
- [x] Trace a delivery through the estate and check the tuns, storage, paths,
  sightlines and player clearances against the [plan](orchard.svg).
- [x] Inspect photographic evidence of equipment scale, materials, wear,
  handwritten cellar records and light falling across a row of vessels.
- [x] Repair the press, storage and supporting details where the view warrants it.
- [x] Check signs and fixtures from both directions, open floors and planting.
- [x] Review matched color and clay frames, a close view and an adjacent route.
- [x] Correct and reshoot the counter, barrel joints, upper window boxes,
  press braces, alley reflections and type placement on the visitor plan.
- [x] Test movement, railings, storage, shot surfaces, cost and spawn-to-goal routes.
- [x] Check a loaded handcart through the gate, around the workshop and
  past the counter into the cellar. Check where leaves touch the player.
- [x] Verify shots at reachable window glass and inspect the wet court.
- [x] Compare actual projectile impact positions with the rendered surfaces.
  Retest the open pail, stone counter, stock and doors from standing height.
- [x] Compare paving at the same sun angle and estimate the effect of sharpening.
- [x] Verify the office, reception and rooflines. Check the shape of the
  plaster stains against shaded masonry in the photographs.
- [ ] Repeat the two sheltered office views with their revised limewash.
  Check dry and wet weather and compare an exposed wall at the pier.
- [x] Verify the reflection above the terrace, the glass feet and the bloom
  on the shaded grapes.
- [x] Check the supporting bars, cleanout hatch, relocated tap, tray and
  approach to the outdoor tuns against a cooper's drawings.
- [x] Replace the dashed joints on the terrace with fitted board edges.
  Check which beams carry the end joints and where the fixings go.
- [ ] Check the clear stems and feet against bright stone and shadow.
  Compare the measured draw cost at Low and Medium quality.
- [ ] Isolate the black pixels between berries. Compare the nearest bunch
  and its shaded neighbour with the same pose and rendering settings.
- [ ] Compare final movement and close shots. List remaining limits.

## Baseline

The starting point is the [estate overview](orchard.md), [previous close
study](ORCHARD_PHOTO.md) and [review](ORCHARD_REVIEW.md). Retain original
camera names for matching views. The archived generated studies and the
photographs serve different purposes. Only real photographs
inform the observations about working equipment below.

### Working references

| Source | Observation at the working distance | Implication in the map |
| --- | --- | --- |
| [Muga cellar](https://commons.wikimedia.org/wiki/File:Muga_Wine_cellar.jpg) | Circular heads stand out in the dim room. A lane along the row gives access to several vessels. The brighter tops pick up light from one side. | The approach should reveal the shape of the casks, the runners that keep oak off damp paving and the space to get a hose or cart through. |
| [Mackmyra store](https://commons.wikimedia.org/wiki/File:Mackmyra_Whisky_-_Warehouse_Whisky_barrels_at_Hackeberga_Castle.jpg) | The hoops are dull, the serials face the aisle, the bungs face up. The dunnage casts a narrow dark band on the next row down. | Use the visible support and marking principles. This is a whisky store. Wine references guide the rest of the room. |
| [Jesus College cellar](https://commons.wikimedia.org/wiki/File:Oxford_-_Jesus_College_-_0531.jpg) | A numbered oak door connects to case storage. Bottles lie in dense groups, necks toward the operator. Gold and red capsules identify groups. Services stay above the jamb. | Give the store an entrance, group stock by lot and run power to the lamps. |
| [Andrew Shansby's old press](https://commons.wikimedia.org/wiki/File:Grape_press_for_wine.jpg) and [basket press](https://commons.wikimedia.org/wiki/File:Wine_Press.jpg) | A thrust head sits under the drive. A hinged band opens the basket and the tray has a low outlet. Wood darkens at the bottom of the old cage. | Trace what turns the spindle, where a person stands and where the liquid goes. |
| [Castle Zavelstein](https://polyhaven.com/a/castle_zavelstein_cellar), [Drachenfels](https://polyhaven.com/a/drachenfels_cellar), [pergola walkway](https://polyhaven.com/a/pergola_walkway) | Lateral daylight dies quickly around an opening. Under a canopy each bright leaf sits in front of darker growth. Sun dapples go much softer at the bottom of the outside walls. | Keep window reflections and leafy edge light local. Avoid bright fringes around every branch. |
| [Clos de Vougeot](https://commons.wikimedia.org/wiki/File:Chateau_du_clos_de_Vougeot_2.JPG), [Red Mountain Cabernet Sauvignon](https://commons.wikimedia.org/wiki/File:Red_Mountain_Cabernet_Sauvignon_grapes_from_Hedge_Vineyards.jpg) | A subdued grey roof and slim upper windows sit behind broad blocks of vines. Small berries stack tightly. Cloudy blue-grey bloom varies by berry and dark patches reveal the polished skin. | Keep the variety consistent along a cane, use the existing grape shader for samples on the counter, vary bloom coverage and reduce the fruit relative to the leaf and rail. |

The starting level on the 4bba614 layout has 341,504 triangles, 48
meshes, 17,861,324 geometry buffer bytes and 659,456 procedural canvas pixels.
The 6 detail batches account for 180,248 triangles and 10,621,556 of those
bytes. These counts come from `node tools/qa/map_detail.mjs --profile orchard`.
They exclude the new runtime lighting textures.

The first close review used `cellar-lit`, `pressCourt-lit` (1797731167189),
`pressfront`, `eastloft`, `cellar` (1797729628983), `loft`, `harvest`
(1797728075728), `entry`, `vineFront` and `eastTurn` (1797730658540).

- Six casks stand on end at the same depth. Two oversized boards occupy a
  shelf on the far wall. The bottle racks use visual trim, which allows a
  player to stand inside both racks. The wine bottles are as much as
  50 cm tall on the tasting counter. The cooperage has windows all along
  the loading side and no service door.
- The hand lever is 3.45 m above the ground. The tray feeds straight
  toward a drain. The gate mark on the press duplicates the badge over
  the doors in the same sightline. There is no collector under the spout.
- The two unguarded 7 m stair flights rise 3 m in 15 steps. The upper
  gallery has the same upright wine barrels as the store. A central pane
  on the free-standing garden screen faces a second open-air path.

### Decisions and dimensions

All dimensions are design choices in metres. Photographs without a known
scale only supply proportions and evidence of use.

| Approach | What a player should find |
| --- | --- |
| Carriage gates | A rotated plan on each 0.67 m garden screen, oriented to the entering player. Smaller 2.25 m destination boards under the arbour. Two ties bear on each end of the eave. An inward-opening 1.06 × 2.25 door separates the two rear office windows. Reception is west, administration east. Only the cellar needs its pendants on during the day. |
| Loading road | A 2.65 × 2.86 double door opens between posts. Neither leaf would sweep through the staged casks beside the door. The right-hand handle turns toward the hinge. The workshop plate sits on that leaf, clear of the joint. A separate 1.14 × 2.22 staff entrance gives the enclosed side path a destination. Exterior tuns have individual numbers, tap handles and slotted drip trays. |
| Press court | An iron ratchet and angled extension put the grip about 1.34 m up on the working side. A broad follower fits inside the split oak basket. The corner channel leads to a removable pail about 38 cm tall. Rinse water can reach the grate. A maker's plate sits to one side of the latches. |
| Cellar | The approach sign faces the route decision. Six 1.10 m long horizontal puncheons stand on paired sleepers and chocks, with bungs at the top, a recessed head on each end and serials facing the aisle. The last on each side clears a pier. A 1.17 m staff door opens between the racks. The existing wall remains solid. Additional roof covers the narrow strip over the stock. |
| Storage racks | Bodies stop at the cabinet face. Rounds pass through open shelf space and stop at the timber back. Staggered bottle rows rest on two rails. Wine, case markings and capsules correspond to either Réserve 2017 lot 08 or Blanc 2019 lot 21. |
| Stairs and terrace | Both 4 m wide flights keep the original 7 m run, 3 m rise, 15 treads and smooth player ramps. Rails return into the parapets at the landings. Retired barrels carry pinned table tops on the terrace. |
| Tasting | Bottles are 30.2–31.6 cm tall, with two open for samples, corks on the bench, glassware, a price card and a spittoon. Two pours match the listed 2 × 5 cl. The 44 cm bronze dish carries two picked bunches. The host has a narrow lane behind the counter. |

The portal and plate details are scenery. These changes retain the existing
closed estate boundaries. The press and cellar fittings have no operating
animation. Check both the physical hit and the rendered surface when testing.

### Which vessels belong here?

[World Cooperage](https://www.worldcooperage.com/barrel-dimensions/) lists
a 225 L barrel at 89 cm long, with a 71 cm belly and 58 cm head. The
six horizontal casks in the cellar are much larger. The closest size in the
[Radoux large barrel range](https://www.radoux.fr/en/wp-content/uploads/sites/2/2025/03/LARGE.pdf)
is the 500 L Transport on page 43. Its staves measure 110 cm. Diameter
is 92 cm at the belly and 79 cm at the head, with eight hoops. The estate
uses 110.4 cm, 91.2 cm and 71–78.6 cm at the outer rim. The middle pair
have eight hoops. The other four have six. This is a scale reference.
The estate's vessels have no assigned nominal capacity.

The same hardware would be misplaced on the outdoor vessels. The
[Radoux cask drawings](https://www.radoux.fr/en/wp-content/uploads/sites/2/2026/09/Foudrerie-Eng-2026.pdf)
show two front bars from 40 hL upward, an oval inspection closure with a
cross piece, an offset tap and a separate low drain. The 80 hL example
on pages 76–77 is 235 cm deep, with a 240 cm belly and a 216 cm head.
The estate tuns are shorter and broader at 225.5 cm deep, 272 cm across the
belly and 222 cm across the inset head. Page 78 shows the oak chocks on
separate seating. The photographs on pages 72–73 show how the ends of
the bars and the inspection screw catch light.

Each outdoor head now has iron-ended oak braces between the inside edges
of the rim and a 42 × 57 cm oval cover held by a yoke and hand screw.
The number plate fits between the two braces. Move 43 cm to the right
of the hatch to draw a sample. Under the outlet at y 1.086 the slotted
tray at y 0.584 leaves 50 cm for a jug. The outlet stands directly over
a slat. This is a sampling point. The map omits the separate bottom
drain and hose needed to empty a cask.
Both casks stand on chocks above the 45 cm brick plinth. The projecting
tray retains the old front edge. Standing clearance, the grip, brace
faces, tap, hatch and the projected landing of a drop on the grille
are tested at both vessels. On the larger barrels and on the inclined
braces in the cellar, the oak grain runs the length of each batten. A
texture test compares UVs across the long faces and checks every end
and bevel triangle for collapsed coordinates.

### What the reverse approaches changed

The first set of corrections still left a window looking straight at each
bridge pier. Ray tests measured 0.78 m between the glass and the pier. An
offset, louvered air inlet now serves each lower store. From the rear of
the carriage court the initial three identical windows gave no clue where
people could get into the room. The reception and office doors now face
the gate maps, with a window on either side. The office ranges and upstairs
stores extend beyond the old boundary wall to their own hipped eaves. They
are closed volumes. Their interiors are outside play.

The raised office and cellar plates are on the route a visitor would take.
The tasting counter has a single smaller sign facing the guests. The host
can get to the storage side without a second sign at knee height.

### Code references and checks

- [ProcThreeTree](https://github.com/cktang88/procthreetree/blob/b5e867e4ca255dca93f1fbdc7e9a4e7c1c921deb/src/tree.js#L17-L65)
  applies transmission in the directional lighting pass, and
  [its canopy](https://github.com/cktang88/procthreetree/blob/b5e867e4ca255dca93f1fbdc7e9a4e7c1c921deb/src/shader/canopy.js#L136-L168)
  considers how much sky a leaf receives. [Living Trees](https://github.com/lovisdotio/living-trees/blob/8c3b9762c6897098f8768daa1062ee6c2430f416/forest/shaders.js#L95-L112)
  treats distant foliage coverage separately. Orchard derives the fraction
  from the height and radial position of each spray. This works even on
  distant sheets with only four corner vertices. Storing a constant integer
  shift in the repeating U coordinate preserves the same alpha cutout in the
  shadow and color passes. Only the shadowed sun contributes transmission.
- [Shibati's window bays](https://github.com/magicgh/shibati/blob/8a44166d8c2d6629eb6058c324bb0095234a7ef0/src/facade.js#L22-L58)
  use sill heights to determine barriers. [Caltech Explorer](https://github.com/Robertboy18/caltech-explorer/blob/40fdf6e191495be4b78b4eb974c118b48d9668f1/src/housePortals.js#L53-L72)
  checks headroom from the dimensions of the arch. Both teams credit Astra
  6.3 in their project descriptions. The corresponding Orchard checks follow
  the heights of the sloping stair guards, landings, cupboard door, barrel
  heads, table tops and the open bays behind the arch. Trellis screens lost their
  impossible four-way windows. Pins and wires carry trained growth and a
  riser supplies a hose in the shade. Only the broad piers bear pots.
- `node tools/qa/orchard_work.mjs --clay` queues a fixed 1088 × 612 native
  Medium inspection. Baseline job 1797732515402 sampled 17 color views and a
  clay view. The original `host` and `deliveries` cameras intersected planting.
  Move the former to z 19.055 and the latter to x 20.2 for subsequent checks.
  Treat these two as new views. Retain the other 15 for comparison.
- At the old counter the grapes were 6.4 cm wide and visibly faceted.
  In the Red Mountain close-up the berries are about one fifteenth of the
  bunch length. In the region x 109–155, y 173–395 of the 274 × 450 reference,
  median RGB is about (160, 171, 183) with darker rubbed patches. The original
  `pour` view has dark aubergine and almost black surfaces. Differences in
  exposure and sun angle preclude matching those RGB values literally.

### Physical verification

| Check | Result |
| --- | --- |
| `node tools/qa/map_routes.test.mjs orchard --all-starts` | 13 passing with the regenerated nav, plan and visibility data. 10,166 standing positions on ground, 674 upstairs. Both loops, all 48 objective walks, nine doorways in both directions, stair flights, patrols, loft and arbour crossings and the southern boundary test pass. |
| `node --test --test-name-pattern='orchard:' tools/qa/spawn_zones.test.mjs` | Both protected rooms admit 0.00 m of enemy floor. Approach paths stop the opposing bot at 5.3 m from either team's start. |
| `node --test tools/qa/orchard*.test.mjs` | Twenty-two passing. The new fixture walks eleven sequences in each direction and turns down both rack aisles at 60 Hz. It checks all 33 standing poses, 29 vaults and climbs, a delivery by cart, shots at the press, doors, tuns, deck, casks and shelves, sight through railing gaps on each slope, direct hits on both rails, coverage over the racks, every canopy triangle's atlas coordinates, cask board seams, batten grain, the glass profile and the floorboards over the joists. |
| `node tools/qa/map_detail.mjs --profile orchard` | 376,246 triangles (+10.2%), 49 meshes, 19,384,020 buffer bytes (+8.5%), 1,052,672 canvas pixels. Six detail batches, 216,074 triangles, 12,255,268 detail buffer bytes, zero degenerate normals. The extra mesh carries five glasses. The larger sign canvas adds the visitor plans and work labels. |

In the first collision audit a shot at the screw passed through the press
and the service door hit concrete. The corrected press has a cylindrical
basket and separate metal spindle, socket and sloping wooden grip. Each
closed door has a thin wood collider ahead of its masonry backing. These
surfaces leave the approaches and their nav paths intact. Another check tests
12 points along each outward-opening leaf through 18 angles. None of those
864 samples strikes a crate, barrel, post or return. Across the 64 remaining
windows, the center rays have at least 1.23 m of clearance. The 15 points
per window at sash and shutter height all have support behind and sweep
clearance in front. The first roof check caught eight cypresses coming up
through slate. Their roots are now in the earth behind the eaves. All 46
cypress axes clear the roofs. The visibility data required another rebuild
after the window and roof checks.

### Could someone move the stock?

A person can cut the corner of the tun plinth. A handcart has to turn
wider at (17.4, 25.5). The [access test](../../tools/qa/orchard_estate.test.mjs)
takes a load with the 0.80 × 1.20 m footprint of an
[EPAL Euro pallet](https://www.epal-pallets.org/eu-en/load-carriers/epal-euro-pallet)
up to an assumed height of 1.355 m. A vertical cylinder of
radius 0.75 m encloses that rectangle through every turn, including half
a sample step. It starts 35 mm above the paving. At 2,998 samples along
118.35 m the cart clears the estate colliders from the east gate to the
loading doors, around the tuns to the tasting bench and back through the
eastern passage into the cellar. The closed press gate stays shut.
The last stop leaves space for the private door to swing. This checks
the route for a load. The cart itself is a measuring tool.

A separate geometric check clipped the visible triangles to the same
height range. The closest solid trim on the gate turn is a stone
plinth at 0.81 m from the route centre. Some leafy cutouts project
closer. To check whether these block the view, sample the branch atlas
at intersections with rays following the walking and delivery paths.
Use ten heights and nine lateral offsets out to ±0.36 m. Across 10,620
rays at rest, no opaque leaf crossed the player's centreline or the
inner 0.36 m at eye height. In the narrow host aisle a few leaves can
brush a knee at z 19.33. This check uses the original alpha threshold
of 0.36 and excludes gusts and mip filtering.

### Projectile impacts at arm's length

An initial survey fired from each of the 30 standing positions and
compared the first impact with the visible surface. At the pail, the
collision cylinder covered the mouth. One downward shot hit 36 cm
before reaching the remaining liquid. At `bung` an impact sat 44 mm
in front of the cask. At `rackEnd` a shot passed through a shelf to the
backing 75 cm behind it. A shot from `host` struck timber through the
stone counter.

The press and pail, cask ends and hoops, storage, tuns and door plates
now reuse [drawn parts for collision](../../src/world/maps/OrchardCollision.js).
The open top of the pail admits a vertical ray to y 0.0705. The cask
heads sit 0.516 m from the centre with a separate card 18.5 mm farther
out. Filled casks and the press basket have solid cores inside the shells.
The plated end of the press handle reports metal, while the grip reports
wood. The enlarged counter cap retains clearance behind the host.

The [regression test](../../tools/qa/orchard_estate.test.mjs) fires
actual game projectiles with the named camera's yaw, pitch and player
eye position, then compares each impact against an independent triangle
ray including the first 60 Hz step of drop. All 17 first contacts are
within 7 mm of the drawn surface. These cover `turn`, `welcome`, `bureau`,
`deliveries`, `private`, `stamp`, `rackEnd`, `bung`, `basket`, `pressHandle`,
`ratchet`, `tap`, `pail`, `host`, `hatch`, `draw` and `deck`. A repeat of the glass coverage
script in the local map fixture repeated all 136 hits and resets.
The map has 204 collision meshes comprising 29,744 triangles and
748,068 bytes of vertex and index data before physics engine overhead.
The existing route geometry remains unchanged.

The first attempt to climb a cask from the aisle failed. The controller
found the shoulder at 1.09 m, but its landing a quarter metre farther in
overlapped the raised bung. Extending the whole barrel collider up to
the plug blocked vaults from both sides. Instead, a small foot support
0.30 × 0.603 m bridges the rise to 1.13 m under the plug. It only affects
movement. The test exercises all 12 side vaults, six climbs from the
front and four from the rear where there is space behind the heads.
The low ceiling requires a crouched landing on top. Three climbs onto
the counter and four onto the upper tables have full standing room.
All 29 landings remain grounded after another 20 frames at 60 Hz.

### First native comparison

`node tools/qa/check_photos.mjs 1797732515402_maps_orchardWork 1797733543489_maps_orchardWork`
matched 15 standing poses. Both sets are 1088 × 612 internally and on
output at Medium, with 28 of 28 contact groups loaded and no browser
diagnostics. Median draw calls were 76 and 75 respectively. The largest
change was +6 on the ascending `flight` view. Neither excluded camera
is counted here. The two corrected poses `deliveries` and `host` both
have standing clearance in the second run. Concurrent renderer adjustments
also affect this comparison.

| View | What changed or still needed work |
| --- | --- |
| `bin`, `clay`, `stamp`, `rackEnd` | The clay view shows the stock, feet, aisle and doorway with the labels removed. The shelf is legible in shade. At `stamp` the fraction of display luma below 15 dropped from 24.1% to 17.8%. The covered `bin` room lost the white strip over the racks, reducing the 95th percentile from 186 to 126. |
| `inside`, `vault` | Facing back out, the doorway and lamps frame the path to the press. New cask head seams broke up into black dashes at grazing angles. The [Muga photo](https://commons.wikimedia.org/wiki/File:Muga_Wine_cellar.jpg) shows continuous seams and pale head battens across the grain. Its ironwork groups several bands at the ends. [Chilean cooperage](https://commons.wikimedia.org/wiki/File:Oak-wine-barrel-at-toneleria-nacional-chile.jpg) and [cellar rows](https://commons.wikimedia.org/wiki/File:Lightmatter_wine_barrels.jpg) show the different tones of new and aged hoops. |
| `flight`, `landing`, `terrace` | The new rails meet the deck returns. Over the empty tasting tray the flower boxes read as hard jewels against solid green lumps. In the [window box](https://commons.wikimedia.org/wiki/File:My_favorite_window_box_-_panoramio.jpg) the outline breaks around individual leaves. [Pelargonium](https://commons.wikimedia.org/wiki/File:Pelargonium_flower_macro.jpg) has five soft petals with pale throats in each floret. |
| `deliveries`, `workshop`, `tuns` | Light through the arbor reaches the door. The plate clears the double leaf seam. Three fixtures above two taps were excessive. The west window of the workshop still reflected a distant hill at eye level across an enclosed lane. |
| `turn`, `basket`, `pressHandle`, `tap` | The edge of a vine row crossed the text on the plan. The screw sits behind an actual drive now, but the ends of the round braces mask their own bolts. The tray leads down into the pail. |
| `pour`, `host` | The counter has space for a working pair of glasses. [A cellar tasting room](https://commons.wikimedia.org/wiki/File:Porto.Grahams02.jpg) has clear stemware with highlights concentrated on the rims and feet. The first material made the whole bowl white. |

On the left head in `bin`, x 268–327 and y 395–458, median luma was
102 and median R − B was 72. The centre of a labelled head in the
689 × 458 Mackmyra photograph at x 156–208 and y 250–331 measured
100 and 86. The paper card was much brighter in the game and the fine
residual was 4.59, versus 2.84 in the photograph. The visible joins,
paper and variation from cask to cask warrant separate attention.

### Corrections after the first capture

- Fit the ends of the casks with shared oak boards. Every internal edge
  has two faces with opposite winding on that edge. Each plank has a
  separate run of grain. A narrow shaded line marks the join. The same
  construction closes the much larger tuns and the follower in the press.
  The first mesh had coincident vertices at each pole. After removing
  them, all five test sizes cover more than 99% of a complete circle with
  no zero-area triangles, exposed seams or overlapping joint strips.
  Shoulder radius varies by up to 19 mm on either side of nominal. Each
  hoop follows the taper at its own distance from the head. Keep the
  volume of the aisle and the original bearing points on the sleepers.
- Keep only one work lamp above the two draw taps. The separate lamps
  under the loggia identify the covered door approach. The drive straps
  on the press now end at paired iron discs with a raised bolt head.
  Taking 1.46 m as an example shoulder height at the `ratchet` camera,
  the leather grip at 1.4 m radius is 57 cm away. Moving the grip by
  one of the 22 teeth either way would put it 72–76 cm away, within
  a short lean. The projected drip point at (3.00, 6.08) lies 85 mm
  from the pail axis, inside its 166 mm rim radius.
- Keep the names on the visitor plan between the buildings and vine rows.
  Form the flower boxes from actual stems, groups of cupped florets and
  curved leaves growing out of the terracotta boxes. The same flowers
  grow in the arbour containers.
- Shade the clear glass with view-dependent edge reflection. A 22 mm
  fill above the heel of a tasting bowl gives roughly 50 ml. On the
  map the two bottles have corresponding dark and pale samples. An
  analytic approximation of the walls and stairs now masks the valley
  reflection on low glazing by the cooperage and stair flights.

### Checking the corrections at the same angles

`node tools/qa/orchard_work.mjs turn inside terrace workshop pressHandle pour tuns`
produced 1797736180814 at 1088 × 612, Medium, 28/28 contact receivers and
no browser diagnostics. The seven views match the previous player poses.
These SwiftShader frames establish appearance and draw counts. They do
not predict hardware frame times.

| View | Check |
| --- | --- |
| `turn` | CAVE clears the cellar block and VIGNES sits between two rows. The plate still fits beneath the lintel from the standing position. |
| `inside` | At 3× the nearest cask has an inclined brace, continuous board edges and a narrow dark gap inside the rim. In x 224–297, y 541–610, the count of horizontal steps from luma above 25 to below 15 drops from 54 to 9. Exposure is 1.7777 in both frames. The two middle casks have two close hoops at each end. |
| `terrace` | Individual flower heads separate against the window. The right sash catches the hill and the left one faces the darker gallery. At 3× the plank joints break up into dashes. |
| `workshop` | The upper left light shows a little blue above the wall. Below it the fixed lane view catches shade. In x 501–566, y 244–300, fine luma residual falls from 2.71 to 0.33 as distant foliage disappears. |
| `pressHandle` | Four iron ends and four peened heads are visible on the near side of the frame. The wooden handle enters the angled socket below the screw. |
| `pour` | The sample colors agree with the bottles. The dark foot discs are gone, but against the bright stone the near glass stem almost vanishes. |
| `tuns` | A single lamp spans the pair. Each side spout sits over its own tray, clear of the inspection hatch. Joint spacing and grain change across each head. |

The initial terrace boards had 8–12 mm open joints. At a distance a
pixel would fall on alternating light board and dark subfloor. Now
24 courses at 278 mm pitch run between both parapets, overlapping the
masonry by 16 mm at each end. Alternate courses start with a short
length. All 108 end joints and 432 nail heads lie over the 2.44 m
joists visible from below. The eased edges meet at a 3 mm recess.
The plan area of the 132 boards measures 146.517 m² with no reversed
triangles. The coverage test requires every pair of bounding edges
to agree along the board and between rows.

### Close review

`node tools/qa/orchard_work.mjs riser wires private bung cases tray ratchet pail glass --clay`
produced 1797734010962 on the second build. All nine 1088 × 612 views
have standing clearance and no browser diagnostics. The clay pass shows
the loop returning to the supply pipe and the nozzle at the bottom. From
the far side of the same wall the pins, ties, leaf stalks and empty stretch
of lower wire can be distinguished. The lower wire is sparsely planted.

In `private`, x 400–666 y 110–533, the door's median display luma is
26, R − B is 13 and the median fine residual is 0.86. The two shaded timber
doors in [Stone Alley 03](https://polyhaven.com/a/stone_alley_03) are at
33 and 35 luma, 15 and 19 R − B, 0.66 and 0.89 residual. The estate's
timber reads darker. Its angular grain is similar in contrast.

The `bung` image is close enough to read Réserve 2017 N° 08–02. It crops
the top of the plug. The related case reads lot 08 at the next stop.
The `tray` view resolves both the upper bottles and the shapes in the
window boxes. The `glass` view shows the red sample, the rim and stem of
the empty glass and the stone through it. `ratchet` shows the wooden arm
entering the socket. `pail` confirms the channel terminates inside the
opening, clear of the swing handle.

### Gates, vines, weather and breakage

At the two spawn views `westSpawn` and `eastSpawn` in 1797734011023 the
vine and cellar arrows point opposite ways, as expected when entering
from opposite sides. Neither exterior lantern glows in daylight.
`eastGallery` looks under the arbour and back at a shaded loading door.
The three posts read against the light on the thresholds. The foliage in
`olive` retains its darker core. In `arbour` and `harvest` the canopy
opens to the sky in overlapping layers. Some leaf sheets seen edge-on
under a beam are still conspicuous. The earlier gate shots used different
starting slots. Treat them as additional approaches.

`node tools/qa/orchard_work.mjs basket bin wires --rain` in 1797734015625
shows rain in the press court, both iron straps meeting their bolts and
the wet outer wall behind the training wires. The covered racks remain
dry in `bin`. All eleven standing views across these two jobs returned
without browser diagnostics.

Job 1797734035986 ran [glass coverage](../../tools/qa/suites/glass_coverage.script.js)
in the game. Each test fires a rifle at a registered surface, checks the
next shot and line of sight through the broken opening and resets the
surface before moving on. There are 136 registered surfaces, including
128 paired faces in 64 window assemblies. All 136 took fire, shattered,
collapsed in the render batch, passed the subsequent round and sight
checks and restored. Twenty shots stopped on geometry behind the opening.
There were no disabled hosts, remaining cuts or unlinked colliders.
These windows remain outside the movement routes. The game classified
128 surfaces as too deep to traverse and eight as tilted.

### Fruit at arm's length

The first full size view of the vine showed a purple-red stripe on
the upper side of each berry. In the Red Mountain photograph the
bloom forms broad blue-grey patches. The darker bare fruit sits
in small groups among them. The existing atlas has 16 varieties of
skin. A separate patch mask now travels with the fruit as the player
walks around it. The shader varies coverage between berries, and
returns more diffuse blue light from the areas with wax. It uses
the same two skin lookups.

Compare `grapevine` and `vineReverse` in 1797734011023 and 1797736908793.
These are matched 1088 × 612 Medium frames in dry daylight. For the
second build, the brightest bunch in x 630–673, y 343–408 changed
from median luma 60.71 to 80.97, with R − B shifting from +3 to −6.
The shaded bunch in x 486–514, y 435–467 changed from 29.14 to
42.07 and from −1 to −5. Under overcast light the reference crop
at x 103–154, y 113–363 measured 158.32 and −21. The photograph
had smoother transitions even after accounting for the different light.

At 3× magnification the new color revealed clusters of almost black
pixels along the apparent edges. To separate these from genuine gaps,
the [edge check](../../tools/qa/orchard_berry_edges.mjs) reconstructs
the centre and radius of each fruit in camera coordinates. Send a
ray through each pixel centre and find the nearest sphere entry. At
that sphere, test whether a neighbour in the same 2 × 2 group would
miss the surface. The method counts only projected fruit in two
unobstructed crops. It ignores other meshes and postprocessing.

| Build | Bunch | Projected pixels | Luma < 4 | Of those, near an edge |
| --- | --- | ---: | ---: | ---: |
| 1797734011023 | Near | 6,350 | 575 | 571 |
| 1797734011023 | Shade | 2,307 | 439 | 437 |
| 1797736908793 | Near | 6,350 | 497 | 493 |
| 1797736908793 | Shade | 2,307 | 427 | 425 |

[Three's roughness adjustment](https://github.com/mrdoob/three.js/blob/r186/src/renderers/shaders/ShaderChunk/lights_physical_fragment.glsl.js#L7-L12)
uses differences between adjacent normals. The old path discarded
fragments outside the sphere before the lookup and roughness steps.
[GLSL derivatives](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/dFdx.xhtml)
require a continuous expression. A helper sample just outside the
silhouette could give [sqrt](https://registry.khronos.org/OpenGL-Refpages/es3.0/html/sqrt.xhtml)
a negative number. In the revised [fruit shader](../../src/world/maps/OrchardFruit.js)
the projected half chord stays finite even outside the boundary. Only
after computing derivatives does the shader discard the misses and
write sphere depth. This retains the spaces between berries. The
tradeoff is running the lighting calculations over the corners of the
bounding square before discarding them.

To estimate this cost, project the quadrilaterals of all 9,082 berries
and clip them to the screen at 41 standing poses. Subtract the projected
area of an inscribed 16-sided polygon from each, counting overlaps.
With the 1088 × 612 view this gives 19,864 px at `grapevine`, 16,416 at
`vineReverse` and 14,120 at `pour`. Their combined corner area per view
is at most 2.98%, 2.47% and 2.12% of the frame respectively in this
geometric estimate. This ignores occlusion, fragment grouping and early
depth rejection. No triangles, textures or passes were added by the fix.

### Checking what the terrace windows face

The first `tray` photograph showed terrace vineyards in every window.
From the left end of that table the reflected view looks back over the
parapet, through the nearest arch, past the east tower and finally
toward the roof over the office. There should only be long views
through the gaps in that sequence.

The four windows lie at x −4.11, −1.37, 1.37 and 4.11. Their outer
faces are at z −17.798. From eye height 4.67, sample the centre of each
of the eight lights per sash, x offset ±0.30 and y offset ±0.26 or ±0.78
from 5.46. Reflect the direction from the eye across the glass, then
apply the per-light distortion from [glazing](../../src/world/maps/OrchardMasonry.js).
For a CPU check, trace each ray against visible meshes in the
[fixture](../../tools/qa/depot_fixture.mjs) with Three's Raycaster.
Ignore the first 18 mm to clear the surface. Count anything within
52 m as local and compare with the analytical shader equations at a
50% cover threshold. These are geometry comparisons, before filtering
and without alpha sampling or wind.

| Eye position [x, z] | First estimate, out of 32 | Revised estimate, out of 32 |
| --- | ---: | ---: |
| [−5.72, −13.033] at `tray` | 19 | 30 |
| [−6.6, −13.21] | 19 | 29 |
| [−3.49, −13.03] | 21 | 29 |
| [0, −13] | 22 | 30 |
| [1.14, −12.34] at `terrace` | 19 | 30 |
| [7.02, −13] | 19 | 30 |
| [8.06, −11.18] at `ridgeline` | 16 | 29 |

The first estimate used the tower's front wall and an arch with no
depth. Accounting for 39 cm of arch depth on either side of the centre
plane, the tower flanks, roof taper, press gate and offices improved
agreement from 135 to 207 of 224 samples. Fourteen of the 17 differences
involved foliage. From `tray` the rays through the third window's
lower left lights reach the tower. Those in the fourth window have much
more open hillside. The panorama
lookup finds the intersection with the 94 m backdrop cylinder. Across
the 31 `tray` rays that also reached a backdrop triangle, the maximum
absolute UV error against that mesh was 0.00086. This is a geometric
approximation. It has no second camera or extra texture read and cannot
show moving players or resolve individual leaf cutouts.

The matched `tray` and `glass` retake 1797736908512 was captured while
the new terrace was being baked. It loaded 26 of 28 contact receivers.
The leftmost window now shows the return and a strip of valley, the
middle panes pick up the gallery, and the last sash has the broadest
view of the hills. At this angle the grain of the table ran across
the narrow ends. The revised UVs align it with the 2.036 m boards.

### Reading glass against light stone

The serving counter is carved stone. In the first `glass` shot, the manual
vertex colors near the clear glass feet were as dark as the bottle
contacts. Peak attenuation is now 16% under an empty glass and 36%
under a sample, compared with 92% under the dark bottles. Two shorter
marks follow the corks. The standing menu has a long, narrow footprint.

In a [white wine glass](https://commons.wikimedia.org/wiki/File:White_Wine_Glas.jpg)
and a [copita](https://commons.wikimedia.org/wiki/File:Copita-of-amontillado.jpg)
the foot partly disappears into the pale background. A narrow dark rim
and a bright curved reflection keep its outline legible. Downsample
both photographs to 420 px high. In the white glass the third percentile
of display luma in x 34–46, y 343–396 is 77% of the median background
at x 11–24 over the same rows. In the copita, x 48–60, y 325–392
gives 72% of the background at x 15–28. The median through each crop
is within 1% of the background. The stem also transmits most light.

The [glass material](../../src/world/maps/OrchardTasting.js) uses the
turning profile's V coordinate to locate the thick foot and stem and the
rolled lip at the top. These thin bands darken where they would refract
the pale surface out of view. Direct and environmental highlights remain
visible after alpha blending. All five glasses share one transparent mesh
with 1,235 vertices and 2,160 triangles. There is no transmission pass
or copy of the color buffer. Refraction and caustics are approximations.

At exposure 1 the first retake changes the median luma of the empty
foot (x 651–689, y 380–394) from 78.28 to 136.27. The adjacent stone
(x 644–693, y 429–443) changes from 150.55 to 155.55, giving a foot
to stone ratio of 88% after the adjustment, up from 52%. Under the red
sample (x 791–823, y 365–375), the corresponding ratio changes from
54% to 88% compared with the stone in x 784–838, y 414–427. These
ratios include contact shadows on the slab.

### Office light and protection from rain

`node tools/qa/orchard_work.mjs bureau welcome pier ridgeline` gave four
standing views in 1797734818689 with the full set of contact maps and
no browser diagnostics. The office plate, latch, canopy returns and kick
plate are visible from both gates. The sun reaches the reception wing
from the side. The wall behind the public door remains in shade. In
`pier`, the louvres stay clear of the obstruction and admit air behind
the gallery. From `ridgeline`, the rail ends at the landing and the trees
stand beyond the tiled roofs.

At `bureau` the timber at x 484–565, y 272–447 has median display luma
33.62, R − B 14 and fine residual 0.76. Compare the brown door in
[Stone Alley 03](https://polyhaven.com/a/stone_alley_03) at x 598–792,
y 22–288, with 33.19, 14 and 0.65 respectively. The photographs are
832 × 468 projections with a 95° horizontal field of view.

In [Stone Alley](https://polyhaven.com/a/stone_alley) the darkest flecks
cluster around the threshold. The long shaded wall above the letterbox
has very little high frequency contrast. In the two gates a wall protected
by 4.51 m of canopy had heavy black patches almost up to the rafters.
To isolate the sources, project each pixel of the plain crops back
onto the rear wall at x ±33. Sample the concrete scan at (z, y) / 2.2,
the mineral mask and the two larger noise layers at their material UVs.
Subtract the local mean with a 30 px Gaussian and fit the luma residual
using the sampled albedo, normal, stain, wear, grain and contact terms.
The scan's albedo alone accounted for 37% of the variation at `bureau`
and 32% at `welcome`. With all terms it was 82% and 79%. These are
approximate fits. Individual weather layers are correlated.

The revised [limewash](../../src/world/maps/OrchardMasonry.js) blends 56%
toward the measured linear mean of each scan at full cover. The patina
falls by 69% and wetness by 90% on those faces. The effect diminishes
toward the open edge, below about 1.18 m and above the eaves. The contact
at the foot and the original texture normals remain. This uses the two
existing materials, with no extra draw or texture lookup.

### Movement and capture

The [named routes](../../tools/qa/orchard_work.mjs) use feet in [x, z, y]
order with floor height omitted at grade. The [test](../../tools/qa/orchard_estate.test.mjs)
steers the actual player controller at 60 Hz. Distances include steering at
corners. These are movement checks. Video needs a separate camera track.

| Route | Walk time and distance | Where to look |
| --- | --- | --- |
| `welcome` | 2.1 s · 9.4 m | From the reception threshold turn south at the west gate diagram, then round the screen toward the vineyard board. |
| `office` | 2.3 s · 10.6 m | From the office threshold pass the north window, then leave the sheltered east court toward the cellar board. |
| `gate` | 8.1 s · 37.5 m | West gate map and split signs, then the tasting room. The first straight take hit the olive bed. Pass its southern edge at z 15.68. |
| `behind` | 3.1 s · 13.5 m | Enter the 0.81 m aisle behind the tasting bench (0.745 m at the coping), look past the samples to the gate, then pass between the cask and the trellis. |
| `delivery` | 9.0 s · 41.3 m | From the workshop doors go south under the loggia, round the two tuns and approach the counter along the west return. |
| `staff` | 7.5 s · 34.5 m | From the counter approach the private door, turn back through the arch toward the hand press, ending at its grip. |
| `cellar` | 7.5 s · 33.9 m | Walk from the grip around the west side of the press past the pail, then through the portico to the staff door and turn west behind the casks. |
| `loft` | 9.4 s · 43.0 m | Both flights and a continuous crossing of the gallery, looking south through the bays and north to the chateau. |
| `terrace` | 4.9 s · 21.4 m | Short west stair ascent to the two bottles on the upper table. |

Two short takes expose changes in material and lighting especially well.
Look targets here use [x, y, z] order.

- `cellarShort` takes 5.1 s over 23.3 m. Walk from (0, 2.45) under the
  vault. Look first at (0, 2.3, −5.53), then (−4, 0.78, −15.63) on the
  second western cask. Finish on the shelf at (−3.2, 1.24, −17.5).
- `handRoute` takes 5.1 s over 23.5 m. Walk from (10.75, 12.09) through
  the eastern passage. Pan from the arch to (4, 1.83, 5) on the ratchet,
  then finish on the collector at (3, 0.32, 6.17).

### Controller takes at 24 Hz

In the original `cellarWalk` capture 1797730009160, frames 19, 38 and 57
approach the two large boards. Frames 76, 95 and 111 pan left and end
against a pillar. The 111-frame trace has six rendered checkpoints at
768 × 432. At the same end pose the new casks now divert that trajectory
by 0.53 m. For a better look at the work, the following two takes use
[traverse](../../tools/qa/traverse.mjs) input sequences with real ground
acceleration. The local controller check uses the same frame count, yaw
and pitch interpolation and starts with 14 settling frames.

- `cooperage` goes 13.35 m in 113 frames. At frame 64, before camera bob,
  the centre ray strikes the number plate at (−4.008, 0.704, −15.097).
  The player passes through the cask aisle and stops at (−2.727, −16.655)
  looking down at the 2017 cases, between the shelf and the cask.
- `press` goes 7.61 m in 105 frames. The first attempt walked onto the
  press plinth. Slow side steps keep the camera on the paving around the
  ratchet, basket and outlet. At frame 93 the central ray meets the
  channel. At frame 105 it passes under the handle and reaches the base
  of the pail at (3.082, 0.070, 6.115). The player remains grounded and
  has standing clearance on all 218 frames of the two revised routes.

Both paths are now built into [traverse](../../tools/qa/traverse.mjs).
Add `--trace` to collect only the controller trace. Use `--stride=12` for
two inspection frames a second, or omit both flags for all 24 frames.

```sh
node tools/qa/traverse.mjs cooperage --time=day --weather=clear --stride=12
node tools/qa/traverse.mjs press --time=day --weather=clear --stride=12
```

### Paving study

The fixed 832 × 468 `pressCourt` camera gives a patch of paving in shade at
x 574–717, y 383–412 and a lit patch at x 338–547, y 425–465. For each
crop measure median absolute luma residual from a 1.1 px Gaussian blur
on display values with Rec. 709 weights. This describes small-scale
contrast. It depends on the view, material and renderer.

| Source | Median luma | Fine residual |
| --- | ---: | ---: |
| [Stone Alley 03](https://polyhaven.com/a/stone_alley_03) shaded blocks, x 267–621 y 343–455 at 95° | 101.72 | 2.64 |
| Pergola Walkway in shade, x 739–809 y 341–445 at 95° | 90.86 | 1.85 |
| Orchard shade, job 1797732356887 | 73.92 | 6.47 |
| Orchard shade with revised sharpening, job 1797733217697 | 73.48 | 4.82 |
| Same frame, normal strength × 0.55 | 73.49 | 4.83 |
| Same frame without sharpening | 73.41 | 3.66 |
| Orchard shade with revised paving, job 1797734188778 | 76.85 | 4.21 |
| Revised paving without sharpening | 76.78 | 3.20 |
| Orchard sun, job 1797732356887 | 164.15 | 7.13 |
| Orchard sun with revised sharpening, job 1797733217697 | 163.80 | 5.27 |
| Orchard sun with revised paving, job 1797734188778 | 167.45 | 4.31 |

Normal strength barely affected the residual. The stones retain the
relief and gloss. A +0.36 mip bias on their color sample and a 17% blend
toward the average of the scan reduce fine grain. The wall shader still
sees the original stone scan. In the final shade and sun crops the median
R − B values are 8 and 42, down from 14 and 50 respectively. The new
`pressCourt-base` and `entry-base` frames retain individual stones, dark
seams and the abrupt shadow at the court entrance. The small-scale
contrast in shade remains higher than either photograph. Renderer and
lighting changes also contribute between jobs.
