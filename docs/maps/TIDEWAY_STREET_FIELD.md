# Tideway street and shop windows

Start at the west ticket window, walk to the tram, follow the boarding kerb
past the shops and look back across the rails. At 20:12 a passenger should
be able to find a ticket machine, choose the right platform and tell which
shops still trade. The street has to make sense at pavement height and at
a shallow angle through wet glass.

See the [terminal](TIDEWAY_FIELD.md), [harbour](TIDEWAY_HARBOUR_FIELD.md),
[plan](tideway.svg), [earlier generated targets](TIDEWAY_PHOTO.md) and
[graphics source review](../GRAPHICS_COLLECTION.md).

## Checklist

- [x] Compare real facades, street-running trams, ticket windows and night lighting.
- [x] Trace visible surface conflicts to the builders in [TidewayStreet.js](../../src/world/maps/TidewayStreet.js).
- [x] Check where water runs, which parts carry weight and where customers and staff could stand.
- [x] Read the exterior timetable, route strip, machine, booth and shop notices together.
- [x] Compare the energy thrown by lit signs and pendants with the actual luminous areas.
- [x] Check twelve standing positions and a separate reflection angle against collision and floor heights.
- [x] Inspect all six rendered views at 1088 × 612, including the street, checkout and ticket information.
- [x] Check the revised checkout, office, timetable and street from twelve positions for overlapping faces.
- [x] Measure where rain reaches the pavement by the counter and where the building keeps the till dry.
- [x] Retake the shop checkout and the booth after the close review.
- [x] Check seat and screen sections, case supports, individual price tickets, merchandise volume and the shop's closed door.
- [x] Compare the projected tram door against the loaded leaves and check parallax through both windows.
- [x] Inspect eight standing views of the grill, newsagent and lanterns. Compare the same camera angles at the shop windows and enlarge the areas around the fixtures.
- [x] Trace the cold pans, serving utensils, shelf, chiller base and pulls through the loaded meshes.
- [x] Check that the low tongs touch metal, the packing sits on its shelf, the two orders fit the menu and the spit clears the heater.
- [x] Check every drink in the grill cabinet for support. Separate the bottle and can finishes from the paper shelf tickets.
- [x] Reduce the two price boards. Test the prices from the seats and queue and check the worktop lighting.
- [x] Retake the grill, check the reflected tram and zoom in on the food, prices, chiller and bottle shoulders.
- [x] Compare forecourt glazing with parked vehicles at dusk and at night. Test landings on the roofs and bonnets of all four vehicles.
- [x] Shoot through the closed newsagent's front into both chiller doors. Check the gaps above and below the internal rails, then reset the round.

The first set of captures predates the smaller signs and the two distinct
return destinations. In that pass, the approaching camera sees 3 Junction
and car 2741. Its destination strip is
distinct against the cab, with median display luma 44.7 and 95th percentile
232.9 across the strip. The cab glass is much darker at 30.0 and 57.5.
The roof lamps, tactile kerb, wet rail and the drain each have a distinct
highlight width. The platform case and booth agree on stops and fares.
The first look through the mart window revealed a plain red cylinder
and repeating coloured blocks where the eye expects a label, slots and
recognisable packets. The closed booth borrowed its bookcase from the
flats above the shops. Those two views prompted a second pass at the
checkout and the ticket office.

## The tram platform and service enclosures

Two narrow wings carry equipment between the hall and the trams. The first
1920 × 1080 `tram` frame showed a bright clerestory above a near-black wall.
Its 1.32 m wide enclosure had no visible service door. The panel at
(1092, 284)–(1189, 380) measured 220 median display luma, with a standard
deviation of 4.4. The wall at (711, 470)–(1870, 759) measured 14, with a
standard deviation of 3.5. The planted trough looked sealed because its
solid lid stood 60 mm above the soil.

- [x] Fit locked paired doors on the outer face, away from passengers
  reading the map. Both 731 mm leaves open toward level paving. At
  z 15.20 the jamb clears the nearest trough end at z 15.28 by 80 mm.
  The service doors are fixed scenery. The working public exits remain
  in the hall.
- [x] Give incoming air low grilles, warm air a high outlet, and water a
  pitched path over folded blades into the street. At the roof, the
  scupper feeds a hopper and a clipped pipe with a shoe. A hood lights
  the lock from below its lip. These small sources share existing batches.
- [x] Keep a single fare and network case on each arrival ramp. The
  duplicate at the far end of each wing and the continuous bands of light
  are gone. The ticket office plaque now sits over the serving aperture
  on a satin backing. Check the reader and lettering for glare in the
  next night capture.
- [x] Leave an opening of 516 × 1416 mm in the coping, down to bark
  58 mm below the rim. The roots of the sedges enter the substrate.
  Staining follows the tapered faces of the concrete. Each trough keeps
  its original cover footprint.
- [x] Move the machine screen from z 15.17 to 15.65 on the same island.
  A standing player could only approach straight on beyond z 15.30,
  past the bench. The 404 × 294 mm screen has a separate wet cover.
  Sixteen raised keys carry the same legends as the hall machines.
  Approach the help point from the hall and the validator from the track.
  The machines show the service and payment controls as scenery.

