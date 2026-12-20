# Depot · one shipment through the yard

Walk from the open yard into the two-storey office. Check the room from the driver's side of the counter, then look back from the keyboard. Take the staff stair, look for the same order upstairs, and follow it to the parcel shed. On the way out, check the sightline back through the glazing. [Floor plan](../depot-routes.svg) · [Lighting](../../tools/lighting/README.md) · [Review checklist](../FIDELITY.md)

## Evidence to look for

| Stop | Someone needs to | Evidence in the space |
| --- | --- | --- |
| Yard | Find the right door without crossing a loading lane twice | The driver check-in plate faces the approach. Rain stops at the canopy. Both braces meet brick beyond the window and jamb. One weatherproof light sits behind the fascia. |
| Check-in | Hand in a waybill and sign in | Blank arrival form, clip and pen within reach of the driver. Scanner faces the clerk. The clerk can read the register without showing it to the queue. Collection next door has pickup binders by surname. |
| Dispatch | Hold an unsafe movement | The register shows lot 024 held for switch 203 on the transfer line. Staff see the same hold on the noticeboard, control display and handover sheet. Follow the position of 203 to the second column of the wall diagram. |
| Control and radio | Read back the order | The desk radio is on yard channel 02. The handset rests in its cradle beside the channel log. The keys and speaker remain matte beside the illuminated display. |
| Records | Separate released paperwork from current work | The stamped copy belongs to 016, steel coils for the west yard. Drawers progress down a column, then to the operator's right. Archive binders separate the periods of the year. |
| Shipping 04 | Pack lot 165 on line 304 | Six of eight cartons of brass fittings have labels. The next label is NY-165-07. The clipboard carries the matching packing list and the thermal printer faces the worker. |
| Parcels 06 | Check the labels and move freight | The screen matches the desk. The documents below it give the route, the count and the hold. The rear lane connects to the other opening. Turn and check the vehicles' path back out. |

These are static records of one shift. The scene tells the story even if the player changes the sky. The displays, filing cabinets and radio are set dressing. Glass, vaults and the range use the game's existing interactions.

## Scale and use

The [desks](../../src/world/DepotOffice.js) have 780 mm seated and 990 mm standing surfaces. Four of ten jobs require a computer. A 531 × 284 mm display fits the desk with room for the keyboard, pointing device and clipboard. A cable goes from the back of the panel to the grommet and down to the computer. Follow the [power and data runs](../../src/world/DepotDispatch.js) from either side. The steel pedestal stands to the side. A geometry test places a 500 mm wide, 410 mm deep and 610 mm high envelope beneath the operator position and checks that the desk structure leaves it clear. The chair can park there.

The [paper atlas](../../src/world/DepotStationery.js) gives 76 drawers and 12 binders an individual index, across eight cabinet banks and three desks. Eleven forms use approximately A4 proportions. Printed labels and sheets receive the same daylight as their supports. The only self-lit images on these desks are displays. The yard panel and office diagrams share their line names, switch identifiers and crossover pattern. The [office tests](../../tools/qa/depot_office.test.mjs) check job assignments, orientation, the release stamp, document cuts and cupboard indexing.

## Dispatch desk at hand distance

At the [keys view](../../tools/qa/scale_views.json) look to the right of the space bar. Trace the cord from the nose across the back of the mat, past the monitor foot and down through the cable grommet. Try the same check from the clerk's side at reception. Only the four staffed computer desks carry this equipment. The [mouse and mat](../../src/world/DepotInput.js) are fixed scenery.

