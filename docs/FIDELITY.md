# Realism review and capture checklist

A path should make sense to a person working here. Walk the public approach, stand where the work happens, then look back towards the way out. Check the other side of the wall before adding a door. Follow a window to a real room, a sign to the place it names, a vent to the enclosure it serves and a lamp to a task, hazard or change of level. Use dimensions in metres and siting relative to the player's eye. Check that the light and wear agree with the geometry.

## Scope and progress

- [x] Inventory 122 owned repository entries and 477 starred entries, 596 distinct projects. Screen the available descriptions and READMEs and select relevant source for deeper inspection. Keep the full account inventory outside the public repository.
- [x] Inspect the six plans, the previous art and surface reviews, the existing Depot and Range gameplay films, four study poses per map and eight additional approaches per map.
- [x] Study real locations, reproject architectural photography to comparable fields of view, measure luminance structure, and distinguish photographs from the generated studies in the previous gallery.
- [x] Implement and test world-space daylight, local lamp occlusion, surface contacts and directional shadow filtering. Verify the input fingerprints, map geometry and shader loading on a first round of maps.
- [x] Capture first-person input sequences including a trip up the office stairs, a crossing to check-in and aiming, scoring hits, reloading, changing weapons and resetting the range.
- [x] Complete a second source review across the collection and independent public work. See [room layout and daylight](GRAPHICS_COLLECTION.md) and [lighting, weather, materials and source credits](REALTIME_REFERENCES.md).
- [x] Measure still-frame texture contrast, check the foreground and world share a sky, and verify the daylight, mist, rain and sunset transitions at three locations.
- [ ] Retest fine edges in motion, the view from a dark room towards daylight and the revised rain shadows.
- [x] Review the first 160-frame range run and compare the decoded film with every original frame. Revisit the target stands, backstop, title and HUD.
- [x] Check each range lane from both spawns. Inspect a second run with two bullseyes, a reload, a switch to the sidearm and a reset. Move the score above the moving targets.
- [ ] Check the new sight picture on tall and short displays and record the range again.
- [x] Measure repeating surface patterns, test the actual pixels that light the station and place a light sample between the posed hands. See [surface and lighting measurements](SURFACES_AND_LIGHT.md).
- [ ] Compare the current camera response with real linear and processed photos, AgX and PBR Neutral. Test neutral grays, saturated paint, whites, dark metal, skin of fruit, snow and colored lamps. Check held-out native and upscaled views.
- [ ] Inspect authored weapon texture values, turn the models through daylight and shade, and check wear and reflections on wood, polymer and metal.
- [ ] Test the weapon crossing a jamb, aim, reload, melee, passage through a breakable pane and a live encounter. Review the shadow and the reaction at the point of contact.
- [ ] Review native antialiasing and scaled rendering at a common output resolution. Include distant edges and close lettering.
- [ ] Finish all six site reviews below and recapture the results at walking distance, close up and facing back.
- [ ] Record and inspect full motion footage of gameplay, including the weapon in the foreground and changing lighting at thresholds.
- [x] First release through `1f174f6`. The archived game tree passed all 858 tests and the production build. Confirmed the GitHub main branch after push.
- [ ] Refresh changed offline data for the revised maps, verify routes and spawn clearance, run the complete suite and production build again, and check the final branch.

### Site checks

| Map | Follow through the location | Verify at arm's length |
| --- | --- | --- |
| Depot | Arrival from the yard to driver check-in, staff stair, records, shipping and parcel shed. Both receiving exits must stay usable. | Match job, equipment, seat, drawer clearance and cable paths. Follow one held consignment and one outgoing lot through all displays, paperwork and labels. |
| Tideway | Ticket counter from both sides, day-to-day staff access, gate and arrivals, tram interchange and upper transfer. | Read clock faces, status, destinations, pier numbers and closure notices. Check sightlines and supports for illuminated displays. |
| Orchard | Press court to cellar, working access to the barrels and return through the vine walks. | Press construction, barrel supports, changing light under cover, scale and placement of signs and lanterns. |
| Saffron | Stall fronts and operator side, tower court, arcade and both approaches. | Produce and crates, mounting points, visible prices, shade and shutter access. |
| Keel | Climb to the deck, turn past refrigerated cargo and check the shore-facing service routes. | Accumulation, shelter, deck wear, equipment, vents, guidance and hazards. |
| Caldera | From the intake through the decision point towards transfer, turbines and the boiler return. | Distinguish working panels, pipe routes, light sources and drainage. Check access and signs from both directions. |

### Review procedure

For each point of interest, use the plan to identify the people who need it. Check their approach, which way they face, their sightline, reach, standing or seated clearance, storage, equipment connections and route back out. Inspect the opposite wall, the next floor and the roofline. Transfer points need consistent times, destinations and instructions. A sealed door or a blind alley should have a clear function such as store access or a loading stop. Omit an object if only its silhouette justifies the placement.

