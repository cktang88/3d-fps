# Tideway terminal field notes

A passenger arrives shortly after the staffed sales windows close. The ticket machines still work. A delay at the quay matters to a passenger trying to make a connection. At the information counter the agent needs the same sailing, time and port operations number as the customer. This is the test for each sign, screen, door and piece of furniture on the route.

## Photographs used for comparison

- At [Plymouth coach station](https://commons.wikimedia.org/wiki/File:2016_at_Plymouth_Coach_Station_-_ticket_office.JPG), the fascia carries the service names. A smaller notice gives instructions directly above the ticket machines. The seats face the service area. The leading edges of the chairs, legs and machine bases give a reliable sense of scale. Check at normal walking height before judging detail on the keypads.
- At the [Nuoro bus station](https://commons.wikimedia.org/wiki/File:Biglietterie_autostazione_ARST_Nuoro.jpg), the openings, security grille, machine, posted paper and wall finish divide up the facade. The kiosk should read as an enclosed workplace even when watched from its closed end. Locate a lock, jamb, threshold and staff door before adding more public notices.
- The [Frankfurt split-flap board](https://commons.wikimedia.org/wiki/File:Fallblattanzeigetafel_ausschnitt_ffm_hbf.jpg) has a finite set of moving cells. Empty spaces keep the same pitch. Check the lettering by counting characters on the longest row, including spaces. The type and panel geometry must agree about the grid.
- At [Lysekil](https://commons.wikimedia.org/wiki/File:South_Harbor_ferry_terminal_in_Lysekil.jpg) the large sign faces the approach. A second, much smaller notice is within reach at the boarding rail. The railing, ramp, edge marking and fenders follow the path across the waterline.
- The streetcar in [Lyon](https://commons.wikimedia.org/wiki/File:Tram_lyon_04.jpg) and the [Hong Kong stop](https://commons.wikimedia.org/wiki/File:HK_SW_Tram_Station_60421.jpg) give separate references for the scale of the vehicle and the space available to waiting passengers.

These photographs are references. The fictional terminal has a different layout, storm conditions and night exposure.

## How the service works

[The timetable](../../src/world/maps/TidewayService.js) is shared by the hall, gate, platform and notices. The split-flap board holds six departures including the last boat to leave. The small electronic display starts with the next boat. They are snapshots marked with the last bulletin, 20:12. Clock hands advance from that time. The disruption and the ship stay in place for the match.

| Local time | What the player can check |
| --- | --- |
| 19:50 | Aurora has vacated pier 06. |
| 19:58 | Stella Nord arrives at 06. Eleven drums fit the full name on the flap board. |
| 20:00 | Ticket offices and Moon Café close. Till, card reader and posted notices agree. |
| 20:12 | Passengers for Dune Pier wait for a call. Staff can reach operations on 213. |
| 20:14 | The Night Line boards for Junction via Palace and Victoria. Old Port runs in the other direction seven minutes later. Each platform has a fifteen-minute interval. |
| 20:15 | Scheduled departure of Stella Nord. The delay moves it to 20:40. |
| 21:05 | A separate boat, Tern, is due from Dune Pier at 02. |
| 21:15 | Gannet can occupy 06 before departing for North Light at 22:20. |

## Working dimensions and defects found

The hall ticket booth has three 1.54 m bays. The 0.82 m deep desk keeps its services and plinth in the front 0.31 m. The 0.51 m recess on the staff side takes the parked stools. Check at least 0.60 m clear behind their bases. The smaller west office has two 1.96 m bays and standing workstations. Its narrower 0.65 m clear staff door and the 0.84 m clear hall door serve enclosed booths. Existing locked booth footprints remain solid for players.

A head-on view showed a suspended speaker with no readable sheet around it. The window ended 40 mm below its head and glass passed through the tray. A solid rectangle blocked the handoff. Both ends now meet the metalwork and the seals sit inside the channels. The 0.412 m wide tray opening passes through the shoe. The service screens use two-surface reflection at low roughness with handling concentrated next to the slot. Check in motion as reflections sweep the pane. The information counter has a 0.76 m low section alongside its 1.10 m top and a clear space for the operator's legs.

A notice hid part of the penalty-fare poster at the center window. Another close-up caught the café advertising service until the last boat while the till said closed. Notices now use the same hours as the rest of the station. The espresso machine faces the working aisle and its side plates follow the chassis profile. Six small handled cups rest rim-down on the warmer.

The fixtures on the center pane previously hung in the air when shot. The two grille faces and bezels, number, instruction, closure notice and four pieces of tape now belong to that pane. The regression shatters it on the loaded map, checks all eleven pieces and its neighboring assembly, then compares restored vertex positions with the originals.

## West booking office and hall floor

At [Plymouth](https://commons.wikimedia.org/wiki/File:2016_at_Plymouth_Coach_Station_-_ticket_office.JPG) the soffit stays clear above the service area. At this [ticket window](https://commons.wikimedia.org/wiki/File:NPHS_Performing_Arts_Center_Ticket_Window.jpg) the case belongs to the wall and the light belongs under the canopy. The west booking office had a vacant 4.12 m sign housing, hangers 100 mm beyond the cases they carried and a 2.12 m frame around a 1.12 m display.

- [x] Expose the wall. Use the oak cheeks, a 120 mm header, two ties and two task lights with a 32 mm housing and 6 mm diffuser. The small red indicators agree with the closure notices. Four 16 mm hangers land on the top cleats of the sales and changes cases. The timetable has a 16 mm reveal.
- [x] Follow the 1.28 m cladding module across the service risers. The western one vents the charging table supply. The eastern one has an inspection panel over the intercom. An 18 mm collar replaces the deep belt. The island footprints stay fixed.
- [x] Start the quay tactile path at the inner edge of the entrance mat. Its first 1.72 m previously passed through the mat. Clear the four lobby mat frames and move the west bend 330 mm east to give a standing passenger room by the office. The player capsule now fits at all 5,905 points sampled along the centre, outer ribs and tile margins.

### Space to serve and sit

At Plymouth the end arms on the three-seat rows mark the edge of the queue. People can wait at the machines while others pass the end of the row. Trace the same path here with the whole station assembled. A counter and a bench can each look right in isolation while occupying the same space.

- [x] Check both west windows from the staff door. A five-place row copied from the east hall crossed the pier partition behind Sales. Its beam left only 230 mm of standing diameter at the second window. Removing the row and both of its collision boxes leaves a 720 mm clear strip behind both windows on a 5 mm plan grid. A 660 mm strip also clears the stowed stools behind the three east ticket positions and connects the espresso station to the till.
- [x] Follow the end of each lobby bench. The round bin crossed the east seat and the west umbrellas came through the charging table. They now sit at z ±5.86 m, clear of the end arms, trolley and door openings. The floor contact follows the actual receptacle bases. Each three-place row has a 1.95 m span, a 500 mm seat collision height and a 900 mm back. The bins and stands stop movement at their bodies and leave shots clear.
- [x] Run [the station fixture](../../tools/qa/tideway_station.test.mjs) on the assembled meshes. Check the approach, knees, upper body and collision at every one of the 21 indoor and 25 outdoor positions. Two indoor bays contain charging tables. One platform seat holds luggage up to 866 mm above its floor. Reintroducing either the old beam or the umbrella stand in its old position fails the clearance check.

The movement review sampled the centre and eight jitter offsets of all 16 home pads, then checked paths to both exits. At 30, 60 and 120 Hz, 72 walks passed the ends and fronts of the lobby furniture and 18 jumps landed on the seat surfaces. The back wall prevented a mantle through the row. These are tests of this game's movement and visible geometry. They do not certify public access or workplace compliance.

### Tactile joints

The previous strips stopped at the most distant corner of each rotated square. This left a triangular gap up to 161 mm wide. Each tile and each rib now ends at the actual faces of the square. The two inside tips finish at a common mitre. The [DfT guidance in section 6.5](https://assets.publishing.service.gov.uk/media/61d32bb7d3bf7f1f72b5ffd2/inclusive-mobility-a-guide-to-best-practice-on-access-to-pedestrian-and-transport-infrastructure.pdf) describes five bars on a 400 mm module. Tideway retains its four 30 mm ribs on a narrower 300 mm interior strip. The relief above the tile is 5 mm.

Measurements use the projected top triangles. The middle row isolates the joint cut with the original routes. The last row excludes the parts underneath the mats and moves the west bend.

| Seven routes, 25 decision squares | Length | Tile area | Centreline covered | Largest gap along a rib axis |
| --- | ---: | ---: | ---: | ---: |
| Square ends | 61.086 m | 18.787 m² | 98.26% | 121 mm |
| Mitred ends | 61.086 m | 19.213 m² | 99.68% | 8.4 mm |
| Fitted to the room | 58.717 m | 18.501 m² | 99.66% | 8.4 mm |

### Checking the sheen

At Helsinki's [Olympia](https://commons.wikimedia.org/wiki/File:11-07-31-helsinki-by-RalfR-014.jpg) and [Katajanokka](https://commons.wikimedia.org/wiki/File:Interior_of_Katajanokka_Terminal.jpg) terminals the brighter images of windows and columns stretch across the distant floor. Tile texture remains clear near the camera. In 250 px previews, the gap between the 10th and 90th percentiles of luma in the distant patches was 58 and 38 levels. In the near patches it was 24 and 16. These are daylight references with different exposures. They informed the change in contrast with distance.

For repeat measurements, take rectangles from the top left, with the far edges excluded. The two Olympia samples use (86,101) to (139,118) and (86,138) to (139,155). Katajanokka uses (177,116) to (229,133) and (177,164) to (229,181). Weight the encoded red, green and blue channels by 0.2126, 0.7152 and 0.0722.

The [terrazzo shader](../../src/world/maps/TidewayFinish.js) varies dry polish with foot traffic, heel scuffs, the polish left at the joints and viewing angle. Shoe prints and the scrubber trail bring back sharper reflections. At the `hall` pose a separate raster of the shader inputs gave 79% of the earlier screen reflection weight on clean dry stone at a grazing angle, 65% in the worn strip and 47% in the busiest near area. The fresh wet trail and wettest door samples retained essentially their previous weights. These figures describe the reflection term before lighting, occlusion, probes and camera exposure combine.

- [x] Run `node --test tools/qa/tideway_station.test.mjs` to check the assembled fittings, walking clearance and tile joints. The test samples the strips every 5 mm and checks clearance every tenth sample.
- [ ] Review `ticketoffice` and `hall` at walking height. Look along the sales hangers and inspect the wall timetable from the side. Walk toward the arrivals board, follow the square into the turn, then compare the dry strip to the east lobby floor by the parked scrubber.

## Buying a paper or leaving a bag

In the [Dickson newsagency photograph](https://commons.wikimedia.org/wiki/File:Interior_of_Dickson_Newsagency_January_2025.jpg) a cover ends at the edge of a copy and catches a different reflection from its neighbour. The [airport shop](https://commons.wikimedia.org/wiki/File:WHSmith_store_at_Ninoy_Aquino_International_Airport.jpg) has bright ceilings and darker shelving. [Refrigerated drinks](https://commons.wikimedia.org/wiki/File:Energy_drinks_in_Thailand.jpg) have shelves at package height and greater density at the front. The [Helsinki kiosk at dusk](https://commons.wikimedia.org/wiki/File:R-kioski_by_Vaasankatu_in_Harju,_Helsinki,_Finland,_2021.jpg) shows how the clear part of a glazed door reveals the shop's depth. The reference shop is open. The Tideway branch closes before this departure, so the register display sleeps, one door secures the triangle and the refrigerated stock stays lit.

At the earlier register view, full-width print repeated continuously behind the upright posts. A strip glowed under every shelf, including the plinth. Each of the new 72 magazine faces fits between the posts. Editions share artwork with the station's [licensed coastal photographs](../ASSET_SOURCES.md#10-tideway-advert-photographs-shipped-2026-12). Publications lean 11° against a backstop, with a retaining lip below. The first shelf is 140 mm above the slab. Books at the top can be withdrawn by the spine. The shorter return has two rows of travel accessories on hooks. The confectionery trays lie below the reader and at the left end of the worktop, clear of the clerk's hand. Keep the two ceiling strips, a recessed light under each head rail and a pair of vertical lamps inside the chilled cabinet. Bottles and cans reflect the light. A few empty facings expose the next bottle in line. Existing texture dimensions and material batches stay the same.

The [keyless locker](https://commons.wikimedia.org/wiki/File:Keyless_locker_001.JPG) has a door identity that remains visible when a user stands close to the lock. The previous screen and bank used independent counts. The payment screen now reads 51 of 83 free. A single plan sets this number, the 83 distinct size and number combinations and all door indicators. Read them from the top down and left to right.

## Review log

The standard 30-eye overlap check was clean. Moving up to the desks and lowering the viewpoint exposed 38 coplanar pairs from 153 eyes. The overlaps came from the top and bottom of the island cladding, tram post guards, leaflet holders, desk panels, ticket-screen bezel and pier luminaire caps. Provision for the shadow joints, thickness of the backing and separate end caps removes those conflicts. A second check from the 51 work positions at standing, crouched, prone and 1.18 m seated heights found zero pairs.

At 60° the near lip of the counter broke into a dashed dark line. The original 4 mm raised trim projected to less than a pixel in the direction of foreshortening. The oak now has a half-round section tangent to the top and underside and a 12 mm flat inlay behind it. Compare the same edge at the end of the west counter.

Follow [the street and platform](TIDEWAY_STREET_FIELD.md) to [the harbour, tram and transfer](TIDEWAY_HARBOUR_FIELD.md). The boarding trace starts at (−7.30, 0.27, 18.35), reaches the floor at 0.32 m and proceeds down the car at 2.3 m/s. It finishes back on the pavement at (−18.07, 0.27, 24.05) after 230 simulation frames. The 820 mm rail at the west screen stays below the notices. The support cleats meet the cabinet sides. The old rail ran across the first fare and first departure, and the supports covered stop names. At the kerb, a valve cover drawn in the roadway shader now stands in its reinstated trench, clear of the modeled gully.

- [x] Review normal and narrow views of the ticket hall, west counter, gate, café and end walls. Check the staff route against the blocked footprint.
- [x] Check the widths of the ticket desks, equipment, stools and doors. Exercise the clock hands across an hour, departure rows, routes, posted fares, café hours and window damage.
- [ ] Recheck the revised center tray, café side panel, service glass and assistance desk at 60° and from the queue.
- [ ] Follow the tram interchange, west transfer, gate and dock in the playable build after the visibility and lighting refresh.
- [ ] Verify the final overlap scan, all playable starts and map data checks.

With the [QA runner](../../tools/qa/runner.mjs) running, review both the images and their recorded eye positions.

```sh
node --test tools/qa/tideway_service.test.mjs tools/qa/tideway_news.test.mjs
node tools/qa/workplaces.mjs tideway --overlap
node tools/qa/workplaces.mjs tideway newsDoor newsRegister newsRack newsTurn newsFront titles chiller chargers --zoom
node tools/qa/workplaces.mjs tideway luggage lockerPay lockerTurn grillGlass --zoom
node tools/qa/workplaces.mjs tideway arrival arrivalTurn sales changes counterEnd staffTurn
node tools/qa/workplaces.mjs tideway ticketWindow espresso lowBay assistance duty agent --zoom
node tools/qa/workplaces.mjs tideway transfer departures machines
node tools/qa/workplaces.mjs tideway case caseLow caseFace trench --rain
node tools/qa/workplaces.mjs tideway gully --rain --zoom
node tools/qa/traverse.mjs ticket --stride=10
node tools/qa/traverse.mjs tram --weather=rain --stride=15
```

## Pier approach and ticket payment

A passenger walking in from the quay needs a destination, a way to pay and somewhere to pick up the ticket. The machine at [Jordanhill](https://commons.wikimedia.org/wiki/File:Jordanhill_station_ticket_machine.jpg) and the [Engadine top-up machine](https://commons.wikimedia.org/wiki/File:Opal_card_Top_up_machine_at_Engadine_train_station.jpg) show how much of a cabinet is simply metal. The heading and instruction text fit the parts they identify. Nine photographs informed the comparison. The dimensions below describe the game models.

- [x] Remove the five large chevrons on the operating panel. Use a single 44 px title on its 384 px sheet. Keep card and coin labels at their slots. Payment and collection use separate parts of the 510 × 850 mm operating face.
- [x] Fit 12 keys at 23 mm pitch with 19 × 18 mm caps and a 122 × 154 mm plate. Check both aisles, the face and all four upper and lower corners of the source key area. Each glyph sits 0.3 mm out from its key. The service slip covers the failed display.
- [x] Restrict self-illumination on the shared sheet to the ticket LCD and the wet glass effect. Paper faces, drain covers, spills, keycaps and painted panels receive the room lighting. The independent status lights stay off at the failed machine.
- [x] Trace both ends of the brake cables on the commuter. One housing curves ahead of the fork, the other follows the two guides under the top tube. Measure the exposed cable, bolt and brake shoe against the rim centre line. Each 8 mm pad sits 1 mm off the track.
- [x] Fit a 265 × 143 mm cover over a pair of 7 mm rails. The width varies through 13 sections. The rider sits on the broad rear portion. The stand supports the frame and the U lock hangs over the two tubes. Check the cover winding, both tire contacts, all 64 spokes and the lock's contact with the tube.
- [ ] Revisit the new raised keys at night, then look along the bike from both ends. Check the exposed rim track, pedal openings and cable guides. Check the throw ring's taped bands and the rope path at a step away.

Photo details included [saddle sections](https://commons.wikimedia.org/wiki/File:001-fahrradsattel-by-RalfR.jpg), a [relief channel](https://commons.wikimedia.org/wiki/File:Sport_bicycle_saddle_with_central_relief_channel_-_top_view.jpg), [rim brakes](https://commons.wikimedia.org/wiki/File:Pinarello_F12_Dura_Ace_Rim_Brake_Build_-_11.jpg) and [open pedals](https://commons.wikimedia.org/wiki/File:Well-Go_Platform_bicycle_pedal.jpg). No pixels from those photographs ship in the map.

A 268-eye workplace sweep and 24 harbour samples returned zero visible coplanar pairs. The harbour fixture checks 21 positions and 66 walks. All 11 route tests passed, including travel in both directions through 12 doorways.

```sh
node --test tools/qa/tideway_fittings.test.mjs
node tools/qa/workplaces.mjs tideway --overlap
node tools/qa/tideway_harbour.mjs --overlap
node tools/qa/workplaces.mjs tideway fare serviceSlip rackLock rackChain rackRight rackSaddle rackBrake --camera=mirrorless
```

## Throw rings and line

Two exposed rings remain, one at each end of the seaward walk. In the [mounted example](https://commons.wikimedia.org/wiki/File:Ring_buoy_with_light.jpg) the line lies against the moulding or drops in front. The original upper arc rose into empty air and a mismatched curve made the lower white band disappear. The orange and white sections now meet at identical points with a 51 mm strip measured along the centreline. A 4 mm shelf meets the 486 mm opening at y = 1.513 m. The front return has enough clearance to lift the ring.

[IMO resolution MSC.48(66), section 2.1.1](https://wwwcdn.imo.org/localresources/en/KnowledgeCentre/IndexofIMOResolutions/MSCResolutions/MSC.48%2866%29.pdf) gives outside, inside and line dimensions. [46 CFR 160.050-3](https://www.law.cornell.edu/cfr/text/46/160.050-3) describes the webbing. The model uses 738 mm outside, 486 mm inside, 10 mm line and four arcs between 766.9 and 767.1 mm. The line clears the outside of the shell and passes through four open keepers. These are dimensional references for the scene. The line is static.

The first 4K retake showed a smooth tube entering the side of a solid block. The new bights enter and leave almost tangent to the rim, passing through a 20 mm wide return with a 6.4 mm inside radius and a 1.5 mm wall. Every end now has a clear ray in both directions. Check the inner and outer faces of the crown with radial rays. A three-strand twist, with a groove every 27.5 mm, comes from the same normal and color treatment as the harbour ropes. The 0.32 mm parting line on the shell and the 0.36 mm raised tape edge use narrow rows on one skin, with no overlapping sheets. The weld, tape and fold thicknesses are modelling estimates.

Across both rings these changes added 22,832 triangles to the contact solver's 1.56 million. The two finishes already exist. Rebuilt the contacts, checked all 2,883 visibility cells and walked all 48 start-to-area routes and 12 doorways in both directions.

### Bending under the weight of the rope

Photos on [the ship’s deck](https://commons.wikimedia.org/wiki/File:MS_Oosterdam,_Princes_Wharf,_2013_(03).jpg) and [at Rivedoux](https://commons.wikimedia.org/wiki/File:Port_buoy_Rivedoux,_R%C3%A9_island,_Charente-Maritime,_France.jpg) show the useful distinction between a line hanging clear and one supported by the shell. The earlier lower loop had a flattened bottom. Its side loops curved up in little hooks. A free centre should hang below the supported edges. A top bight has to bend over the front of the moulding first.

For each 767 mm span solve a static chain of 72 equal links under gravity, constraining both end links tangent to the rim. Use the bending term from [Bergou et al., Discrete Elastic Rods, §4.2.1](https://www.cs.columbia.edu/cg/pdfs/143-rods.pdf). With heights measured in links of length h, minimise the sum of node heights plus ½(L/h)³ times the sum of squared 2 tan(θ/2) over successive turns. Constrain the free nodes outside an elliptical shell swept at radius 306 mm with half axes 69.6 and 62.3 mm, allowing for the rope and a small contact margin. Limit travel behind the ring plane to 0.12 mm. Trial bending lengths were 27, 48, 56, 62, 69, 79 and 116 mm. The selected 62 mm approximates the photographed fall. It is an artistic estimate of stiffness.

Keep a sparse curve from the solution with extra control at the folds. Correct the length and centre the ends within the keepers. Relative to the old line the upper midpoint drops 27 mm and the lower midpoint drops 25 mm. The radial grooves are 0.57 mm deep, with the slope along and across each strand used for lighting. The 10 mm outside diameter stays fixed. The denser lines cost another 15,360 static triangles across both rings and use the existing finish. They need no simulation during play. The test measures groove depth and diameter directly, limits abrupt turns and checks the clearance of the complete swept surface.

A camera at (10.59, −21.68) had standing room but zero clear rays to the rim. The initial reverse pose hit a collider. The replacement front and bracket eyes each have twelve clear approaches to the rim. The updated workplace sweep covers 280 eye positions with zero visible coplanar pairs. The circular sections share the existing satin batch. Check the profile when viewed along the pier as well as straight on.

```sh
node --test tools/qa/tideway_fittings.test.mjs
node tools/qa/workplaces.mjs tideway --overlap
node tools/qa/workplaces.mjs tideway ringFront lifeRing ringBracket --native=1080 --camera=mirrorless
```

## Walking to a gate, a locker or the photo booth

The Plymouth and Lysekil photographs above separate the name visible on arrival from instructions read at the machine. Test each face from where a customer would stand. A label visible in a drawing of the building may face a wall or repeat a message already in view.

- [x] Walk the line of sight through the six hall exits and four lobby exits. Six 420 × 158 mm signs pointed sideways above clear openings. All ten now show the same 370 × 159 mm straight-through escape pictogram. The arrow applies to the doorway under it. The three overhead service plates for lifts, stairs and toilets measure 720 × 180, 600 × 150 and 840 × 140 mm. The second WC plate and the yellow underline are gone. The stair notice has readable instructions.
- [x] Check both ends of the luggage bank. A customer saw the same service identified at four heights or positions, all facing the same way. Keep the upper fascia, 83 numbered doors and 460 × 345 mm screen. Put card and phone payment information beside the prices and free count. Two 1660 × 320 mm signs and one 740 × 143 mm sign contributed 1.168 m² of redundant lit area. At the help desk a plain 45 mm line sets the queue back. The small display states which sailing has closed check-in.
- [x] Look along both normals of the two former 1420 × 220 mm photo signs. From 2.2 m out the east approach met a solid obstruction after 1.064 m. Only the concourse side carries a printed sign. At 504 × 184 mm it gives the 126 × 46 texel crop equal scale in both directions. The previous letters stretched to 2.36 times their intended width.
- [x] Inspect the quay window from outside. The first and last rails ran 35 mm into each 60 mm jamb. The coincident faces showed up near (−5.22, 3.57, −10.19). Both rails and their seals now terminate at the inside edges of the jambs. Sixteen short rays, 3 mm either side of the four joints at the two section heights, each hit one front face.
- [x] Fire through the glazed bay from the quay. The previous six break regions spanned metal posts. Its centre opening offered a vault from inside a chair and breaking it could cut the back of the seat. Each of the four lights now has three separate 12 mm panes. The 420 mm upstand, 24 mm sill cap, jambs, mullions and transoms keep their collisions. The five-seat row moved 130 mm into the lounge, leaving 515 mm between back and glass.
- [x] Approach the broken lower lights from both sides. The west one faces the Pier 06 partition. The two middle ones have seats behind them. A player can get out over the seat with a jump and crouch. The eastern light takes a walk or vault in either direction over the 444 mm sill. In a local run with live physics at 30, 60 and 120 Hz, no approach crossed the intact panes. All 72 east-bay approaches crossed after breaking that pane alone or breaking all twelve. The [station test](../../tools/qa/tideway_station.test.mjs) checks independent breakage, the remaining metal, a two-way east vault and restoration. The [929-panel runner result](TIDEWAY_STREET_FIELD.md) predates the change.
- [x] Compare both lobbies at the entrance. A bright freestanding wet-floor sign occupied the same corner of every approach. Each centre stood roughly 530 mm beyond the edge of its 2300 × 3540 mm mat. Water on the ribs, the umbrella stand and the shoe marks already show where rain enters. All four stands and eight repeated notices at the far ends of the lobbies are gone. Each central portal retains a 150 × 200 mm no-smoking notice on one side and a 300 × 240 mm reminder about unattended luggage on the other.
- [x] Match street numbers above the glass to their thresholds. Doors 47, 45, 43 and 37 had floor mosaics reading 45, 45, 43 and 45. The 1040 × 750 mm mosaics now have plain tiled borders with each address given once in 89 mm numerals higher up. The same [street builder](../../src/world/maps/TidewayStreet.js) sampled a common background for 9 hall windows. The fictitious ticket centre, direction arrow and departure board repeated in those crops. The background now contains the wall finishes. The timetable and ticket information remain at the working counters and platform cases.

[Station checks](../../tools/qa/tideway_station.test.mjs) use the assembled sign meshes and independent door centres. From a 1.67 m eye, 1.75 m inside, verify three clear paths per doorway, a clear sightline to the sign, its front normal and three UV samples across the pictogram. The station test also checks the four portal notices, entrance walls and shared artwork. The service test checks the locker tally and that the correct notices leave with a broken ticket pane. These are checks on a fictional terminal. The dimensions describe the model.

- [ ] Compare the changed areas on an ordinary walk and against the payment close-up after rebuilding lighting. Look back across the queue from the transfer and out through the repaired window.

```sh
node --test --test-concurrency=1 tools/qa/tideway_station.test.mjs tools/qa/tideway_service.test.mjs
node tools/qa/workplaces.mjs tideway luggage lockerPay lockerTurn assistQueue --native=1080 --camera=mirrorless
node tools/qa/workplaces.mjs tideway frontages lobbyTicket --native=1080 --camera=mirrorless
node tools/qa/map_photo.mjs tideway westSpawn eastSpawn --native=1080 --camera=mirrorless
node tools/qa/map_photo.mjs tideway ticketexit uppertransfer --study --native=1080 --camera=mirrorless
```
