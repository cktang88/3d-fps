# Repair bay air supply

## Field checklist

- [x] Identify the pressure source, the operator's side of the wall and the space available beside the starter cabinet.
- [x] Read the regulator, gauge and coil drawings. Compare the old face to the hardware photographs.
- [x] Connect the wall drop, open stop valve, regulator body, drain and tool end. Check their supports, maintenance access and clearances.
- [x] Verify the scale in the atlas, the reading under the pointer and the profile of the bezel from the side.
- [x] Check the hose around the bumper and the tangents into both fittings.
- [x] Recheck the route, batches, detail cost and player camera placement.
- [x] Check the contact and daylight data against the first replacement.
- [x] Review the five lit views in `1797759652302_maps_depotPhoto1080`.
- [x] Measure the grip, guard openings and grain against the hardware photos and the 1080p frames. Verify the revised assembly and repeat the lane and rendering checks.
- [ ] Check the next lighting keys and repeat the five lit views with the revised grip, windows and lip.

## Existing installation

In `1797753689299_maps_depotPhoto1080`, [regulator](../../tools/qa/scale_views.json) looks directly across the repair aisle at the wall from x = −40.63 m. At 1920 × 1080 and a 55° [horizontal field of view](../../src/game/FPCamera.js), the paper spanned 175 pixels and the black case 194. The seam fix kept the paper inside the dial. The face and pointer still sat on the same plane, 1 mm proud of a cylinder. That cylinder was itself sunk into a 109 × 167 mm slab. The vertical pipe entered through the spot where an operator would normally turn the pressure setting. The hose turned abruptly at the first loop.

The [workshop layout](../../src/world/DepotWorks.js) has a partition between the aisle and the closed service space. The adjacent starter operates the workshop air supply. The exterior hardware needs a wall penetration from that supply, independent isolation for this branch, support for the regulator and an accessible parked coupler. The filter needs room below the drain for service. The bumper face is 138 mm from the wall.

## Reference measurements

