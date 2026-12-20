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
- [x] Compare the sight picture at 960 × 320 and 832 × 780. Found the moving targets under the short layout.
- [x] Record the range again at 1280 × 720. Check the revised compact scoreboard, reset, sliding targets, plate edges and handling in the foreground.
- [x] Measure repeating surface patterns, test the actual pixels that light the station and place a light sample between the posed hands. See [surface and lighting measurements](SURFACES_AND_LIGHT.md).
- [x] Compare camera responses on six registered RAW/JPEG pairs, four further pairs after choosing the curve, and twelve HDR locations. Include AgX, PBR Neutral, neutral grays, saturated paint, snow, daylight and mixed street lighting.
- [x] Compare the original, provisional and final camera in 42 fixed HDR views. Check S4 against the Tideway output in eight native and upscaled frames. Review the 58-pair visual comparison and the signed differences in the [device study](CAMERA_STUDY.md).
- [ ] Validate the camera on held-out native and upscaled views. Inspect dark metal, fruit, snow, shadow, colored lamps, signs and injury desaturation after postprocessing.
- [ ] Inspect authored weapon texture values, turn the models through daylight and shade, and check wear and reflections on wood, polymer and metal.
- [x] Break a window with a burst. Track daylight at the hands through a doorway while aiming and reloading. Verify vault timing on the low wall. Walk the tram aisle and exit on the far side.
- [ ] Check the shadow under direct sunlight, the breakable ticket assembly in play, the melee impact, weapon inspection, smoke and a live encounter.
- [ ] Review native antialiasing and scaled rendering at a common output resolution. Include distant edges and close lettering.
- [ ] Finish all six site reviews below and recapture the results at walking distance, close up and facing back.
- [ ] Record and inspect full motion footage of gameplay, including the weapon in the foreground and changing lighting at thresholds.
- [x] First release through `1f174f6`. The archived game tree passed all 858 tests and the production build. Confirmed the GitHub main branch after push.
- [x] Second release through `05d646d`. The 24 focused checks and build passed. The full pass found 27 scope tests using an incomplete lighting fixture. Corrected it in `1236099`.
- [x] Third release through `1ff07d2`. Integrated the new FastRender default. The clean archive passed 895 tests and the production build. Verified GitHub main.
- [x] Fourth release through `f3c228d`. The archived office, vineyard, station, market, shipyard and plant changes passed 938 tests and a production build. Verified GitHub main.
- [x] Fifth release through `8631fe4`. All 953 checks passed in the archive, followed by the production build. Verified GitHub main.
- [x] Sixth release through `9a32eab`. All 964 archive tests passed. Built the production bundle and verified GitHub main.
- [x] Seventh release through `c633796`. All 998 tests passed alongside the route artifact and production build. Verified GitHub main. This contains the first S4 response, before selectable profiles.
- [x] Eighth release through `ce79a12`. Verified 1,026 tests, the production build, camera, finish and foreground mesh. Confirmed GitHub main.
- [x] Ninth release through `8b7c1ca`. Verified 1,037 tests, production build, lighting checks, camera, finish and foreground mesh. Confirmed GitHub main.
- [x] Tenth release through `40f8508`. The archive passed 1,056 tests and the production build. Verified eleven illumination files, camera, lamp, finish, rig and first-person mesh. Confirmed GitHub main.
- [x] Study [photographic differences](PHOTOGRAPHIC_REALISM.md), including the developer reports, 77 location photos, 14 selected Bodycam press images, camera trajectories and the first inspection of surface scale.
- [x] Measure the revised response on 36 matched device pairs and 42 game views. Review black loss at the tram and compare the high-key snow.
- [x] Rebuild Depot's four dispatch applications. Verify the common shipment, switch and carton records. Measure shelf and unit loads using the scanned model bounds.
- [x] Strip route boards in the plant, orchard, shipyard and market. Retain room numbers, operations and safety markings at their physical point of use.
- [x] Remove the poster towers and 7 oversized street and pier cases, their glass and floor reflections, spill lights and colliders. Check facade continuity and navigation independently.
- [x] Remove the practice lane arrows. Fit the distance tabs and construct the back faces, feet, plate rims and sliding target hangers. Run the two-sided scoring, sliding and reset tests, including a 10,000-step hit placement check.
- [x] Walk the three-pallet EPAL stacks at 432 mm. Reproduce the doorway reversal when a player stands beside the new load. Recheck the bot's choice of side at different frame rates with the player still there.
- [x] Fit the Orchard barrel bands to the swelling of the staves and compare stock and shelving. Measure the support and tilt of the Keel dial and locate the power lamp on the face of the switch.
- [x] Check the solid Depot container wall at 4K. Use oblique rays to detect holes between ribs and rails. Check the apertures in the corner fittings against the actual rendered mesh.
- [ ] Compare the updated steel at 4K, check the door side and inside, and look for gaps in the other three orientations.
- [ ] Inspect bike, shutter, ticket slot, downlight, payment pad and rack detail at metre and sub-metre distance. Include a reverse view to distinguish overlap in the picture from contact in the world.
- [ ] Check the reflection silhouette in motion across thin beams at Keel and the new stair lighting at Caldera.
- [ ] Check the remaining hall, pier and lobby plates, the ticket terminals and reachable stair returns. Verify lighting after the cases were removed.
- [x] Remove the six arrows, split lane markings and flashing studs in the covered quay. Remove the second bank of lights at ankle level, their reflected images and the extra wall washes. Keep tread edges and a narrow recessed strip over the 42 mm handrail.
- [x] Use one model for lobby and concourse ticket controls. Test the full height of each touch target, the physical return pocket, 16 PIN keys, the service notice and the four outside machines. Check all 64 spokes against the two tyre profiles and the frame. Scan 256 passenger and service viewpoints and 90 street and harbour eyes for overlapping faces.
- [x] Compare the Keel vents against a rain louver detail, measure the old 860 mm scan repeat and run the revised steel at the same texture scale. Verify all 14 pairs at the sloped face.
- [x] Follow the Caldera intake route for 279 controller steps. In both directions compare the nearest surface and the cell visibility set at all 279 eyes. Include masked surfaces and glass.
- [x] Check the first daylight display retake, measure its brightness alongside photographed information displays and compare a keyboard at 1080p with the source dimensions. Verify all four workstations.
- [ ] Repeat the 4K key inspection on the finer moulds and 1 m wood scan. Check the oblique view through the office, the top of the casework, the mouse wheel and the seat facing the monitor.
- [ ] Compare the Orchard bunches in front and back light and the fruit on the dish. Compare jar headspace, glaze, soil lines and the shadows between leaves in Saffron.
- [x] Audit joins at triangle level in Depot. Classify intentionally offset paint separately. Repeat after wiring the workshop controls and attaching the notices.
- [ ] Check brackets, cooling units, the radio mast, glazing and warehouse lighting from a playable height.
- [ ] Start each site with bare walls. Justify every remaining sign with a specific action and viewer, remove navigational graphics, then measure its attachment and sightlines.
- [ ] Verify physical wire, handle, pipe, rail, button, label and shutter dimensions at arm's reach. Check the freight geometry against real loaded and open containers.
- [x] Capture a first set of native 1920 × 1080 views on all six maps. Check actual internal and output resolution in the camera reads.
- [ ] Inspect 3840 × 2160 detail on every map. Compare the actual pixels with the low-resolution sweeps and the retakes after the repairs.
- [ ] Test how local exposure and shutter response behave across abrupt changes in brightness and direction. Verify performance and controls at each setting.
- [x] Check the revised newsstand stock at shelf height, reconcile the status of 83 lockers with their payment station and find the seven construction details responsible for 38 coplanar overlaps near service counters. Recheck the revised hall at 204 eye positions.
- [x] Compare the closed tram doors in the shop reflection, the new book covers and physical drinks cabinet with their earlier frames. Verify the reader and knee clearances and the route back to the platform.
- [ ] Refresh changed offline data for the revised maps, verify routes and spawn clearance, run the complete suite and production build again, and check the final branch.

