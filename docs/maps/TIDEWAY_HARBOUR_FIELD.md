# Tideway from the water to the tram

[Terminal and timetable](TIDEWAY_FIELD.md) · [Map](tideway.md) · [Earlier comparison targets](TIDEWAY_PHOTO.md) · [Rendering references](../REALTIME_REFERENCES.md)

At the [20:12 bulletin](../../src/world/maps/TidewayService.js), Stella Nord has arrived from Dune Pier at 19:58. Wind has delayed the 20:15 return sailing until 20:40. Passengers are waiting for a call. Walk along the promenade and check whether the lights, closed doors and equipment tell that same story.

## What the photographs show

| Reference | Detail to check at player height |
| --- | --- |
| [Viking XPRS in Turku](https://commons.wikimedia.org/wiki/File:Viking_XPRS_Turku_Repair_Yard_Jan_2014.jpg) | The shipyard view separates the operator's lettering, the smaller name near the stern, the dark glazing and the rescue boat fittings. The grab lines sag between attachment points. |
| [Nautica at Kaohsiung](https://commons.wikimedia.org/wiki/File:Nautica_and_Kaohsiung_Port_Cruise_Terminal_20230309.jpg) | A continuous strip of dark bridge glass reads differently from rows of individual cabin windows. Bright rescue craft sit in recesses behind the white sides. |
| [South Harbour, Lysekil](https://commons.wikimedia.org/wiki/File:South_Harbor_ferry_terminal_in_Lysekil.jpg) | The yellow warning mark follows the exposed edge. A small notice is reachable from the ramp. Wear collects at the base of rails, at the waterline and around fasteners. |
| [Lyon tram](https://commons.wikimedia.org/wiki/File:Tram_lyon_04.jpg) and [Frankfurt boarding stop](https://commons.wikimedia.org/wiki/File:Stra%C3%9Fenbahnlinie_14%2C_Oppenheimer_Landstra%C3%9Fe.jpg) | Check the door opening against the height of a person. Compare a protected destination display, the reflected street and the comparatively dark cab behind the windscreen. |
| [Amorella alongside](https://commons.wikimedia.org/wiki/File:MS_Amorella_close-up.jpg) and [a low-floor tram doorway](https://commons.wikimedia.org/wiki/File:Mh_strabtuer_niederflur.jpeg) | At both transfers, find the deck edge, glazing and the place where the passenger crosses onto the vehicle. In the ship photograph a truss frames the approach to a real opening in the side. |
| [Gabriella's deck at dusk](https://commons.wikimedia.org/wiki/File:Outer_deck_of_Viking_Gabriella_on_a_September_evening.jpg) and [a cabin on Mariella](https://commons.wikimedia.org/wiki/File:Cabin_aboard_Viking_Mariella.jpg) | The exterior work lights pick out white steel and small patches of wet deck. The warmer interior has light concentrated at the upper wall and shaded corners below it. |
| [Eisenhower Pier](https://commons.wikimedia.org/wiki/File:Mooring_Post%2C_Eisenhower_Pier_-_geograph.org.uk_-_552845.jpg) and [Vado Ligure](https://commons.wikimedia.org/wiki/File:Rubber_Fender_in_port_Vado_Ligure.jpg) | Check the change from paint to chipped metal on a bolted bollard foot. A chain on either side suspends the cylindrical fender just below the quay edge. |

The daytime photographs establish placement and relative scale. For wet night lighting, compare the evening deck with the light housings and dark vehicle windows at [Dresden station](https://polyhaven.com/a/dresden_station_night). The generated targets on the earlier comparison page have a separate purpose and can contain incorrect signs and architecture.

## Read the station at human scale

The building name identifies the port from the water. The ticket office needs one short name over the actual counter. The tram needs a route and destination at each end. The ferry needs its own name at the bow and stern. A passenger walking past a closed gate does not need another large arrow. Follow the exit, ticket counter, gate and boarding edge in that order. The glazing, reflected images and mountings should all agree with the objects still present.

| Projected envelope | Former width × height | Revised width × height | Share of the frame, before → after |
| --- | --- | --- | --- |
| Quayside terminal name | 12.74 × 0.73 m | 6.00 × 0.36 m | 5.60% → 1.19% |
| `ticketDesk` at the first scale review | 3.88 × 0.24 m | 1.01 × 0.11 m | 2.35% → 0.27% |
| `eastCab` display | 1.50 × 0.25 m | 1.38 × 0.23 m | 1.40% → 1.19% |
| `bow` name | 7.17 × 0.95 m | 4.18 × 0.55 m | 3.61% → 1.24% |

To repeat the scale check, project a rectangle spanning each mesh's width and height at its mid-depth. Clip to the 1088 × 612 frame and divide the quadrilateral's area by the pixel count. For the terminal turn back from `shipDeck` towards (0, 4.5, −10.852) at 76°. The projected area is 7,910 px². The table includes the gaps between letters. It measures visual real estate before any occlusion, blur or light bloom.

In photographs, trace the sign and the wall supporting it. On the visible walls of [Olympia](https://commons.wikimedia.org/wiki/File:Olympiaterminaali_IMG_0746.jpg), [Katajanokka](https://commons.wikimedia.org/wiki/File:Katajanokka_ferry_terminal_%28Helsinki%2C_Finland%29_Jun_6%2C_2026.jpg) and [Tallinn A](https://commons.wikimedia.org/wiki/File:Passenger_Terminal_A_in_Tallinn.jpg), the outlines take up roughly 2%, 5% and 5% respectively. A pixel or two of tracing error matters for narrow letters. Tideway deliberately uses a quieter treatment, with one line occupying about 0.8% of the full 41.32 × 6.30 m wall. At [Plymouth](https://commons.wikimedia.org/wiki/File:2016_at_Plymouth_Coach_Station_-_ticket_office.JPG) the height of the ticket lettering is about 15–18 pixels next to a 285-pixel standing passenger. Assuming 1.77 m, that gives about 93–112 mm. That comparison informed the first 108 mm letters. A later night review found glare over the name. The plaque now spans 1.114 m over the 1.23 m serving bay, with an 84 mm nominal cap and a satin face. See [the platform review](TIDEWAY_STREET_FIELD.md#the-tram-platform-and-service-enclosures) for the sight lines.

The [RandstadRail example at Forepark](https://commons.wikimedia.org/wiki/File:Randstadrail_RegioCitadis_Forepark.jpg) gives a useful upper comparison for the destination. Its visible panel occupies about 9% of the traced front. In `eastCab` the display uses 3.8% of a rectangle enclosing the nose. The body shapes and framing differ, so use the comparison to check proportions, then read the destination from the platform.

## Follow the passenger link

In the [earlier promenade view](tideway/night/prom.webp), the white rectangles on the left side of the ferry are the windows of a covered passenger walkway. All eleven panes emitted light. The shore end landed 0.40 m off the centre of a warehouse loading bay and 0.58 m below its floor. At the opposite end the diagonal tube cut through the hull beside the passenger door.

The [gangway](../../src/world/maps/TidewayHarbour.js) now starts at a pair of closed steel doors in that bay. Its threshold follows the actual warehouse floor at 7.18 m. Follow the two spans over a fixed trestle at 6.74 m to a right-angle landing at 6.30 m. A telescoping support sits underneath. A folded sleeve meets the ship squarely around the 1.30 m door. The spans drop 0.44 m in 6.50 m and 6.80 m respectively. The rails, 1.09 m above the deck, move against the rear wall as the player walks past.

Six downward-facing diffusers, each 1.09 m long and 83 mm wide, occupy 0.54 m² in total. Previously 11.38 m² of window surface glowed. These surface areas alone cannot establish the change in light output. The glass uses the existing rain overlay. Look for a narrow source against a dimmer ceiling between the mullions. The [UK HSE walkway guidance](https://www.hse.gov.uk/ports/linkspans-walkways.htm) suggests checking sill heights, tide, movement, articulation and the limits of operation in bad weather. The link is static scenery beyond the playable railing. No tide simulation or engineering assessment is implied.

The first close view of the new walkway exposed two more problems. The lower truss chords extended half a bay past the last diagonal. End posts now tie them to the floor and the diagonals end at the posts. The wider landing has short returns closing the 60 mm gaps beside the ramp mullions.

The window bars stay plumb while the glass follows the slope. Tilting an entire pane displaced the corners sideways by up to 41 mm. An intermediate 29 mm overlap covered 75 previously bare sample points in `transfer` and 23 in `elbow` at 1088 × 612. The revised panes use a vertical shear, so their end edges stay vertical and engage each 54 mm intermediate glazing channel by 19 mm. The truss braces now have a constant 66 mm section.

A dark patch below a window in the same view prompted a check of the west flood. A ray at pixel (496, 310) reached the panel at (−34.13, 7.18, −28.85). The point light representing the flood was inside the ramp, 410 mm behind the inner face. The two real lamp positions in the model have a clear line to the panel, and the centre of each beam reaches the ramp roof first. The light now sits in the open, three metres along that beam at (−34, 10.56, −28.07). The quay-facing lamp has its own short arm to clear the post. Check the feeder box, base bolts and hangers against the pole, footing and housings.

In a repeat of `transfer`, the median eight-bit luma of a 9 × 9 patch centred on (496, 310) rose from 58.6 to 234.4. No pixel in (462, 281)–(530, 337) reached 248 in all three channels. The lit face is now quite bright. In `elbow` it is possible to follow the truss to its landing and pick out the sleeve below the darker hull. These rainy night images precede the narrower glazing channels. The camera grade also changed between passes.

## Check the berth

- **Lights.** The ropes are fast and the gangway is connected. The work floods, deck lamps and occupied cabins stay lit. The underway lanterns have unlit coloured lenses and their associated sea glints are gone. Compare the [IMO Rule 23 overview](https://www.imo.org/en/about/conventions/pages/colreg.aspx), [definition of underway](https://www.law.cornell.edu/cfr/text/33/83.03) and [light groups](https://www.law.cornell.edu/cfr/text/33/83.23). These references inform the scene. The fictional port has no assigned jurisdiction.
- **Identity.** The bow, stern and three rescue craft take their name from the same vessel field as the station screens. The starboard craft read 1, 3 and 5 from bow to stern. This numbering is an art decision. The [rescue craft marking reference](https://www.law.cornell.edu/cfr/text/46/199.176) covers vessel identification. Orange shells have draped grab lines, rubber window seals and tape on the crown.
- **Safety.** The lifebuoy housing has a 752 mm clear opening in an 840 × 900 mm shell. Two brackets carry its pictogram. Six shore service pillars are numbered outwards from the centre. The innermost west pillar, W1, has a red isolation tag and a dark pilot light. The other five show green. The pillars remain 430 mm wide and 1.10 m high. Sloping warning stripes meet at cut edges on the plinth.
- **Hydrant.** Read the yellow H plate near the east corner of the terminal. The top figure is the 100 mm main. Walk four metres straight out from the plate, as the lower figure directs. The FH cover at x 19.05, z −14.20 has clipped corners, a lifting socket and worn yellow tread. The previous numerals were buried in enamel. All 259 triangle centres of those figures now face clear of it. Compare the [Kent marker guide](https://www.kent.fire-uk.org/fire-hydrants) and [West Midlands examples of the sign and iron lid](https://www.wmfs.net/our-services/fire-hydrants/).
- **Buildings.** Check the raking stones at the ridge, balcony cheek returns, sills and the ends of glazing bars. Separate window divisions, service seams and flashing at their junctions. Lamps are confined to individual rooms with different uses. The distant windows and ship cabins approximate the visible area behind the glass.

On the ship, follow the rail down to a stanchion. A 42.4 mm top tube rests on 33.7 mm posts. The three lower tubes are 21.3 mm, with centres 212, 478 and 744 mm above deck. The first clear gap is about 201 mm. On shore the top tube also measures 42.4 mm and the lower pair measure 26.9 mm. For scale, compare the height and opening limits in [46 CFR 72.40-5](https://www.law.cornell.edu/cfr/text/46/72.40-5) and the grip range in [49 CFR 38.77](https://www.law.cornell.edu/cfr/text/49/38.77) against the 34 mm tram handrails. These are references for the fictional setting.

### Can a technician open the doors?

The two cabinets at (±21, −23.8) had 1,348 mm doors facing a railing
500 mm away. The free edge would reach the rail at roughly 22°. The
third cabinet at (−22.15, −15.5) repeated the same controls. Each had a
cyan screen with four strokes, three coloured lamps, a red button and
a fuel can on the lid. A passenger could mistake the display for a
ticket machine. None of the buttons operated the gangway.

The [pier cabinets](../../src/world/maps/TidewayPier.js) now distribute
power to the berth. Compare the plain doors, quarter-turn locks and
raised plinth in [Rolec’s distribution units](https://www.rolecserv.com/marina-product-ranges/mains-%26-distribution-units).
The [larger quay enclosure](https://www.rolecserv.com/marina-product-ranges/megamaster-unit)
is 1,200–1,800 mm wide, 750–1,400 high and 460 deep. Two 1,400 mm bays
fit each existing foundation. The game keeps a deeper 1,400 mm body for
cover. The equipment would occupy the front, with space for cable bends
behind it. The bottom feed inside the plinth and the internal switchgear
are implied. The bolted covers lift off the rear. Closed end sheets
replace the spray-facing doors, and the deck warning line stops 45 mm
before each anchor foot.

Each pair of 658 × 980 mm leaves opens toward the aisle. Only the
active leaf carries the locks, a 75 mm electrical warning and a
[green supply pilot](https://www.rockwellautomation.com/en-us/products/details.800FP-P3.html).
The 22.5 mm bore, 29.6 mm shoulder and 11 mm projection follow the
[800F drawings](https://literature.rockwellautomation.com/idc/groups/literature/documents/td/800-td008_-en-p.pdf).
At the default horizontal 100° field of view and 1,920 px width, the
19.4 mm lens face spans about 12 px from an eye 1.15 m out and 1.67 m
high, then about 2 px at 8 m. These are projections. The nearby W1
outlet remains individually isolated with its lamp dark. The upstream
pilots stay green. There is no operating prompt, light cast or hidden
emergency control here.

At the lock, turn across the door until the near edge of the steel
ring begins to conceal the base of the socket. The
[DIRAK quarter-turn series](https://products-us.dirak.com/products/quarter-turns/1-084-detent-quarter-turn-pr20.1-l18/)
includes 7 mm square fittings. The [TwinKey](https://www.knipex.com/products/control-cabinet-key/knipex-twinkey-control-cabinet-key/knipex-twinkey-control-cabinet-key/001101)
shows the corresponding range of stepped drives. Here the 7 mm square
recess is 4 mm deep with a 0.4 mm edge bevel. The steel rings and lamp
collars have 24 sides. The 30 mm pitch louvres alongside belong to the
small service pillars. On E3 each lip projects 6.6 mm past the door at
its centre and the folded return reaches 3.4 mm into it.

The [HSE access questions](https://www.hse.gov.uk/ports/linkspans-walkways.htm)
prompted a separate check of working room. At a 90° swing the free
edge reaches 662 mm from the cabinet. The nearest wall sampled across
the aisle was 2.44 m away. Adjacent hinge axes are 68 mm apart, leaving
at least 44 mm between projecting controls even if both adjacent leaves
open. The player and bots have an aisle past the open envelope. The
doors stay locked in play.

Run `node --test tools/qa/tideway_fittings.test.mjs tools/qa/tideway_station.test.mjs`.
The [fittings test](../../tools/qa/tideway_fittings.test.mjs) checks
the door, lock, seal, lamp, anchors and rear cover. The [assembled
station](../../tools/qa/tideway_station.test.mjs) checks swing clearance,
standing room, bot routing, shadow casters and the painted setback.
An offline trial fired 48 rounds across the three cabinets. Each
stopped on metal with one impact. The twelve doors, six ends, six
rear panels and six lid samples coincided with the impact plane.
An early trial put the leaves 23 mm ahead of it, burying the marks.
The new warning surface stands 1.5 mm proud, the lock rims 8 mm and
the pilots 11 mm. These fittings share the underlying solid.

For the live retake, start at (19.16, 1.67, −24.5), face east and
look down at the two locks and the lens. Walk toward the stairs,
turn back to the sealed end, then look west from the gap between the
rear and E3. Check the cast shadow under the plinth, wet paint at
the step down to asphalt and the grille on E3. The clearance and
impact measurements above do not establish how the reflections look
in motion.

## Follow the Night Line

The [tram](../../src/world/maps/TidewayTram.js) is 15.10 m long and 2.50 m wide. The [Košice 701 specification and photographs](https://imhd.sk/ke/popis-typu-vozidla/640/Pragoimex-VarioLF) give the same body length and show single seats on both sides of the aisle, roof-mounted supply equipment and a separate driving desk. Its central floor stands 350 mm above rail level, with steps to the higher 860 mm sections. Tideway's fictional cars use a continuous 300 mm floor, a cab at each end and 1.30 m openings beside the 250 mm platform. The east car opens toward the platform. The west car also opens onto the raised pavement.

Car 2741 faces east for Junction via Palace and Victoria on platform A. Car 2716 faces west for Old Port via East Bank on B. The two ends nearest the middle of the street show red tail lamps. Headlights face the closed rail doors beyond each outer cab. One two-sided display serves each saloon and there is one diagram in each seating bay. No permanently painted destination commits the tram to running only one way.

Look past the cars at `eastPortal` and `buffer`. The track formerly led into a solid terrace. Each end now has a 3.70 × 6.10 m opening with four leaves. The centre seal parts for the 13 mm contact wire at 5.71 m above the rail. The messenger anchors above it. A recessed bed and pivoting arms explain how the protective stop could be lowered. The doors and stops are static, with the previous collision limits. [Töölö](https://commons.wikimedia.org/wiki/File:T%C3%B6%C3%B6l%C3%B6_tram_depot.jpg) and [Blackpool](https://commons.wikimedia.org/wiki/File:BlackpTramDepot1.JPG) show the relation between depots and tracks. [Jewers](https://www.jewersdoors.co.uk/swift-bi-folding-doors.html) describes folding doors closing round overhead lines and [Oleo](https://www.oleoint.com/railway/buffer-stops/retractable-buffer-stops/) illustrates the buffer principle. This installation is an interpretation for a game.

From the aisle, look below the seats. The wall brackets bear against solid panels. Heater grilles stop before the mounting plates. The folded liner ends at each joint flange, and the dark vinyl stops at the yellow thresholds. Cross the street-side opening of the west car and look through the shop glass. The stacked drink crates have open handholds. Follow a shelf back to its support, or the sill above a panel down to its underside.

Look up the yellow grab pole from the stop button. It should continue into the bend. A gap of 110 mm was visible at this junction. Another 13 mm separated the straps from their sleeves. Both are now continuous. Outside, the roof boxes follow the curved roof on individual feet. Trace the feeder to the resistor box and the pantograph spring to its pin. The four carbon strips on the two cars have risen by 41 mm to meet the underside of the staggered contact wire.

The previous cab map was a dance flyer. Two cropped images above the seats included a ticket keypad. Each cab end now carries a 2:1 network diagram facing the aisle. The inclined strips use the six shared stops in order. The amber displays read **THIS STOP / PIER 06** while the doors stand open. Exterior wet glass and the wiper sweep remain active. The overhead depth map in [Weather](../../src/world/ambience/Weather.js) shelters the interior from rain.

To check the rain cover, sample the loaded opaque and glazed geometry from above at the centre of each 125 mm cell over the lamp bounds. Exclude additive glows and shadow proxies. All 3,492 samples in the central 2.24 m of the two saloons had cover at 2.62 m or higher. Lower samples on the 2.50 m body occurred at the two outer rows where the sides taper in. All 2,128 samples in the 16.70 × 2.10 m rectangle centred at x −35.45, z −30 along the covered link cleared 8.60 m. The ship sleeve covered all 165 samples there. The adjacent open promenade had no cover above head height in 3,840 samples. These checks measure geometry. The particle pass also responds to distance and lighting.

## Reproduce the checks

Run from the project root. The first four commands use local fixtures. The slower `--overlap` option includes the walking check. The last four submit captures to the shared QA runner.

```sh
node --test tools/qa/tideway_lettering.test.mjs
node tools/qa/tideway_harbour.mjs --check
node tools/qa/map_overlap.mjs --check tideway
node tools/qa/tideway_harbour.mjs --overlap
node tools/qa/tideway_harbour.mjs
node tools/qa/tideway_harbour.mjs transfer elbow isolation thruster
node tools/qa/tideway_harbour.mjs terrace condenser
node tools/qa/tideway_harbour.mjs ferryTurn serviceBays island ticketDesk --native=1080
```

- [x] The lettering checks cover joins, crossings, loops, holes and retraced strokes. A [single painted face](../../src/world/maps/TidewayLettering.js) covers each intersection. Exposed boundaries form the returns of the raised terminal letters.
- [x] The standing fixture checks 24 camera positions and 114 walks at 30, 60 and 120 Hz. These cover both directions through all six platform doors, both aisles and all three western street crossings. The 48 additional walks approach the two ticket machines, both help points, both validators and the fare cases on the ramps, then return. At 60 Hz an unarmed, slow westbound walk from feet (17.78, 0.32, 21.50) covers 10.33 m in 4.58 s. A straight crossing from (−12.60, 0.27, 18.35) covers 5.39 m in 2.45 s toward increasing z.
- [x] The same fixture casts 60 rays into the visible tram meshes and a further 78 to check the rail doors, wire slots, windbreaks, quay rails, seats, planters, service doors, payment equipment, cup, menus and [grill equipment](TIDEWAY_STREET_FIELD.md). Replaying the previous cars missed all 32 poles at 1.81 m, all 24 straps at 2.08 m and the target height of all four pantograph strips. The new cars pass all 60. The conductor's nominal underside is 5.7035 m. A separate probe of the actual five-sided wire found another 0.39–0.85 mm of clearance at the four crossings.
- [x] A separate loaded check included right-angle turns and tested the closed east leaves. All three stopped the player at z 22.325 m. Keep the eye centred between the hanging straps when filming.
- [x] The original 30-eye scan found 1,675 visible coplanar pairs across Tideway. Source tracing attributed 817 to the harbour and 68 to the trams. Before the later scale pass, the integrated scan reached zero using the same test. This finite set of views cannot exclude every grazing angle. Detail geometry traced to the harbour and trams rose from 593,023 to 613,764 triangles before visibility selection, an increase of 3.50%. This count excludes other builders and does not predict GPU time.

The supplemental scan now covers 24 standing poses in the capture script, the starts of both westbound aisles and the western pavement at (−12.60, 0.252, 23.80). The original supplemental scan had 15 positions, including two also in the baseline. Both scans use a minimum projected area of 0.5 px² at a 1,000 pixel focal length. The supplementary scan also probes just inside the corners of overlaps of at least 0.001 m² if their centre is hidden. The first fourteen positions exposed 101 pairs. Of those, 27 ran through heater grilles, 14 involved the office crown vents or terminal service markings, 44 occurred along the street and 16 involved the pier. An expanded run including the ship landing and twelve [street positions](TIDEWAY_STREET_FIELD.md) found zero across all 27 eyes after the repairs.

### Small features at grazing angles

For each marking triangle sample its vertices, three edge midpoints and centroid. Project along the ship's transverse axis onto the underlying mesh. For the lifeboats take the signed component along the local face normal. For the bow use the difference in world z. Positive clearances are offsets for stable drawing.

| Feature | Before | Revised |
| --- | --- | --- |
| Numbers on rescue boats | 13–99 mm off the skin | 2.8–5.8 mm across the three numbers |
| Forward thruster ring | 131 of 280 samples inside the bow | All 280 clear by 9.9–12.3 mm |
| Fore and aft draught figures | 0.7–53 mm | 7.8–15.4 mm |

The stern inscription follows the raked door plate. The new rescue boat seals sit 5.3–6.0 mm above the curved canopy and the glazing sits 9.2–10.0 mm above it.

## What survives in the game

The following views document the earlier pass, before the reductions in lettering, fittings and lamp area. The first eight views ran at 1088 × 612, native Medium, with no upscaling and a 76° horizontal field of view. The game reported a rainy night and a valid standing position in all eight. These were software WebGL captures on SwiftShader. Use the original PNGs to inspect the following rectangles. Coordinates are left, top, right, bottom from the top left, in pixels.

| View | Crop | Observation |
| --- | --- | --- |
| `shipDeck` | 362, 194, 586, 347 | Grab lines read against the orange shell. The number 3 survives at this distance. The vessel name on that boat is only about four pixels high and breaks up. |
| `bridgeWing` | 355, 115, 738, 359 | White work lights pick out the railings below a dark watch floor. Cabin lights behind them are warmer. Thin rail edges still show stair steps. |
| `bow` | 270, 174, 849, 337 | The large hull name reads cleanly, with rain streaks in front. The close view also revealed hard rectangular patches below the lettering. |
| `powerPost` | 203, 385, 401, 555 | W1, the warning sign and the unlit lens are clear. Look farther down for the isolation tag. |
| `quayLife` | 394, 302, 700, 554 | The shelter, coil of line and the ring are distinct. The nearer guard rail crosses the base. |
| `terrace` | 395, 132, 695, 405 | The terminal hides the lower storeys. Several bright upper office panes still have little depth. |
| `threshold` | 110, 325, 672, 612 | The yellow strip and the grooved entry plate mark the 50 mm step. |
| `saloon` | 400, 38, 699, 234 | The stop name reads ahead of the cab. The smaller route diagram below is soft. The broken pole found in this pass is at x 210, y 330–388. |

In these PNGs, all three colour channels reach at least 248 on an eight-bit scale in 0.090% of the deck view, 0.256% of the bridge view, 0.039% of the tram entry and 0.257% of the saloon. Compare 0.033% in an 8192 × 4096 Dresden station photograph reprojected to the same output size and field at 173° yaw and −1° pitch. The station photo has broad, bright painted surfaces with a small white core in the overhead tubes. In the saloon shot more of the light strip turns white while the cab face remains dark. The photographs and game differ in subject, lighting, exposure and processing. This comparison locates lost detail and cannot calibrate the port's brightness.

### A closer look at the berth

The 64° `isolation` view shows the W1 plate at (577, 211), the dark pilot above it and the red OFF tag at (622, 392). In `thruster`, the white warning ring at (543, 307) is continuous. The lowest draught figures start to break up against the water.

Repeating `bow` from the same standing position showed the weld lines and streaks without two conspicuous rectangular paint patches. Smaller touch-ups now sit inside the plate margins. The shader breaks up their edges with a noise sample and feathers them by at least one projected pixel.

To check the three old paint edges, follow (592, 348) to (699, 356), (819, 369) to (921, 391) and (820, 450) to (913, 464). At each column, take the largest absolute change to the next row within four pixels of the line. On eight-bit luma (0.2126 R + 0.7152 G + 0.0722 B), the median changes fell from 15.0, 9.6 and 7.9 to 1.9, 2.0 and 1.3. Three bands of red paint beside the name on Viking XPRS in the 2592 × 1944 photograph gave 2.0 to 4.0. Check the abruptness of the edges only. The camera grade also changed between captures and the shipyard photograph has different lighting, paint and scale.

## After reducing the lettering and fittings

All eight views ran again from the same eyes at 1088 × 612 on native Medium. Each returned a valid standing position, a 47.45° vertical field and rainy night conditions. The worker reported no browser errors. The camera response, rain, lighting and visibility also changed between these captures. These captures cannot isolate the effect of one edit.

**Read the hull first.** In `bow`, the ten letters now span 259 px, down from 443 px. To measure the paint alone, take the region (298, 182, 776, 299), threshold the eight-bit luma above 115 and count eight-connected regions larger than 60 pixels. The ten regions cover 2,411 pixels, down from 7,119. The smaller name leaves space for the plates, anchor pocket, hawse and lines without losing a letter. The three former patch edges now measure 1.9, 2.0 and 1.1 luma steps by the procedure above.

| Where to look | What survived at player height | Remaining limitation |
| --- | --- | --- |
| `shipDeck` and `bridgeWing` | The near boat number and its dark, sagging line are clear. The bridge is dark above the lit accommodation. | The name on the rescue boat breaks up at four to five pixels high. The finer rails have visible steps. The three mast lamps lose detail near their centres. |
| `powerPost` and `quayLife` | The small W1 plate, unlit pilot, ring pictogram and coiled line all remain. The operator lettering no longer fills the background behind W1. | The rail still crosses the bottom of the lifebuoy box. The water below the black rubbing strip has broad bands of reflected colour. |
| `terrace` | The former C / Pier 06 panel is gone. The 95th percentile of luma in (254, 303, 679, 517) fell from 221 to 17. This view led to removal of a surviving backing strip after capture. | The near wall masks most of the building. The brightest upper windows still read as flat panes. |
| `threshold` | The door jamb keeps its accessibility symbol, green pilot and small pinch warning. The entry plate still separates the yellow floor edge from the platform. | At this width the grooves are only a few pixels apart. Check for shimmer while crossing. |
| `saloon` | The gap in the yellow pole is closed and the duplicate display has gone. The diagram, cab door and view towards the other car now occupy the end wall. | From this far down the aisle, the smallest stop names are soft. Walk closer before reading them. |

The proportion with all three channels at least 248 is now 0.112% in `shipDeck`, 0.344% in `bridgeWing`, 0.039% in `threshold` and 0.176% in `saloon`. The saloon strip retains more detail in this pass. Outdoor glare increased. In the `bridgeWing` mast crop (752, 71, 872, 174), near-white pixels rose from 9.9% to 12.7%. Check the lamps against the dark windows in the same frame before changing the whole [night response](../CAMERA_COLOR.md).

**Look up from the east wall.** In the final `terrace` retake the old strip from (262, 313) to (670, 294) has gone. The line to its lower right is the upper trim of the cladding, 3.317 m above the pavement. In `condenser` at 41°, follow the two wall braces under the cabinet and the insulated lines from the service plate into the vertical duct. Compare the side vents and the dark fan behind the light guard in [this outdoor installation](https://commons.wikimedia.org/wiki/File:ACFujitsu2.jpg). The 2.4 mm wires on a 12 mm pitch still break up into diagonal dots at 1088 × 612 when viewed from below.

A separate native 1920 × 1080 High pass shows why the viewing angle matters. In `eastPortal` and `buffer`, trace the rails beneath the yellow stops to the door threshold. The lettering in `ticketDesk` sits above the serving aperture. A highlight crosses some letters and the counter behind the glass is dim. `saloonCentre` shows the one stop display still visible from both directions. In the general `tram` view the service bay hides most of the platform. Use `threshold` for the floor joint and `saloonCentre` for the handrails. The `hall` and `underpass` views show the two approaches, with a pale polished floor indoors and exposed pipework below the deck. This pass predates subsequent changes to the interiors, platforms and pier fittings.

At the foot of the west stair, retain `ferryStep` for the difficult blind corner. The near enclosure occupied the right 52% of a 1088 × 612 frame at feet (−19.55, 0.02, −15). Across that region median display luma was 5.6 on a 0–255 scale. Step 1.32 m toward the ship for `ferryTurn` at (−19.55, 0.02, −16.32) and look toward (0, 5, −37) at 95°. The player clears the return at z −15.68. Both viewpoints are valid player positions. The second reveals the connection between the working quay and the stair without reducing the cover at the corner.
