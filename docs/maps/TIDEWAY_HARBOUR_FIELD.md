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

## Follow the passenger link

In the [earlier promenade view](tideway/night/prom.webp), the white rectangles on the left side of the ferry are the windows of a covered passenger walkway. All eleven panes emitted light. The shore end landed 0.40 m off the centre of a warehouse loading bay and 0.58 m below its floor. At the opposite end the diagonal tube cut through the hull beside the passenger door.

The [gangway](../../src/world/maps/TidewayHarbour.js) now starts at a pair of closed steel doors in that bay. Its threshold follows the actual warehouse floor at 7.18 m. Follow the two spans over a fixed trestle at 6.74 m to a right-angle landing at 6.30 m. A telescoping support sits underneath. A folded sleeve meets the ship squarely around the 1.30 m door. The spans drop 0.44 m in 6.50 m and 6.80 m respectively. The rails, 1.09 m above the deck, move against the rear wall as the player walks past.

Six downward-facing diffusers occupy 0.97 m² in total. Previously 11.38 m² of window surface glowed. These surface areas alone cannot establish the change in light output. The glass uses the existing rain overlay. Look for a narrow source against a dimmer ceiling between the mullions. The [UK HSE walkway guidance](https://www.hse.gov.uk/ports/linkspans-walkways.htm) suggests checking sill heights, tide, movement, articulation and the limits of operation in bad weather. The link is static scenery beyond the playable railing. No tide simulation or engineering assessment is implied.

The first close view of the new walkway exposed two more problems. The lower truss chords extended half a bay past the last diagonal. End posts now tie them to the floor and the diagonals end at the posts. The wider landing has short returns closing the 60 mm gaps beside the ramp mullions.

The window bars stay plumb while the glass follows the slope. Tilting a 1.21 m pane shifted each corner sideways by up to 41 mm. Extending the wet surface by 29 mm on each side tucks its corners 4.7–6.6 mm behind the bars on all ten panes. At 1088 × 612 the corrected edges covered 75 previously bare sample points in `transfer` and 23 in `elbow`. Extending them farther to the centres of the uprights reached no additional visible points in either view.

A dark patch below a window in the same view prompted a check of the west flood. A ray at pixel (496, 310) reached the panel at (−34.13, 7.18, −28.85). The point light representing the flood was inside the ramp, 410 mm behind the inner face. The two real lamp positions in the model have a clear line to the panel, and the centre of each beam reaches the ramp roof first. The light now sits in the open, three metres along that beam at (−34, 10.56, −28.07). The quay-facing lamp has its own short arm to clear the post. Check the feeder box, base bolts and hangers against the pole, footing and housings.

## Check the berth

- **Lights.** The ropes are fast and the gangway is connected. The work floods, deck lamps and occupied cabins stay lit. The underway lanterns have unlit coloured lenses and their associated sea glints are gone. Compare the [IMO Rule 23 overview](https://www.imo.org/en/about/conventions/pages/colreg.aspx), [definition of underway](https://www.law.cornell.edu/cfr/text/33/83.03) and [light groups](https://www.law.cornell.edu/cfr/text/33/83.23). These references inform the scene. The fictional port has no assigned jurisdiction.
- **Identity.** The bow, stern and three rescue craft take their name from the same vessel field as the station screens. The starboard craft read 1, 3 and 5 from bow to stern. This numbering is an art decision. The [rescue craft marking reference](https://www.law.cornell.edu/cfr/text/46/199.176) covers vessel identification. Orange shells have draped grab lines, rubber window seals and tape on the crown.
- **Safety.** The lifebuoy housing has a 752 mm clear opening in an 840 × 900 mm shell. Two brackets carry its pictogram. Six shore service pillars are numbered outwards from the centre. The innermost west pillar, W1, has a red isolation tag and a dark pilot light. The other five show green. The pillars remain 430 mm wide and 1.10 m high. Sloping warning stripes meet at cut edges on the plinth.
- **Hydrant.** Read the yellow H plate near the east corner of the terminal. The top figure is the 100 mm main. Walk four metres straight out from the plate, as the lower figure directs. The FH cover at x 19.05, z −14.20 has clipped corners, a lifting socket and worn yellow tread. The previous numerals were buried in enamel. All 259 triangle centres of those figures now face clear of it. Compare the [Kent marker guide](https://www.kent.fire-uk.org/fire-hydrants) and [West Midlands examples of the sign and iron lid](https://www.wmfs.net/our-services/fire-hydrants/).
- **Buildings.** Check the raking stones at the ridge, balcony cheek returns, sills and the ends of glazing bars. Separate window divisions, service seams and flashing at their junctions. Lamps are confined to individual rooms with different uses. The distant windows and ship cabins approximate the visible area behind the glass.

## Follow the Night Line

The [tram](../../src/world/maps/TidewayTram.js) is 15.10 m long and 2.50 m wide. The [Košice 701 specification and photographs](https://imhd.sk/ke/popis-typu-vozidla/640/Pragoimex-VarioLF) give the same body length and show single seats on both sides of the aisle, roof-mounted supply equipment and a separate driving desk. Its central floor stands 350 mm above rail level, with steps to the higher 860 mm sections. Tideway's fictional cars use a continuous 300 mm floor, a cab at each end and 1.30 m openings beside the 250 mm platform. The east car opens toward the platform. The west car also opens onto the raised pavement.

From the aisle, look below the seats. The wall brackets bear against solid panels. Heater grilles stop before the mounting plates. The folded liner ends at each joint flange, and the dark vinyl stops at the yellow thresholds. Cross the street-side opening of the west car and look through the shop glass. The stacked drink crates have open handholds. Follow a shelf back to its support, or the sill above a panel down to its underside.

Look up the yellow grab pole from the stop button. It should continue into the bend. A gap of 110 mm was visible at this junction. Another 13 mm separated the straps from their sleeves. Both are now continuous. Outside, the roof boxes follow the curved roof on individual feet. Trace the feeder to the resistor box and the pantograph spring to its pin. The four carbon strips on the two cars have risen by 41 mm to meet the underside of the staggered contact wire.

The previous cab map was a dance flyer. Two cropped images above the seats included a ticket keypad. Each cab end now carries a 2:1 network diagram facing the aisle. The inclined strips use the six shared stops in order. The amber displays read **THIS STOP / PIER 06** while the doors stand open. Exterior wet glass and the wiper sweep remain active. The overhead depth map in [Weather](../../src/world/ambience/Weather.js) shelters the interior from rain.

To check the rain cover, sample the loaded opaque and glazed geometry from above at the centre of each 125 mm cell over the lamp bounds. Exclude additive glows and shadow proxies. All 3,492 samples in the central 2.24 m of the two saloons had cover at 2.62 m or higher. Lower samples on the 2.50 m body occurred at the two outer rows where the sides taper in. All 2,128 samples in the 16.70 × 2.10 m rectangle centred at x −35.45, z −30 along the covered link cleared 8.60 m. The ship sleeve covered all 165 samples there. The adjacent open promenade had no cover above head height in 3,840 samples. These checks measure geometry. The particle pass also responds to distance and lighting.

## Reproduce the checks

Run from the project root. The first four commands use local fixtures. The slower `--overlap` option includes the walking check. The last two submit captures to the shared QA runner.

```sh
node --test tools/qa/tideway_lettering.test.mjs
node tools/qa/tideway_harbour.mjs --check
node tools/qa/map_overlap.mjs --check tideway
node tools/qa/tideway_harbour.mjs --overlap
node tools/qa/tideway_harbour.mjs
node tools/qa/tideway_harbour.mjs transfer elbow isolation thruster
```

- [x] The lettering checks cover joins, crossings, loops, holes and retraced strokes. A [single painted face](../../src/world/maps/TidewayLettering.js) covers each intersection. Exposed boundaries form the returns of the raised terminal letters.
- [x] The standing fixture checks twelve camera positions and 66 walks at 30, 60 and 120 Hz, with both directions through all six platform doors, both aisles and all three western street crossings. At 60 Hz an unarmed, slow westbound walk from feet (17.78, 0.32, 21.50) covers 10.33 m in 4.58 s. A straight crossing from (−12.60, 0.27, 18.35) covers 5.39 m in 2.45 s toward increasing z.
- [x] The same fixture casts 60 rays into the visible meshes. Replaying the previous cars missed all 32 poles at 1.81 m, all 24 straps at 2.08 m and the target height of all four pantograph strips. The new cars pass all 60. The conductor's nominal underside is 5.7035 m. A separate probe of the actual five-sided wire found another 0.39–0.85 mm of clearance at the four crossings.
- [x] A separate loaded check included right-angle turns and tested the closed east leaves. All three stopped the player at z 22.325 m. Keep the eye centred between the hanging straps when filming.
- [x] The original 30-eye scan found 1,675 visible coplanar pairs across Tideway. Source tracing attributed 817 to the harbour and 68 to the trams. The integrated scan reached zero using the same test. This finite set of views cannot exclude every grazing angle. Detail geometry traced to the harbour and trams rose from 593,023 to 613,764 triangles before visibility selection, an increase of 3.50%. This count excludes other builders and does not predict GPU time.

The supplemental scan covers the twelve standing poses in the capture script, the starts of both westbound aisles and the western pavement at (−12.60, 0.252, 23.80). Two of the fifteen positions are also in the baseline. Both scans use a minimum projected area of 0.5 px² at a 1,000 pixel focal length. The supplementary scan also probes just inside the corners of overlaps of at least 0.001 m² if their centre is hidden. The first fourteen positions exposed 101 pairs. Of those, 27 ran through heater grilles, 14 involved the office crown vents or terminal service markings, 44 occurred along the street and 16 involved the pier. An expanded run including the ship landing and twelve [street positions](TIDEWAY_STREET_FIELD.md) found zero across all 27 eyes after the repairs.

### Small features at grazing angles

For each marking triangle sample its vertices, three edge midpoints and centroid. Project along the ship's transverse axis onto the underlying mesh. For the lifeboats take the signed component along the local face normal. For the bow use the difference in world z. Positive clearances are offsets for stable drawing.

| Feature | Before | Revised |
| --- | --- | --- |
| Numbers on rescue boats | 13–99 mm off the skin | 2.8–5.8 mm across the three numbers |
| Forward thruster ring | 131 of 280 samples inside the bow | All 280 clear by 9.9–12.3 mm |
| Fore and aft draught figures | 0.7–53 mm | 7.8–15.4 mm |

The stern inscription follows the raked door plate. The new rescue boat seals sit 5.3–6.0 mm above the curved canopy and the glazing sits 9.2–10.0 mm above it.

## What survives in the game

The first eight views ran at 1088 × 612, native Medium, with no upscaling and a 76° horizontal field of view. The game reported a rainy night and a valid standing position in all eight. These were software WebGL captures on SwiftShader. Use the original PNGs to inspect the following rectangles. Coordinates are left, top, right, bottom from the top left, in pixels.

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
