# Surface-fitted impact marks

## Review checklist

- [x] Trace a hit through Ballistics, Game, Effects and the atlas. Leave collision, scoring, penetration, glass masks, particles and audio alone.
- [x] Compare standing, crouching and prone eye heights at a freight shell, a precast barrier and a building corner. Check both sides of the sheet, its rear, a closed leaf and pavement.
- [x] Check scale, paint loss, contrast, masonry repetition and the order of dent and through-hole tiles against photographs.
- [x] Test projector bounds, corners, shading normals, replacement, restart and unsupported surfaces.
- [x] Measure a full ring and repeated resets across all six map builders.
- [x] Test the rendered material in direct light, cast shadow, indoor shade, wet weather and Low mode.
- [x] Check local reflection and daylight response in the same WebGL fixture.
- [x] Review all eight native Depot images from standing, crouching and prone movement. Compare the six visible contacts to the known metal and concrete profiles.

## What was visible

A tilted strip of corrugated steel can be 42 mm behind its box collider. The old plane added another 4–6 mm at the point of contact. At arm's length that separation is clear from the side. A plane aligned to the centre alone still cut through the next fold and extended past the end of a wall. A low eye made both easiest to see. The initial comparison used isolated pieces of production geometry and their scanned finishes at 1.65, 1.10 and 0.52 m eye heights.

The following measurements use 501 evenly spaced projections per site along the collider normal. They use 5 mm as the representative old offset. Positive values stand proud of the surface. A negative value puts the mark below the rendered finish.

| Site | Old median, mm | Old worst, mm |
| --- | ---: | ---: |
| Outer side | 25.9 | 47 |
| Inside lining | 42.1 | 63 |
| Rear pressings | 38.4 | 60 |
| Closed door | 53 | 84 |
| Precast barrier toe | 11.8 | 33.7 |
| Masonry | 5 | 5 |
| 20 mm raised road | −15 | −15 |

The fitted patch has a 0.35–0.55 mm bias along the struck face. The automated side test checks each vertex against the original container profile and checks the interpolated bend normal.

## Photographic cues and size