The installed [Metador door](https://www.metador.com/steel-doors/steel-louvred-doors/)
and [Lang+Fulton façade](https://langandfulton.co.uk/architectural-grating-louvres/louvre-facades-screens/)
show the depth of a framed bank of louvres, clear thresholds and
horizontal folded edges. [Gilberts](https://gilbertsblackpool.com/architectural-and-external-louvres/)
lists both 50 and 75 mm pitches, used here on the doors and high outlets
respectively. At [Edinburgh Trams](https://www.iotagarden.com/projects/edinburgh-trams)
and [Latimer Road](https://www.iotagarden.com/projects/latimer-road-underground-station-london-w10),
plantings read as a continuous bed with a few distinct crowns. The
[South Oxhey station planters](https://www.iotagarden.com/projects/south-oxhey-station-square-herts-wd19-2)
are 720 mm tall. Tideway uses 750 mm precast troughs in the existing space.

Direct counts for the two enclosures and planters together went from
16,062 to 14,338 detail triangles before culling. This excludes ticket
machines, atlas cards and the main level shell. An isolated geometric
projection at 864 × 486 from `tram` put 10.83% of the picture on
self-lit bay surfaces before the change and 0.0055% afterward. That
measures projected area. The game also renders reflected and scattered
light, rain, exposure and occlusion by the tram. Recheck the full scene
from the opposite track on foot and at reading distance.

Run `node tools/qa/tideway_harbour.mjs --check` to test the approaches,
service panels and planter opening. For a closer look use
`node tools/qa/tideway_harbour.mjs serviceBays island ticketDesk --native=1080`.
The default `tram` view starts at (20, 0.27, 16). Look left along the
cars after inspecting the planter, then back toward the fare case.
The arithmetic uses display luma 0.2126 R + 0.7152 G + 0.0722 B with
8-bit sRGB components.

## Parking at the two hall ends

Start on the east forecourt, on foot at (26.10, 0.02, 3.65), looking
between the dark estate and the back of the red hatchback. At the west
end, (−26.18, 0.02, 0.32), check the van's windscreen and the cab's
side windows. Follow the lamps of the terminal across the glass while
moving past the pillar between the doors. The glass now reflects the
station probes through the rain film. A second orange horizon and an
invented row of lights used to appear regardless of the surroundings.
The probes still approximate reflections from a fixed position.

In [Cobblestone Street Night](https://polyhaven.com/a/cobblestone_street_night),
the van's side reflects individual windows in the opposite building.
The windscreen picks up the darker trees and shows part of the cabin.
In [Stuttgart Suburbs](https://polyhaven.com/a/stuttgart_suburbs),
the rear side glass of the white estate hides most of the fence visible
through the front. To check the difference, project the 8192 × 4096
tonemapped panoramas to 1088 × 612. Measure angles from the centre of
the panorama, positive to the right and up. Coordinates below use the
top left as origin and exclude the far edge.

| Photo and yaw, pitch, horizontal field | First crop and median luma | Second crop and median luma |
| --- | --- | --- |
| German street at night, 178°, −10°, 65° | Windscreen (651, 197)–(758, 238), 70 | Side glass (868, 172)–(917, 215), 116 |
| Stuttgart, 18°, −11°, 68° | Front side (490, 222)–(561, 247), 92 | Rear side (615, 212)–(691, 254), 64 |

Compare the changes across one vehicle. The lighting and camera exposure
differ between the two streets and the game.

The [parked cars](../../src/world/maps/TidewayCars.js) keep their original
4.375 × 1.788 m plan and navigation boxes. All 16 tyres touch the 8 mm
forecourt slab. A single full-height box used to leave the player's feet
752 mm above the estate bonnet and 825 mm above the van bonnet after a
climb. Both gaps now measure under 45 mm. A grid of 180 landings across
the four bodies gave a mean absolute foot-to-surface distance of 65 mm,
down from 271 mm. The steepest windscreen still gives a 192 mm gap
under the capsule centre. On the cab, the small roof sign projects
106 mm above the sampled foot level. These are approximate supports.

The four bodies use 49 metal boxes in total. There is room for a shot
across the cabin after the relevant panes break. The sill, pillars,
folded mirrors and lower door still stop a ray. Only the tagged vehicle
boxes ask the [player](../../src/game/Player.js) to check the whole
crouching capsule against the slope before committing to a climb. The
test fires through every pane in turn, checks intact and broken windows
from both sides and repeats climbs at 30, 60 and 120 Hz.

```sh
node --test tools/qa/tideway_cars.test.mjs
node tools/qa/tideway_harbour.mjs eastParking westParking --native=1080 --camera=mirrorless
```

## Photographic checks

| Evidence | What to look for on the walk |
| --- | --- |
| [Leadenhall Market](https://polyhaven.com/a/leadenhall_market) | The door pull fastens to the stile. Small gold lettering, a warm lantern reflected above the door and the darker room beyond all occupy different depths. Look along the shop glass to see if the handle, sticker and reflection slide past one another correctly. |
| [Modern Evening Street](https://polyhaven.com/a/modern_evening_street) | Mortar, slab faces, kerb joints and dirt at the edge have different scales. The wall gets darker beside the foot of a post. Follow a gutter through a change of slope. |
| [Dresden Station Night](https://polyhaven.com/a/dresden_station_night) and [Metro Vijzelgracht](https://polyhaven.com/a/metro_vijzelgracht) | Pools below lamps have an identifiable source. A polished floor can carry long highlights across several slabs while the platform centre stays quiet. Check for a bright patch above an opaque shade and for an entire wall glowing from a small display. |
| [Lyon tram](https://commons.wikimedia.org/wiki/File:Tram_lyon_04.jpg), [Hong Kong stop](https://commons.wikimedia.org/wiki/File:HK_SW_Tram_Station_60421.jpg) and [Etihad Campus arrivals](https://commons.wikimedia.org/wiki/File:Etihad_Campus_Metrolink_station_train_arrival_time_2023.jpg) | Destination and route number occupy a small part of the car. Check the same destination behind the windscreen, on the platform and inside the saloon. |
| [Nuoro](https://commons.wikimedia.org/wiki/File:Biglietterie_autostazione_ARST_Nuoro.jpg) and [Plymouth](https://commons.wikimedia.org/wiki/File:2016_at_Plymouth_Coach_Station_-_ticket_office.JPG) | At a closed window the grille, opening hours and nearby machine explain where to go next. The passenger should read the notice without looking through the transaction grille. |
| [Mansion House](https://commons.wikimedia.org/wiki/File:Mansion_House_tube_ticket_hall.jpg) and [West Kensington](https://commons.wikimedia.org/wiki/File:West_Kensington_tube_station_gateline_-_cropped.jpg) | Follow the route from printed information to the machines. Keep operational notices together, with usable space in front of them. |
| [Nisa stores](https://www.nisalocally.co.uk/retailers/) and [a grocery till in Nigeria](https://commons.wikimedia.org/wiki/File:Cashier_stand_in_a_Nigerian_Grocery_store.jpg) | Packs sit in small groups behind narrow price strips. Repeated designs identify a line of stock. Look for folds, changes in setback and a gap where a packet has sold. |
| [NSK checkout](https://commons.wikimedia.org/wiki/File:NSK_Trade_City_Kota_Damansara_-_Cashier_Counter.jpg) and [a card terminal in Laos](https://commons.wikimedia.org/wiki/File:Credit_card_terminal_in_Laos.jpg) | Trace which person uses each device. Look for the counter's clear area, the clerk's controls and the customer's keypad. The equipment references come from several countries. The hours, currency and service information here belong to Tideway. |
| [Vienna kebab shop](https://commons.wikimedia.org/wiki/File:Wien_Bellaria_Kebab_Pizza_Dez2006.jpg), [heated wells](https://commons.wikimedia.org/wiki/File:Heisse-theke-bain-marie.jpg) and [cold service](https://commons.wikimedia.org/wiki/File:Salad_bar.JPG) | The extraction hood follows the heat source. Look down the guard to its mounting channel and follow the pan rims along the worktop. Separate cooking, cold fillings, payment and pickup. |
| [Ramen shop](https://commons.wikimedia.org/wiki/File:Ramen_Shop_%288212802557%29.jpg), [kebab menu](https://commons.wikimedia.org/wiki/File:Kebab_menu_France.jpg) and [Belle's Diner](https://commons.wikimedia.org/wiki/File:Belle%27s_Diner%2C_French_Market_Place%2C_New_Orleans%2C_24_May_2016_-_Menu_board.jpg) | A menu belongs where customers choose. Compare the table sight lines and wall space around the individual slips, the framed French price lists and the grouping of the diner's dishes in columns. |
| [Preparing a salad bar](https://commons.wikimedia.org/wiki/File:US_Navy_031119-N-4768W-008_Mess_Management_Specialist_1st_Class_Pearlie_Lewis%2C_from_Santa_Clara%2C_Calif.%2C_adds_a_creative_touch_to_the_salad_bar_in_the_wardroom_aboard_USS_John_C._Stennis_%28CVN_74%29.jpg) and [commercial display refrigerator](https://www.truemfg.com/product/gdm-49-hctsl01/) | Sliced cucumber, chopped tomato and shredded greens have different edge shapes and heights. The drink cabinet has a plain coated side, a narrow handle on each door and a grille across the base. |
| [Dickson Newsagency](https://commons.wikimedia.org/wiki/File:Interior_of_Dickson_Newsagency_January_2025.jpg) and [drinks in a refrigerated display](https://commons.wikimedia.org/wiki/File:Energy_drinks_in_Thailand.jpg) | Headlines and prices occupy a small part of the customer's view. Look for groups of one title, rounded shoulders on drink bottles, changes in depth where items have sold and shelf-edge tickets. |

The panorama comparisons use perspective views projected from the 8192 × 4096
tonemapped photographs at 1088 × 612. For a detail check, take display luma
Y′ = 0.2126 R + 0.7152 G + 0.0722 B on the 8-bit image. Blur the whole
image by a Gaussian of σ = 1.1 pixels. Measure the median absolute difference
from the original inside a crop. A paving slab in Modern Evening Street gave
6.16 code values, a patch of stone in the Leadenhall gutter 3.61 and a worn
platform surface at Dresden 0.97. This range argues for leaving
polished and worn areas quieter than textured slabs. Distance, illumination,
exposure, rain and camera processing differ between the photographs.

## Walking the frontage

**At the kerb.** The boarding area falls to the 120 mm pavement at 1 in
12. Follow the gutter to the open grating at x −1. The smaller valve box
sits in the patched trench. The separate inspection hatch by the pharmacy
is now at (1.2, 24.73), clear of both and out of the doorway. A chequered
cover should look closed. The gaps between the ribs of a gully take water. Curled
leaves sit on individual stone tops along the gutter. Removing pavement
advertising keeps the approach unobstructed.

**At the seats.** The five waiting banks have pressed drainage pans
502 mm wide. Measure from the finished pavement or raised platform.
The centre of a pan is 470 mm high and the arm peaks at 676 mm. A
takeaway cup with a 90 mm rim is 112 mm tall including the lid. Compare
[Inclusive Mobility §11.5](https://www.gov.uk/government/publications/inclusive-mobility-making-transport-accessible-for-passengers-and-pedestrians),
which recommends a majority of seats at 470–480 mm, an armrest about
200 mm above the seat, a width of at least 500 mm and drainage outdoors.
The [loaded fixture](../../tools/qa/tideway_harbour.mjs) measures the five
seat pans and armrests as well as a cup, quay rail and windbreak.

**At the shelter.** The 12 mm windbreak has 46 × 36 mm mullions and a
41 × 42 mm rail. Keep an eye on the edge of the timetable case when
walking past. The thick double surface used to throw several highlights
from one lamp across the paper. One optical interface, separate exposed
and sheltered cover treatments and a rougher finish on the case temper
the reflection. The upper hangers and side clamps belong on the frame.
Try `caseFace` as well as the low angle. The station wall case carries
the timetable, so there is no second stop placard on the screen.

**At a doorway.** Each recess is 1.04 × 0.75 m. The field tiles now stop
at the jambs and leave the mosaic visible. The 0.90 × 2.32 m leaf has a
lining above it and the pull fastens to the frame. Stickers stand 1 mm off
the pane. Steel uprights run through, with the horizontal bars cut to
their clear span. Meeting shopfronts share a party line. End caps are
reserved for exposed edges and the coping flashing turns the corner.

**At no. 47, the laundry.** Start at `washWide`, where the lower footway
looks through two window bays. The 476 mm waiting seat ends before the
door. At the opposite end a 1.32 m folding table stands 900 mm above
the tiles. Its [635 × 28 mm laminate section](https://www.ikea.com/gb/en/p/ekbacken-worktop-white-marble-effect-laminate-60609033/)
rests on a tubular frame with four feet. The edge facing the machines is
1.078 m from a closed latch. Sweeping the farthest point of the door
around its hinge leaves 636 mm at the narrowest point. These are fixture
clearances in a shop viewed through glass. The appliances stay closed.

Move to `washRows` to check the machines. The
[WASHCO 9 kg stack](https://www.washco.co.uk/product/miele-pdw-909-pdr-909-washer-dryer-stack-9kg/)
gives a 692 × 761 × 1940 mm envelope and shows the operator panel between
the two drums. The [self-service photographs](https://www.electroluxprofessional.com/gb/your-business/self-service-laundries/)
and [working machines](https://commons.wikimedia.org/wiki/File:Laundromat_J1.jpg)
show how a load changes the depth and colour behind the door.
There are eight stacks, sixteen recessed drums, two loads and one
transparent material for all the curved guards. The active wash shows
18 minutes and the active dryer six. These readings are a fixed snapshot.
The other controls show the standard wash price or the ten-minute rate.
Each pair shares a pound coin slot and return. The price list and change
machine have their own space beside the last stack.

The 240 mm deeper room leaves 109 mm behind each machine for services
without moving the doors into the aisle. Eight 130 mm branches run from
the dryer tops into a boxed run against the rear wall. Its end meets
the side wall above the entry bay. The continuation through the building
is outside the model.

From the footway check both street bins at ankle height. The laundry
bin now clears the recessed entrance. At the chemist the old plinth
cut 55 mm into the catenary base plate. The nearest edge is now
295 mm clear of that plate. The [station test](../../tools/qa/tideway_station.test.mjs)
checks the anchor clearance, approaches to the laundry and cash machine,
and player contact at each bin.

**At no. 45, Harbour Mart.** A 24-hour shop now posts the same hours on
its door. Extending this interior 240 mm to 2.84 m gives the cashier
840 mm behind the worktop and roughly 820 mm past the end of the island.
The worktop is 896 mm above the tile. The touchscreen, printer tear bar
and drawer face the clerk. The scanner glass rises 10 mm above a strip
left clear for purchases. With no transaction in progress the customer sees a
welcome and £0.00, with a separate tilted PIN pad ready for a card.
The rear cabinet has numbered shutters. Newspapers have their own rack.
The chiller pulls return to their door stiles at both ends.

To check access, project the shop triangles between y 0.17 and 1.94 m
onto a floor plan. A 660 mm diameter circle can pass from just inside
the door behind the island to either side of the till. This held at
10, 5 and 2.5 mm grid spacing. The window display narrows to about
475 mm and ends at the crates. Follow the wider aisle past the chillers.
At eye heights of 1.42, 1.61 and 1.78 m above the tiles, all 270 test
rays from the clerk and customer positions reached the intended parts.
Each height used a three-by-three grid on four clerk controls and six
customer-facing surfaces, including the curved sleeve on the tin.

Three shelves carry eight kinds of bars. The same entry selects each
wrapper and price ticket. The print extends over the top fold because a
standing player sees the packets from above. The collection tin by the
printer supports Coastwatch Rescue.
Check the coin slot, short tether and numbered sleeve against
[section 3.1.4 of the collection guidance](https://www.fundraisingregulator.org.uk/code/all-fundraising/processing-donations).
The [Lotto draw reference](https://www.national-lottery.co.uk/games/lotto/about-lotto)
gives Wednesday and Saturday at 20:00.
At 20:12 the terminal offers tickets and results without promising a
specific jackpot that night.

The second night inspection covered seven player views. In `checkout`
the inactive total reads £0.00 and the PIN pad is ready. The close
views show the tin's tether, the slot, folded wrappers and small prices.
In the wrapper crop (194, 318)–(558, 504), the 90th percentile of the
absolute luma difference from the 1.1 pixel blur rose from 9.34 to
18.28 and the median from 0.88 to 1.11. Median saturation, measured as
(max − min) / max of the three channels, fell from 0.19 to 0.11.
This change tracks the introduction of print on previously broad colour
blocks. Exposure and lighting also changed. The same review exposed
unsupported stock and two competing promotions. The cases now sit on
the rear shelf and both promotions are gone.

**At no. 43, the noodle counter.** The wider `noodleWide` view shows
the payment terminal by the entrance and the push plate on the kitchen
door. Six 750 mm stools face a 1.056 m counter. Shortening its entrance
end by 140 mm gives a wider turn and 893 mm centres. Each pendant
lights two places sharing a caddy of chopsticks, soy and chilli oil.
The curtain rail hangs inside the doorway. The
[Shoryu interiors](https://www.shoryuramen.com/stores) show how serving
equipment sits behind a row of stools. A
[small working counter](https://commons.wikimedia.org/wiki/File:Tachi-g%C3%BAi_ramen_2014_%2814327023280%29.jpg)
and a [ramen shop](https://commons.wikimedia.org/wiki/File:Ramen_Shop_%288212802557%29.jpg)
informed the placement of bowls and condiments. Here the narrow room
requires recessing the water jug, six cups and clean bowls into the wall.

In `noodlePass`, look through the hatch below the menu. It has a deep
sill on the cooking side. This leaves 817 mm between the sill edge and
the counter on the serving side. The 2.22 m extension behind the wall
has a tiled floor, both returns and a ceiling. The cook can walk from
the staff door past the separate hand and wash-up basins to the stock
pot and boiling baskets. The narrowest gap from the back of the sill
to the hot bench is 1.173 m. The 980 mm deep canopy projects 300 mm
beyond the worktop, with baffles, a light and a 740 × 460 mm duct to
the ceiling. The [HSE kitchen ventilation guidance](https://www.hse.gov.uk/pubns/cais10.htm)
provides context for source capture. These dimensions are scene choices,
with no airflow simulation or regulatory assessment.

The [assembled fixture test](../../tools/qa/tideway_takeaway.test.mjs)
checks door depth, the folding table, the pass opening, work aisle,
basins and three unobstructed light paths. Reproduce the four player
angles with `node tools/qa/workplaces.mjs tideway washRows washWide noodlePass noodleWide --rain --native=1080`.
The two wide views use 95° and the closer inspections 69°. The laundry
is viewed from the 120 mm footway, the noodle bar from the 250 mm
boarding platform.

The two silk lanterns flanking the entrance hang from short iron arms.
The first night camera flattened the cloth into light pink. The new
vertex colours reduce the glow to about 44% of its former value on average
at the waist and darken the doubled cloth behind each gilt rib.

The near lantern in the earlier `frontages` frame at 91° gave median RGB
(253, 175, 172) across (592, 179, 645, 226). The retake at 95° gave
(244, 83, 75) after matching the field. To align the view, keep the middle
tan(45.5°) / tan(47.5°) of both dimensions and resample bicubically to
1088 × 612. The body is now red and the rib shadows survive across the
bright centre. The tassel stays much darker.

**At no. 37, the grill.** Three covered 325 × 530 mm hot wells face the
hot line. A clear wrap station separates them
from six 265 × 325 mm filling pans. A sloped glass
guard sits in a channel fixed to the worktop. Three brackets bear the
12 mm shelf above. Check the handover space beside the till. The cook
can reach the drinks without crossing the customer queue. The window
ledge has its own brackets fixed to mullions.

The first close shot still showed six similar peaked mounds. Look at
`grillWells` for changes in the outlines. Spoons serve loose corn and
olives. Four pairs of spring tongs rest in the cabbage, cucumber, tomato
and lettuce. Each pan has a scooped surface under the top layer of cuts.
The folded leaves and wedges reach above the rolled rim in places.

Rays through the assembled shelf at x 30.736, 28.990 and 26.584 m
find the upper face of each bracket and the underside of the shelf
at y 1.456 m. The guard meets its channel at y 1.026 m. The six cold
pan lips are at y 1.059 m. All five 11 mm gaps expose the worktop
at y 1.020 m. All six handles lean towards the cook, with their
working ends in the filling. At z 27.2107 m the two spoons and eight
arms of the tongs meet the rolled steel to within 0.33 mm. The spoons
have 8 mm shaft radii and the arms 5 mm. Compare their profiles with the
[cold service photograph](https://commons.wikimedia.org/wiki/File:Salad_bar.JPG).

In the [tomato cutting photographs](https://feelgoodfoodie.net/recipe/how-to-cut-a-tomato/)
the flesh around the seeds is darker than the pith. The core runs
straight along each wedge. The skin follows the curve of the fruit
and meets the flat cut at a sharp edge. Look for those three differences
on the 48–70 mm wedges. Some pieces lie skin side up, as in the
[second cutting sequence](https://www.acouplecooks.com/how-to-cut-a-tomato/).
The twenty wedges fit inside the rolled lip. Each one crosses the
surface of the filling beneath it. In the adjacent trays look for the
round skin on each slice of cucumber and the folds in the lettuce.

**How the counter works.** Follow one order from the customer keypad.
The clerk has a receipt printer behind it. The gap between the napkin
holder and the guard leaves 580 mm clear to pass a bag over the counter.
Two order slips hang below the packing shelf. The bags, cartons and
foil cutter stay on the other side of a splash plate from the sinks.
Compare the [counter in Chicago](https://commons.wikimedia.org/wiki/File:Chinese_restaurant_counter_Northside_Chicago.jpg)
and the [hot station in Thiruvananthapuram](https://commons.wikimedia.org/wiki/File:Chicken_Shawarma_preparation_in_Thiruvananthapuram_21_37_03_246000.jpeg).
Both concentrate supplies at the point of use.

At 20:12 the cook has two takeaway orders in the rail. Order 47 at
20:09 calls for a doner wrap without tomato, chips and a canned drink.
Order 48 at 20:11 is a falafel box with sauce on the side. Both use
items from the backlit price board. The orders are fictional. The
[printer specification](https://star-emea.com/products/mc-print3/)
gives the 80 mm roll width and the
[kitchen ticket guide](https://squareup.com/help/gb/en/article/5194-print-order-tickets)
explains numbers, items and special requests. The two slips are 116
and 82 mm long. Their top 3 mm sit in the metal rail, leaving the
lower ends free to curl towards the cook. Both use the existing
paper texture sheet without emission. Expect a few lines of type at
street distance. Read the order details up close.

The ticket office and newsagent have closed. The grill is still
working through those orders. As on [Epos Now's restaurant terminals](https://www.eposnow.com/uk/),
the clerk has a large display and the customer a separate card reader.
The guest sees the vents and tilt bracket on the back of the till,
a short lead into the stand and a reader waiting on “Ready”. No charge
is in progress. The clerk sees the two pending orders and a new-order
control, consistent with a [takeaway order queue](https://squareup.com/gb/en/point-of-sale/restaurants).
The 282 × 181 mm display faces the staff aisle. Its contents and the
kitchen slips share the same data. They show the orders current at
20:12 and do not update as the match progresses.

Compare the [flat handles on a delivery bag](https://www.biopak.com/uk/bags/paper-bags)
with the folded tops behind the till. Two bundles of gusseted bags
lean back beside four flared, lidded cartons. The three stacks all
begin at y 1.530 m, the top of the shelf. The leading edge clears the
front by 25 mm and the nearest rear handle clears the splashback by
about 4 mm.

The rear wall steps back 900 mm below the menu. A 680 mm worktop
against the old wall would have left only 140 mm to stand in.
The [assembled shop test](../../tools/qa/tideway_takeaway.test.mjs)
measures 1.04 m between the two lips and checks the floor, side walls,
soffit, extraction and three recessed bowls. Look through the chiller
window to see the [384 × 333 mm hand basin](https://www.nisbets.co.uk/basix-stainless-steel-hand-wash-basin/cc264),
soap, towels and adjacent wash-up sink. A separate
[430 mm inset rim](https://www.nisbets.co.uk/franke-sissons-stainless-steel-rimmed-edge-round-inset-sink-bowl-380mm/cd986)
and green board sit beside the cold fillings. See the
[Food Standards Agency guidance](https://www.food.gov.uk/business-guidance/setting-up-your-food-business-premises)
on hand washing, cleanable surfaces and separate washing facilities.

From the pavement outside the hot wells, look past the left end of
the guard. A [615 × 400 mm plate](https://www.nisbets.co.uk/lincat-lynx-400-double-griddle/k160)
serves the grilled items. The two baskets beside it are sized for a
[560 × 505 mm fryer](https://www.nisbets.co.uk/buffalo-countertop-electric-fryer-with-timer-2x8ltr/cu621).
The vertical spit has a lower support, a heater guard and a catch tray.
The cut flank and uneven layers narrow towards the base and sit on
the plate at y 1.085 m. The nearest edge clears the horizontal heater
guard by 31 mm. The stainless hood runs over the whole hot line.
Compare the space for slicing above the [tray in Aleppo](https://commons.wikimedia.org/wiki/File:Shawarma_preparation_in_central_Aleppo%2C_Syria.jpg).
Follow the hood across all three appliances and the duct to the ceiling.
The model ends there. See the [HSE ventilation guide](https://www.hse.gov.uk/pubns/cais10.htm)
for the engineering considerations outside this scene.

The first kitchen extension took the loaded crop from 21,791 to 28,009
triangles. The revised food, utensils and packing added 2,820 to reach
30,829 with the same material batches. This count includes all triangles
crossing x 21.55–33.33, z 25.20–31.50 and y 0.10–3.40 m.
Projecting the 25,804 triangles crossing y 0.17–1.94 m onto a 10 mm grid
and a 5 mm grid
left a path for a 660 mm circle between the doorway and all 13 other
test positions. The chiller doors are static. In a separate clearance
check, swinging the door hinged at x 23.80 m in 5° increments reduced
passage from a point just inside the entrance to about 560 mm near 70°.
The person taking a drink would need to let that door close for someone
carrying a wide load to pass.

The grill and mart formerly had a single picture of the entire fridge
stock across each door. Each cabinet now holds six physical shelves.
Bottles and cans share labels and prices with the newsagent. The two
shops use the existing street atlas and draw batches. The stock receives
the room lighting. Narrow jamb lights and a small thermostat replace
a broad luminous header. The handles return to the door stiles.

At the grill, the fourth shelf up has a cola bottle set back behind
the front row. Its base at (23.3325, 1.226, 27.8419) projects near
(484, 308) in `grillChiller`. The pale band directly below the bottle
is the shelf. The first close inspection showed weak contact even
though all 66 bases touched the decks. The current model adds five
containers behind the first rank. The deck itself darkens at each
occupied base and recovers its normal finish over the next 14 mm.
Empty slots stay clear. Each of the six upward-facing surfaces still
measures 1.296 × 0.472 m. A vertical test at eight points per base
found all 71 direct containers and nine stacked cans seated. All
640 points reached a supporting triangle at the same height.

The two street cabinets share a material with the printed cards.
`chillerFinish` in [TidewayStreet.js](../../src/world/maps/TidewayStreet.js)
uses the wrap coordinates to distinguish the glossy shoulders of
the bottles from the sleeves, caps and lacquered cans. The common
specular filter still widens the highlights at a distance. In the
loaded print mesh, 8,592 triangles at the grill and 17,184 at the
mart use the drink finishes. The vertices and centre of each triangle
agree on whether it belongs to a bottle, can or printed card. Shelf
tickets and other paper goods keep the original finish.

True's GDM-49 reference measures 1,374 × 754 × 1,994 mm. The two-door
grill cabinet measures 1,352 × 640 × 2,072 mm excluding the pulls.
Both use 305 mm pulls. The camera at `grillGlass` had shown a large
black rectangle at the end of the counter. The side now has a narrow
folded return and the same satin powder finish as the removable grille
below. Check the pale shelf lining through the door and the base against
the tiled floor. The plinth sits 36 mm in from the outside face.

For `grillChiller`, stand at (24.30, 0.14, 24.12) and
look at (23.15, 1.24, 27.73) at 52°. For `grillCounter`, step to (26, 0.14, 24.16)
and look at (26, 1.16, 27.10) at 66°. At these two stands, rays aimed
through the window at 106 mm above each stocked shelf met 47 and 36
drink containers respectively within 50 mm of their targets. From the
second position rays also reach both spoons and the eight tong arms.
The camera framing crops the row. To see all six pans, move to
(26.82, 0.14, 24.79) and look at (27.67, 1.08, 27.06) at 55°.
Rain, reflections and the window frame can still obscure detail.

**Reading the prices.** The two boards formerly stretched 5.42 m and
7.05 m across the rear walls for six dishes each. The noodle bar panel
now measures 2.60 × 0.424 m. The grill's 3.05 × 0.41 m panel sits over
the cold fillings and till, clear of the spit and drinks. A 16 mm
surround and 36 mm case seat each panel against the wall. The
[assembled fixture](../../tools/qa/tideway_harbour.mjs) checks the panel,
the surround and exposed wall to each side.

In a CPU raster of the two price strips, the numerals occupied 14 rows
with all three channels above 110 out of 255. Accounting for the atlas
inset gives about 47 and 49 mm high figures, down from 98 and 113 mm.
At 1088 × 612 and 95° horizontal field, facing each price from the six
stools or seven points in the grill queue gives a median projected
height of 10 and 11 px respectively. These are estimated letter heights
at eye levels of 1.54 and 1.715 m in the model.

Four eye heights per place and two rays each for the name and price
of every dish gave 1,248 clear sight lines. This checks the imagined
customers' view inside the shops. From the pavement, lamps and
mullions cover some of the prices. At 25 positions per shop along
z 24.67 m, between 16 and 22 of 24 rays reached the noodle menu and
18 to 24 reached the grill menu.

Look west along the glass from the pavement. The east tram faces the
fenced yard on this side, so the three sets of doors here stay shut.
The old reflection showed every door open. The [tram](../../src/world/maps/TidewayTram.js)
has two 500 mm windows per closed pair, a rubber centre seal and a
maroon panel below each window. The reflection now includes that
structure. A ray travelling through the 22 mm recess has to clear both
edges of a window. Above 1.10 m the body leans in by 3.5°.

Six rays at each of twelve doorways confirmed nine open and three shut
in the loaded meshes. For the nearest shut pair in `grillGlass`, mirror
the eye across z 25.65. Aim at x 17.90 ± 0.64, y 0.305 to 2.405, z 22.75
in 20 mm steps. Compare the reflection's opening to whether each ray
hits glazing first. Agreement rose from about 52% with an open doorway
to 6,617 of 6,890 samples (96.0%) with the closed leaves. Small stickers
and rounded corners remain simplified. The comparison measures shape
and alignment before rain and lighting.

The 54° rainy `grillGlass` image showed the leaves in the right place,
yet the space behind them still looked like a flat panel. The reflection
now traces a ray across the saloon to its floor, ceiling, opposite side
or cab bulkhead. Aisle rails, seat backs and stanchions occupy different
depths. The far and near structures move against one another as the
viewer walks. A separate OpenGL ES 3.2 check of this shader at the same
6,890 samples kept the same binary opening agreement before filtering.
This analytic approximation omits small hardware, dynamic occupants and
the exact view through the other side of the tram.

**Through the concourse newsagent window.** Check the [closed shop](../../src/world/maps/TidewayNews.js)
from `newsDoor`, `newsRegister`, `newsRack` and `chiller`. The door has
a 28 mm tubular pull with screw collars on the stile. Two bands of plain
safety film mark the adjacent windows. The glass uses the same two-face
reflection and handling marks as the transaction screens, with the
original plate breakage. Breaking the top pane takes the hours sticker
with it. A round reset restores the sticker, leaving the adjacent film
in place throughout.

The front is locked, with three 28 mm tubes fixed to the backs of the
mullions on either side of the door. Two run behind the safety markings,
the third at the height of the door's upper rail. They leave clear gaps
of 756, 547, 609.5 and 733.5 mm from the sill up to the head. The
shortest player capsule is 800 mm high. With the window broken and the
whole shop wall excluded from the sweep, the rails still catch that
capsule in all four gaps across each of the five fixed windows.
The door itself retains the waist rail and lock. Its upper glass is
1108.5 mm tall, below the 1200 mm clearance needed for a crouched vault.

The triangular fill behind the glass used to stop shots in empty space,
including inside the chiller doors. It remains on the plan and navigation
mesh. The front frame, till, wall stock and cooler now have distinct
physical surfaces. From the standing `newsRegister` eye at (7.65, 1.67,
5.87), a line of fire through the fixed window can break either chiller
door and reach the back of the cabinet. Run
`node --test tools/qa/tideway_news.test.mjs` to check the rails, both
paths and the return to intact glass.

In the full Tideway glass pass, both cooler doors had previously been
unreachable. The repeat hit, shattered and restored all 932 panes.
Sight and through-shot checks agreed on 895 openings. The other 37
had backing. No disabled hosts or cut openings remained after reset.
One movement boundary still carried the material of a removed seaward
windbreak. It now uses the rail's metal finish. The assembled level
check finds no unmatched glass colliders. At 0.40, 1.005, 1.67 and
8.20 m above the quay, shots clear both overlapping movement boundaries.

The ticket-control wall, tram-link wall and locked front enclose the
staff floor. Their corners in (x, z) are (11.52, 4.62), (11.52, 9.80)
and (4.32, 9.80). On a 400 mm grid, 28 standing positions fall inside.
The route check tests each wall independently from floor to ceiling
before separating these positions from public routes. It samples at
most every 200 mm and subtracts half the grid diagonal from the probe
radius so a gap between samples would still fail. A connected public
neighbour or a nearby navigation point inside the shop also fails the
check. Removing the front wall from the query must trigger a failure.
The newsagent test casts standing, crouching and prone capsules across
the three edges at five angles with every pane intact, then broken.
All 19,800 casts stopped. Omitting the lowest rail in a separate test
opens a gap under the next one. Repeat the route check with
`node tools/qa/map_routes.test.mjs tideway --all-starts`.

The previous rack showed the unprinted undersides of three solid stacks.
The new stand faces the window. Two sled feet carry a braced, tilted
tray with a turned lip. The editions have three, one and five copies.
A ray through the centre of each printed surface finds a sheet 0.5 mm
behind it, then the remaining layers at 4.2 mm intervals, ending on the
tray. Each paper has a curved fold and the top copy curls up at one
corner. Snack packets have two sides meeting along their crimps. The
small confectionery tickets measure 67 × 28 mm. The shop's own chiller
has no advertising header. Its glass doors and narrow light strips keep
the stocked shelves visible after closing.

These are sightline and construction checks on scenery behind glass. The
shops remain outside the playable route. The clearances are measurements
of the model and carry no building-code claim.

### At the news counter after closing

In the native 1920 × 1080 frames from run `1797767955966_maps_tidewayWork1080`,
look at the old `newsRack` and `newsRegister`. The bars on each front page
were 4 mm thick at the scale of a newspaper. A security rail crossed
two headlines. The till, two shelves and the back wall carried the same
upright sweets. The 26 mm card-reader stem ended short of its casing.
Both positions passed the standing check in rain at 20:12. These
frames predate the changes below.

- [x] Compare [WHSmith at St Pancras](https://stpancras-highspeed.com/shop/whsmith/)
  with the [Imperial College London shop counter](https://www.spacepole.com/knowledge-hub/case-studies/spar-at-imperial-college-london).
  The station has orderly magazine runs, books on edge and hanging packs.
  The London checkout has short channels of wrapped bars facing the queue
  and a clear work surface by the scanner. There are now four channels on
  the front of the till, partly sold down to nine bars. Three packs hang
  to their right. Behind the clerk, spare till rolls, bag bundles and
  closed cupboards replace the second sweet display. Deeper channels on
  the magazine wall hold a few spare packets of the same flavour.
- [x] Check the operator and customer sides separately. The
  [receipt printer](https://www.eposnow.com/uk/store/hardware/pos-printers/)
  feeds toward the clerk. Books can slide over the
  [horizontal scanner](https://www.datalogic.com/eng/automatic-data-capture/fixed-retail-scanners/single-plane-scanners-pg-8.html).
  A cash drawer opens on the staff side. Two short leads enter the
  counter through grommets. The dark touch screen and offline terminal
  belong to a closed newsagent. The swivel reader uses an internal cable,
  as on [SpacePole payment stands](https://www.spacepole.com/products/spacepole-payment).
  The back plate, pivot and clamp also support the six readers at the
  café and ticket counters.
- [x] Check access from the inside of the locked doorway. A 4 mm grid
  of the model from 38 mm to 1.81 m above the floor admits a 740 mm
  diameter circle to the staff position, printer and till, and a 660 mm
  circle behind each stack of newspapers. Those are separate access
  checks. The shop remains outside the player route.
- [x] Look through the window at the raised 1,085 mm tray. Each edition
  now has columns of print, a price and an issue line. Thursday 17
  December is a fictional issue date. The ferry delay is yesterday's
  report, independent of the service board. From a 1.67 m eye, only the
  bottom fold may disappear behind the tray lip. The assembled
  [shop checks](../../tools/qa/tideway_news.test.mjs) also sample the
  worktops and all seven reader mounts.
- [ ] Compare `newsRack` at its original aim with `newsPages` at 60°.
  Approach the register side at `newsTill` to see the printer lead,
  then step back to `newsRegister` for the monitor lead and queue.

## At the window after the scale pass

The eight standing views below ran on native Medium at 1088 × 612 in
rain at night. All eight positions passed the standing test. There were
no browser errors. This pass predates the newsagent's internal rails
and prompted changes to the grill's
pans and cabinet. Pixel rectangles run from the top left to the
exclusive lower right. Near-white means all three channels reached 248
or higher out of 255.

| View and field | Observation at player height | What to check close up |
| --- | --- | --- |
| `newsDoor`, 95° | Reflections cross the transom. The closure notice stands in front of the books and the door pull turns back into the stile. | The grip at the right of the door is dark. The smaller hours need a closer look than the closure heading. |
| `newsRack`, 95° | Three headlines face the glass. The right foot is visible below the stand. The former solid block hid the floor. | The folded edges are fine and the frame hides part of the left support. The articles use simulated columns below the headlines. |
| `newsRegister`, 95° | Dots mark the glass in front of the card terminal. Gaps and bag shoulders now break up the rows under the books. | Some publications repeat. Shelf tickets shrink to a few pixels at this distance. |
| `chiller`, 44° | The newsagent's stock still catches light from the inside of the doors. The header now carries only a temperature display. | In (646, 238, 686, 596), the near-white area along the right edge fell from 22.5% to 11.4%. A vertical mullion still obscures the centre. |
| `grillGlass`, 54° | The near counter carries a till and keypad. Red and blue labels turn round bottle shoulders. The reflection shows the poles behind the window seals. | Near-white coverage in the former fridge header (306, 141, 415, 214) fell from 30.0% to zero. The reflected tram is faint against the cream wall. |
| `grillCounter`, 66° and `grillChiller`, 52° | Trays and the customer keypad face the window. The fridge shows caps, price strips, a setback row and gaps. | At the oblique angle, the first version's shallow trays still showed peaked polygon faces. The cream liner makes contact under a rear bottle hard to judge. |
| `frontages`, 95° | The paper lanterns retain red centres. Looking toward the street axis, the inner cab to the left has red rear lamps. | The pale hours sheet on the door is only readable from closer to the shop. |

The three earlier newsagent views used 60°. To compare shapes, centre
the later shots on the same direction and keep the middle
tan(30°) / tan(47.5°) of each dimension. This enlargement cannot recover
the smaller print. The two matched measurements above use the original
44° and 54° frames at full resolution. The lamp bake, glass and camera
grade also changed between passes.

### Return to the grill before the kitchen extension

The four views passed the standing check at 1088 × 612 on native
Medium in rain. The browser reported no errors. The three repeated
views kept their camera settings. Exposure and some lighting changed.

- At `grillWells` (55°), all six fillings sit below the supported shelf.
  Two spoons and four sets of tongs reach into the food. Enlarge the
  right half to see the sliced cucumber, tomato wedges and folded leaves.
  The corn and olives are harder to distinguish. The [salad bar
  photograph](https://commons.wikimedia.org/wiki/File:Salad_bar.JPG) shows
  brighter wet cuts and less regular edges.
- In `grillCounter` the £1.50 price fell from 24 to 11 pixels high,
  counting rows with luma above 145 in (870, 22, 980, 72) before and
  (775, 4, 838, 33) after. A window upright hides the mixed grill price.
- In `grillGlass` the cabinet side at (193, 210, 285, 398) rose from
  median luma 31 to 44. The adjacent plaster stayed near 205. The tram
  is still faint behind the rain on the glass.
- At `grillChiller` the top six bottles show curved highlights. In
  (364, 65, 534, 140) the 95th percentile rose from 151 to 163.
  The [refrigerated display](https://commons.wikimedia.org/wiki/File:Energy_drinks_in_Thailand.jpg)
  gave 208 for six bottles at the same height in pixels. Crop the
  2048 × 1152 photograph at (925, 305, 1306, 503) and resample to
  144 × 75 with Lanczos. The photograph has tighter stocking and
  stronger reflections. Lighting and packaging differ. The shadow
  under the recessed cola still reads weakly against the pale shelf.

### The grill before refining the food and packing

All five standing views ran at native 1920 × 1080 in night rain with the
mirrorless camera. Draw counts ranged from 77 at the till to 142 looking
along the glass. The browser logged no errors. This inspection caught
one missing contact batch during a map rebuild, with 68 of 69 installed.
Treat the shadow comparisons as provisional. The following crops use
the original pixels unless a smaller size is specified.

- `grillCounter` shows the card terminal ready for payment. The return
  of the counter, order slips and packing shelf now occupy the previous
  blank wall. At (692, 181)–(1084, 469) the flat bags still read like
  boxes and the slips look blank. At (1110, 195)–(1655, 490) separate
  taps, splash plates and dispensers identify the wash stations.
- In `grillWells`, the sink, prep board and cabinet doors show behind
  the six pans. At (960, 438)–(1640, 698) the cut faces of the tomato
  and lettuce still look angular. The tongs stand almost upright.
- In `grillGlass`, follow the window seals and the reflected poles
  across (884, 330)–(1310, 782). The cabinet doors and bottle shoulders
  keep distinct highlights. In `grillChiller`, the pale shelf still
  makes the setback cola's contact hard to see. After reducing the
  frame to 1088 × 612 with Lanczos, the same six-bottle crop above
  gave a 95th percentile of 164.
- In `grillHot` at (332, 284)–(838, 820), the shaft meets the motor
  above and the tray below. The heated panel throws light sideways.
  The meat has a smooth outline and the hood's finish looks mottled.
  At (839, 457)–(1590, 860), the service shelf hides part of the hot
  line. The fryer is easier to distinguish by its handles than its face.

### The next inspection at the grill

The three 1920 × 1080 night rain views in
`1797769878363_maps_tidewayWork1080` had all 69 contact batches installed.
They used 77 draws at the counter, 80 at the wells and 77 at the hot
line. These frames predate the final changes to the handles, wedges
and register.

- [x] In `grillCounter`, inspect the two lengths of docket and folded
  bags at (700, 195)–(1023, 406). The small print is difficult to read at
  this range. At (1195, 420)–(1475, 669) the card reader showed “Ready”.
  The monitor back looked as dark as an unlit screen. The new support,
  vents and lead help explain which way it faces.
- [x] In `grillWells`, the cabbage tongs at (716, 378)–(951, 639) and
  tomato tongs at (1090, 418)–(1396, 660) appeared to stand on their
  tips. The round pieces in the latter pan looked peach coloured.
  The median RGB of the 10,342 pixels where red exceeded both other
  channels by over 20 was (209, 126, 99). This gives a repeatable
  comparison for the new wedge shapes under the same light.
- [x] In `grillHot`, the layered cut of the spit and metal tray separate
  against the heated panel. The serving shelf still obscures part
  of the fryer from the pavement.
- [x] Recheck the six handles, register, payment pad and printed slips
  in the [assembled shop test](../../tools/qa/tideway_takeaway.test.mjs).
  A local overlap scan found no visible coplanar pairs from 444 player
  eyes along the frontage. The register uses previously blank space
  on the street texture sheet. No other printed areas changed.
- [ ] Repeat the first two native views after the lighting rebuild.
  Check the pale chiller shelf separately. The latest food changes
  leave the cabinet untouched.

```sh
node tools/qa/workplaces.mjs tideway grillWells grillCounter grillGlass grillChiller grillHot --rain --native=1080 --camera=mirrorless
node --test tools/qa/tideway_takeaway.test.mjs
```

## Route and time

The [service data](../../src/world/maps/TidewayService.js) supplies the
booth hours, prices, stops, calling points and next tram. At 20:12 sales
have closed. A passenger can look for a machine, then platform A for
Junction via Palace and Victoria at 20:14. Platform B leads to Old Port
via East Bank at 20:21. Pier 06 is the interchange. The six-stop line
fits the inclined strip above the windows in the tram, with the network
map by the cab. A separate Harbour Junction on the wider map made the
old destination ambiguous.

The ticket window closed at 20:00. Through the glass, look for the chair
facing a dark screen with a standby light, a ticket printer and paper
trays on the drawers. A separate layer 1.6 m into the simulated room
keeps the furniture in front of the notices as the player walks by.
The rear wall has a printed 20:12 service bulletin in place of a frozen
clock. Fitting the same sheet to the 1.8 m sales room and the wider
office required different proportions on the texture.

The current 2048² street atlas has 68 disjoint cells in the CPU canvas
check. The two trams use different destinations. The fridge area now
holds eight label and ticket pairs plus a thermostat. The new layout
leaves the upper-room dressing on a separate random sequence.

## Light and surface checks

The new pass, canopy and wash-up light use the existing
[surface emitter calculation](../../src/world/Emitters.js). I cast
rays from the sill, bowl rims, pan and sinks toward those emitters
through the assembled fittings. I summed visible contributions with
the source and receiving cosines, distance falloff and Tideway's
surface gains. The pass strip gave 0.24–0.53 scene units across four
points on the sill. The canopy gave 0.23–0.50 at the pot and boiling
wells. At the wash-up station the two strips together gave just 0.014,
so a separate ceiling panel adds about 0.87 there. This estimates
direct light at each surface before the renderer's grid filtering,
wet glass, exposure and colour grade. No extra point lights are used.

In the earlier pendant study the noodle shop had a single fill above the pendants and 740 mm off
their centre line. It cast light upward through the shades. Each shade
now has a downward source at 2.18 m, 25 mm below its luminous disk, with
intensity 1.4 and range 4.6 m. A local cosine and distance estimate at
the worktop centre gave 2.68 scene units for the old light and disks,
0.87 for the revised disks alone, 2.78 with the three fills and 4.56
when trying 2.7 per fill. These are estimates of incident light from
those fixtures before tone mapping.

The [emitter pass](../../src/world/Emitters.js) can sample the UV area of
each lit face and use the same vertex tint as its shader. The first
instrumented layout had 91 lit cards covering 77.32 m². Full-crop means
in linear light ranged from 0.014 for the noodle fascia and 0.020 for the
amber destination to 0.542 for the map and 0.672 for fares. The fixed
0.35 white estimate overstated dark signs and missed the colour of the
spill. Tests decode sRGB before averaging, apply the card tint and weight
by surface area. These values precede the material's 1.15 emission gain.
The first version of the sampler, with a regular 16 × 16 pattern, averaged
0.19755 against 0.20019 from the full crops. The dot matrix aliased with
the regular grid and measured only 0.012.

[GLSL Studies applies R₂ to subpixel offsets](https://github.com/gokayfem/glsl-studies/blob/fbd8580b87b6b29578f3a4a0f9249128a7de64c9/showcases/volume/fn-252-distanceFog.glsl#L241-L244).
Here, fold a two-dimensional R₂ sequence into a triangle by reflecting
samples across the diagonal. The same sequence visits the dark background
and the narrow bright dots without repeatedly landing between rows. A
comparison of regular, Halton, R₂ and golden-ratio sample patterns led to
576 samples per face at emitter extraction time. Rendering a frame adds
no sampling work for this measurement.

Before the smaller signs and physical drinks, 92 lit cards occupied
74.14 m². After the shop pass, 54 cards covered 48.73 m². The smaller
menus bring those same 108 triangles down to 39.62 m². The sampled mean
is 0.14019 against 0.14005 for the full crops. The area-weighted mean
absolute error per card fell from 0.25755 with fixed white to 0.00065.
This compares emitted artwork in one CPU font rasteriser before the
material's gain. Browser text rendering can change the numbers.

To isolate the change in illumination, exchange just the four menu
triangles in the extracted lights. Evaluate the [lamp grid](../../src/world/LampBake.js)
at the 48 surrounding nodes per shop, then interpolate for an upward
normal at 49 points along each worktop in three rows 180 mm apart.
The estimated light loss at the grill was 0.69% at the median and
1.42% at worst. At the noodle bar it was 2.03% and 2.98% respectively.
The existing fixtures still cover both counters. This local calculation
precedes texture quantisation, reflections, contact shadows and exposure.

The kitchen extension moved the radiant panel with the spit. Exchanging
just the six faces of the heater in the same calculation changed the
147 readings on the front counter by −0.34% to +0.15%. The rear hot
station saw a median gain of 2.32%. A few points immediately beside the
heater more than doubled from a low starting value. The actual image
also depends on the meat, guard and hood blocking light.

**Rain at the window.** The invisible surfaces used to spread light from
lamps were also catching rain. To check the [rain cover](../../src/world/ambience/Weather.js),
run the roof pass with the loaded level, project the visible triangles
from above and find the highest point at each 125 mm cell centre.
On the 704 × 656 grid, 679 samples hit pole light volumes and 1,593 hit
lantern light volumes. Filtering these volumes after turning off visibility
culling lowered exactly those 2,272 samples. This freed 31.16 m² above a
1.67 m eye. The result agreed with visibility culling initially on or off.
Of the 270 samples in a 2.15 × 1.89 m patch centred at x −22.50, z 24.08
outside the checkout, 67 that hit light volumes now hit pavement. All
1,554 samples in a 9.20 × 2.67 m rectangle centred at x −19.40, z 27.07
inside the shop have cover at 3.10 m or higher. At the grill, 1,680
samples inside the old room and 483 across the extension all have cover
at 3.10 m or higher. A further 207 points beyond the new rear wall
remain open to the sky. This CPU check measures
geometry and leaves droplet visibility to a separate screen inspection.

A traced 30-eye scan originally found 199 visible triangle pairs directly
in Street and 10 more from its calls into the finish layer. Repairing
the joints revealed further clashes in a ceiling, a side lining and a
poster rail. The latest scan found zero visible pairs with a Street
caller. A construction check also found 22 inverted box dimensions in
the original linings, skirting and trim. All are now positive.

The [workplace views](../../tools/qa/workplaces.mjs) include the grill
window angle. An additional inspection repeated 51 Tideway positions
at eye heights of 0.52, 1.10, 1.18 and 1.65 m above the starting feet.
That earlier overlap test reported zero visible pairs across the 204
eyes. The later 90-position standing survey found two duplicate facets at
snack-bag corners. Splitting the affected corners into the body of the
packet cleared both in a repeat. The repeat had no findings in the street,
newsagent, tram or harbour builders. Work on separate hall and pier
fittings was still in progress at the time.

A further check kept the loaded triangles crossing the grill frontage
between x 21.55 and 33.33, z 23.19 and 29.21 and y 0.10 and 3.20 m.
The same overlap scanner found zero visible pairs in this crop at 237
eye positions. These included six close angles, plus standing,
crouching and prone views at quarter-metre spacing along the two
pavement lines z 23.96 and 24.84 where the player could stand.

Run these from the repository root.

```sh
node --check src/world/maps/TidewayStreet.js
node --test tools/qa/tideway_takeaway.test.mjs
node --test tools/qa/tideway_news.test.mjs
node tools/qa/tideway_harbour.mjs --check
node tools/qa/map_overlap.mjs --visible tideway
```

The scan tests projected intersection area of at least 0.0001 m² and
plane separation within 0.05 mm. It reports unoccluded front-facing
pairs projecting to at least half a square pixel at a 1000 px focal
length. The result depends on the eyes sampled.

## Repeating the street inspection

These are player positions at foot level in metres with yaw and pitch in radians. Set rain,
1088 × 612, fixed native resolution, no upscaling, and the listed
horizontal field of view. Let each shot settle for eight frames.

| View | Feet (x, y, z) | Yaw | Pitch | Field |
| --- | --- | --- | --- | --- |
| Approach | 0, 0.02, 20.80 | −1.7521 | 0.0123 | 95° |
| Frontages | −7.62, 0.27, 23.52 | −2.2188 | 0.1506 | 91° |
| Checkout | −22.42, 0.14, 24.07 | 2.9860 | −0.3239 | 62° |
| Gully | −1.20, 0.02, 20.93 | −3.0327 | −0.7277 | 62° |
| West booth | −29.95, 0.02, 16.48 | 1.1850 | −0.0426 | 80° |
| Platform case | −0.90, 0.27, 16.30 | 1.0906 | −0.2197 | 94° |
| Worktop | −22.165, 0.14, 24.81 | 2.9810 | −0.2496 | 62° |
| Confectionery | −22.37, 0.14, 24.93 | 3.0950 | −0.6279 | 68° |
| Collection tin | −23.72, 0.14, 24.81 | −2.8807 | −0.3302 | 54° |
| West desk hours | −30.38, 0.02, 19.55 | 1.5708 | 0.0132 | 75° |
| Mart door | −18.24, 0.272, 23.72 | −2.4245 | 0.0178 | 94° |
| Oblique sight line, geometry only | −21.19, 0.14, 23.77 | 2.6339 | −0.1506 | 76° |
| Grill chiller | 24.30, 0.14, 24.12 | 2.8332 | −0.1442 | 52° |
| Grill counter | 26, 0.14, 24.16 | 3.1416 | −0.2111 | 66° |
| Grill reflection | 28, 0.14, 24.84 | 1.9228 | −0.0362 | 54° |
| Cold wells | 26.82, 0.14, 24.79 | −2.7833 | −0.2849 | 55° |
| Grill hot line | 30.53, 0.14, 24.75 | −3.0343 | −0.0509 | 61° |

For the reflection angle use `node tools/qa/workplaces.mjs tideway grillGlass --rain`.
This six-frame inspection sets its own 54° field. The two windows project
near x 521–560 and y 217–381. Trace the centre seal down to the solid
lower panels. Compare with the opposite platform side where both cars
have open doors.

To repeat the full shop pass, use the following standing views together.

```sh
node tools/qa/workplaces.mjs tideway grillGlass newsDoor newsRack newsRegister chiller grillChiller grillCounter frontages --rain
node tools/qa/workplaces.mjs tideway grillWells grillCounter grillGlass grillChiller grillHot --rain
```

### Breaking the timetable cabinet and the shopfront

A timetable has a printed sheet on each face and a 60 mm metal case between
them. At first the break test suggested that the backing was missing.
There was a second collision volume covering the front, back and the open
air down to the paving. It took the hit before the glass. The two faces
were also close enough to count as the two render sides of one pane.
The replacement uses a single body, upper lip and two posts on separate
feet. A shot at one cover now breaks it independently and stops on metal.
Cast across the gap below the body and then at each post to check that
the opening and metalwork agree at ankle height.

The first complete station pass reached 930 of 932 panes. The cooler pair
behind the shop window remained protected by the old solid stockroom.
After fitting the three bars the next complete browser pass reached,
broke and reset all 932 panes. Of these, 895 opened the sight line and
37 had solid backing. Check both fronts with the standing newsagent view
and the five shot test. The checks are reproducible from the root.

```sh
node --test tools/qa/tideway_news.test.mjs tools/qa/tideway_service.test.mjs
node tools/qa/map_routes.test.mjs tideway --all-starts
node tools/qa/glass_coverage.mjs tideway
```

## Full station pane check after the pier changes

In `1797769738886_glass_glasscov_tideway`, the runner shot, shattered, collapsed and restored all 929 glass panels. Three obsolete meter covers have gone since the 932-panel run. All 33 breakable barriers opened. Unlinked glass barriers fell from one to zero. There were 895 open sight lines and 34 with a solid backing such as a display. Of the 11 body-sized openings, eight allowed passage on foot and five supported a vault, with some overlap. On one side of the quay pane centred at (−2.48, 1.51, −10.19) there was no initial standing position. This build predates the non-breakable laundry guards.

After the quay glazing and waiting-seat corrections,
`1797773819600_glass_glasscov_tideway` hit, shattered, collapsed and
restored all 927 breakable panels. All 39 linked barriers opened.
No glass collider lacked a pane. Of 927 shots, 891 opened a sight
line and 36 encountered solid backing. Of the ten openings large
enough to enter, eight supported walking and four a vault, with
some overlap. The quay crossing at (−0.39, 1.52, −10.19) was among
them. All ten had an approach, and no openings remained after reset.