### Second measurements at player height

- [x] Inspect the stacked Depot socket at native 4K. Visually confirm closure of the gap above the top rail and the new recesses. The matching rust on separate rails still needs work.
- [x] Inspect all five active workshop views at 1080p. The gauge showed the office displays and forms. Check all 26 texture coordinates and the printed scale's radius.
- [ ] Confirm the corrected dial and new mouse housing from the same cameras. Compare the wear masks after varying the paint on separate freight boxes.
- [x] Check the rotation of the press handle, bearing and catch. Sample the pail's full lifting arc and test the curved paper against the preserve glass.
- [x] Remove the ferry sign stand-offs and bare silver strip. Open the wall unit shroud, fix both brackets, test its 49 guard wires and look at the fan from both platforms.
- [ ] Check the retake of the chiller, serving wells, upper wall and lettering at the ferry. Check the snow lip against Keel's wet platform.
- [x] Sweep contrast and color on 42 frozen camera inputs. Recheck native and upscaled output with real shader draws, motion, light and abrupt resets. Confirm settings persist.
- [ ] Compare the three camera responses during a real run. Estimate edge spread from matched photographs and look for banding in low light. Test reduced motion, scope and HUD stability.
- [ ] Separate the visual response of blued steel, grips, black polymer and wood in first-person materials. Look for discontinuities across animation, field of view and reload.
- [ ] Inspect breakable glass before and after impact from both sides. Review complete recorded passages and contact sheets for each map and repeat the release checks.

