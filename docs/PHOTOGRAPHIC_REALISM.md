# What still looks computer generated?

Look at a still briefly and name the first thing that seems out of place. Then approach it, turn sideways, look behind it and try to use the space. A plausible front view can hide a missing wall, a switch with no load or a sign spanning an entire doorway. The [release checklist](FIDELITY.md) and [camera study](CAMERA_COLOR.md) track the implementation and checks.

## Comparing the light in the image

The first camera change made midtones lighter. On the same linear renders the middle 90% of display brightness actually got a little narrower. A change to the exposure setting by itself would leave that problem.

| Set | Images | Y′ 5th / median / 95th | 90% span | Below 16 | All channels ≥245 | C90 ×100 | Quiet pixels | Hard edges |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier game response | 42 | 22 / 81 / 194 | 167 | 2.15% | 0.00% | 5.52 | 19.82% | 4.87% |
| Camera in `8631fe4` | 42 | 29 / 96 / 200 | 164 | 1.09% | 0.10% | 5.92 | 18.86% | 4.95% |
| Camera in `ee28b7e` on identical inputs | 42 | 23 / 92 / 215 | 185 | 1.95% | 0.31% | 5.10 | 19.02% | 5.77% |
| Location photographs | 77 | 26 / 111 / 208 | 178 | 1.97% | 0.36% | 6.91 | 22.08% | 6.88% |
| Bodycam store stills | 14 | 7 / 64 / 251 | 228 | 11.59% | 5.61% | 3.50 | 33.51% | 3.84% |

Reproduce on any local population with `python tools/lighting/photo_stats.py <directory> > frames.csv` using Pillow, NumPy and SciPy. Each row above takes the median of each statistic across frames, so the reported span may differ from subtracting the two listed endpoints. We orient images, convert tagged profiles to sRGB and centre crop to 600 × 338. Y′ uses 0.2126, 0.7152 and 0.0722 on **display codes**. C90 is the 90th percentile of OKLab chroma. A quiet pixel has a forward-difference gradient magnitude below 2 code values. A hard edge is at least 48. These values depend on resizing and JPEG compression.

The 42 replays use seven positions in each map with the same linear input for each curve. The 77 photographs show docks, substations, markets, workshops, control rooms, wine cellars and transit facilities. A photograph of a full market has different contents and framing from the empty play space. Treat this comparison as a source of questions. For a closer camera comparison we also registered camera-processed and raw images of the *same subject and exposure* in the [device study](CAMERA_COLOR.md).

### Find the scale of the discrepancy

| Mean absolute differences in Y′ at blur radii | 1 px | 2 px | 4 px | 8 px | 16 px | 32 px |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Game in `8631fe4` | 5.23 | 4.15 | 5.10 | 6.27 | 7.56 | 8.14 |
| Camera in `ee28b7e` | 5.91 | 4.73 | 5.75 | 7.06 | 8.59 | 9.29 |
| Location photographs | 5.88 | 4.33 | 5.41 | 6.59 | 7.64 | 8.23 |
| Bodycam store stills | 3.35 | 3.35 | 4.28 | 5.19 | 6.16 | 8.66 |

Compare each Gaussian blur with the preceding column, starting with the original. The photos have **both** more very quiet areas and more strong edges than the game. Most of the difference disappears at 16–32 px. The game has plenty of texture. Separate unmistakable edges such as a door in silhouette, unlit corners and brightly lit walls from low-contrast surfaces. Inspect the texture of the concrete between joints, then the narrow shadow beneath a coping. A sharpen slider changes both.

## Bodycam beyond lens distortion

