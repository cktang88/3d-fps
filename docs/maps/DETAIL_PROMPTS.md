# Prompts for adding detail to Ironline maps

These prompts reconstruct the workflow behind the [six-map review](DETAIL_REVIEW.md).
They summarize the steps in reusable briefs. The [modeling notes](MODELING.md)
include the original references, before-and-after renders and mesh measurements.

See [verbatim review prompts, skill versions and worked graphics examples](GRAPHICS_PROMPTS.md) for the later surface pass.

## Quick start

In Codex, open this checkout and invoke the [repository skill](../../.agents/skills/ironline-map-detail/SKILL.md).
For example, paste this request.

```text
Use $ironline-map-detail on Tideway's café. Compare the kiosk, coffee and eastlink
views. Pick the weakest object, rebuild it in Three.js, and show the same angles
before and after. Keep the route open. Have a separate reviewer inspect the images
and route results, fix their blockers and get a fresh verdict on the final build.
```

For another tool, use the briefs below directly. Replace the bracketed fields.
For parallel work, assign each builder a different map or module and have one
coordinator handle shared files and the Chromium runner.

## Builder

```text
Improve [object or room] in [map]. Own [files]. Start from the overhead plan and
the player-height views [camera names]. Walk the route visually from both ends.
Name the three most distracting defects and choose the one that affects the
most views. Save a before image and measure the existing geometry.

Use the map's design references and a real example of the object to understand
scale and construction. Record the links and what each informed. Make original
geometry. Build the recognizable profile first, then the parts that support it,
then close-up joints, bevels and material variation. Where does the weight rest?
Where do the pipes, handles, straps or cables end? What does the reverse side
look like? Check that the object still makes sense under neutral clay shading.

Use shared materials and deterministic geometry built at load time. Avoid a draw
call per fitting. Preserve player clearance, sightlines, and bot access. If a
change alters physical space, update collision and verify the affected bakes.
Capture matched retakes, run the applicable checks and provide changed paths,
job IDs, costs before and after, and unresolved issues for independent review.
```

## Choose a modeling technique

Append the relevant example to the builder brief. Each links to working game code.

| Map and views | Construction brief |
| --- | --- |
| [Caldera](../../src/world/maps/CalderaDetail.js) · `drum`, `gallery`, `undergallery` | Use the cylinder axis to place the housing, flange, fan guard and fasteners. Sweep tubes from actual sockets to the manifold. Inspect joins from beneath the gallery. See `coolingFan` and `manifold`. |
| [Saffron](../../src/world/maps/SaffronDetail.js) · `stalls`, `arcade`, `marketrear` | Revolve the fountain profile. Give the arch an inner reveal. Hang textiles from a support and leave clearance for trim. Check both sides of the fabric and smooth the fruit at its poles. See `fountain`, `carvedArch` and `produce`. |
| [Tideway](../../src/world/maps/TidewayDetail.js) · `kiosk`, `coffee`, `outertram` | Turn cups from a radius and height profile. Fit sleeves to the taper. Recess the machine face, ground its feet and check the counter at grazing angles. Use `turn`, `cafe` and `tram`. |
| [Orchard](../../src/world/maps/OrchardDetail.js) · `press`, `harvest`, `eastloft` | Derive staves and hoops from one radius. Sweep the screw along a helix. Keep the sign proud of the outermost stave. Check shutter clearance and stair edges from the approach. See `press` and `archTrim`. |
| [Keel](../../src/world/maps/KeelDetail.js) · `winch`, `ridge`, `northshore` | Wind a cable around the drum. Subdivide ice in world space, share edge vertices and taper displacement at seams. Narrow the relief above accessible shelves. Check the skyline for detached triangles. See `Winding`, `sculpt` and `glacier`. |
| [Depot](../../src/world/DepotDetail.js) · `rear`, `eastcourt`, `warehouse` | Give the lane a clear use through loading bays, drainage and distinct destination signs. Place substantial cargo in [Level.js](../../src/world/Level.js) with collision. Verify direct contact and the walking routes around it. |

## Signs and surface wear

Use a [real photograph and an in-game frame](WEAR_REVIEW.md) for each area.
Start the shared runner, then use `node tools/qa/map_wear.mjs --clay --only=manifold,switchpanel,apron,drum caldera`.
For Tideway, try `node tools/qa/map_wear.mjs --only=oblique,boarding,platformseat,tramwear,hall tideway`.

