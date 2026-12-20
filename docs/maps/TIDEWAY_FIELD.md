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

## Review log

At 60° the near lip of the counter broke into a dashed dark line. The original 4 mm raised trim projected to less than a pixel in the direction of foreshortening. The oak now has a half-round section tangent to the top and underside and a 12 mm flat inlay behind it. Compare the same edge at the end of the west counter.

Follow [the street and platform](TIDEWAY_STREET_FIELD.md) to [the harbour, tram and transfer](TIDEWAY_HARBOUR_FIELD.md). The boarding trace starts at (−7.30, 0.27, 18.35), reaches the floor at 0.32 m and proceeds down the car at 2.3 m/s. It finishes back on the pavement at (−18.07, 0.27, 24.05) after 230 simulation frames. The 820 mm rail at the west screen stays below the notices. The support cleats meet the cabinet sides. The old rail ran across the first fare and first departure, and the supports covered stop names. At the kerb, a valve cover drawn in the roadway shader now stands in its reinstated trench, clear of the modeled gully.

- [x] Review normal and narrow views of the ticket hall, west counter, gate, café and end walls. Check the staff route against the blocked footprint.
- [x] Check the widths of the ticket desks, equipment, stools and doors. Exercise the clock hands across an hour, departure rows, routes, posted fares, café hours and window damage.
- [ ] Recheck the revised center tray, café side panel, service glass and assistance desk at 60° and from the queue.
- [ ] Follow the tram interchange, west transfer, gate and dock in the playable build after the visibility and lighting refresh.
- [ ] Verify the final overlap scan, all playable starts and map data checks.

With the [QA runner](../../tools/qa/runner.mjs) running, review both the images and their recorded eye positions.

```sh
node --test tools/qa/tideway_service.test.mjs
node tools/qa/workplaces.mjs tideway arrival arrivalTurn sales changes counterEnd staffTurn
node tools/qa/workplaces.mjs tideway ticketWindow espresso lowBay assistance duty agent --zoom
node tools/qa/workplaces.mjs tideway transfer departures machines
node tools/qa/workplaces.mjs tideway case caseLow caseFace trench --rain
node tools/qa/workplaces.mjs tideway gully --rain --zoom
node tools/qa/traverse.mjs ticket --stride=10
node tools/qa/traverse.mjs tram --weather=rain --stride=15
```
