# How the room, daylight and player fit together

These are the collection studies behind the [map review](FIDELITY.md). The strongest test case is a single doorway. A delivery driver must be able to reach the counter. The clerk needs a way to get behind it. As the player steps inside, the bright side of a glove should still face the street.

## Check the space from both sides

Three placement methods work well together.

1. [Heist Sandbox][wall-span] subtracts passages, ladders and landings before deciding what continuous floor space remains. Mark those gaps on the plan first. In the FPS, measure them in metres with the actual player, route and door geometry.
2. [Pascal Editor][door] keeps more space clear on the swing side of a hinged door. [Rotated item corners][door-bounds] give a cheap first check. A roller shutter instead needs room for its guides, controls and overhead roll. A ceiling sign can occupy the same plan area as an open passage if it clears the player.
3. [3D World Objects][desk] gives the worktop, seat, screen, keyboard and paperwork a common local frame. Test in that frame before rotating the assembly. Draw a line from the operator's eye to the screen. Then ask whether the driver can see private information, whether the chair can pull out and where the drawer opens.

**Depot.** A placement check of [the office](../src/world/DepotOffice.js) used transformed support bounds. In the inspected layout the parcel had 98 mm to the nearest edge of the collection counter. Cartons on the file banks had only 18 mm. Those stacks deserve an oblique view from the aisle. The static bounds check excludes loose cables, paper and the motion of an opening drawer.

**Tideway.** In an early layout a 1.06 m ticket well lost roughly 0.48 m to rear cabinets. The remaining space was narrower than the 0.60 m chair base. A camera behind the counter could also land in a solid rear wall. Check staff entry, turning room, knee clearance, keyboard reach and the ticket handoff in that order. Verify the advertised service against the [shared bulletin](../src/world/maps/TidewayService.js) from the queue. Repeat at the café with the worker standing and a route to supplies.

The [Kestrel geometry audit][audit] separates nearly coplanar surfaces from actual crossings. [Our visible overlap test](../tools/qa/map_overlap.mjs) addresses the first problem. A future crossing check should distinguish a pipe entering its flange from a drawer intersecting a seated operator. Both can be invisible from the main approach.

## Follow the daylight through the door

The [lighting guide](../tools/lighting/README.md) describes the shipped data format and regeneration. These references explain the choices and the remaining failure modes.

| Observation | Method worth keeping | Limit in the FPS |
| --- | --- | --- |
| A glossy rail and the shadow of its post disagree | [Tokyo Platform][key] uses a shared solar direction. [3D World Objects][skyfit] measures the bright region against the median sky and caps its contribution before environmental filtering. | Keep one visible disc aligned with the directional light. [Measure the horizon separately][sky-calibrate]. A bright cloud can confound a direction estimate. |
| The underside of steel looks like blue sky indoors | [Ground replacement][ground] estimates what lies below the horizon. [A station capture][capture] includes local walls and lights when filtering reflections. | Prefer the local environment where available. Six scene renders per new probe and filtering are too expensive to repeat every frame. |
| Both sides of a jamb receive the same fill | [Meridian 2050][probe-read] samples on the visible side of a surface. [Crucible][irradiance] stores directional information separately from the amount of visible sky. | A geometric normal keeps the sample on the correct side. Fine relief should perturb the response without moving the sample through the wall. A sub-cell recess still needs a contact or geometric cue. |
| A passing cloud extinguishes a lamp | [CDMX Eagle][pathlight] separates the solar return from local aperture and preserves the response to small normal changes. | Modulate the solar term. Keep fixture and flash contributions independent. A [courtyard horizon estimate][horizon] is economical outdoors but cannot represent two floors at one horizontal position. |

### A measurable first-person crossing

For the [Depot office](../src/world/Level.js), sample the first slab of the [daylight volume](../src/render/Daylight.js) at the middle of each opening. These study measurements used the daylight asset beginning `bae6066f`, a standing eye at 1.65 m and an illustrative hand point 0.49 m forward and 0.17 m lower. The view points into the office. Red gives the unobstructed fraction of the upper hemisphere. The directional columns evaluate the eye position’s sky term for a vertical face looking outside or inside.

