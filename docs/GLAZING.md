# What stays in a broken window

A window should give a view into the building before and after a hit. A clear remnant on an intact jamb can disappear against a dark room, then flash as the eye turns. A tinted opaque triangle looks like a missing piece of the image. The staircase beside the Depot office makes the difference easy to see.

## References and scale

I compared fifteen photographs of broken windows and nine more of debris, a bus shelter, vehicle glazing, cracks and small fragments. Useful checks include [a bank of broken lights](https://commons.wikimedia.org/wiki/File:Broken_windows.jpg), [the outlines against daylight](https://commons.wikimedia.org/wiki/File:Broken_window_large.jpg), [a damaged facade](https://commons.wikimedia.org/wiki/File:Window_cracked_glass.jpg), [a car window](https://commons.wikimedia.org/wiki/File:Broken_Window_(4692147606).jpg), [pieces on a tyre](https://commons.wikimedia.org/wiki/File:Fragments_on_an_old_tire_-_Flickr_-_~My_aim_is_true~.jpg) and [pieces on pavement](https://commons.wikimedia.org/wiki/File:Broken_glass_on_the_road.JPG). These informed the silhouettes and the difference between a face and a cut. They provide no reliable millimetre scale.

* Broad pieces survive at corners. Open portions of the frame can have almost nothing attached. Avoid decorating the sill at regular intervals.
* Float glass shows the surface behind it almost undisturbed. Glancing cuts glint and appear darker through a long path in glass. Small pieces can be picked out by their edges against the ground.
* A toughened side light can leave compact fragments. A laminated windscreen tends to remain connected after cracking. The game preserves the high threshold for that type and approximates final failure with larger pieces. There is no deforming plastic interlayer.

In the original Depot take, the bottom of the opening was lined with gray triangles. At frame 95 those teeth hid the rail and landing behind them. In the retake the landing, uprights and lights continue through the opening. A thin reflection remains at the right jamb. The lower edge is almost invisible from this angle. The 720p take predates the final revision to fragment shape and slab orientation.

## Geometry and light

[GlazingEdge](../src/world/GlazingEdge.js) generates a closed sequence along the frame. Each knot moves towards the middle by its own fraction, so two adjacent strips share one inner end. Uncovered runs, steeper breaks near the corners and shorter edges near the impact interrupt the silhouette. The bottom clears a climbable opening. Where two cells share an unframed joint, breaking the second cell releases the pieces that had been resting against it. A pre-broken light uses the same profile in a static batch. The sampler consumes the same random draws as the old perimeter to keep nearby generated detail stable.

The sheet has a single clear surface through its centre, with a short perpendicular quad at each exposed edge. Its visual gauge is 2 mm on covers, 4 mm on ordinary panes and 6 mm on laminated glass. These are art dimensions. They stay independent of the depth of the source mesh used to group and collide panes. The 12 mm test slab used to measure too thick when its side faces tilted the estimated normal by 0.72°. Weighting the normal second moment by area lets opposite faces agree and separates the perpendicular cuts. On an assembly with no strong planar direction, keep the folded mean.

| WebGL sample | Background retained |
| --- | ---: |
| Face perpendicular to eye | 91.1% |
| Same face 77° from the normal | 65.6% |
| Cut and face together, darkest sample of the test strip | 20.6% |
| Loose chip straight on | 91.1% |

The measurement subtracts two floating-point renders over black and white, holding illumination fixed. The ratio approximates the two interfaces of clear sheet glass, with a stronger contribution from reflections at grazing incidence. Reflections are added before the opacity blend. Screen transmission through overlapping cuts compounds, so a single darker pixel on a tumbling piece does not measure the material on its own. The edges approximate the green tint of a longer optical path. They do not refract or distort objects behind the opening.

[GlassBreak](../src/world/GlassBreak.js) samples by triangle area. A box has more edge triangles than broad faces, so simple triangle counts would concentrate fragments along the frame. Four independent offsets produce a convex shard in the sheet plane. The first turn starts from this plane. The shorter dimension varies between 22% and 84% of the longer one. A squared random draw favors small pieces. The largest ordinary sliver is 156 mm long, down from a possible 432 mm. Compact chips measure 5–14 mm on the first axis. These distributions conserve the visual distinction between categories within the existing pools of 480 and 640 instances. They do not reconstruct every square centimetre of the pane.

Two floor probes per broken pane distinguish the outside drop from an inside landing. While a fragment spins, project its four corners and thickness onto world up. On a slow contact, lay the nearest face flat, preserve its heading, then slow the slide. Sleeping pieces upload no transforms until they move slots or fade. Slopes, secondary obstacles encountered during flight and a long horizontal throw over another ledge can disagree with this local approximation.

## Interaction checks

* In Saffron's west fruit shop the window begins at Z −6.50 m. From Z −5.888 m, a shot that used to travel 11.612 m through an apparently solid back wall now stops after 3.472 m at Z −9.36 m. The drawn wall inside the building matters even when a ray ends short of the far face of the coarse collision box. An earlier real side exit wins. An adjacent jamb remains solid.
* In Depot, shooting the pane and following with a throw at a pitch of −6° hit the brick below the 1.90 m sill at X 10.21, Y 1.655. On frame 90 the cloud was already behind the player. The revised `smoke` route turns back. The separate `stairwell` route uses +4° and clears the opening, reaching X 9.861 and Y 2.384 on frame 52. The smoke then starts inside the building, far to the west of the window.
* In the step test the floors differ by 400 mm. Every tested corner stays above its assigned floor and the 4 mm chips settle with their midplanes 2 mm above the support. Slot reuse has to preserve shape, heading and color.

```sh
node --test tools/qa/glass*.test.mjs tools/qa/fixture_glass.test.mjs
node tools/qa/glazing_gl.mjs
node tools/qa/glass_coverage.mjs
node tools/qa/traverse.mjs smoke --camera=action --time=day --width=1280
node tools/qa/traverse.mjs stairwell --trace --time=day
```

The last three commands use the shared runner. Glass coverage uses actual rounds, verifies sight, walks climbable openings and checks reset. Use `QA_TIMEOUT` in milliseconds when long captures are in the same queue.