The [developer announcements](https://store.steampowered.com/news/app/2406770) are the basis for the engine claims below. They describe specific changes and do not identify a camera LUT, exact settings or how every frame was produced.

* [Village lighting](https://store.steampowered.com/news/app/2406770/view/1849192144188325) pairs volumetric fog and lantern shadows with work on local materials and postprocessing. Check whether a lamp lights an actual task and whether its light reaches the other side of a wall.
* [Scopes](https://store.steampowered.com/news/app/2406770/view/1842846814444061) had separate capture stability and Lumen scalability work. Judge the scene through the sight, while turning and while the weapon returns from a shot.
* [Upscaling and exposure](https://store.steampowered.com/news/app/2406770/view/1842846814441066) are coupled. Sharpening can amplify a bad exposure transition. Compare the same screen resolution with native rendering and FSR.
* [Geometry and light](https://store.steampowered.com/news/app/2406770/view/1818752592124403) mention Nanite and ray tracing. The useful question for the WebGL engine is where a geometric edge, a contact shadow or off-screen light contributes visibly.
* [Camera shake](https://store.steampowered.com/news/app/2406770/view/5746109972545617519) and [motion blur](https://store.steampowered.com/news/app/2406770/view/6890025005365102932) have accessibility controls. Preserve aim, stable reticles and comfortable motion.

I sampled every third still from the [official store gallery](https://store.steampowered.com/app/2406770/Bodycam/), zero-based positions 0 to 45, omitting a split comparison and a defocused death view at 24 and 27. In the doorway pictures the operator can be nearly black while the opening loses sky detail. Very few large patches of highly coloured paint compete with the subject. Resolution drops towards the edges. Wear accumulates on exposed wood and masonry, and equipment casts shadows of very different sizes. These are visual observations. Dark corners affect the statistics and the images favour dramatic light. Crushing all night detail to hit their black level would make this game's tram entrances hard to see.

## Movement in real captures

The [Project Aria glasses trajectory](https://github.com/facebookresearch/projectaria_tools/blob/8b187aa388129d81fb4b17ef5e839cca4ac25b23/data/gen1/mps_sample/trajectory/closed_loop_trajectory.csv) and [TUM Freiburg room](https://cvg.cit.tum.de/rgbd/dataset/freiburg1/rgbd_dataset_freiburg1_room-groundtruth.txt) provide measured camera paths. The latter has a [room walkthrough](https://cvg.cit.tum.de/rgbd/dataset/freiburg1/rgbd_dataset_freiburg1_room-rgb.avi). Inspecting its desk, doorway and window turns shows how detail disappears several frames before a fast pan reaches the window. The keyboard, monitor stand and objects below the desk provide multiple independent scale cues.

| Moving samples | Aria | TUM room |
| --- | ---: | ---: |
| Recording length / moving subset | 11.39 / 7.23 s | 48.89 / 34.72 s |
| Median translation | 0.84 m/s | 0.41 m/s |
| Angular speed, median / 95th | 26.3 / 52.0 °/s | 37.7 / 73.2 °/s |
| Vertical displacement, 5th to 95th | −16.5 to +14.6 mm | −8.0 to +7.9 mm |
| Median horizontal displacement | 6.8 mm | 4.5 mm |
| Projected rotation during 1/90 s at 600 px wide, median | 1.29 px | 1.84 px |

Interpolate positions and slerp quaternions at 100 Hz. Differentiate relative rotations and filter velocity with a 1 Hz second-order Butterworth filter in both directions. For these two clips the moving subsets use speeds above 0.62 and 0.28 m/s respectively. Displacements use a separate 0.9–5 Hz bandpass. The final row is a projection estimate using the full angular speed as transverse rotation at 100° horizontal FOV. Neither clip measures a sprint or a gun mount. The small translations argue for restraint. Near props should move with parallax. A strong sinusoidal head swing on every step will repeat visibly.

## Sign and hardware review

Start each wall empty. Name the user, the action and the decision point for each printed object. A train destination makes sense from the platform. A stencil explaining where to run in a cellar does not. The [US Access Board](https://www.access-board.gov/ada/guides/chapter-7-signs/) relates character height to mounting and viewing distance, with 16 mm as a close reading example and 51 mm for an elevated sign at short range. [HSE L64](https://www.hse.gov.uk/pubns/priced/l64.pdf), paragraphs 37–40, covers safe mounting, expected distance and the confusion created by clusters. These are reference examples from different jurisdictions.

At 95° horizontal FOV, a 22 mm button five metres away spans roughly **1.3 pixels at 640**, 3.9 at 1920 and 7.7 at 3840. Keep its physical size. Approach the control, test where one's hand would be, check the mounting screws and look behind its supply conduit. Capture native output with `node tools/qa/map_photo.mjs depot eastBay westBay --joins --native=1080` or `--native=2160`. The job checks internal and canvas dimensions after rendering and rejects an upscale. For small features inspect the native pixels at the original camera projection.

### Depot

* Route and freight signs occupied 95.009 m² across 55 faces. The interim reduced set occupied 11.258 m² across 32. After removing the route graphics entirely, 10 operational freight plates occupy 2.268 m². The 25 office faces, including two floor diagrams, occupy 3.398 m². Run `node tools/qa/depot_plates.mjs` to test tray depth, centre support and five frontal sightlines on the merged scene.
* A decommissioned container blocks the west approach. The earlier passage had a pretend roll-up switch, route graphics on both walls, arrows on the obstruction and a fork painted on the floor. The remaining lit passage serves the opening on either side. Real shutter switches have three small controls attached to their respective jambs. Bay numbers stay above the moving curtain.
* Check [20 ft dry box dimensions](https://www.hapag-lloyd.com/en/services-information/cargo-fleet/container/20-standard.html), [BIC identification](https://www.bic-code.org/identification-number/), an [interior](https://commons.wikimedia.org/wiki/File:Inside_of_a_container_1.jpg), [stack spacing](https://commons.wikimedia.org/wiki/File:Container_Augsburg.jpg) and [corner wear](https://commons.wikimedia.org/wiki/File:Container_twistlock_connector.agr.jpg). The 42 mm fold leaves about 2.35 m clear inside. The eight-wave paint scan now aligns its pitch and phase with the physical steel. At an oblique angle a fold hides the one behind it. Abrasion belongs around the casting slots, locking rods and forklift pockets.
* The [EPAL deck](https://www.epal-pallets.org/eu-en/load-carriers/epal-euro-pallet) has 11 boards and nine blocks. Below the cartons the vertical stack is 22 mm timber, 78 mm blocks, 22 mm bearers and 22 mm boards. A 12 mm break in a stack shows up as an uninterrupted strip of daylight between planks. The former 800 mm deck could not support the full 1,163 mm crate width placed across it. A square 1,200 mm industrial skid instead takes the two long crates or a pair of drums. A small rotation applies to all boards of the same pallet together. Use the scan's height to place the upper load.
* The dry boxes now rest on corner castings within 3 mm of one another. The seams register even when the whole stack is rotated. The two forklift pockets are 330 mm wide by 104 mm high. A metal lip catches the light at the end of each recess. Each end has four 32 mm rods instead of two superimposed sets. The leaf and its lock hardware share one transform. The ID, weights and data plate use that transform too. At the side the stencil runs along the corrugated steel. Inspect from the hinge edge, where hovering lettering is easiest to detect.
* The screen is part of the job. Use the same held shipment at switch 203 at dispatch, on the shipping records and on the paper register. Each task needs a distinct view of this data. The display application uses 944 × 504 pixels inside a shared sheet. Review the graph, the status bar and the reflection of the window from both the chair and the entrance.

* The [control head drawing](https://www.se.com/us/en/product/download-pdf/XB4BA31), pages 6–7, distinguishes 9 mm of front projection from 43 mm of contact hardware inside the enclosure. Marked mounting pitch is at least 40 mm in the vertical direction. The three buttons on each shutter station have 45 mm between centres. Compare the [emergency stop](https://www.se.com/us/en/product/download-pdf/XB4BS8445), a 40 mm cap over a 22.5 mm cutout with 39.5 mm projection. The [lamp disconnect](https://www.se.com/us/en/product/download-pdf/KCF1PZ) has a 60 mm square plate. The large lenses higher up on the jamb are vehicle signals.
* Follow the workshop air supply from the tool store wall to the valve, filter, gauge and return fitting. Compare the [actual switch surround](https://commons.wikimedia.org/wiki/File:Emergency_stop_button.jpg) and [compressor installation](https://commons.wikimedia.org/wiki/File:Kompressorstation_mit_Druckluftspeicher.jpg). A small cutout on the repair panel once read A1, an address for a warehouse rack. It now identifies the service. The compressor inside the closed store is implied. These controls are scenery.
* For a screen and keyboard test, capture `operator keys cup` from `tools/qa/scale_views.json`. Check a 1.4 mm gap at the base of each key and a 5.4 mm gap between tops. A worker's hand should reach the mouse without crossing the screen stand. Look straight down the cable to the desk grommet. A worker entering from the stair sees the pending transfer beside the shift notices on the cork board.
* Run `node tools/qa/depot_supports.mjs` for an independent component scan at 6 mm. The last run found 18,976 of 19,008 parts connected, with 32 pieces of deliberately raised paint. The test covers pre-batch geometry and placed prop instances. Its result still requires judgement. Counterexamples include a pipe touching the floor instead of its bracket and a printed face floating inside the 6 mm tolerance. Inspect these by hand. The separate plate test checks the actual gap behind each notice.

### Scale at the eye and along an edge

A large prop is a poor proxy for the size of its details. A single container can be 6 m long and still have sheet steel a couple of millimetres thick. The [Tandemloc drawings](https://www.tandemloc.com/Images/uploaded/243000C-Series.pdf) give useful anchors for a corner. The cast body here is 178 × 162 × 118 mm. There is a 124 × 63.5 mm lifting opening and a 51 × 79 mm opening on the long side. Follow light inside the fitting as the eye moves across the opening. At 4K a thin gap in the wall behind the first rib admitted blue sky. A normal line straight through the panel missed this. The regression test sends 700 rays from inside the assembled shell around the joints, then checks the 24 openings separately. It ignores invisible collision surfaces.

Follow the same rule in the gallery. A steel stand needs support against the direction of travel. A score plate only needs a small return on its edge and a pair of narrow hangers. One can read the 8 mm distance board from the firing line without a giant arrow. Check a hit during a direction change and again after a reset. A mark which slides across the plate gives the game away more quickly than a missing rivet.

### Passenger service

For a numerical check on unattended equipment use the [2010 ADA reach ranges, sections 308 and 707](https://www.ada.gov/law-and-regs/design-standards/2010-stds/). The unobstructed forward reach runs from 380 to 1220 mm. Reach over a counter has different limits. This is a scale comparison only and carries no certification of the terminal or its surroundings. In Tideway check the reader, ticket pocket and user input separately, including from the side. A second map added behind the doors serves little purpose. Look for the map on approach, the fare at the machine and the ticket status at the reader. The broken machine has a single A5 service notice. Its display and payment lights are off.

## Checks at arm's length

The [car deck of the Marstein](https://commons.wikimedia.org/wiki/File:MF_%22Marstein%22_%28%22Masfjord%22%29_car_ferry,_metal_ladders_stairs_on_car_deck,_2018-03-21.jpg) has a local direction at one landing and a painted keep-clear boundary at a service hatch. The rest of the structure carries loads, conduit and the handrail. In the Tideway underpass the eye used to follow six chevrons and twin painted lanes between flag-like bands on the supports. On the deck, two long diffusers at different heights, orange skirting, lit studs and a bright coping all marked the same short, flat path. Check the new surface at `walk` in the rain. The strip above the handrail has a 16 mm diffuser, three bracket positions per run and a reflection at its true height. The step noses and the actual platform edge remain visible. Two rings in open brackets near the water have four grab-line spans. Compare the [real mounted ring and straps](https://commons.wikimedia.org/wiki/File:Ring_buoy_with_light.jpg).

In the passenger hall the recessed machine's 400 × 290 mm screen runs from 921 to 1211 mm. A fascia, 16 keys, card pad, payment slot and collection lip share one wall datum. The old screen on the freestanding case missed its bezel by 74 mm. Its back and the two display backs missed the wall by 30 mm. Two views of the same passenger information should agree even if only one fits on screen at a time. Check `caseTicket` from the café, `lobbyTicket` on approach, then `fare`, `serviceSlip` and `payReader` at the gate. These are environmental props. Ticket transactions are outside the match rules.

The [commuter reference](https://en.wikipedia.org/wiki/Single-speed_bicycle) gives a useful negative space around each fork and the chain line. Examine `rackRight`, `rackChain` and `rackLock`. Trace the two brake cables, the U-lock from the top tube around the Sheffield stand, the wheel contact and each of the two sides of the front fork. On the initial model the tubes occupied the tyres and the saddle floated over the stays. A second measurement found that a mathematically 28 mm tyre measured only 24.25 mm between the sidewalls of the six-sided mesh. The profile now samples all four extrema.

The same problem affects wire antialiasing. The visible diameter of a 2 mm spoke at 4 m on a 612-line, 70° vertical field of view is 0.218 pixels. The old shared radius assumed five times that width. Its minimum-pixel filter would leave the spoke uncorrected, then over-expand a much thicker cable farther away. The detail layer carries the radius per vertex in half precision on mixed wire draws only. The regression follows the index through every UV seam and checks area conservation at 360, 612, 1080 and 2160 lines. Inspect both ends when the near end is in focus. Movement along the wire can still reveal temporal aliasing.

### Desk and display

At the standing camera the old office monitor's 95th percentile display luma measured 228 out of 255. The retake was 151, with 160 in the separate header crop. Several photographed screens measured about 147–192. The registration of the crop and content of the application also affect the result. Compare the lit screen, dark bezel, and reflected light on the desk separately. The receipt, movement register, shipping screen and upstream controls all refer to the same interrupted transfer.

The [keyboard reference](https://commons.wikimedia.org/wiki/File:LenovoKeyboard.jpg) is a 4928 × 3264 image. The cap pitch occupies about 48 pixels in a 1216-pixel-wide thumbnail. Ordinary letters occupy about 12–13 of those pixels. At a 19.05 mm pitch that implies 4.8–5.2 mm. Compare [the mould taper](https://commons.wikimedia.org/wiki/File:Two-shot_injection_molded_keycaps.jpg) and an [oblique view](https://commons.wikimedia.org/wiki/File:QWERTY_keyboard.jpg). The old 17.2 texel print on the top was sampled from just 13.2 texels after margins. This enlarged the legends to roughly 8 mm. The new print reserves 37 × 38 texels on the existing shared sheet, with roughly 4 mm ordinary characters, smaller secondary functions, the shifted symbols and tactile ridges on F and J. The 17.65 mm skirt, 13.65 mm top and 12.65 mm print area are separate measurements.

Compare the mouse cord with the long grain in the veneer on both sides of the desk. The original grain rounded every deflection to a 2.34 mm grid. Depot uses a one-metre [CC0 oak scan](https://polyhaven.com/a/oak_veneer_05) with independent roughness and OpenGL normals. On memory-limited settings only the data channels are reduced. The compressed three-map payload is 468,300 bytes and loads with Depot.


The new mouse uses [office mouse dimensions](https://www.logitech.com/en-us/products/mice/m100-usb-mouse.910-001601.html) of 113 × 62 × 38 mm. Its cord exits at the low end. The wheel partly recesses into a continuous upper shell. The housing test checks the dimensions, the mount, nonzero triangle area and pairing of every shell edge. The old near view had a square slit all the way through the top.

## An object can fit and still read incorrectly

Inspect `regulator` at the same scale as `starter` and `interlock`. The 63 mm gauge occupied about 170 pixels in a native 1920 × 1080 view. It showed pieces of the yard paperwork wrapped around the dial. The sheet was correct, but the rectangular print helper only wrote four texture coordinates. A round face has a centre, 24 points and a repeat at the seam. The new test maps each point back into the source, checks the direction of each axis and limits the scale to 70 texels from its centre at (152, 564). A vertex outside that circle fails even if the surrounding part of the sheet happens to be white.

The replacement [air station](maps/DEPOT_AIR.md) has a 55 mm rolled gauge housing around 47 mm paper. Its face now has 36 sectors plus the centre and closure. The centre on the sheet is (160, 480) and the printed radius is 126 texels. The new housing, shutoff, filter, drain, elbow and return have to agree in front and oblique views. The 63 mm observation above describes the earlier model.

Compare the [bank of wall units](https://commons.wikimedia.org/wiki/File:ACFujitsu2.jpg) with the [heat pump on brackets](https://commons.wikimedia.org/wiki/File:Outunit_of_heat_pump.jpg) and [interior](https://commons.wikimedia.org/wiki/File:Ecodan_outdoor_unit_Internal_view.jpg). Thin crossbars in front of a deep circular shadow, separate intake and discharge, a folded lid and feet supported from below give the size away. These are different models. The count of crossbars and width of the pressed surround are visual references.

Tideway had four heavy rings. The dark painted disc covered the rotor, which was inside a solid box. The brackets stood 16 mm off the wall and the service duct extended above the coping. The updated face has a cutout with three pitched blades in front of the coil. The 49 wires are 2.4 mm across on a 12 mm pitch. A coverage shader keeps them from dissolving into dots as the player walks away. Check `condenser` and `terrace` in `tools/qa/tideway_harbour.mjs`. Shoot 72 rays at 190 mm from each fan's axis and verify the rotor and the spaces between its blades through the opening. No fan animation or simulated airflow is involved.

## What supports a pipe

At 3840 × 2160, looking east along Tideway’s underpass, the old orange
and galvanised tubes both measured 104 mm across. The solid 81 × 77 mm
support had a single 90 mm head. There was a small air gap under both
large tubes. The lower small run crossed the middle of the support, the
upper one floated above it, and the ends stopped short of the stairs.

Follow the attachment in the [hanger photograph](https://commons.wikimedia.org/wiki/File:StrutHanger.JPG)
up to the beam. Compare the [open section and folded lips](https://commons.wikimedia.org/wiki/File:SpringNutInPlace.jpg),
[a group of conduits at a wall](https://commons.wikimedia.org/wiki/File:Conduit_firestop_us.jpg)
and [steel beside a service tray](https://commons.wikimedia.org/wiki/File:Cable_Tray_Seismic_Bracing.jpg).
Each material changes at a joint and the walls of the cut steel remain
thin. In the [rigid conduit table](https://www.wheatland.com/wp-content/uploads/2018/02/Rigid-Metal-Conduit-Flyer.pdf)
the half-inch trade size measures 21.34 mm outside. The other three sizes
chosen for this run measure 26.67, 48.26 and 60.33 mm.

Each side now has eight pieces of 41 × 41 mm [strut](https://en.wikipedia.org/wiki/Strut_channel)
with a 2.5 mm web, suspended from the transverse beams by paired M10 rods.
The 18 × 1.6 mm bands hold the tubes against the lips. Couplings are
spaced one 3.048 m stock length from the previous joint. Cut pieces
stop at the risers and stair walls with a short steel sleeve and a ring
of sealant. All fittings clear 2.38 m. The five battens have 1.5 m cases
with 133 mm opal lenses. The ceiling carries the case, the gasket
meets the lens and the clips close around the joint. The light source
sits inside the joint and its baked fill points down.

The real examples inform visible construction. The layout is fictional
and does not specify an electrical or fire protection installation.

```sh
node --test tools/qa/tideway_fittings.test.mjs
node tools/qa/map_photo.mjs tideway bracket sleeve lampSeal --poses=tools/qa/scale_views.json --native=1080 --camera=mirrorless --default
node tools/qa/map_photo.mjs tideway underpass --native=2160 --camera=mirrorless --default
```
