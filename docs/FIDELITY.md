# Realism review and capture checklist

A path should make sense to a person working here. Walk the public approach, stand where the work happens, then look back towards the way out. Check the other side of the wall before adding a door. Follow a window to a real room, a sign to the place it names, a vent to the enclosure it serves and a lamp to a task, hazard or change of level. Use dimensions in metres and siting relative to the player's eye. Check that the light and wear agree with the geometry.

## Current priority

- [x] Finish the integrated shop, pier, station, office, market, plant and gallery work. Rebuild the affected lighting, visibility and navigation assets. Keep unfinished experiments out of the game.
- [x] Check the scale of [large wall and street surfaces](STREET_SURFACES.md) against the source scans. Measure rain cover, the two paving periods, an oblique view and a one-pixel movement.
- [x] Inspect the four matched approaches on each map at native 1080p, including the revised paving. Compare against the original gameplay captures at their actual resolutions.
- [x] Rework the silhouette, collision and illumination of [Keel’s exposed ice](maps/KEEL_FIELD.md#the-ridge-above-the-machinery-deck). Follow the lamp to the bend, aim down sights and check both hits.
- [x] Profile Tideway with FastRender disabled, batching only, group rejection and per-triangle filtering. Check the CPU cost on a moving camera and the [three fixed views](PERF.md#tideway-terminal) in WebGL.
- [x] Correct [the four Depot roofs](maps/DEPOT_FIELD.md#the-view-beyond-the-yard). Check the 960 samples at and above their eaves. Verify that the invisible perimeter blocks movement without intercepting shots.
- [x] Add a [moving FastRender comparison](PERF.md#compare-on-a-graphics-card) including a repeat with the feature off. Check resolution, cancellation and restoration of each switch.
- [x] Move detail merging, spatial sorting and distance simplification to a worker. Match all [45 detail meshes](PERF.md#building-the-scene) on six maps and verify recovery from a failed worker.
- [x] Trace waits outside the frame loop. Check the [minimap canvas change and threaded lamp bake](PERF.md#lamps-and-2d-canvases). Compare all lighting texture bytes and exposure values. Verify the blocked-worker and cache paths.
- [x] Prepare the rain cover, splash and drip data on the loader. Verify one roof render and no repeated queries across 120 updates in the fixture.
- [x] Prepare [room depths](PERF.md#glass-and-room-depth) before play. Compare both sides of 841 panes on six maps. Confirm a blast can open several panes without a synchronous survey, including after a reset.
- [x] [Split reflection probe submission and skip unused rigs](PERF.md#reflection-capture-and-weapons). Check a complete WebGL load followed by 181 simulated seconds of Tideway with 15 bots.
- [x] Check live resolution changes. Warm the missing upscaler shaders, prevent grade recompiles and hold further increases after a slow first draw. Verify that reductions and recovery still work.
- [x] Repeat the route on isolated builds, compare long tasks by phase and inspect rendered action frames.
- [x] [Stage static and FastRender buffers](PERF.md#reflection-capture-and-weapons). Check all 6,291,456 bytes of the Tideway reflection atlas after two full captures.
- [x] Check the browser cache write, restore and a second match. Record opening and later stalls separately with [a repeatable route](PERF.md#repeat-the-movement-test).
- [x] Slice window registration and repeat the 841-pane room-depth check, including both directions. Verify that synchronous and sliced setup agree on the openings and glass links.
- [x] [Split all six map builders](PERF.md#building-the-scene). Compare 667 meshes and 3,040 colliders. Repeat movement and interaction checks.
- [x] Move the [Tideway formwork](PERF.md#concrete-panels-at-the-terminal) to a worker. Compare both textures byte for byte and exercise the sliced fallback.
- [x] [Move combat texture generation off thread](PERF.md#combat-effects) on all maps. Compare all fourteen inputs to the GPU and force a local recovery.
- [x] [Decode the HDR sky](PERF.md#panoramas) off thread, compare both originals and the four lighting copies, and test a blocked worker.
- [x] [Split shader submission](PERF.md#shader-submission). Check hidden meshes, material order, lighting, context loss and first-person variants.
- [x] [Measure the first physics step](PERF.md#first-physics-step). Test a cached worker and an uncached server. Check the number of transfers.
- [x] Recheck cold and cached loads and rendered play after staging the display shaders. Compare all eight reflection cells and the live program count.
- [x] [Audit Tideway geometry](PERF.md#tideway-geometry-storage) by mesh and stream. Include lighting coordinates, identify shared buffers and separate texture storage.
- [x] Replace twelve large, immutable Tideway detail buffers with [shared vertex and triangle patterns](PERF.md#tideway-geometry-storage). Check the full near and far index order, every attribute bit, rain cover and cold and restored reflections. Include the integer textures and report draw scratch separately.
- [x] Profile the default and optional FastRender paths over 21 moving views. Compare CPU visibility for different fields of view, mirrored objects, both windings, cache conflicts and crossings behind the camera.
- [x] Extend packing to 69 Tideway meshes, then eliminate four unused solar casters for a final 65. Check retained contact charts and all reflection cells, including the canopy.
- [x] [Reject hidden groups on all six maps](PERF.md#visibility-inside-a-batch). Check 106 camera positions and compare the entire rendered buffer in eight Keel views.
- [x] Match eight native 1080p images, eight zooms and eight cold reflection records after the wider conversion. Both contexts installed 353 window depth stops.
- [x] Recheck 73 contact charts and all [927 breakable panes](PERF.md#glass-and-room-depth) after removing the night-only shadow copies. Compare eight native views, eight zooms and eight cold reflection records with packing off and on.
- [ ] Measure how much shading is hidden behind large surfaces. Check GPU work, additional CPU time and pixel equality across all six maps.
- [x] [Trace Keel over three minutes of combat](PERF.md#bot-matches-over-time) at the Apple desktop Auto Medium feature settings. Separate the late increase in submitted work from retained textures and programs.
- [x] Fit the animated tactical body and seven weapons to 200 shadow triangles **each** on Low and Medium. Compare ten poses and 157 weapon projections, verify live preset changes, skinning, clone ownership and retained visible geometry.
- [x] [Check building cache reuse and moving shadows](PERF.md#shadow-visibility). Keep a hidden caster throwing a shadow around a corner. Exercise distance and scope changes.
- [x] [Detect moving shadows fully covered by static geometry in sunlight](PERF.md#buildings-and-covered-actors), test a one-texel gap and move static building preparation to a worker. Match expanded positions on all maps.
- [x] Recheck shadow rejection on the move on Depot. Compare both directions at seven moments over three minutes, including pixels in the rendered frame.
- [x] Count live shader links and texture replacements during [automatic reductions](PERF.md#automatic-reductions-during-play) on Keel and Tideway. Reuse existing bloom buffers and skip inactive sunlight steps.
- [x] Check final scale changes with Balanced on Auto Medium and with upscaling switched off. Prelink both drawing routes when either controller can reduce resolution.
- [x] Split automatic bloom resizing across frames. Test odd dimensions, a second request before completion and recovering from a manual change.
- [x] [Reduce visible bot and weapon geometry](PERF.md#visible-characters-in-the-distance). Check the original inputs, dropped weapons, close views, movement, zoom and a three-minute Keel match with 11 bots.
- [ ] Measure actual frame pacing on an M2 Air at Auto Medium. Isolate remaining allocations on resolution changes from skin uploads and late combat effects.
- [x] [Stop repeated uploads for settled bodies](PERF.md#settled-bodies). Check moving parents, sinking, shadows, loose weapons and respawns.
- [x] Replay [three minutes of Keel](PERF.md#bot-matches-over-time) after the character and shadow changes. Compare matching intervals, program counts and texture writes and record the remaining increase in draws.
- [ ] Measure the remaining late-match cost of occluded actors and combat effects separately.
- [x] Exercise live automatic quality changes on Keel and Tideway. Count shader links and texture reallocations through the transition and follow five more frames on Keel.
- [x] [Repeat first-ten-second and longer movement checks](PERF.md#repeat-the-movement-test) after the loader, shadow and actor changes. Separate CPU tasks, callbacks and GPU work.
- [ ] The 50 ms ceiling remains open. Check real frame presentation and isolate intermittent bot and physics spikes on hardware.
- [x] Update the project page, native screenshots, six-map picker, before-and-after pairs and Orchard recording.
- [x] Check the [range recording](gameplay/range-action.mp4) against the score, ammunition, weapon and reset events. Compare the moving cards with the first recording.
- [x] Check the [Keel recording](gameplay/keel-iceway.mp4) at the bend and both impacts. Verify all 100 decoded frames and player footing.
- [x] Check the new [tank and grain bins](maps/DEPOT_FIELD.md#the-view-beyond-the-yard) from the lane, at the wall and from the bridge. Refresh the Depot and Tideway 1080p views and map picker.
- [x] Check the Tideway and Keel revision 087a111 on main. All 1,216 tests, production build, 11 lighting datasets, 13 WebGL checks and foreground asset check passed.
- [x] Check revision 051edc1 after the loading changes. All 1,246 tests, production build, 11 lighting datasets, 13 WebGL checks and foreground asset check passed.
- [x] Check a clean archive of `237e85e` after the geometry, shadow and frame-time changes. All 1,277 tests passed with zero skips, along with the production build, 11 lighting datasets, 14 WebGL checks and the actor shadow, projected detail and foreground assets. Verified the same game code on `main` at `aee139b`. Only the performance notes and this checklist changed after testing.

The remaining close-up items below are a deferred backlog. Wide views, movement and the size of the built environment take priority.

## Checks by subject

| Question | Where to start |
| --- | --- |
| What changed at walking height? | [Player gallery](screenshots/README.md), [surface size and shelter](STREET_SURFACES.md) and [route comparisons](maps/LANES.md) |
| Why are the colors different? | [Measured camera response and LUT export](CAMERA_COLOR.md), [the device study](CAMERA_STUDY.md) and [comparison with location photos](PHOTOGRAPHIC_REALISM.md) |
| Does an object have a purpose and physical support? | [Approaches, workstations and reverse views](#site-checks) and the per-map field notes |
| Does the change help on my GPU? | [FastRender and test settings](PERF.md#fastrender-in-webgl). Software WebGL checks image output. Profile the frame rate on the intended device. |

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
- [x] Review the independent phone and mirrorless pairs, high-key snow, dark metal, colored lights, signs and shadows. Repeat the [camera check in WebGL](CAMERA_COLOR.md).
- [ ] Extend the held-out native and upscaled views to cover fruit, injury desaturation and all three cameras together.
- [x] Inspect [authored weapon surfaces](GUN_SURFACES.md) and [glove fabric](GLOVE_SURFACES.md). Check the source channels and 22 inspection views covering all 11 inventory entries at 1920 × 1080 in daylight.
- [x] Compare the blocky markings on the M1911 and the highlight on the P226 against the source atlases and real photographs. Repeat in shade and on the revised sleeve.
- [x] Break a window with a burst. Track daylight at the hands through a doorway while aiming and reloading. Verify vault timing on the low wall. Walk the tram aisle and exit on the far side.
- [x] Inspect the weapon, sight shadow, breakable window, smoke and changing exposure during actual input sequences.
- [ ] Repeat the ticket window and melee sequence in a live encounter after the latest geometry changes.
- [ ] Review native antialiasing and scaled rendering at a common output resolution. Include distant edges and close lettering.
- [ ] Finish all six site reviews below and recapture the results at walking distance, close up and facing back.
- [x] Record and inspect full-motion gameplay, including the weapon, aim, reload and switch in the foreground and exposure changes at the cellar threshold. See [the gallery and capture commands](screenshots/README.md#capture-instructions).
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
- [x] Eleventh release through `391c1ba`. All 1,069 tests passed. Verified the build, lighting data, camera, lamp, material, weather, rig and foreground checks and confirmed GitHub main.
- [x] Twelfth release through `95a85e3`. All 1,093 tests passed. Verified production, the eleven lighting files, camera, lamp, finish, weather, glass, daylight, posed weapons and foreground. Confirmed the full GitHub main hash.
- [x] Thirteenth release through [5df5629](https://github.com/cktang88/3d-fps/commit/5df5629fc1eff71cdfeff903122281893475cefe). All 1,138 tests passed in a clean archive. Verified the production build, eleven lighting files, camera, fixtures, finishes, weather, glazing, daylight, masonry, smoke, weapon rig and foreground assets. Matched the hash on GitHub main.
- [x] Fourteenth release through [7e8661b](https://github.com/cktang88/3d-fps/commit/7e8661ba0b13820ddcdeeb0e3d3af4b428130a44). Confirmed 1,179 tests, production build, eleven lighting files, camera, fixtures, finishes, weather, glazing, daylight, masonry, smoke, impact marks, rig and foreground. Matched the GitHub main hash.
- [x] Fifteenth release through [4eacdd5](https://github.com/cktang88/3d-fps/commit/4eacdd5dcf4478033d48abd6cbfc3e3518d271b3). All 1,208 tests, the production build, the updated Depot plan, eleven lighting files, thirteen WebGL checks and the foreground bake passed. Confirmed GitHub main. This includes the close prop, stair, rainfall, paving and service hall work.
- [x] Published [35f5e6b](https://github.com/cktang88/3d-fps/commit/35f5e6b) and [087a111](https://github.com/cktang88/3d-fps/commit/087a111a475418a22f338dc900cd737bf5942840) to main. Verified 76 Tideway and renderer tests, 77 Keel and impact tests, both route checks, production, the eleven lighting files, thirteen WebGL stages and the foreground bake.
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
- [x] Repeat the 4K key inspection on the finer moulds and 1 m wood scan (1797774224222). Check the key separation, wheel tread, pad edge, cable route and screen at 1:1.
- [x] Check the operator view, stair lighting, ledge from below and rail from above (1797774224413). The west return crosses a level strip behind the guard.
- [ ] Resolve the west return. Check on foot both ways, including the upstairs window and the casework beyond the stairs. Revisit wear on the equipment.
- [x] Compare the 4K buoy with nine mounted examples. Solve four 767 mm lines, check eight keeper openings and centre the exposed strands. Check the breakage and restoration of all 927 panes in the 39-opening Tideway run (1797773819600).
- [x] Check two bursts followed by walking, crouch and prone. Inspect impact placement on the steel folds and the toe of the concrete barrier in [the impact study](IMPACT_MARKS.md).
- [x] Compare calf and head clearance, landings, goings and rises at the vineyard, power station, coolers and bath house. Check the [rail and body contacts](maps/CALDERA_FIELD.md) and the two lanes of each cellar approach.
- [ ] Match eight Keel poses in clear day, mist, rain and dawn. Check the crease beside the first plate, the distant mountain tones and the refrigeration slot. Repeat the covered approach to the market, the terminal food counter and the landing at the cellar.
- [ ] Inspect glare and foreground boundaries on a single rendered frame with two shutter estimates. Keep the world draw, light and hand placement identical.
- [ ] Compare the Orchard bunches in front and back light and the fruit on the dish. Compare jar headspace, glaze, soil lines and the shadows between leaves in Saffron.
- [x] Audit joins at triangle level in Depot. Classify intentionally offset paint separately. Repeat after wiring the workshop controls and attaching the notices.
- [ ] Check brackets, cooling units, the radio mast, glazing and warehouse lighting from a playable height.
- [x] Remove giant navigation signs. Recheck the remaining operational, room, boarding and exit information against a real task and approach on each map. See the [sign review](PHOTOGRAPHIC_REALISM.md#sign-and-hardware-review) and site notes below.
- [x] Compare wire, handle, pipe, rail, button, label and shutter dimensions at arm’s reach. Measure the side, interior and end doors of the rebuilt freight boxes. Keep the rotation checks below separate.
- [x] Capture a first set of native 1920 × 1080 views on all six maps. Check actual internal and output resolution in the camera reads.
- [x] Inspect 3840 × 2160 details on all six maps. The review archive contains 29 native frames including retakes. It covers the Depot containers and desk, Orchard flight and press, Caldera panel and stair, Keel hose and drive, Saffron tap and vegetation, and Tideway underpass and ring. These are development checks. Compare the released maps at the common 1920 × 1080 size.
- [ ] Test how local exposure and shutter response behave across abrupt changes in brightness and direction. Verify performance and controls at each setting.
- [x] Check the revised newsstand stock at shelf height, reconcile the status of 83 lockers with their payment station and find the seven construction details responsible for 38 coplanar overlaps near service counters. Recheck the revised hall at 204 eye positions.
- [x] Compare the closed tram doors in the shop reflection, the new book covers and physical drinks cabinet with their earlier frames. Verify the reader and knee clearances and the route back to the platform.
- [x] Rebuild the affected navigation, visibility and lighting for the stair and paving changes, then verify all starts, the full suite and the published revision through `4eacdd5`.

### Removing false details at the point of use

- [x] Count Depot's actual office plates, stencils, repeated tags, warning tape and illuminated egress markings. See [the revised plates and striping](maps/DEPOT_FIELD.md) and [brickwork at openings](maps/DEPOT_MASONRY.md).
- [x] Check [Orchard foliage](maps/ORCHARD_FOLIAGE.md) and radial masonry. Repeat the extended scan from 198 player eyes. Zero visible coplanar pairs remain in this pass.
- [x] Test doors, glass and bodies independently in [Tideway](maps/TIDEWAY_STREET_FIELD.md). Hit, collapse and restore 932 panes, then 929 after removing three screen covers. All 33 linked colliders opened and the last unlinked collider was removed. Check 19,800 perimeter crossings, including crouched and prone passes.
- [x] Restore 2,660 frames of service aisle clearance around the two raised containers in [Keel](maps/KEEL_FIELD.md). Verify 38 field checks and 13 route checks.
- [x] Resolve 97 visible Depot pairs in the 525-eye sweep. Repeat after checking the containers from prone. The last seven pairs lay at the upper returns on the open ends. The final scan found none.
- [ ] Retake the revised truck entrance, [precast barrier](maps/DEPOT_BARRIERS.md), shutter, actuator and exit signs from their actual approaches.
- [ ] Check every locker and photo booth approach after removing redundant signs. Inspect the inside and outside of the doors, including the directions of the exit pictograms.
- [ ] Check collisions and paths after removing the mirrored temporary signs in Caldera. Recheck the sitting angle and support points of the citrus against real trays in Saffron.
- [x] Check [smoke and thrown props](SMOKE_AND_THROW.md) in the game at frames 50, 53, 102, 125, 145, 154 and 190. Verify the lighting in three controlled scenes, the real shader in both directions on 1,024 sightlines, and startup compilation for the 3D texture and three material programs.
- [ ] Inspect the continuous 190-frame return throw with the latest smoke. Check the dark folds by the lens for flicker at the instant the eye crosses a slice.
- [x] Test the assembled Tideway street with the repeated graphics and false street numbers removed. Test all 13 route checks and 50 targeted checks. Inspect the two parked-car approaches in the rain. The reflections still show an abrupt transition on one bonnet.
- [x] Check Saffron citrus and rods in the assembled market. Test 22 doorways both ways and the three lanes. The 345-eye scan found zero visible face conflicts.
- [x] Inspect the Caldera fan panel at native 3840 × 2160. Identify six inward faces per pipe bend. Check the new analytical bend at every height and orientation for surface direction, physical scale and flange placement.
- [ ] Recheck Caldera from the same camera, including the curved pipe and its flange. Sweep the remaining round stock for diagonals across the scan, surface direction and texture area. Rebuild affected lighting and check the results in motion.
- [ ] Follow the west counter from the customer and staff sides. Check all seating, receptacles and landing space after the lobby repairs. Inspect open space at the pier cabinets.
- [ ] Recheck the slide finish at actual foreground light settings. Match game exposure and compare surface reflectance and detail at both inspection poses.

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
- [x] Check the curved intake pipe and valve. The [close inspection](maps/CALDERA_FIELD.md) records the revised material, side-by-side samples and limitations.
- [x] Compare direct and diffuse outdoor lighting against the hemispherical integral from raw environments. Record how the [daylight calibration](DAYLIGHT_CALIBRATION.md) treats haze, horizon, diffuse bounce, clipping and the sun's apparent diameter.
- [x] Measure shutter and gain from [the HERO6 walk and TUM threshold crossings](CAMERA_COLOR.md). Check a bright turn, a dark doorway, pause and aim in the WebGL meter test.
- [ ] Inspect the latches and the contact between the head, threshold and door at all rotations. Keep the keeper fixed to the frame and check clearance through the opening arc.
- [x] Quantify the [first-person materials](GUN_SURFACES.md) over the triangle area actually used. Test the revised shader and the treatment of small components independently of exposure.
- [ ] Inspect both rolls of the animated models and check the sight, hands and metal grain in the 24 Hz sequences. Review smooth and rapid changes in brightness.
- [x] Separate the [three camera responses at fixed settings](CAMERA_COLOR.md#three-camera-settings) from the 24 comparisons at matched locations. The latter also include changes to geometry, materials and lighting.

### Perceived weight and motion

- [x] Record the second 160-frame range movie with the Action response in the live pipeline. Compare the decoded movie at every frame. Two hits, 150 points, reload, P226 and reset. The average absolute change from compression is 1.89 eight-bit codes per channel. The view-dependent exposure calculation ran on all 160 frames. The shutter stayed closed for rotational blur on all 52 frames aiming down sights.
- [x] Replace the 3.30 × 1.14 m sheets at the moving targets with [braced carriers and end stops](maps/RANGE_FIELD.md). Verify both sides of the cards, both starting lines and the score after a target passes.
- [x] Compare actual camera movement with weapon lag across sensitivity settings, including inverted input. Revisit vertical acceleration when a foot touches down. See [weapon sway](WEAPON_SWAY.md).
- [ ] Recheck sprinting, moving out of cover, climbing and switching weapons with the new foot motion.
- [x] Measure triplanar blending around a round pipe. Remove the abrupt rotation at a diagonal normal. Compare the filtered shader with a higher sampling rate. Actual pipe and freight retakes remain open above.
- [x] Inspect the opening of a shop inside a larger solid building. Follow the impact to the drawn rear wall instead of the back of the block. Check the jamb, a glancing exit, a reversed normal, and removing and restoring the glass.
- [x] Compare [real fractured panes](GLAZING.md) with the Depot impact film. Measure the front, glancing and edge-on transmission with the game shader.
- [x] Review door contact and partial openings. Repeat the runtime pane checks and repair unreachable glazing. The last Tideway sweep broke and reset 927 panes, including 36 with solid backing, and reopened 39 physical openings.
- [x] Trace the thrown canister in the Depot film. It struck the brick below the sill at frame 52 and bounced towards the yard. At frame 90 the cloud was behind the player.
- [ ] Turn back, follow the plume from outside and walk into it. Check near-ground motion and spin at several update rates.
- [x] Measure 24 HDR skies at three angular apertures. Test the diffuse contribution of an 18% gray card facing up, towards the light and away from it in 25 live shader configurations.
- [x] Inspect paired 1920 × 1080 frames on the five daylight maps. Include courtyards, snow, close walls, gates and interiors from open ground and shelter. Keep the Tideway night check separate.
- [x] Check the working clearance over the orchard pail and repeat the contact, light and visibility checks after recessing the 64 vineyard windows and seating the sloping eaves.
- [ ] Check remaining plaster repetition at player height. Check kitchen and ticket returns at the ferry, guard wires in the generator hall and four small panes in the shop stairwell.
- [x] Compare the stair throw against window height. At +4° the throw crosses the opening at Y 2.38 m and ends inside the office. Check the fall on both sides of a 400 mm landing and test the cut glass at 77°.
- [x] Check the Depot gauge, rifle and pistol at 1920 × 1080. The gauge marks hold up well. The AK wood still looks soft up close and the pistol grip loses detail in shade.
- [ ] Compare the repeated stain on the Depot office with real brick size and mortar. Check the vertical seam from the closer camera.
- [ ] Trace the arch stone, underside, keystone, joints and pier cap into the cellar. Verify that the arch reads as one cut-stone assembly in light and shade.
- [ ] Check the joint between the ferry stair and the kiosk from the standing turn. Mantle each car from the front and side. Compare player feet with the roof, bonnet and windscreen.
- [ ] Check olive and vine leaf size against species measurements, check alignment with supporting branches, and compare near and distant movement. Inspect the ice along the Keel horizon.
- [ ] Repeat archive validation after the latest map and lighting changes.

### Surface scale and routes

- [x] Read the four metal inspections in the same two poses and in the same sunlight. The bright side of the M1911 now reads 135 instead of 172 on a 255 scale. See [native retakes](GUN_SURFACES.md).
- [x] Retake `keys` from a standing eye at 3840 × 2160. The F and J bars and the lead behind the function row are visible. The scroll gap continues to the heel past the ends of the clickers.
- [x] Rebuild the switch slot, strain relief and contact on the [mouse pad](maps/DEPOT_FIELD.md). Check the moving tyre against the shell and validate the fabric shader.
- [x] Compare the standing keys view at 4K with a tight crop and the wider view of the same desk (1797774224222).
- [x] Compare five profiles for the door fasteners, measure the seated crowns and check [44 ID strips](maps/DEPOT_DOORS.md). Test the open gear against the new two-row cargo table.
- [x] Find the reversed triangles in the steam elbows. Roll the scan around a pipe at constant scale, preserve each taper and fit the caps separately.
- [x] Compare Caldera controller views 1797760985337 and 1797772309291 at 3840 × 2160. A cut through the metal along the return pipe is gone. The sliver on its bend crosses triangle boundaries.
- [x] Isolate the remaining dark edge with reflection, shadow and slope controls. Blend reflection strength through the turn. Verify against 131,072 samples, with worst error below one millionth.
- [ ] Recapture the conduit and valve with the new material.
- [x] Clip chips against the actual surface of the concrete toe and corrugated panel. Run the [six-map impact check](IMPACT_MARKS.md), including a reset after wrap and Low quality.
- [x] Read [fitted marks](IMPACT_MARKS.md) after moving, crouching and going prone. Check against the trace and rim highlights in 1797772436395 and 1797772436437. Two steel chips still have similar crescents.
- [x] Measure Keel's original 200 × 500 mm steps. Test the 170 × 280 mm prototype, two landings, 48 controller runs, 144 rail probes and 20,895 standing samples.
- [x] Check the return stair, side rail joins and three landings. Verify 66 crossings, 198 rail probes and 20,906 standing points. Review the first six day retakes in 1797767956083 and check the horizon from the cooler and rib stair.
- [ ] Inspect the full undercroft, bot clearance and the opposite stair in motion with rebuilt visibility and daylight.
- [x] Read both laundry rows, the serving hatch, ceiling light and street reflections in 1797772899299. Controls remain too small to judge individually from this distance.
- [x] Break the stairwell window in game. Inspect shots 20–142 of 1797765381018. The working lamp is aligned with the ceiling bays. The repeating dark recesses are gone.
- [x] Vary the repeating ceramic tiles and yard surfaces. Check the five material scans in WebGL. The [office](maps/DEPOT_SOFFIT.md) walking turn and jump trials include the narrow ledge.
- [ ] Check the office continuation into the open window with full dressing and breakable glazing.
- [ ] Repeat at the revised Saffron arch and upper rooms. Inspect the painted and plain tableware against the backing plaster at the same scale.

### Stairs and fittings

- [x] Compare old risers, going, number of steps between landings, post bearings and hand clearance against real routes. Build and test two flights and a crossing at each Keel stair. Add three landings to the route check and walk through them in both directions.
- [x] Find standing eye points for the [ceramics](maps/SAFFRON_FIELD.md), both Keel stair types and [office overheads](maps/DEPOT_SOFFIT.md). Simulate a real player standing for 45 frames. Move the camera up by 61 mm at the shoe on the sloping collider and move the cooler view onto its landing.
- [ ] Check the daylight and contact retakes on both sides of the steps and at the seams. Check highlights while moving and in first person.
- [ ] Measure all other flights, their underside, surface support, side walls and approaches. Inspect the power station, quay, gallery, market, outdoor platform and office as separate building types. Inspect a side-mounted guard for the 750 mm ledge.
- [ ] Inspect the live newspapers, point of sale supports and stocking pattern at Tideway.
- [x] Retest station glass and the bench bay (1797773819600). See the [927 shot checks](maps/TIDEWAY_FIELD.md).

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