| Source | Observation used here |
| --- | --- |
| [SMC modular filter regulators](https://content2.smcetech.com/pdf/AW.pdf#page=9), photos on pp. 1 and 3 | AW40 measures 70 mm across and 239 mm tall. The inlet axis sits 92 mm below the top. Opposed ports feed the filter and the gauge takes a separate front port. A ridged adjusting knob sits above a slotted bowl guard. |
| [WIKA 213.53](https://www.wika.com/media/Data-sheets/Pressure/Pressure-gauges/ds_pm0212_en_co.pdf#page=10), face photo on p. 1 | The centre back G ¼ NS 50 variant has a 55 mm outside rim, 30 mm case, 56 mm overall depth and 14 mm wrench flats. The photo shows a bright rounded fold, recessed paper, two fixing heads, a pointed black hand and a short broad counterweight. |
| [SMC polyurethane coil tubing](https://content2.smcetech.com/pdf/TCU.pdf) | The single TCU1065 coil has 10 mm outside diameter, 6.5 mm bore and a 52 mm coil diameter. Straight tails keep the connections out of the turns. |
| [VHK finger valve](https://content2.smcetech.com/pdf/VHK.pdf#page=4) | The two threaded ⅜ inch ends use 19 mm flats. A small finger tab lies along the open branch. The drawing gives 88.6 mm over the threads. The shoulders hide the ends. |
| [KQ2 push fitting](https://content2.smcetech.com/pdf/KQ2.pdf#page=18) and [KK check socket](https://content2.smcetech.com/pdf/KK.pdf#page=11) | KQ2H10-03S projects 22.5 mm from the port. The KK4S-10H coupling has a 28 mm body, a 65.2 mm overall length and 21 mm of tube engagement. |
| [Compressor station with receiver](https://commons.wikimedia.org/wiki/File:Kompressorstation_mit_Druckluftspeicher.jpg) | The delivery pipe is carried overhead. Elbows change its direction close to the wall, with thicker cast ends at the threaded joints. Gauges read out toward the person reaching the controls. |

The dimensions guide original geometry. The drawings and product images are references only.

## What the operator can see

The compressor itself remains behind the closed tool store. At y = 2.730 m a 17.2 mm pipe comes through the 530 mm partition above the gauge. A pressed collar, two clips and a steel neck bracket carry the branch. The left elbow turns the line past the isolation tab to the [regulator](../../src/world/DepotControls.js) at y = 1.747 m. A fluted grip above the lock collar sets the pressure. A short inspection window under the case exposes the filter. Taller openings either side of it give a view of the bowl. Its drain ends at 1.600 m, 403.5 mm above the top of the folded rail. The switches, valve and air line are fixed scenery.

The G ¼ gauge screws into the front of the filter. The spun lip rolls back toward the body. The dial sits 4.25 mm below its outer edge. Light falls directly on the printed paper. A black hand tapers from 1.48 to 0.44 mm across and ends 19.3 mm from the spindle. The opposite end broadens into a flattened weight. The scale runs clockwise from 135° to 405° in image coordinates, so 305.1° reads 6.3 bar. At this setting the hand just crosses the edge of the numeral six. The two fixing heads below the hub remain visible.

The [printed face](../../src/world/DepotDetail.js) uses a 256 × 256 patch in the empty area between the service and clearance signs. All 38 vertices, including the repeated final one, lie within 126 texels of (160,480). Moving the hand out of the texture lets it sit above the paper when viewed past the valve. The material on the scale is the same room-lit stock used on the starter legend. Satin castings, brushed metal on the bezel and an untextured polymer finish on the hose prevent the broad weathering scan on general steel from crossing small moving parts. There is no separate transparent window draw.

The hose leaves the push fitting along its axis. The 16 turns have 15 mm pitch and lie in front of the wall. The free end leaves the winding along the same horizontal tangent and returns in a loop to a clip holding the check socket by its neck. The operator can pull it out toward the aisle and reach the locking sleeve. Both collets contain 21 mm of straight tube. The centreline is 3.072 m long. Over 2,401 equally spaced centreline samples the minimum clearance between full turns was 4.86 mm after allowing for the tube diameter. The nearest sampled tube vertex within 5 mm of the rail's height range cleared its face by 32.9 mm.

I checked the bend radii using circles through consecutive centres on the tube meshes. The elbows measured at least 17.42 mm against 11.6 mm material radius. A first spline had an inside fold at dense sampling. Cubic quarter circles keep the inside open. The hose itself measured at least 20.68 mm on the submitted mesh against a 5 mm tube radius. At 2,401 centreline samples the minimum was 15.8 mm where the last turn leaves the winding.

## Checks and rendering cost

Run from the project root.

```sh
node --test tools/qa/depot_office.test.mjs
node tools/qa/depot_lanes.mjs
node tools/qa/map_detail.mjs --profile depot
```

All 13 [office and workshop tests](../../tools/qa/depot_office.test.mjs) passed. The tests project the markings back to the source sheet, trace the pointer and rim from the aisle and check that the bends remain open. Across 596 rays following the pipe, outlet and parked socket the nearest surface was always at least 126.39 mm from the wall, beyond the pipe centreline at 122 mm. All 54 Depot lane runs completed at 60 Hz over 174,139 frames on navigation mesh `e01af329`.

### First installation and comparison with the original

I loaded the old pair of workshop files and the replacement against the same level and player code. The [detail profile](../../tools/qa/map_detail.mjs) checks the fallback draw ranges at two projections from ten cameras. I also counted the actual [index runs](../../src/world/StaticBatch.js) selected by each camera before applying the visibility mask. A run is one contiguous span of submitted indices. A material can use several in the same view.

| Measurement | Previous | Replacement |
| --- | ---: | ---: |
| Detail batches | 8 | 8 |
| Static level meshes | 172 | 172 |
| Static level triangles | 589,021 | 592,917 |
| Static buffer bytes | 32,365,020 | 32,437,266 |
| Atlas and other canvas pixels | 7,786,496 | 7,786,496 |
| Fallback triangles across 20 views | 2,618,612 | 2,623,686 |
| Detail index runs across 20 views | 303 | 309 |
| Triangles in those runs | 1,193,845 | 1,186,041 |
| Detail runs at `regulator` alone | 22 | 25 |
| Triangles at `regulator` in those runs | 81,508 | 86,032 |

Some previously distant finishes now have geometry in Repair. The extra three local runs separate the casting, polymer and stainless parts. The new runs also change which stretches of intervening geometry can be skipped in other views. This is a count of selected geometry. It does not predict the frame time. The visibility target signature was `787418d6` for both versions after consolidation, with 380 targets.

### Lighting data for the first installation

The [contact atlas](../../src/render/ContactAtlas.js) with input key `c686f51e730b7c5111844575b91a96c5` installed 87 of 87 records on the loaded level. The atlas measures 4,096 × 3,259 pixels. Coverage is selective. Within x = −40.05 to −39.77 m, y = 1.07 to 2.77 m and z = −31.36 to −30.726 m, the paint, metal, laminate and powder batches all use the neutral contact coordinate. The small workshop fittings have no baked contact detail of their own.

The [daylight volume](../../src/render/DaylightGrid.js) with input key `c62a0acd1ed55e235c17254a8d62c7de` changed 93 of the 11,290,752 reconstructed bytes relative to `a08848f198480e80a1d2e4fb06e2437d`. The maximum change was five levels. Among the eight probes surrounding the pressure dial, the mean absolute difference over the three RGBA slabs was 0.375 levels. Both input keys matched their client version tables.

## Repeating the close views

Save the following camera list as `/tmp/depot-air.json`. The first three values after each name are the player's feet and the next three specify the aim point. Each row ends with the horizontal angle in degrees. All five positions passed the player standing check on the loaded map.

```json
{
  "depot": [
    ["regulator",-40.63,0.04,-31.17,-39.97,1.72,-31.17,55],
    ["airScale",-40.36,0.04,-31.166,-39.97,1.726,-31.18,32],
    ["airOblique",-40.39,0.04,-31.65,-39.91,1.685,-31.09,48],
    ["airTail",-40.53,0.04,-30.51,-39.91,1.327,-30.89,65],
    ["airWall",-42.73,0.04,-30.79,-39.91,1.885,-30.667,68]
  ]
}
```

```sh
node tools/qa/map_photo.mjs depot regulator airScale airOblique airTail airWall --poses=/tmp/depot-air.json --native=1080 --camera=mirrorless
```

I first rasterised the workshop assembly and its actual dial atlas in isolation under a fixed directional light. In the reference pose the replacement paper spans 129.8 pixels and the rolled rim 152.9. The view past the valve shows the bracket, stem and gap between the case and body. The two lower framing checks include the whole return bend and the upper wall penetration. These checks isolate geometry from the game's lighting and exposure. The pointer read 6.30 bar in the original lit game frame and in all three isolated close views.

To measure a reading, project the 5–11 mm annulus around the spindle into the frame. The centre is x = −39.9651 m, y = 1.747 m, z = −31.175 m. Average luma along the radius in 0.125° steps from the zero mark to the end of the scale. Take the weighted centre within 8° of the darkest angle, using the drop below the 60th percentile as weight. Subtract 135° and divide by 27 to get bar. At the face plane x = −39.96325 m, compare each of the 51 ticks at radii 18.5–20.1 mm with the paper half a division either side. The old 63 mm paper needs the earlier plane at x = −39.967 m, the 7.5–13 mm pointer sample and tick radii 26.8–29.1 mm.

## Lit review and smaller hardware

The five positions passed standing checks in `1797759652302_maps_depotPhoto1080`, with a clear day, the High preset, Mirrorless camera, SwiftShader and native 1920 × 1080 output. The results below are for the first replacement. Tick contrast uses Rec. 709 coefficients on the delivered RGB codes. These values describe visibility in the image.

| Pose | Paper and lip width in pixels | Reading in bar | Median tick contrast | Ticks above 20 levels |
| --- | ---: | ---: | ---: | ---: |
| `regulator` | 129.8 / 152.9 | 6.294 | 59.64 | 51 of 51 |
| `airOblique` | 106.3 / 124.2 | 6.299 | 58.87 | 49 of 51 |
| `airScale` | 394.8 / 466.9 | 6.294 | 97.72 | 51 of 51 |

All 11 major marks cleared the threshold from each angle. The wall and tail views showed the pipe clips, supply bend, hose passing the rail and the parked socket. In `regulator` the grip at x = 898–990 and y = 312–364 had a median luma of 11.8 against 17.9 to its left. In `airScale` the two medians were 10 and 11. The dark ridges were difficult to distinguish. The guard below the case read as a solid sheet with two scratches. The grain ran horizontally even on the sides of the rolled rim.

### Changes after the lit review

The [SMC family photograph on page 3](https://content2.smcetech.com/pdf/AW.pdf#page=3) spans about 98 pixels at the body, 85 at the guard, 50–52 at the grip, 33 at the dark central opening and 12 across each side opening including its edge. Scaling the body to 70 mm suggests a 61 mm guard, 36–37 mm grip, 24 mm central opening and 9 mm projected side openings. These are proportions from one front view. Perspective, blur and variant differences limit their precision.

The grip now has a 38 mm body, 39.9 mm across the raised ribs and a 34 mm crown. Twelve shallow flutes taper into the shoulder of one charcoal moulding. The 60 mm guard has 3 mm returns around four 72 mm tall slots. At 45° to the face, each projects to 8.3 mm across from the front, up from 4.2 mm. The separate 23 mm wide opening exposes the lower edge of the dark filter above the bowl. All openings and their returns use the same angular divisions as the curved base. Radial probes check the grip and both edges of the slots from all four sides.

The 55 mm rolled lip keeps its original fold. Increasing the number of angular segments from 36 to 64 reduces the maximum geometric deviation from a circle in `airScale` from 0.89 to 0.28 pixels. The shared [stainless normal map](../../src/world/DetailLayer.js) has 256 rows. On the old 120 mm projection each row covered about 4 pixels at that scale. The turn now follows the circumference for six repeats. Along the profile, rows are 28/256 mm apart, about 0.93 pixels when facing the camera. The test checks both the arc spacing and the final merged texture coordinates. A static image cannot establish whether a highlight shimmers in motion.

The isolated light check with the revised geometry read 6.301, 6.304 and 6.303 bar in the same three poses. The valve, case, pointer and gauge standoff did not move. The workshop assembly including the support pads rose from 7,764 to 8,968 triangles. In a paired run with just the air assembly changed, the 20 camera projections selected 309 detail runs both times, with 1,242,005 and 1,242,309 triangles respectively. At `regulator` both selected 25 runs, with 91,866 and 93,070 triangles. Visibility had 384 targets and signature `8311c5dc` in both. The loaded map had eight detail batches and zero invalid normals. These counts are separate from the earlier installation comparison above. The lit results for the latest grip and grain still need a retake.