Review a normal walk, a narrower field of view and the native pixels. The first range film had 160 distinct frames at 960 × 540 and a mean absolute per-channel encoding change of about 2.5 on an eight-bit scale. Check fine lettering, sharpening and surface noise in the original frames. Use playback to check continuity, occlusion, timing and distractions at the edge of the image.

## Initial observations

The five daytime scenes shared a problem at openings. A wall could hide the sky and still receive broad, nearly outdoor fill. Contact at the base of a crate could change with the edge of the screen. Dappled shadows could turn into high contrast specks when the camera moved. Inside Depot, a lit patch at the base of a wall persisted until the sun caster pass included the back of the thin shell.

The first comparison uses the four 832 × 468 study captures per map on `21eb769` and three different photographs per site. The photographs are rectilinear views from Poly Haven panoramas. The numbers below are the mean of each image's median absolute deviation from a Gaussian blur with σ 1.1 px. Luma is display-referred, on a 0–255 scale. Different motifs, exposure and compression affect these numbers. Use them to choose where to zoom in.

| Map | Early frames | Photographs | Photograph identifiers |
| --- | ---: | ---: | --- |
| Orchard | 4.4 | 2.8 | pergola_walkway, stone_alley_03, quadrangle_sunny |
| Depot | 3.6 | 2.1 | empty_warehouse_01, old_bus_depot, overcast_industrial_courtyard |
| Saffron | 3.8 | 2.6 | palermo_sidewalk, stone_alley, courtyard |
| Keel | 2.9 | 1.8 | passendorf_snow, winter_river, docklands_01 |
| Caldera | 3.7 | 2.1 | peppermint_powerplant, boiler_room, industrial_pipe_and_valve_01 |
| Tideway | 2.2 | 2.1 | dresden_station_night, metro_vijzelgracht, hamburg_hbf |

Each identifier opens at [Poly Haven](https://polyhaven.com/hdris) under `https://polyhaven.com/a/<identifier>`. Tideway's much stronger top tenth of detail (25.6 against 16.9) merits particular attention around backlit graphics and wet reflections. None of these measurements represents a multiplier for realism.

## First changes to inspect

The [lighting guide](../tools/lighting/README.md) describes generation, failure handling and cost. Day and night use the same contact charts. Tideway retains its own night lamp and reflection system.

At Depot, a clerk can read the check-in terminal while a driver can sign the waybill from the opposite side. Dispatch shows transfer 024 on hold for switch 203. Shipping shows six cartons of eight on lot 165 and the parcel shed directs the worker to room 04. File pedestals sit to the left of the operator. The main counter is 0.99 m high, desk tops 0.78 m and seated operators have a 0.45 m seat. The stair door is identified separately from the public entrance. The second door into Shipping is on the staff side.

An enemy bot path in the receiving aisle used to extend 0.90 m inside the protected east room. The shutter control housings were visible but missing from the navigation input. Including their 25 × 31 cm footprint breaks the long edge at the jamb, preserving the aisle. The two room tests now report 0.00 m. Check [the route diagram](depot-routes.svg) after moving any of these parts.

At Tideway, the large board and portrait displays now share [one bulletin](../src/world/maps/TidewayService.js). The clocks start at 20:12 and all hands advance. Static boards show the time of their last update. A late departure, the next arrival at that berth and the destination of a passenger needing help must agree across the concourse.

## Reproduce

Run the [shared QA runner](../tools/qa/runner.mjs) once. Each capture command prints a job ID. Inspect its images and `result.json` in `tools/qa/results/<id>/`. For reproducible comparisons keep the build, map, weather, resolution, camera, simulation clock and output route fixed. Check the job completed successfully before using its frames.

```sh
node tools/qa/map_photo.mjs orchard --study
node tools/qa/daylight.mjs orchard pressCourt entry cellar --width=832
node tools/qa/daylight.mjs depot eastBay warehouse officedesk --time=dusk --weather=rain
node tools/qa/workplaces.mjs depot checkin clerk shipping parcelBoard stairDoor --zoom
node tools/qa/workplaces.mjs tideway arrival departures machines eastClockOut --zoom
node tools/qa/traverse.mjs checkin --stride=12
node tools/qa/traverse.mjs range --width=960
node tools/qa/traverse.mjs breach --trace
node tools/qa/weapon_finish.mjs m4 ak p226
```

A stride greater than one samples the route for fast review. For a movie, retain every frame and encode at 24 fps. The runner uses a fixed simulation step, so the resulting playback rate says nothing about rendered frames per second on a player's GPU.