```text
At 64° horizontal FOV, follow each screw, seal, wire or handle to its support.
At 100°, check the sign still guides the player. Identify one repeated scratch,
invented contact shadow or implausibly clean joint. Explain what would mark
that particular surface. Place runoff under the joint, chips at exposed edges
and smudges near controls. Preserve clear lettering. Compare duplicates in
the same frame, including mirrored pairs. Verify timetables against clocks
and work orders against nearby equipment. Give the independent judge both
angles, the original reference and a clay frame with its retained decals noted.
```

## Independent review

Give this to a reviewer who did not build the scene.

```text
Review [map and revision] independently. Read the overhead plan and inspect
[capture directories] at full size. Pick an additional angle the builder did
not choose, such as the back of the stairs or the longest empty approach.
Compare the close-up, neutral clay and normal gameplay frames. Check silhouettes,
scale, repeated patterns, seams, floating parts, clipping, unreadable signs,
empty walls, blocked doorways and misleading routes. Distinguish a capture
artifact from a defect in the game. Check logs and the actual controller tests.

For every blocker give the camera name or coordinates, what is visibly wrong,
why it matters and a reproducible acceptance check. Return PASS, REWORK or
PENDING per map. Missing views or unverified routes are PENDING. Keep cosmetic
caveats separate. Do not edit the builder's files. After a fix, inspect the
new job and an adjacent view before changing the verdict.
```

## Surface and lighting review

```text
Pick one landmark, a nearby wall, and an approach the player can actually
take. Compare a view under grazing light to the publisher reference linked
for that map. State which view wins for material depth, continuous joins,
and the visibility of the route. Include evidence for each decision.

Use metre-scale UVs and aligned roughness and normal scans. Inspect exposed
edges, ground contact and the reverse of the prop. Watch for flat-looking
glass, mineral grain on fruit, repeated prints and water that looks solid.
For a vegetation pass inspect where each stem meets both leaf and fruit.
Compare the same place in rain and clear weather. Flag a change of light
or camera between captures. Keep the original alongside the retake.

Profile the same geometry with both implementations. Report packed bytes,
submitted triangles, batches and every incorrectly rejected face. Track
non-detail meshes and new textures separately. Give frame timings only
if actually measured and name the renderer and device used.
```

See the [reference images](references/README.md), [paired gallery](SURFACES.md)
and [review](ART_REVIEW.md) for examples.

## Capture and check

Use Node 24 from the repo root. Reuse the [shared runner](../../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser).
If none is active, start `node tools/qa/runner.mjs` in a separate terminal.
The following Tideway example captures the same three views as the quick start.

```sh
node tools/qa/map_views.mjs --review --clay --only=kiosk,coffee,eastlink,clay tideway
node tools/qa/map_detail.mjs --profile tideway
node --test tools/qa/detail_layer.test.mjs
node tools/qa/map_routes.test.mjs --all-starts tideway
```

Capture submission returns a job ID immediately. Wait for `tools/qa/results/<id>/result.json`,
check errors and logs, then open the PNGs. Repeat the command after editing. Compare
the two job IDs. The clay frame repeats the **first review camera** before filtering.
For Tideway this is `kiosk`. Keep that camera and `clay` in the selection for a matched
pair. Clay preserves material sidedness, transparent surfaces and cutouts.
Use [map_views.mjs](../../tools/qa/map_views.mjs) for the review lists and
[map_inspection.mjs](../../tools/qa/map_inspection.mjs) for additional cameras. Use `node tools/qa/map_views.mjs --full --only=ridge,northshore keel` for views outside the review list.

Depot also has its own geometry and checks. Include these alongside the shared mesh audit.

```sh
node tools/qa/map_views.mjs --detail depot
node tools/qa/map_detail.mjs --profile depot
node tools/qa/building_traversal.mjs 60
node --test tools/qa/depot_bakes.mjs
node tools/qa/depot_map.mjs --check
```

If a geometry edit invalidates navigation, visibility or plans, follow the
[map rebuild instructions](../QA_REPORT.md#replaying-map-checks) for the affected map
or [Depot instructions](../../tools/README.md#local-checks-and-level-changes).
Check the generated differences. For shared changes repeat the route suite across
all maps with `node tools/qa/map_routes.test.mjs --all-starts`.