| Opening | Eye position `(x,z)` in m | Facing | Eye | Hand estimate | Outside-facing | Inside-facing |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| West | (−14, 35.5) | +X | .266 | .138 | .281 | .000 |
| East | (10, 42) | −X | .245 | .126 | .249 | .000 |
| North, public | (−2.4, 32) | +Z | .033 | .014 | .029 | .004 |
| North, stair | (5.7, 32) | +Z | .042 | .022 | .037 | .005 |
| South | (−9.5, 44) | −Z | .057 | .030 | .062 | .000 |

At the west opening the sky direction tilts about 44° from vertical towards the yard. The north approach is already under cover. A simple room flag misses this difference. The values describe a light field. They exclude surface colour, bounced light, direct sun, electric lighting and the player's animated pose. Recheck after changes to the bake.

To reproduce, use [the grid origin and pitch](../src/render/DaylightGrid.js) and [the meter's eight-corner interpolation](../src/render/DayMeter.js) on all four normalized channels. Recover the moment `m = ((G−0.5)/3, B/4, (A−0.5)/3)`. Evaluate `clamp(0.5 R + 2 dot(n,m), 0, 1)` for each unit normal `n`. Let the directional bias fade when the moment is near zero.

For [first-person lighting](../src/game/weapons/ViewModel.js), [Super Shot][palm] samples the hand separately and limits the reach against a wall. [Strada][cabin] uses a small local comparison map to preserve fine self-shadow. Each solves a different part of the crossing.

- Walk into the west entrance, stop halfway, turn around, then back through it. The wrist can be inside while the eye is outside. Match the key to the sun and broad fill to the visible opening. Clip the reach before testing light so the sample cannot see through the jamb.
- Reload and aim beside the post. [Wall clearance](../src/game/weapons/WallClearance.js) changes presentation depth. Check that a change in field of view alone cannot light the opposite side of the glove or force repeated cubemap sweeps.
- Repeat at the north entrance and with probe readback disabled. Preserve enough diffuse light to read the foreground. Keep the muzzle flash out of the adaptation signal. A bright frame must not leave the room dark afterwards.

## Decide which detail survives motion

[Cinematic City][pixel] calculates the footprint of a pixel before modelling. With the [game camera](../src/game/FPCamera.js) at 95° horizontal and 832 × 468 output, the focal length is about 381 pixels. A front-facing feature of size `s` at view depth `z` spans approximately `381 s / z` pixels.

| Feature | Projection | Decision |
| --- | --- | --- |
| 4 mm lead at 2 m | 0.76 px | Model the plugs and drop behind the desk. Check wire shimmer under motion. |
| 25 mm frame return at 5 m | 1.91 px | Keep the recess and the line of shade. Verify at a grazing angle. |
| 150 mm lettering at 15 m | 3.81 px | A long phrase will be hard to read. Give the decision point a short symbol and put instructions within reading distance. |

[Blender Anything][fit] estimates exposure from registered image pairs. Our reference scenes have different surfaces and viewpoints, so compare nearby sun and shade **within each image**. These sample patches use display luma `Y′ = .2126R + .7152G + .0722B` on an eight-bit scale. The last column is the difference between the two median red-minus-blue values.

| Paving in one clear-day frame | Median sun | Median shade | Sun / shade | Change in R−B |
| --- | ---: | ---: | ---: | ---: |
| Orchard, Press Court study | 170 | 74 | 2.29 | 28 |
| [Pergola Walkway](https://polyhaven.com/a/pergola_walkway) | 236 | 100 | 2.36 | 28 |
| [Quadrangle Sunny](https://polyhaven.com/a/quadrangle_sunny) | 121 | 41 | 2.97 | 25 |

The contrast in this early Orchard sample was plausible. The shaded paving was unusually busy. The median absolute difference from a Gaussian blur at σ = 1.1 pixels was 7.3 in that patch and 2.4–3.6 in shaded patches of [Stone Alley 03](https://polyhaven.com/a/stone_alley_03) and [Palermo Sidewalk](https://polyhaven.com/a/palermo_sidewalk). Inspect the joints and stone faces separately before changing sharpening. The photographic textures and compression differ, so these are diagnostic comparisons.

For the first row the native sun and shade rectangles were `(314,426,59,17)` and `(602,414,59,17)` in `(x,y,width,height)` pixels from the top left. The two reference views use the same projection, pitched down 4.5°, centred at 44% and 49% across their equirectangular panoramas. Their respective pairs were `(620,324,50,21)` and `(725,324,50,21)`, then `(377,318,86,16)` and `(377,270,86,16)`. Ratios use unrounded medians.

## Make the materials agree with the place

These are ways to evaluate a change and candidates for further work. The links document the source ideas. Each test starts with something a person could see during a normal trip through the map.

| Place | Where to look | How to test the effect |
| --- | --- | --- |
| Orchard | Look back through the vines towards the sun. | [ProcThreeTree][leaf] applies transmission in the direct light path. [Canopy density][canopy] should shade the inner leaves. Precompute a value per cluster if fragment cost is high. Back away until leaves become subpixel and compare [aggregate coverage][foliage] with the cast shadow. |
| Saffron | Compare a replacement notice with the strip beneath an old awning. | [Past exposure][bleach] can leave a protected stripe that differs from the current shadow. At a masonry corner, [carry the brick courses through the turn][brick] and spend geometry on the reveal. Reserve hairline mortar wear for the texture. |
| Caldera | Follow a stain to its source above a union. | [Seam-based runoff][runoff] keys grime to a recess and lets the stain grow downwards. Leave raised lips cleaner. A wet streak across every fitting would imply pervasive failure. |
| Keel | Look into a warm room, then trace a route to the stairs. | [Frost at the edge][ice-edge] leaves a view through the centre. Check the angle before adding a transparent layer. [Compressed snow][pressure-snow] can build a raised edge. Stop the print trail at open grating. |
| Tideway | Trace a channel from the kerb to an outlet while the reflection of the stop sign moves across it. | [Water depth and slope][channel] should affect roughness as well as colour. For a mipmapped mirror [estimate the footprint before distortion][road]. [Attenuate unresolved ripple slopes][ripple] so a small turn does not turn a sign into a row of sparks. |
| Depot | View the same printed job number on a label and on the terminal. | Check [texture scale and data channels][map-scale], then [glyph coverage][glyph] at eye height. Paper takes the room light. A backlit screen can remain legible when a nearby lamp is off. Avoid a generic [CRT filter][crt]. |

### Cost and motion checks

- [Rabbit Holes][error-lod] weights projected tree error by fog transmission and retains finer detail for another 10% of distance. Aim without moving to catch a detail level left behind by a movement threshold. [Cluster refinement][clod] also accounts for the projected bound, but a new streaming hierarchy would add CPU work and memory.
- Check the [grip pressure][pressure] as the free hand meets the magazine. Check [heel and toe contacts][stance] separately on stairs. The foot solver uses future samples, so it fits animation review better than live prediction.
- [Unreal settings][ue-settings] reveal a dependency on distance fields and virtual shadows. Enabling comparable features here would require separate implementations and performance tests. [Simple temporal averaging][history] risks a ghost forearm as it uncovers a dark wall.
- [Synchronize zoom and pan][paired-view] in paired captures and [verify that the render path switched][blur-key] before attributing a difference. Beside the video, inspect a lossless native still. [Chroma subsampling][chroma] can shift coloured edges depending on the encoder.

## Source scope

The review screened 122 owned entries and 477 starred entries, with 596 distinct projects after duplicate names. We used available descriptions and READMEs for triage, then inspected selected trees, source files and author notes. The second review verified 902 public files against Git tree entries, then recorded 174 findings across 130 public projects. Those counts include forks, tools and examples we ruled out. The source links here pin selected public revisions. The account inventory stays outside this repository.

The [Kestrel study][kestrel] and [Super Shot project description](https://github.com/cktang88/super-shot) explicitly mention Astra 6.3. The [film credit][film] and [Blender workflow test][fit-credit] identify Opus 5.5. We found no verifiable Opus Next graphics credit in the reviewed collection. A release branch name alone cannot establish who wrote a shader.

[wall-span]: https://github.com/cktang88/heist-sandbox/blob/bb21d06605bf90167bf683c35f2ad55df79179ca/src/game/furnish/space.ts#L11-L72
[door]: https://github.com/pascalorg/editor/blob/85b2edcb6433e8c87f36fac8799a7336854aae6a/packages/core/src/agent-operations/door-clearance.ts#L716-L755
[door-bounds]: https://github.com/pascalorg/editor/blob/85b2edcb6433e8c87f36fac8799a7336854aae6a/packages/core/src/agent-operations/door-clearance.ts#L224-L257
[desk]: https://github.com/cktang88/3d-world-objects/blob/07e19ad3cbe336215c865d0ea3fb50cef68270b1/src/rooms/office.ts#L470-L532
[audit]: https://github.com/Riyoway/astra-6.3-threejs-modeling-test/blob/cb8730266291b5f17406d5477f08f116172596d2/geometry-quality-kit/geometry-audit.js#L554-L593
[key]: https://github.com/norio/tokyo-platform/blob/7108fac20b84eff79ce883fa3d9161f4b738f5e5/src/daylight.ts#L4-L46
[skyfit]: https://github.com/cktang88/3d-world-objects/blob/07e19ad3cbe336215c865d0ea3fb50cef68270b1/src/lighting.ts#L533-L602
[sky-calibrate]: https://github.com/cktang88/rabbit-holes/blob/8b493a5edfbbcff6420796b7589b201983733b07/coaster/scenery.js#L8-L39
[ground]: https://github.com/cktang88/3d-world-objects/blob/07e19ad3cbe336215c865d0ea3fb50cef68270b1/src/lighting.ts#L605-L626
[capture]: https://github.com/norio/tokyo-platform/blob/7108fac20b84eff79ce883fa3d9161f4b738f5e5/src/illumination.ts#L127-L151
[probe-read]: https://github.com/cktang88/meridian-2050/blob/68dad5e0b098b6f1e871dcd913f7ba4fe7547546/src/radiance.js#L17-L24
[irradiance]: https://github.com/codepawl/crucible/blob/3b642f2b69ae66da1c93979025947038acf2c8b0/src/irradiance-grid.js#L272-L297
[pathlight]: https://github.com/nim442/cdmx-eagle/blob/fc648fd3307e3a8e2e44286209ea4e9998e01248/src/native/shaders/surface-light.wgsl#L54-L117
[horizon]: https://github.com/nim442/cdmx-eagle/blob/fc648fd3307e3a8e2e44286209ea4e9998e01248/src/native/shaders/skylight.wgsl#L16-L45
[palm]: https://github.com/cktang88/super-shot/blob/3b6d787bb9c6ea4652776073e326bfd78a2fbebd/src/exposure.js#L103-L141
[cabin]: https://github.com/Leonxlnx/Strada/blob/49c6e860c5370dbeac152e8b1a59f57cb88c219a/src/cabin-light.js#L14-L31
[pixel]: https://github.com/Prithvi-Web/cinematic-city-blender/blob/e507bb439a4e7f8b549265dad5738ed6b8b5b3d0/docs/05-modelling-detail.md#L15-L37
[fit]: https://github.com/TiElixir/blender-anything/blob/8469b2a9404c86e91ce37c18ca13325ec6aaa247/skills/blender-anything/scripts/fit_look.py#L17-L41
[leaf]: https://github.com/SamG-Coder/ProcThreeTree/blob/a6f1d14be88924d88e24f1a0aa3ede0b7a671447/src/tree.js#L17-L36
[canopy]: https://github.com/SamG-Coder/ProcThreeTree/blob/a6f1d14be88924d88e24f1a0aa3ede0b7a671447/src/shader/canopy.js#L136-L168
[foliage]: https://github.com/lovisdotio/living-trees/blob/8c3b9762c6897098f8768daa1062ee6c2430f416/forest/shaders.js#L94-L112
[bleach]: https://github.com/gokayfem/glsl-studies/blob/fbd8580b87b6b29578f3a4a0f9249128a7de64c9/memory/lib/06_sun_fading_a_shop_window_poster.glsl#L130-L146
[brick]: https://github.com/gokayfem/glsl-studies/blob/fbd8580b87b6b29578f3a4a0f9249128a7de64c9/construction/lib/08_flemish_brick_bond.glsl#L51-L74
[runoff]: https://github.com/gokayfem/winter-mail/blob/d69ae2a968ba5ac9646994427cbccb9962e386ec/winter-mail.glsl#L1022-L1036
[ice-edge]: https://github.com/gokayfem/winter-mail/blob/d69ae2a968ba5ac9646994427cbccb9962e386ec/winter-mail.glsl#L1203-L1227
[pressure-snow]: https://github.com/gokayfem/glsl-studies/blob/fbd8580b87b6b29578f3a4a0f9249128a7de64c9/ice/lib/10_compressed_footprint_with_displaced_snow.glsl#L88-L107
[channel]: https://github.com/gokayfem/glsl-studies/blob/fbd8580b87b6b29578f3a4a0f9249128a7de64c9/coupled/lib/10_a_sudden_shower_on_a_city_street.glsl#L159-L185
[road]: https://github.com/Leonxlnx/Strada/blob/49c6e860c5370dbeac152e8b1a59f57cb88c219a/src/surface.js#L220-L242
[ripple]: https://github.com/apekshik/anywater/blob/1cee9b08e3442ab40cca994e403ec5f08f35542e/unreal/detail.hlsl#L11-L30
[map-scale]: https://github.com/ahujasid/mcp-for-blender/blob/4cae3ff6fd797c89a04a954a27f837d7dbcebc78/src/blender_mcp/guides/materials.md#L39-L45
[glyph]: https://github.com/ghostty-org/ghostty/blob/ac799855da576e1b5eb8c1853085228f5d48c72e/src/renderer/shaders/glsl/cell_text.f.glsl#L28-L62
[crt]: https://github.com/ghostty-org/ghostty/blob/ac799855da576e1b5eb8c1853085228f5d48c72e/src/renderer/shaders/test_shadertoy_crt.glsl#L3-L32
[error-lod]: https://github.com/cktang88/rabbit-holes/blob/8b493a5edfbbcff6420796b7589b201983733b07/coaster/scenery.js#L265-L272
[clod]: https://github.com/apekshik/three-nanite/blob/b730aac13ab0ea67b75214613eea56c14151f6e5/src/clod.js#L289-L328
[pressure]: https://github.com/kevintngo/handcraft/blob/af2c578e6489afe88bf5dcc092a5da5cac11be68/preview/pressure.js#L111-L137
[stance]: https://github.com/toyxyz/toyxyz_RGBMocap/blob/5aae274434c49b8d85554a9645a1adf967abcef1/mocap/multilevel_contacts.py#L27-L81
[ue-settings]: https://github.com/PolygonHive/GASPALS/blob/948a728b3dc5140e37756276f27ced7dbf5a8376/Config/DefaultEngine.ini#L4-L19
[history]: https://github.com/MiniMax-AI/skills/blob/02853d885acb1abc157477ce00c4d98a8ed14a71/skills/shader-dev/techniques/anti-aliasing.md#L54-L72
[paired-view]: https://github.com/Lymphatus/caesium-image-compressor/blob/183686b83c6335bb62216351b130e7b8b74ad98a/src/MainWindow.cpp#L96-L104
[blur-key]: https://github.com/shader-effects-inc/shaders/blob/8b05dcb7656934c5fedea26bbb3bd07584521ebf/packages/core/src/__tests__/gpu/glassBlurHash.test.ts#L9-L43
[chroma]: https://github.com/pollen-robotics/microduck_rl/blob/5cb94acc14fdaeca0e0e2b20e076b18761db0aaf/src/mjlab_microduck/sim/camera.py#L35-L59
[kestrel]: https://github.com/Riyoway/astra-6.3-threejs-modeling-test/blob/cb8730266291b5f17406d5477f08f116172596d2/README.md#L1-L7
[film]: https://github.com/Prithvi-Web/cinematic-city-blender/blob/e507bb439a4e7f8b549265dad5738ed6b8b5b3d0/README.md#L207-L211
[fit-credit]: https://github.com/TiElixir/blender-anything/blob/8469b2a9404c86e91ce37c18ca13325ec6aaa247/README.md#L57-L62