### From measured size to perceived size

- [x] Inspect the keyboard, desk, mouse and cables at 3840 × 2160. The bevels and wheel survive, but the desk shadow reached only one sample per two keys. Trace cables and feet into the supplied geometry.
- [x] Budget finer samples where fittings lie just above a small plane. Compare the cable, mat and key layout in the raw atlas, test duplicate geometry and empty plates and check local shadow changes around eight valve nuts. Measure the [six map costs](../tools/lighting/README.md#how-it-works).
- [ ] Recheck the desk in the final 4K frame and inspect the boundary of the mat and each cable. Check the underside of the handwheel and the raised floor in shaded areas.
- [x] Confirm the corrected 63 mm gauge. It again reads in bar, but the flat face still looks wrong at this distance. Measure what stands proud of a real regulator body.
- [x] Inspect the rebuilt air treatment unit, including the pipe from the wall, the brackets and the coiled return. All five poses cleared. The needle reads 6.29–6.30 bar in three views. Refine the nearly black knob and check the rim at the closest zoom.
- [x] Separate smooth paint from the scan of folded steel. Measure normal strength, tone, roughness and the width of the flat parts of the scan. Preserve direction and independent axes when applying normal scales.
- [ ] Compare the full steel retake and the inner lining with the real containers. Check rust at the fork openings and at both posts of a painted end panel.
- [x] Follow the Tideway fan connections, wire guard and brackets in rain. Check the thin return angles. At 1088 × 612 the mesh still shows diagonal dots.
- [x] Fit the two seaward rings against maritime dimensions and a mounted sample. Test the four independent lengths of line, bearing shelf and every band joint. Move two blocked cameras. Repeat all 276 pier and workplace eye samples.
- [x] Review the unobstructed front at 4K, the bracket at 1080p and the first 4K exposure in the underpass. The line reads as unlaid tubing and the old suspension clips end in space.
- [ ] Recheck the line, shell, cable supports and all bracket attachments after revision. Compare the contrast at the seams as distance changes.
- [x] Review the first paired jar and root checks in Saffron. Inspect the valve gauge and hose in Keel. Match the pump panel slots, gallery wear rows and upper pipe seats in Caldera to their references. See the field reports below.
- [x] Recheck the controller artwork and step pattern at 4K. The measured edge spread at the controller fell from 3.68 to 1.96 pixels. See [Caldera](maps/CALDERA_FIELD.md) for the measurement and limits.
- [x] Check point-source clipping at the grove and icy work light. The icy lens retains four pixels above 235 in the measured band. The centre of the grove fixture lost 3,060 clipped whites in the 4K retake. A small reflected highlight remains on its cap.
- [ ] Inspect the falloff in the station hall. Retake the Keel diffuser after changing the normal map on the surrounding steel.
- [x] Test standing clearance and fall distance at every close inspection position with the player controller. Reposition the two blocked office approaches and repeat all 42 tests.
- [x] Reproduce the blown-out pistol and striped rifle material with the actual compressed assets. Check the controlled retake under the same light. See [gun surfaces](GUN_SURFACES.md).
- [ ] Investigate the dark discontinuity cutting through the curved intake pipe. Test a continuous transition with the live shader, measure its cost on the software rasterizer and retake the 4K view.
- [x] Compare direct and diffuse outdoor lighting against the hemispherical integral from raw environments. Record how the [daylight calibration](DAYLIGHT_CALIBRATION.md) treats haze, horizon, diffuse bounce, clipping and the sun's apparent diameter.
- [ ] Measure real shutter and gain transitions and compare the results with the current camera in a bright turn and through a threshold.
- [ ] Inspect the latches and the contact between the head, threshold and door at all rotations. Keep the keeper fixed to the frame and check clearance through the opening arc.
- [x] Quantify the [first-person materials](GUN_SURFACES.md) over the triangle area actually used. Test the revised shader and the treatment of small components independently of exposure.
- [ ] Inspect both rolls of the animated models and check the sight, hands and metal grain in the 24 Hz sequences. Review smooth and rapid changes in brightness.
- [ ] Compare the gallery by filtering for genuinely matched camera, resolution, weather, light and materials. Keep a separate comparison of the cumulative changes at the same locations.

### Perceived weight and motion

- [x] Record the second 160-frame range movie with the Action response in the live pipeline. Compare the decoded movie at every frame. Two hits, 150 points, reload, P226 and reset. The average absolute change from compression is 1.89 eight-bit codes per channel. The view-dependent exposure calculation ran on all 160 frames. The shutter stayed closed for rotational blur on all 52 frames aiming down sights.
- [ ] Reduce the mass of the 3.30 × 1.14 m sheets behind the two moving targets. Show what moves the targets and where the parts are supported. Check silhouettes and collisions from the back as well as both firing positions.
- [x] Compare actual camera movement with weapon lag across sensitivity settings, including inverted input. Revisit vertical acceleration when a foot touches down. See [weapon sway](WEAPON_SWAY.md).
- [ ] Recheck sprinting, moving out of cover, climbing and switching weapons with the new foot motion.
- [x] Measure triplanar blending around a round pipe. Remove the abrupt rotation at a diagonal normal. Compare the filtered shader with a higher sampling rate. Actual pipe and freight retakes remain open above.
- [x] Inspect the opening of a shop inside a larger solid building. Follow the impact to the drawn rear wall instead of the back of the block. Check the jamb, a glancing exit, a reversed normal, and removing and restoring the glass.
- [x] Compare [real fractured panes](GLAZING.md) with the Depot impact film. Measure the front, glancing and edge-on transmission with the game shader.
- [ ] Check the moving pieces against their frame, the floor and partial openings. Walk through an adjacent opening and return. Repeat the full runtime pane audit with the revised map geometry.
- [x] Trace the thrown canister in the Depot film. It struck the brick below the sill at frame 52 and bounced towards the yard. At frame 90 the cloud was behind the player.
- [ ] Turn back, follow the plume from outside and walk into it. Check near-ground motion and spin at several update rates.
- [x] Measure 24 HDR skies at three angular apertures. Test the diffuse contribution of an 18% gray card facing up, towards the light and away from it in 25 live shader configurations.
- [ ] Inspect paired 1920 × 1080 exposures on the five daylight maps. Inspect the courtyard, the tower, snow, a close wall, gates and interiors from open ground and shelter. Keep the station night check separate.
- [x] Check the working clearance over the orchard pail and repeat the contact, light and visibility checks after recessing the 64 vineyard windows and seating the sloping eaves.
- [ ] Check remaining plaster repetition at player height. Check kitchen and ticket returns at the ferry, guard wires in the generator hall and four small panes in the shop stairwell.
- [x] Compare the stair throw against window height. At +4° the throw crosses the opening at Y 2.38 m and ends inside the office. Check the fall on both sides of a 400 mm landing and test the cut glass at 77°.
- [x] Check the Depot gauge, rifle and pistol at 1920 × 1080. The gauge marks hold up well. The AK wood still looks soft up close and the pistol grip loses detail in shade.
- [ ] Compare the repeated stain on the Depot office with real brick size and mortar. Check the vertical seam from the closer camera.
- [ ] Trace the arch stone, underside, keystone, joints and pier cap into the cellar. Verify that the arch reads as one cut-stone assembly in light and shade.
- [ ] Check the joint between the ferry stair and the kiosk from the standing turn. Mantle each car from the front and side. Compare player feet with the roof, bonnet and windscreen.
- [ ] Check olive and vine leaf size against species measurements, check alignment with supporting branches, and compare near and distant movement. Inspect the ice along the Keel horizon.
- [ ] Repeat archive validation after the latest map and lighting changes.

### Site checks

The individual reviews record photographic references, dimensions, sightlines, problems in earlier frames, corrections, test commands and open checks. Continue from the [yard office](maps/DEPOT_FIELD.md), [plant](maps/CALDERA_FIELD.md), [winery](maps/ORCHARD_FIELD.md), [shipway](maps/KEEL_FIELD.md), [market](maps/SAFFRON_FIELD.md), [terminal](maps/TIDEWAY_FIELD.md), [street](maps/TIDEWAY_STREET_FIELD.md) or [harbour](maps/TIDEWAY_HARBOUR_FIELD.md).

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

The route driver holds keys and changes the aim at 24 simulation updates per second. It sets the start once and leaves each later step to the player controller. A trace records the camera, feet, stance, action, pane count, hands, sky fraction, health, impacts and any live roster. A trace verifies what happened during a take. Use the actual pictures to decide how it looked.

| Location | Runs in `tools/qa/traverse.mjs` | What to inspect |
| --- | --- | --- |
| Depot | `checkin`, `dispatch`, `stairs` | Driver view, staff route, first landing, sightline back |
| Range and yard | `range`, `breach`, `threshold`, `sunlight`, `vault`, `inspection`, `smoke` | Bullseyes, glass, hands in shade, direct sun, impacts and smoke |
| Control | `encounter` | Normal AI movement, occlusion, damage feedback and visibility of the team markers |
| Orchard | `cooperage`, `press`, `cellar` | Working clearances, raking light on wood and the step into shade |
| Saffron | `court`, `arcade`, `cistern` | Prices, counter depth, arcade ceiling, water and daylight |
| Keel | `ice` | Metal stair and the transition from frost to wet surfaces |
| Caldera | `intake` | Enter the plant, turn, climb the stair and look back over the machinery |
| Tideway | `ticket`, `tram` | Read the notice, enter the car, pass the seats and leave on the other side |

Run the [shared QA runner](../tools/qa/runner.mjs) once. Each capture command prints a job ID. Inspect its images and `result.json` in `tools/qa/results/<id>/`. For reproducible comparisons keep the build, map, weather, resolution, camera, simulation clock and output route fixed. Check the job completed successfully before using its frames.

```sh
node tools/qa/map_photo.mjs orchard --study
node tools/qa/map_photo.mjs orchard grip wheel --poses=tools/qa/scale_views.json --native=1080
node tools/qa/map_photo.mjs depot keys --poses=tools/qa/scale_views.json --native=2160
node tools/qa/depot_plates.mjs
node tools/qa/depot_supports.mjs
node tools/qa/daylight.mjs orchard pressCourt entry cellar --width=832
node tools/qa/daylight.mjs depot eastBay warehouse officedesk --time=dusk --weather=rain
node tools/qa/workplaces.mjs depot checkin clerk shipping parcelBoard stairDoor --zoom
node tools/qa/workplaces.mjs tideway arrival departures machines eastClockOut --zoom
node tools/qa/traverse.mjs checkin --stride=12
node tools/qa/traverse.mjs range --width=960
node tools/qa/traverse.mjs breach --trace
node tools/qa/traverse.mjs sunlight --time=day --weather=clear --stride=12
node tools/qa/traverse.mjs tram --weather=rain --stride=15
node tools/qa/weapon_finish.mjs m4 ak p226
```

A stride greater than one samples the route for fast review. For a movie, retain every frame and encode at 24 fps. The runner uses a fixed simulation step, so the resulting playback rate says nothing about rendered frames per second on a player's GPU.