- The [steel drum](https://commons.wikimedia.org/wiki/File:Rifle_Plinking_Target_Drum_Example.jpg) shows a dark bore and a broken crescent on some strikes. Across seven nearby holes, 0–14% of samples just outside the core exceeded 240 in display luma on an 8-bit scale. The [painted sign](https://commons.wikimedia.org/wiki/File:Bullet_Hole_on_Highway_Sign_%2843520437992%29.jpg) has angular slabs of coating loss and sky visible behind the opening. The [thick plate](https://commons.wikimedia.org/wiki/File:7.62x54mmR_mosin_15mm_steel.jpg) shows the difference in brightness between the plane and the recessed inner wall.
- The [Amol wall](https://commons.wikimedia.org/wiki/File:Bullet_Holes_in_the_Wall-2%2C_Amol%2C_1982.jpg) mixes narrow pits, larger fractures and broken edges. The [painted courses](https://commons.wikimedia.org/wiki/File:Bullet_holes_in_the_wall_of_the_Magdala_Tavern_-_geograph.org.uk_-_1057172.jpg) show limited contrast and the small marks relative to a course. None of the sampled rims on these two walls exceeded the same threshold.
- These references differ in age, weathering, exposure and material. They guide appearance. They do not establish an absolute size for every projectile. The images contribute no game texture pixels.

The in-game scale comparison uses the diameter of a circle of equal area at alpha above 0.5 on the generated atlas, before grazing stretch. On a 100 mm masonry tile the four variants previously measured 33–35 mm. They now span 19–30 mm. The dark inner area is 11–14 mm across using display luma below 71 and alpha above 0.97. At 57.5 mm nominal steel size, the dark through core stays at about 8.5 mm and the opaque patch occupies 13–16 mm. Abrasion and broken edges vary in direction, coverage and scale. The nominal shot sizes and angle response still come from ImpactLook.

ProcTex now places tiles 0–1 on the lower canvas half because CanvasTexture flips Y on upload. Heavy steel uses shallow dents and the upper UV row holds punched openings. The conductor has roughness 0.61 and metalness 0.76. It keeps directional glints while the very darkest portions of the atlas retain self-shadow through the shared palette's reflectance floor. The small material hook has a separate program cache key and needs no additional texture. The shared lighting pass supplies room shade, probe response, sun, sky grade and film wetting. Fresh chips avoid pre-existing grime and runoff.

## Bounds and tradeoffs

ImpactFaces builds a 2 m horizontal grid over the level's retained, indexed static geometry. It stores references. It skips transparent, alpha-cut, displaced and offset materials, pieces without a surface tag, and dense pieces with over 4,096 indices. Very large spans go in a separate list. The ray is limited to 180 mm on either side of the event and 90 mm of depth correction. It follows the shot, reverses for an exit, and uses the surface normal at extreme grazes. Only a compatible family can receive the drawing, including pavement over shared ground.

ImpactMarks clips the supporting piece's front-facing triangles against the projected bounds and a 60 mm total depth slab. It preserves the original interpolated normals. The first triangle always contains the hit. On unusually dense curves, the 64-vertex and 32-triangle budget can trim the fringe. Separate pieces clip independently, so a mark at a panel joint can stop at the joint. Dynamic objects, props and unmatched geometry keep an oriented quad. Unsupported shapes can still show a gap. A painted opening does not alter geometry or let light through. Static marks have no authored contact-atlas UVs. Blood and scorch keep their original pools.

Four material pools retain 240 masonry, 140 steel, 120 wood and 100 soil marks. Each has one mesh. Position uses float32, normal signed normalized int16, UV normalized uint16 and indices uint16. Fixed capacity totals 960,000 bytes of vertex and index buffers on each side of the upload, compared with 40,800 bytes of previous instance transforms and frame numbers. Live indices stay packed, so empty slots cost no triangles. Wraps upload at most two ranges per attribute. The hard ceiling is 19,200 triangles across all four pools. Reset clears the ranges without allocating new geometry.

## Isolated checks

Run from the repository root.

```sh
node --test --test-concurrency=1 tools/qa/impact_fx.test.mjs tools/qa/impact_marks.test.mjs
node tools/qa/explosion_motion.mjs
node tools/qa/impact_marks_gl.mjs
node --expose-gc tools/qa/impact_marks_bench.mjs
```

The WebGL2 fixture samples linear light from a 16 cm strip of wall with a directional shadow caster just outside the image. It checks the centres and rims independently and retires and reactivates the mesh.

The production material ran in a standalone Chromium WebGL2 stage. The table gives mean linear luminance at a chip rim and on the adjoining panel. A neutral ambient field, an offscreen directional shadow caster, a room volume and synthetic constant daylight and probe textures isolate the respective responses.

| Fixture | Bare wall | Steel rim | Masonry rim |
| --- | ---: | ---: | ---: |
| Direct illumination | 0.17729 | 0.18347 | 0.14370 |
| Wet | 0.17483 | 0.18281 | 0.14240 |
| Cast shadow | 0.03687 | 0.02018 | 0.03109 |
| Indoor shade | 0.01137 | 0.00635 | 0.00959 |
| Cast shadow with daylight field | 0.09114 | 0.04986 | 0.07639 |
| Room with reflection probe | 0.05573 | 0.06663 | 0.04635 |

Before the cavity term, the through-hole centre in the direct-light test was 0.01661 against a dent at 0.02131. Retaining cavity shade reduced the former to 0.00428. The dent and rim were unchanged. The Low material setting reproduced the dark opening in rain. The test also verifies that a wrapped mesh drops its oldest patch and that reset followed by another strike works on the same allocation.

The CPU trial takes up to 2,000 seeded face samples per map, limits height to 0–6 m and adds 0–20 mm simulated separation. Tiny, hidden and back-facing pieces can also be sampled. Fitted counts describe these probes only. The timing covers 20,000 mark writes per map, including simulated upload accounting every eight shots. Each map then runs three resets with more than three laps of every pool between resets. Texture pixels, instanced models, navigation, physics and GPU draws are excluded. The index figures are a five-construction median CPU time and approximate retained heap. The columns for triangles and uploads refer to live packed geometry during the timed phase. Timings vary with the host and JIT.

| Map | Fitted / probes | Index KiB | Index ms | CPU µs per write | Peak triangles | P95 bytes per eight writes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Depot | 1,687 / 1,710 | 1,730 | 7.38 | 20.53 | 2,223 | 16,722 |
| Caldera | 1,784 / 1,806 | 436 | 1.74 | 15.14 | 1,246 | 13,800 |
| Saffron | 1,110 / 1,126 | 687 | 8.11 | 14.49 | 4,021 | 20,008 |
| Orchard | 1,631 / 1,879 | 607 | 15.77 | 16.60 | 1,830 | 14,676 |
| Keel | 1,456 / 1,482 | 444 | 6.74 | 25.96 | 1,650 | 13,528 |
| Tideway | 1,463 / 1,499 | 1,082 | 10.66 | 17.38 | 1,777 | 13,500 |

The largest eight-write update was 27,292 bytes. Each map reported zero net ArrayBuffer growth from the warm baseline after three resets. The test measures CPU and pending update ranges. In-game frame rate and total GPU traffic also depend on the camera, lighting and device.

## In-game checks

Use the low valley on a corrugated container, a wall end, the tapered concrete foot and an open box interior. After the immediate dust clears, move sideways and lower the eye to check for gaps and marks hanging over an edge. Reverse through the open box to see the other face. Try direct sun and rain separately. A reflective parent sheet can still clip near the sun. Check that the chip remains attached through that glare. Change rounds before the pools fill and again after filling them.

For the two native Depot checks use the red shell centred at (33, 15) and the toe at (51.53, 11.25). Starting feet at (33, 0.02, 17.80) face approximately north for the shell. From (49.91, 0.02, 10.86) face east and look down about 43 degrees at the concrete. The two runs use three M4 taps each, a standing walk, a crouched strafe and a prone crawl. Separate actual hit coordinates and fitted vertices in the trace so that a change in recoil or spread cannot be mistaken for a moved drawing.

### Native Depot results

The clear daytime captures used a 1920 × 1080 action camera, no shutter blur and no upscaling. Both scripts simulated 24 frames per second, kept recoil between turns and fired on frames 13, 19 and 25. Each retained 27 rounds. The camera started at 1.67 m, fell to 1.12 m in the crouch and ended at 0.54 m prone. Frame 26 still includes powder smoke, optic glare and particles. The later frames reveal the finished patches.

| Capture | Standing after strafe | Crouch | Prone | Correction along the shot, mm |
| --- | ---: | ---: | ---: | --- |
| `1797772436395_graphics_impactSteel` | 69 | 97 | 129 | 10.67, 42.87, 0.00 |
| `1797772436437_graphics_impactToe` | 63 | 88 | 118 | 11.77, 8.28, 13.50 |

Each visible steel mark used 20 vertices and ten triangles over the folded profile. Each concrete mark used four vertices and two triangles on the same incline. Comparing the fitted centres against the piecewise profiles gave less than 0.001 mm residual in all six cases, before the small draw bias. The closed container lacks inward-facing lining. Its six intervening exit and opposite-side events had no matching inner face and took the ordinary quad fallback. Those surfaces were hidden from this path.

The crouched steel view separates the shoulder, valley and crest clearly. The chips stayed on the same paint scratches through the change of side and eye height. The valley centre would shift by about 47 pixels at that angle with the old representative 5 mm offset. From prone, the first and third steel chips still have similar bright crescents. Their highlights reached display luma 251/255. These are the most conspicuous repetition left in the sample.

At the concrete toe the prone view lay just 6.0–7.2° above the struck face. The broken rims compressed to thin marks, with the dark pits visible on top. None projected beyond the chamfer or onto the vertical face. The modelled previous offset would move the centres by roughly 13–22 pixels. The upper bound of the new bias projects to under one pixel. These are pinhole estimates using the recorded eye, aim and 95° horizontal field. Camera shake and lens effects can change individual pixel positions. The three unobstructed concrete crops in this view peaked at 115–132/255.
