# Depot freight door hardware

## Checklist

- [x] Inventory the loaded boxes and check how the end frames, door hinges and print are oriented.
- [x] Compare the two closed-door photographs and the open containers. Inspect the individual hardware shapes.
- [x] Seat the gear on the actual pressed panels and connect the hinge straps to the fixed posts.
- [x] Separate the cam on the rod from the keeper on the frame. Check both positions of each leaf.
- [x] Check the handles, straps, bearings and clearances at player height.
- [x] Recess the fittings behind the casting plane and test the sweep of both the gear and the hinges.
- [x] Verify the stencil clearances, run the freight tests and measure draw cost.
- [x] Measure the lit handle silhouettes in the two matched 1080p cameras. Check the open leaf and sill at standing height.
- [x] Cross-check those apparent sizes and the bearing seats at native 2160p.
- [x] Compare head profiles, seat the shallow crowns and check the resulting triangle count.
- [x] Compare the 4K plate with real freight IDs. Check printed mass, seam placement and date for every unit.
- [ ] Repeat the door and sill captures after lighting the new load table and ID strips.
- [ ] Check the remaining 2160p close-ups of the pins, keepers and reverse of the open leaf.

## Reference measurements

I compared the `seal`, `cargoEnd` and `inside` views from `1797757727171_maps_depotPhoto1080` with the [white WTPU freight box](https://commons.wikimedia.org/wiki/File:Container_%E3%80%90_22G1_%E3%80%91_WTPU_010097%281%29---No%2C1_%E3%80%90_Pictures_taken_in_Japan_%E3%80%91.jpg), the [red LSCU container](https://commons.wikimedia.org/wiki/File:Container_01_KMJ.jpg) and the [open ends in Copenhagen](https://commons.wikimedia.org/wiki/File:Containers_ContainerCare_Copenhagen.JPG). The outside of each door carries its own rods and handles even when it swings to the side. The steel receiver on the sill stays on the frame. A bare hinge pin beside a separate flat strap leaves a conspicuous break at an oblique angle.

I rectified the door end in each closed photograph to a nominal 2,438 × 2,590 mm rectangle. Starting at the upper left and working clockwise, my image corners in pixels were (137,271), (885,176), (915,1503), (158,1411) in the 2,560 × 1,748 WTPU picture and (61,73), (504,45), (506,617), (68,566) in the 854 × 654 LSCU photograph. Each measurement is approximate. The source images are soft and the hardware sits forward of the plane used for rectification.

| Feature | WTPU | LSCU | Earlier Depot | Revised Depot |
| --- | ---: | ---: | ---: | ---: |
| Hinge spacing down one side | 696–700 mm | 693–713 mm | 690, 530, 670 mm | 663, 662, 663 mm |
| Height of handle section | 28 mm | 25 mm | 34 mm bar and 42 mm grip | 23–26 mm grip, 29 mm root |
| Height of retainer at handle | 119 mm | 113 mm | 82 mm | 116 mm |
| Height of short bearing | 45 mm | 32 mm | 57 mm | 38 mm |
| Rod centres within a leaf | 410 mm | 454–458 mm | 642 mm | 450 mm |
| Handle height above the base | 561–570 mm | 444–654 mm | 848 and 1,006 mm | 504 mm |

The [dry box parts photographs](https://containerparts.co.uk/dry-box-parts-for-shipping-containers/) show the longer pressed straps at the ends, a short saddle with two feet, a forged offset handle, a forked cam and a separate receiver. The [Hapag-Lloyd example](https://www.hapag-lloyd.com/en/services-information/cargo-fleet/container/20-standard.html) gives a clear opening 2,340 mm wide by 2,292 mm high. All geometry is original.

## What changed

The loaded map has 38 closed and six open units. On the closed end, the observer faces the container's local −X axis. The right leaf carries the serial and weights. The left leaf has the approval plate. In both poses the hinge centres sit at local X 3.012 m and Z ±1.180 m. The barrels and paired welded lugs stay on the corner posts. The painted straps step over each post before tapering down onto the pressed panel. Their spacing is a little tighter than in the photographs to keep all four feet on flat steel.

The six open units used to shorten the rods and carry the keeper blocks away with the leaves. Now the same 32 mm rods, bearings, handles and forked cams travel with each leaf. Four receiver fingers stay at the head and four at the sill. Closed forks straddle those fingers. Two fasteners hold each short middle saddle and four hold each long end saddle.

The first revision left 36 mm of hardware projecting beyond the corner castings. Moving the whole leaf inward would have shifted the hinges and the open door. Instead, I kept the pin centres and the 31 mm press depth, set the outside flats 12 mm forward of the door datum and carried the reverse folds through to the inside of each open leaf. The exposed skin is 2 mm thick. The transverse head and sill retain their inboard seats. The first narrow jamb exposed a hole at grazing incidence, so the final L section includes a backing leg. All closed gear now sits at least 0.5 mm inside the 3.030 m casting plane.

The two rods on each leaf are 159 and 609 mm from the seam. I used the white WTPU arrangement of two levers pointing outboard together. The bent grip is 6.5 mm thick with 35 mm of hand clearance. The outboard serial occupies 344 × 274 mm, retaining its earlier height and bringing the aspect ratio close to the 116 × 92 source rectangle. The loading table also moves outboard. The approval plate sits one pressing higher so it clears the working handles.

## Checks

- All 18 tests in the door, freight and corner suites passed. The door tests cast rays through the actual triangles with the frame rotated and raised one container. Both door states, end beams, panel seats, fork gaps, grip thickness and pins are covered. For each triangle in the three door and two side markings a ray from the centre measured the expected 1.8 mm spacing from the steel.
- A one-degree sweep checks the mechanism from locked to released and then opens the leaf through 90°. This is a geometric check of two static poses. No gameplay, colliders, navigation, animation or interaction changed.
- All 54 Depot lane runs at 60 Hz passed over 174,139 frames. Navigation remained `e01af329`. The visibility target set after shadow consolidation and draw preparation stayed at 380 entries with hash `787418d6`.
- I checked both shapes in untextured 1920 × 1080 projections. At 265 mm along the outer handle on the left, the projected height of its front face dropped from 25.0 to 10.6 px in `seal`, 12.7 to 7.0 px in `cargoEnd` and 62.0 to 19.9 px in `doorGrip`. Moving the handle lower and farther outboard also changes its angle to the camera.
- The first threshold camera overlapped a collider. The corrected `doorSill` faces down at the four fingers on the frame. All twelve camera positions below pass `Player.canStand()`. Separately, a 525-position sweep around the old `cargo` camera found a stable position at (36.4, 0, 11.64) with the same aim point. All 25 samples in a 200 × 200 mm square passed the standing check.

| Sweep measurement | Smallest sampled margin |
| --- | ---: |
| Strap engaged with barrel | 0.395 mm overlap |
| Strap clear of fixed post | 0.5 mm |
| Catch lifted past lower cradle | 0.96 mm |
| Rotating clevis clear of panel | 2.48 mm |
| Cam clear of header | 1.31 mm |
| Cam hub clear of receiver | 2.31 mm |
| Released fork clear of receiver during swing | 6.59 mm |

| Geometry or workload | Earlier | Revised |
| --- | ---: | ---: |
| Hardware triangles per closed / open box | 1,472 / 1,472 | 1,952 / 2,000 |
| Hardware triangles over all boxes | 64,768 | 86,176 |
| Static level triangles | 592,917 | 616,221 |
| Static geometry bytes | 32,437,266 | 34,188,594 |
| Detail material batches | 8 | 8 |
| Prepared detail draw ranges over 20 views | 309 | 309 |
| Detail triangles over those prepared ranges | 1,186,041 | 1,243,797 |
| Single-range fallback triangles over 20 views | 2,623,686 | 2,806,742 |

The first pass used 2,392 triangles per unit. Simplifying the castings and fasteners and dropping buried faces saved 19,072 triangles over that version. The final change adds 3.93% to the static level and 4.87% to submitted detail triangles in the prepared sample. The level still has 172 meshes. `map_detail` found no bad normals, collapsed UVs on visible triangles or lost geometry. The prepared sample uses `consolidateStaticShadows` and `prepareDrawRanges` on the loaded Depot. For the standard map and inspection cameras at 66° and 19° vertical fields of view it sums the lengths returned by `drawRuns` for in-frustum detail meshes. These counters describe geometry only. Frame timings depend on the renderer and hardware.

## Matched in-game views

The earlier run `1797757727171_maps_depotPhoto1080` used build `1797760281212`. The next run `1797761686063_maps_depotPhoto1080` loaded build `1797770835191`, which already contained the final rod spacing and recessed hardware. Both used High, Mirrorless, clear daylight and native 1920 × 1080. The two standard views retained their exact standing eye positions, aim and 95° horizontal field of view.

| Camera | Standing eye (m) | Front face, earlier → revised | Lit silhouette, earlier → revised | Angle at the eye, earlier → revised |
| --- | --- | ---: | ---: | ---: |
| `seal` | (37.16, 1.67, 15.50) | 25.0 → 10.6 px | 31.2 → 14.7 px | 1.99° → 0.85° |
| `cargoEnd` | (38.51, 1.67, 14.18) | 12.7 → 7.0 px | 14.2 → 8.6 px | 0.89° → 0.51° |

The front face is the projected height of the steel. The lit silhouette includes the underside and blended edge pixels. I projected a 36 mm wide strip across each grip, sampled 49 columns and took the median of each colour channel across the strip. A scan in 0.25 mm steps found both crossings halfway between the grip's and panel's median redness, measured as `(R−G)/(R+G+1)`. The angle is between the two camera rays through those crossings. Pixel widths are estimates, especially at the more distant camera.

At both distances the two handles remain separate from the bearing feet. The close view distinguishes the handle pivot from the retainer over the grip. The open-door view shows the bearings against each pressing and the four receivers remain on the sill. All six revised cameras passed the standing and native-resolution checks. This run used a 57° `doorGrip` at (36.91, 1.67, 15.56), so its measured 26.5 px silhouette is specific to that view. The tighter 54° camera below is for follow-up inspection.

At 3840 × 2160, `1797761686198_maps_depotPhoto2160` on build `1797771069431` repeated `seal` and the same 57° `doorGrip`. The silhouettes measured 28.1 and 52.5 px, or 0.81° and 0.82°. The largest difference from 1080p was 0.04°. The side view showed the strap meeting the barrel, and the open leaf showed both bearing feet seated. The small four-sided heads still looked pointed and square. These captures predate the head revision below.

## Fastener seats

The [loose bearing plates](https://containerparts.co.uk/wp-content/uploads/2024/03/door-locking-hardware-remove-back-ground-F-3.jp_.jpg) have mounting holes about 15% of the distance between their centres, roughly 10 mm on our 68 mm spacing. On an [installed door](https://www.containercontainer.com/wp-content/uploads/2025/02/weights-cropped-1.jpg) the heads look about half to two thirds as wide as the rod. There is a broad face and a short rounded edge. Perspective and image softness limit the measurement. I chose diameters of 16 mm on the pivot, 17 mm on the bearings and lower catch and 18 mm on the upper catch.

I compared untextured versions under the same directional light at the native 2160p camera transforms. A plain hex head left an abrupt change in light at its edge. A straight wall with a separate chamfer took 28 triangles per head. The peened head uses eight points seated 0.32–0.36 mm into the fitting, four at the crown and a darker rim. It stands 3.68–4.14 mm proud. The return shares the existing metal material.

| Head profile | Triangles per head | Added triangles across 44 units |
| --- | ---: | ---: |
| Previous pointed heads | 4 or 6 | 0 |
| Flat hexagon | 16 | 27,104 |
| Hexagonal wall and chamfer | 28 | 54,560 |
| Shallow peened head | 14 | 22,528 |

The [seating test](../../tools/qa/depot_fasteners.test.mjs) checks the exposed crown and supporting steel under every rim vertex, 832 points across the closed and open fixtures. All 21 fastener, door, freight and corner tests passed together. The head comparison uses a later Depot build than the original spacing study. With only the heads changed, the 20 prepared views went from 294 to 302 ranges and 1,242,987 to 1,256,831 submitted detail triangles. The single-range fallback went from 2,784,970 to 2,977,482. The merged detail buffers added 1,453,024 bytes including the extra vertices at texture seams. Both runs retained eight detail batches and 383 visibility targets with hash `406cc531`.

## What a driver can read

The old panel occupied 289 × 201 mm. From the approach it resembled a large white notice. At 3840 × 2160 in `doorGrip` it was easy to see that all three of the lower rules were empty. The [BIC guide](https://www.bic-code.org/csc-combined-data-plate/) separates the safety section from other approvals and identifies the unit, date, test loads and weights. The new 218 × 132 mm panel has a separate safety section only. The smaller footprint removes 50.5% of the area. Its type reference, dates and inspection code are fictional. It represents a prop in a rail yard. It is not a certificate.

A 436 × 264 pixel field holds the two permanent parts of the engraving. A 178 × 23 pixel inset occupies spare space under each side stencil. This prints a date and that box's exact number, including the check digit, at the same height on both open and closed leaves. The dark strip sits between two shared edges. Four corner rivets have separate crown and seat values. The whole sheet stays 2048 × 1024 with a single shared material.

The [loading marks photograph](https://www.containercontainer.com/wp-content/uploads/2025/02/weights-cropped-1.jpg) and [container handbook](https://www.containerhandbuch.de/chb_e/stra/stra_03_05_00.html) show numbers grouped in pairs with metric figures above imperial ones. The red LSCU end has a compact two-column treatment outboard of the rods. Gross, tare, net and capacity now occupy two 340 × 240 mm paint fields on that side. Both end before a pressing turns away from the viewer. The figures use conventional rounded loads. Subtracting the 2,350 kg tare from 30,480 kg gives 28,130 kg of cargo. The pounds column balances to the nearest ten.

The [door test](../../tools/qa/depot_door.test.mjs) checks every ID row, the margins from the next print area, the two join lines and triangle contact with the steel in both configurations. The revisions add six triangles per unit, 264 across the yard, with no additional draws. The four-corner plate and two rows of paint share the same 1.8 mm separation as the previous labels.

## Reproduction

```sh
node --test tools/qa/depot_door.test.mjs tools/qa/depot_freight.test.mjs tools/qa/depot_corners.test.mjs tools/qa/depot_fasteners.test.mjs
node tools/qa/map_detail.mjs --profile depot
node tools/qa/depot_lanes.mjs
```

For a fresh native capture, save the following camera list as `/tmp/depot-doors.json`. The final field in each row is the horizontal field of view in degrees. The standard `seal` and `cargoEnd` views are built into `map_photo`.

```json
{"depot":[
  ["doorGrip",36.85,0,15.56,36.02,0.54,15.59,54],
  ["doorSide",36.53,0,16.82,36.01,1.5,15.96,55],
  ["doorOpen",24.02,0,-13.35,24.78,0.94,-13.68,80],
  ["doorSill",26.03,0,-13.93,26.05,0.14,-13.02,77],
  ["doorFront",38.61,0,15,36,1.29,15,94],
  ["doorPin",24.17,0,-13.56,24.81,1.634,-13.07,39],
  ["doorFace",36.64,0,16.01,36.02,1.63,16.09,45],
  ["doorCam",36.68,0,15.50,36.03,0.13,15.53,46],
  ["doorSeal",36.75,0,14.46,36,1.91,14.31,69],
  ["doorBack",25.56,0,-13.93,24.85,1.43,-13.47,79]
]}
```

```sh
node tools/qa/map_photo.mjs depot seal cargoEnd doorGrip doorSide doorOpen doorSill doorFront doorPin doorFace doorCam doorSeal doorBack --poses=/tmp/depot-doors.json --native=1080 --camera=mirrorless
```

Compare the closed hinge in `doorFace` to the swung one in `doorPin`. Look for a sliver of daylight where the strap meets the pin, clipping over the post in `doorSide`, and shadows stranded at old fastener positions. Compare the rod spacing and the lettering in `doorFront` and `doorSeal`. At `doorGrip` and `doorCam`, look under the levers at the catch and the cams around the receiver fingers. Confirm that `doorOpen` and `doorBack` show the two sides of a single sheet, then check the four exposed fingers at `doorSill`.
