# Depot at player height

[Map and routes](../depot-routes.svg) · [Independent review](PHOTO_REVIEW.md#depot)

The three targets are **AI-generated photographic references**. Each used one game screenshot. The game still draws the yard, warehouse and approaches in 3D. A separate generated [freight texture](../../public/assets/textures/Depot/freight.webp) supplies the container doors, rippled glass and printed packing surfaces.

## Compare the frames

The two game columns use identical cameras, the default low sun and rain, a 95° field of view and the same 1088 × 612 native resolution. The two older inputs for Receiving and the crane hall have a slightly wider field of view and earlier sign artwork.

| Target | Before | Revised |
|---|---|---|
| [![Receiving target](references/depot/eastcourt.webp)](references/depot/eastcourt.webp) | [![Receiving before](depot/photo/eastcourt-before.webp)](depot/photo/eastcourt-before.webp) | [![Receiving after](depot/photo/eastcourt-after.webp)](depot/photo/eastcourt-after.webp) |
| [![Crane hall target](references/depot/warehouse.webp)](references/depot/warehouse.webp) | [![Crane hall before](depot/photo/warehouse-before.webp)](depot/photo/warehouse-before.webp) | [![Crane hall after](depot/photo/warehouse-after.webp)](depot/photo/warehouse-after.webp) |
| [![West approach target](references/depot/westSpawn.webp)](references/depot/westSpawn.webp) | [![West approach before](depot/photo/westSpawn-before.webp)](depot/photo/westSpawn-before.webp) | [![West approach after](depot/photo/westSpawn-after.webp)](depot/photo/westSpawn-after.webp) |

### Adjacent views

| Camera | Before | Revised |
|---|---|---|
| East approach | [![East approach before](depot/photo/eastSpawn-before.webp)](depot/photo/eastSpawn-before.webp) | [![East approach after](depot/photo/eastSpawn-after.webp)](depot/photo/eastSpawn-after.webp) |
| Container yard | [![Container yard before](depot/photo/southeast-before.webp)](depot/photo/southeast-before.webp) | [![Container yard after](depot/photo/southeast-after.webp)](depot/photo/southeast-after.webp) |

## What changed between reviews

**Receiving.** The [first retake](depot/photo/eastcourt-first.webp) brought out the container locks, service cabinets, conduit and roof edge. Repeated warning plates competed with the POWER 03 sign. The second pass keeps one warning on the incoming feed. It varies the cabinet faces and adds rain stains at the fixings. There are 23 closed containers in the yard. Each has an individual registration on both sides and the door. The asphalt now shows raised patches through the standing water.

**Crane hall.** The [first retake](depot/photo/warehouse-first.webp) added festoon cables, a load plate and drum end caps to the working hoist. More reflected light in the hall revealed individual wooden crates. The black uprights still disappeared against the stock, and the tyre tracks looked continuous across the aisle. The next pass added blue channels and broke up the tracks. Shipping labels follow the slope of the timber panels. Two reusable wraps are fitted to the scanned carton before the boxes are placed on the racks.

**Approaches.** The west target showed a service line running along the precast wall, with a lamp below it and stains below the lifting points. Both approaches now have clipped service runs, hooded lamps, fixing plates, storm drains and worn kerb markings. The conduit stops at each opening. The fixtures stay over the existing concrete plinth. The route arrows and physical geometry are unchanged.

**Floor and curb.** In the [east approach](depot/photo/eastSpawn-second.webp) a broad white reflection ran directly into the concrete. In the [crane hall](depot/photo/warehouse-second.webp) little light reached the floor between racks. A third pass interrupts standing water at the actual footings and leaves a 3 m opening between them. A visible material seam at the east start prompted one further retake. The finish now spans the underlying ground, concrete pad and road. The 28 mm offset at the concrete edge no longer interrupts the puddle mask. At the preview sun angle, light from the high windows reaches the far wall first. A softer approximation of indirect light falls onto the floor from the south doors and clerestory, fading beneath racks and following the sun colour and intensity.

**Cartons.** On the right of the [third warehouse view](depot/photo/warehouse-third.webp), three cartons had the same label and diagonal crease. Opposite corners of each pallet now show the other side of the scanned box. The paper varies between a full print, upright arrows and an address label. The [reverse angle](depot/photo/cartons.webp) shows the same stock at closer range. All boxes still share one scan.

**Window light and rain.** Compare the [previous aisle](depot/photo/warehouse-earlier.webp) and [pallet slats](depot/photo/cartons-earlier.webp). On stretches of concrete polished by traffic, the floor now reflects both end windows and the doors below them. The reflection shifts with the camera and breaks at the saw cuts. The [first reflection](depot/photo/warehouse-glare.webp) looked painted on. The revised highlight follows the bumps and fine wear on the concrete scan. It approximates the openings and does not reflect moving objects. A brighter timber finish makes the slats and feet easier to distinguish. Long bright streaks crossed the container doors in the [previous Receiving view](depot/photo/eastcourt-earlier.webp). Depot now uses 53% of the former streak length and 46% of the width, with the same particle count.

**Remaining differences.** The load in the target has glossy film and tensioned straps. The cartons in the aisle still show bare paper. The blue reflection of the pylon on the west approach also covers too much pavement.

## Repeat the checks

Use the [shared QA runner](../../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser) for the capture commands. The other checks run locally.

```sh
node tools/qa/map_photo.mjs depot --default
node tools/qa/map_photo.mjs depot warehouse eastcourt westSpawn eastSpawn southeast --default --clay
node tools/qa/map_photo.mjs depot warehouse eastSpawn --default
node tools/qa/map_photo.mjs depot eastSpawn --default
node tools/qa/map_photo.mjs depot warehouse cartons --default
node tools/qa/map_photo.mjs depot westSpawn eastSpawn southeast --default
node tools/qa/map_photo.mjs depot warehouse cartons eastcourt --default

node tools/qa/map_detail.mjs --profile depot
node --test tools/qa/depot_bakes.mjs
node tools/qa/building_traversal.mjs 60
node tools/qa/depot_lanes.mjs --full
node tools/qa/spawn_clearance.mjs
node tools/qa/depot_space.mjs
node tools/qa/depot_map.mjs --check
node --test tools/perf/weather_quality.test.mjs tools/qa/map_conditions.test.mjs
node --test tools/qa/signage.test.mjs tools/qa/detail_layer.test.mjs tools/qa/material_wear.test.mjs tools/qa/surface_noise.test.mjs
```

| Capture | Shared QA job |
|---|---|
| Original Depot at `f91fc3c` | `1797451498202_maps_depotPhoto` |
| Hoist, crates and container hardware | `1797451580256_maps_depotPhoto` |
| Blue channels and lettering | `1797451777050_maps_depotPhoto` |
| Floor and curb | `1797452519851_maps_depotPhoto` |
| East approach drainage | `1797452945482_maps_depotPhoto` |
| Carton labels and creases | `1797453401227_maps_depotPhoto` |
| First window reflections and finer rain | `1797453808054_maps_depotPhoto` |
| Revised `westSpawn`, `eastSpawn` and `southeast` | `1797453901542_maps_depotPhoto` |
| Revised `warehouse`, `cartons` and `eastcourt` | `1797454011229_maps_depotPhoto` |

Run `node tools/qa/check_photos.mjs` with the job IDs in capture order. The nine repeated standing views include the two office cameras and the rear yard. [The neutral warehouse frame](depot/photo/warehouse-clay.webp) retains the glazing, lighting and floor decals.

The shipped navigation hash `6f811b41` and visibility hash `81cf361a` still match. All 864 spawn-to-lane paths and four bake tests passed. The 60 Hz traversal run passed 309 checks, including 33 doors and six stair or ramp round trips. The full lane run passed 270 crossings between 30 and 240 Hz. All 32 spawn volumes were clear across 30,752 ground samples. All 11 material and sign tests passed along with seven weather and condition tests.

### Rendering cost

| Static inventory | Before | Revised |
|---|---:|---:|
| Meshes | 156 | 159 |
| Triangles | 242,131 | 260,619 |
| Unique buffer bytes | 12,818,258 | 14,204,546 |
| Canvas pixels | 2,363,392 | 2,625,536 |
| Detail batches | 2 | 2 |
| Detail triangles | 33,556 | 49,080 |
| Detail triangles submitted across 20 frustums | 287,160 | 448,052 |

The 660,268-byte freight WebP loads only on Depot. Two materials share it. The printed codes and warnings use a 512 × 512 canvas. Each of the three new draws samples one of those sheets. The receiving apron and east approach reuse the weather shader’s noise samples. The floor uses the existing directional light. Both material additions run on Medium and higher. No render pass was added. Both moving meshes retain their original 1,220 triangles. The checks used SwiftShader at Medium quality. Hardware frame times remain unmeasured.

Frame draw counts in the five matched views changed from 170 to 172 in the warehouse, 202 to 206 at Receiving, 150 to 153 at the west start, 197 to 199 at the east start and 209 to 210 in the container yard. The carton and lighting changes added no triangles or geometry buffers. The two reflection checks had 172 draws in the aisle and 223 at the carton stack. All six published comparisons passed standing clearance.

## Reference prompts

### [Receiving](references/depot/eastcourt.webp)

Input [`eastcourt.png`](depot/photo/eastcourt-source.webp) from `1797433022255_maps_depot`.

> Documentary photograph of this exact 16:9 view of a busy British freight depot between shifts. Reconstruct this game screenshot in real life, preserving eye level, building proportions, geometry, approach, perspective, sky and direction of warm light through a break in the rain clouds on the left. Preserve the open entrance marked 07 RECEIVING centered against the grey warehouse and the enamel POWER 03 sign and substation on the right. Stacked freight containers on the left. Add rich realistic physical details throughout, from container locking bars, markings and layers of peeling paint to warehouse clerestory glazing, industrial roof fittings, downpipes, trusses, wiring, utility boxes and natural streaking beneath fittings. Damp asphalt worn by years of lorries, dark patches and irregular shallow puddles reflecting the light, faded yellow hatching. High resolution wide angle location photograph, deep focus, sharp true to life textures and natural rich shadow detail. No people, vehicles, HUD, overlays or weapons.

### [Crane hall](references/depot/warehouse.webp)

Input [`warehouse.png`](depot/photo/warehouse-source.webp) from `1797433022255_maps_depot`.

> Rebuild this exact game screenshot as a high resolution wide angle documentary photograph inside a real English distribution warehouse. Keep this 16:9 framing, camera position, sightlines, aisle widths, open doors, perspective, shafts of warm afternoon sunlight entering from high on the right and deep shadows. Steel trusses, corrugated sheeting, industrial glass and old hanging factory lamps, yellow-orange overhead gantry crane, blue steel and orange racking labeled A3 and B3 with actual pallets of timber crates and shipping boxes. Model real construction, age, service lines, cables, stenciled markings, shipping labels, printed cardboard, straps, oil and forklift tyre marks, chipped patches in worn aisle paint and rough concrete. Tactile materials, actual location photography, deep focus, natural light bounce from outside, details both in shadows and highlights. No people, vehicles, HUD, overlays or weapons.

### [West approach](references/depot/westSpawn.webp)

Input [`westSpawn.png`](depot/photo/westSpawn-before.webp) from `1797451498202_maps_depotPhoto`.

> Location photograph of this exact 16:9 game view of an English freight yard pedestrian path, looking toward the left pointing sign for B COURTYARD, with wet reflective ground, industrial cooling tower, overhead pylon, storm sky and pipes. Keep the eye level, camera, field of view, silhouettes, lighting, scale and exact path, keep the route open. Bring the bare precast concrete walls to life with realistically subtle soaked concrete texture, long dark mineral runnels, service conduits following the seams, joints, tie holes, anchor plates, a few appropriate small fixed fixtures, a storm drain, subtle worn yellow traffic paint, weeds along the lower joints and streaks of water. This is the real-world counterpart to this exact screenshot. Sharp high-resolution natural materials, shadow detail, deep focus. No people, vehicles, HUD, overlay text or weapons.

### [Freight texture sheet](../../public/assets/textures/Depot/freight.webp)

Generated separately from a text prompt.

> A production-ready square photographic diffuse texture atlas of four aged industrial surface samples for a 3D game. EXACTLY a 2 by 2 grid of four equally sized perfect SQUARES meeting exactly in the middle with absolutely NO BORDERS, no spacing. Fill each quadrant all the way to the edges. Orthographic straight-on front elevations with no perspective, neutral even lighting, no shadows, no sky, no surrounding setting. TOP LEFT: full frame pair of heavily weathered blue-green sea freight container doors, both doors occupying the entire square, battered horizontal pressing ribs, scuffed rubber central seam, faded small white serial stencils, inspection stickers, scraped paint, brown rust in lower corners, but absolutely NO VERTICAL LOCKING BARS, these will be added in 3D. TOP RIGHT: the same container doors but faded oxide red with more chipped paint, different small white height weight stencils and a yellow caution sticker. BOTTOM LEFT: square texture of a cracked, dirty rippled milky industrial translucent glass windowpane as seen against a bright sky, with NO WINDOW FRAME OR BARS, slightly darker brown grime and runnels at edges, center light pearly white. BOTTOM RIGHT: head-on photograph of a slightly creased, scuffed tan corrugated cardboard shipping box panel, taped center seam, off-white barcoded parcel label on right and black printed this-side-up arrows on left. Photographic details sharp at every scale, physically real materials, flat albedo scan. No alignment guides, no annotations, no spaces or outlines between squares.