The [M100 specifications](https://www.logitech.com/en-us/shop/p/m100-usb-mouse) agree with the existing 113 × 62 × 38 mm case. In the [top view](https://resource.logitech.com/content/dam/logitech/en/products/mice/m100/gallery/m100-charcoal-gallery-1.png) the case spans about 450 pixels in length. The break between the two buttons ends about 238 pixels from the nose, roughly 60 mm. The [side view](https://resource.logitech.com/content/dam/logitech/en/products/mice/m100/m100-charcoal-desktop-feature-5.png) shows the low strain relief and dark return below the upper shell. Compare the satin finish and rounded tyre in this [photograph](https://commons.wikimedia.org/wiki/File:Computerhardware_und_Peripherie_20240203_HOF07057_RAW-Export.png). The [Studio mat](https://www.logitech.com/en-us/shop/p/mouse-pad-studio-series.956-000035) gives a 230 × 200 × 2 mm reference for the fine polyester face over rubber. The casing sections, tyre profile and weave are estimates drawn from these views.

- [x] Inspect the 3840 × 2160 mirrorless view at x = 1996, y = 822, width 540, height 480. The old split faded into a hairline towards the heel. A ray check found 184 of 436 wheel vertices inside solid plastic, including duplicated cap vertices. The revised wheel has a rounded 7.3 mm tread, a shallow grooved face and a wider pocket below the cover. All 9,360 radial clearance samples passed, with a minimum of 0.20 mm. Check the continuous crown beyond the hinge from the side.
- [x] Check the four desks in both orientations. The mat leaves 17.5 mm between its binding and the keyboard. Its 2 mm face meets the sole and the 2.15 mm raised rim clears the cord. The lead clears the stand by at least 8.7 mm and the keyboard lead by 10.9 mm in the sampled paths. A smoother bend reaches below the grommet cap. The [input tests](../../tools/qa/depot_input.test.mjs) check the split, wheel sweep, support, cable ends and shadow sampling.
- [x] Isolate the old mat's 93 × 75 contact chart. One sample covered about 2.3 mm, enough for a visible staircase at the heel. At eight pixels per texel the cloth's four diagonal samples at ±0.61 texel reduced the 99.5th percentile of the direct shadow gradient from 0.111 to 0.059. Mean blockage stayed within 0.0001. This comparison uses the old chart at fixed scale. The filter tapers to the centre sample near the rim.
- [x] Count 4,972 triangles per station for the case, wheel, relief, lead and mat, up from 2,424. The four desks add 10,192 triangles together. All four fabric tops share one office batch and one 128² texture with mipmaps, about 85 KiB. The added colour lookup and three extra contact lookups apply to the cloth only. The keyboard is unchanged.
- [ ] After rebuilding the light and contact data, repeat the native view. Check the tyre against the slot, the shadow at the heel, highlights across the hinge and the cord crossing the binding. Also check for shimmer on the approach at 1080p.

```sh
node --test tools/qa/depot_input.test.mjs tools/qa/depot_office.test.mjs
node tools/qa/map_photo.mjs depot keys --poses=tools/qa/scale_views.json --native=2160 --camera=mirrorless
```

## Real references and pixels

- [Antwerp North signal box](https://commons.wikimedia.org/wiki/File:Antwerpen_Noord_seinhuis.jpg) and [Bohumín dispatch](https://commons.wikimedia.org/wiki/File:Bohumin_US_20080803.jpg) show dark tracks, grouped indications and small stretches of active colour. The empty work surfaces allow a paper handoff. The screens don't all point down the aisle.
- [Operator desk](https://commons.wikimedia.org/wiki/File:PC-Arbeitsplatz_fast_horizontal.JPG), [marine radio](https://commons.wikimedia.org/wiki/File:Maritime_VHF_Sailor_type.jpg) and [bill of lading](https://commons.wikimedia.org/wiki/File:Connaissement_conteneur.JPG) informed the direction of reading, cable exits, cradle, legible field hierarchy and the distinction between a signature and a release stamp.
- [Modern loading dock](https://commons.wikimedia.org/wiki/File:Modern_loading_dock.jpg) and [empty warehouse](https://polyhaven.com/a/empty_warehouse_01) separate the height of a freight gate from a pedestrian door. White-hot daylight is concentrated at openings. Compare the narrow shadow under a lip to the wide falloff across the floor.
- A [typical 24 inch business display](https://www.dell.com/en-us/shop/dell-pro-24-plus-monitor-p2425h/apd/210-bmgh/monitors-monitor-accessories) has a matte IPS panel rated at 250 cd/m², a 0.2745 mm pitch and a wide viewing cone. [EIZO's gamma examples](https://www.eizo.com/library/basics/lcd_display_gamma/) show the change in dark tone separation when transfer functions differ. Here the canvas stores sRGB artwork. Three decodes that texture before lighting and the renderer maps the result for display once.

For one comparison, measure Y′ = 0.2126 R + 0.7152 G + 0.0722 B in 8-bit photo values. Coordinates below use the 2592 × 1944 Antwerp original, top left origin, last pixel excluded. The left and right edges of each rectangle are inside the bezel.

| Patch | Pixels (left, top) to (right, bottom) | p05 | p50 | p95 |
| --- | --- | ---: | ---: | ---: |
| Unlit panel | (2255, 840) to (2442, 1212) | 20 | 26 | 33 |
| Blue terminal | (1103, 676) to (1414, 826) | 45 | 50 | 147 |
| Track display at right | (1497, 763) to (1831, 1068) | 45 | 54 | 148 |
| Track display at left | (434, 567) to (613, 774) | 49 | 63 | 192 |
| Paper on desk | (627, 1388) to (944, 1460) | 196 | 207 | 214 |

A previous game capture at 1088 × 612, 60° horizontal, gave 18 / 59 / 228 at (348,274) to (761,433) in the dispatch terminal. The blacks read nearly as dark as the bezel and white glyphs shone above the rest of the desk. The revised material uses a dark dielectric face, roughness 0.345 and a separate emissive map. Emission rolls off with the viewing angle while room reflections remain visible. Gloss and gain are artistic choices. The reference and game have different illumination and exposure, so the numbers are checks on relative contrast, with no conversion to absolute light units.

## Checks to repeat

- [x] Inspect arrivals, working and reverse angles, the stair, the lower and upper doors and both ends of the parcel lane. Review close-ups of the printer, release copy, monitor, briefing sheets and switch display.
- [x] Check the normal controls through the doorway and up to the landing. Fire through the stair glazing. Compare the count of broken panes before and after the burst.
- [x] Exercise the material hook and the checks for records, paperwork, desk layout and seating.
- [ ] Inspect the updated archive, screen and counter faces at standing and lower eye heights. Compare rain, full daylight and the new camera profile.
- [ ] Recheck the baked lighting, visibility, collision and the final continuous walk.

```sh
node --test tools/qa/depot_office.test.mjs
node tools/qa/workplaces.mjs depot entrances canopy checkin clerk wayOut stairDoor topLanding
node tools/qa/workplaces.mjs depot monitor monitorSeated monitorSide control radio parcelBoard --zoom
node tools/qa/workplaces.mjs depot files logbook handover cup printing driverCopy power --zoom
node tools/qa/traverse.mjs checkin --stride=10
node tools/qa/traverse.mjs stairs --stride=10
node tools/qa/traverse.mjs breach --time=day --stride=8
```

## Marks that earn their space

Walk in along the canopy line. There used to be five exterior labels and 18 more room labels inside, even where a wall had no entrance. Two [small plates](../../src/world/DepotSigns.js) now do the work. The 560 × 123 mm plate sits on the check-in fascia. From the public counter the 224 × 79 mm staff plate is beside the jamb at a centre height of 1.536 m. Follow the driver back to the street and the clerk to the stairs. The 1.16 × 0.508 m sheets in Dispatch and Briefing are operating diagrams. Only Dispatch carries the handwritten change.

Each of the five ways out has an illuminated insert facing the people leaving. A 342 × 201 × 44 mm housing replaces the 760 × 300 × 90 mm box. [OSHA 1910.37(b)(7)](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.37) gives a useful scale reference of 152.4 mm letters and 19.05 mm principal strokes. The insert uses 154 and 20 mm respectively. The [US Access Board sign guide](https://www.access-board.gov/ada/guides/chapter-7-signs/) illustrates the benefit of placing a plate beside the opening where a person can read it. Those are design references for a fictional yard. No accessibility or life safety certification is implied.

* Follow the route sheet to **06 PARCELS**. This identifies the building. The two **07 RECEIVING** faces address separate approaches to the same hall. The shutter beneath gets no additional building number.
* Inspect both sides of each rack at picking height. The old label appeared five times over about 1.6 m of white paper. Each of the twelve positions from A11 to B32 now has one 105 × 46 mm label on either side with the same Code 39 payload. Check the quiet margin and the recessed shelf below the cartons.
* Inspect the lip of the dock from the side. A 76 mm strip along the 5.8 m edge replaces the 180 mm strip. The tape now repeats at a constant physical pitch with 45° cuts, including partial repeats at the ends. Across the yard, removing marks without a corresponding step or hazard reduces the count from 45 to 31 and their bounding area from 9.93 to 3.61 m². The transfer hall alone went from 26 to 14. The 33 decorative wall tags are gone.
* Walk through an open container. At its mouth a board is recessed 1 mm below the threshold. The steel at each end of the frame stands 1 mm proud. From prone, look back at the top return. Previously the flush underside fought the header. The same extended survey of 525 eyes went from 97 visible overlapping face pairs across Depot to seven remaining at these headers, then zero. Include the [precast returns](DEPOT_BARRIERS.md) and [air controls](DEPOT_AIR.md) on the way back.

The [plate check](../../tools/qa/depot_plates.mjs) checks backing and a clear approach across the printed face. It reports four office faces including the two diagrams (1.264 m²), ten freight faces (2.268 m²) and separately checks all five exit housings. These are printed surface areas, independent of camera angle. Shelf stickers, control legends and packing slips have their own tests.

```sh
node tools/qa/depot_plates.mjs
node tools/qa/map_overlap.mjs depot --extended --check
node --test tools/qa/depot_{office,freight,barriers,corners}.test.mjs tools/qa/decal_atlas.test.mjs
```

## Warehouse shutter from both approaches

The modern loading dock photo above shows why an incoming driver needs a distinct dock identifier. At this opening the large 07 and bars repeated on both faces of a movable curtain. With 166 texels per metre across the laths and 19 per 105 mm course, each mark spanned roughly 1.20 × 0.77 m across the digits and 4.82 m including the bars. The paint and its raised outline have been removed. The descending edge keeps its contrasting stripe. The rubber seal still marks the 3.58 m clearance.

- [x] Compare two Blender 4.3.2 exports of the plain curtain. The authored sRGB values after weathering averaged (64.4, 91.7, 100.4) in the laths. Linearizing them before writing to a byte image produced decoded WebP means of (13.8, 27.7, 33.3). Writing sRGB once produced (64.2, 91.9, 100.5). Across all channels of the 1024 × 512 sheet the mean absolute 8-bit error fell from 57.30 to 4.18. These measure the texture before lighting.
- [x] Run the [generator](../../tools/blender/build_bay_shutter.py) and clean the end caps. Compare all 2,370 indexed corners to the old 790-triangle GLB. Largest coordinate change was 0.000112 mm, with unchanged UVs, tangents, normals and packed roughness and metallic texture. Vertex welding used 1,369 records instead of 1,370. The regenerated file grew from 170,652 to 217,068 bytes.
- [x] Decode the shipped WebP in the [shutter test](../../tools/qa/depot_shutter.test.mjs). The cream ink test dropped from 7.54% of the lath patch to zero. In the lower strip 43.8% of the pixels classify as yellow and 47.2% as dark. The remainder includes scuffs, rivets and softened edges.
- [ ] Check the outside and inside of the opening after relighting. Check the material under the rain hood, the jambs against the wall and whether the stripe is confined to the lower rail at a distance.

```sh
blender -b --factory-startup --python-exit-code 1 -P tools/blender/build_bay_shutter.py
node tools/perf/clean_prop_faces.mjs --write bay_shutter
node --test tools/qa/depot_shutter.test.mjs
node tools/qa/map_photo.mjs depot warehouse eastcourt --native=1080 --camera=mirrorless
node tools/qa/map_photo.mjs depot eastBay westBay --study --native=1080 --camera=mirrorless
```

## Light in Repair and Parcels

The strip lights over both sheds used to draw bright rectangles without lighting the receiving floor. Each of the six diffusers in each bay now contains one logical light. The existing pool still limits active lights to 2, 4, 6 or 8 by quality. The ray-traced lamp visibility in the contact atlas accounts for the partition, roof and walls. A low preset can still drop a contribution as another light enters the pool.

The source sits 720 mm below each roof. Both floors are 36 mm above the yard. The intensity scales with height to the power 1.7 and the cutoff is 1.56 times that height. This keeps the direct contribution under a strip close to 0.55 in renderer units for both roof heights. These numbers describe the game's attenuation model.

I compared Action captures at 1920 × 1080 from the same poses, before and after enabling the strips. Jobs `1797777760202` and `1797779157106` use a 95° field of view and clear daylight. The table measures the median of 0.2126 R + 0.7152 G + 0.0722 B on 8-bit display pixels. The rectangle runs from the first point up to the second with an exclusive right and bottom edge.

| View | Rectangle in pixels | Before | After |
| --- | --- | ---: | ---: |
| Repair floor | (688,847) to (1510,1077) | 52.5 | 76.7 |
| Repair entrance wall | (35,315) to (364,976) | 32.9 | 31.0 |
| Parcels interior through the open gate | (937,491) to (1335,693) | 43.9 | 63.5 |
| Brickwork beside the gate | (0,0) to (770,1080) | 34.9 | 35.3 |

For the full east and west yard frames, the mean absolute display luma change was 0.07 and 0.36 levels. This checks for broad spill at these viewpoints. No single pair can rule out light leaking at every seam. The fixture test casts rays through both faces of each diffuser and checks direct attenuation at the slab.

```sh
node --test tools/qa/depot_bakes.mjs tools/qa/depot_soffit.test.mjs
node tools/lighting/contacts.mjs --check depot
node tools/qa/map_photo.mjs depot --study --native=1080 --camera=action
```

## The view beyond the yard

Stand beside shutter 11 and look south along the receiving lane. A flat disc used to hang over the far pipe bridge. Its apparent width was about 94 pixels in the 1920 × 1080 frame. The water tank and the three grain bins had the same construction error. Each roof started at the narrow radius, leaving most of its shell open to the sky. The [storage geometry](../../src/world/DepotStorage.js) now starts each roof at the full eave radius, with the roof and shell divided at matching angles.

- From ground level at the south wall, trace the load of the water tank through its flared support into the concrete shaft. The steel shell is 11 m across. The shallow roof rises 1.25 m to a height of 27.5 m. [CST’s elevated tanks](https://www.cstindustries.com/product/elevated-water-storage-tanks/) show this combination of steel vessel and concrete pedestal.
- From the east bridge, look towards the three bins. A lift outside the middle bin feeds two enclosed conveyors above the outer inlets. The roofs rise 1.88 m over a 3.24 m run, about 30°. The 7.2 m diameter and 22 m eaves fit within the ranges published for [Brock commercial bins](https://brockgrain.com/brock-product/everest-commercial-grain-bins/). The dimensions and arrangement are choices for this yard.

| Looking up from the south wall | Looking out from the bridge |
| --- | --- |
| [![Water tank shell meeting its concrete pedestal](../screenshots/depot/tankGround.webp)](../screenshots/depot/tankGround.webp) | [![Three roofs under the two conveyors](../screenshots/depot/grainBridge.webp)](../screenshots/depot/grainBridge.webp) |

At the [original 95° view](../screenshots/depot/eastBay.webp) the overhead pipe hides the middle of the tank. The upper arc remains visible above it. Walk to the south wall to check the continuous shell in the left image. These structures are scenery outside the playable perimeter. A player can move around the containers screening each exit. The concrete perimeter stops rounds, and the invisible player barrier above it lets shots through. This keeps the line of sight from the bridge and receiving lane clear of spurious impacts.

The [roof test](../../tools/qa/depot_storage.test.mjs) samples 48 directions around each of four vessels. Each direction includes a point 6 mm below the seam, another 6 mm above and three more up the slope. The [boundary test](../../tools/qa/depot_bakes.mjs) checks all four walls and both long shots. The three closer inspection angles use 60° or 65° horizontal fields of view. The standard receiving view uses 95°.

```sh
node --test tools/qa/depot_storage.test.mjs tools/qa/depot_bakes.mjs
node tools/qa/map_photo.mjs depot --joins --poses=tools/qa/depot_skyline.json grainBridge tankGround grainNorth --native=1080 --camera=action
```
