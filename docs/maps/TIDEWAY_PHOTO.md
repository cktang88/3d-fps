# Tideway at player height

[Map and routes](tideway.md) · [Independent review](PHOTO_REVIEW.md#tideway)

These four **AI-generated photographic targets** each use one game screenshot. The playable terminal uses 3D geometry, scanned materials and printed signage. The generated images are stored here for comparison only.

| Target | Before | Revised |
|---|---|---|
| [![West entrance target](references/tideway/westSpawn.webp)](references/tideway/westSpawn.webp) | [![West entrance before](tideway/photo/westSpawn-before.webp)](tideway/photo/westSpawn-before.webp) | [![West entrance after](tideway/photo/westSpawn-after.webp)](tideway/photo/westSpawn-after.webp) |
| [![East entrance target](references/tideway/eastSpawn.webp)](references/tideway/eastSpawn.webp) | [![East entrance before](tideway/photo/eastSpawn-before.webp)](tideway/photo/eastSpawn-before.webp) | [![East entrance after](tideway/photo/eastSpawn-after.webp)](tideway/photo/eastSpawn-after.webp) |
| [![Tram platform target](references/tideway/tram.webp)](references/tideway/tram.webp) | [![Tram platform before](tideway/photo/tram-before.webp)](tideway/photo/tram-before.webp) | [![Tram platform after](tideway/photo/tram-after.webp)](tideway/photo/tram-after.webp) |
| [![Pier staircase target](references/tideway/ferry.webp)](references/tideway/ferry.webp) | [![Pier staircase before](tideway/photo/ferry-before.webp)](tideway/photo/ferry-before.webp) | [![Pier staircase after](tideway/photo/ferry-after.webp)](tideway/photo/ferry-after.webp) |

The last row uses the original `ferry` inspection camera to match the target. Its eye sits 30 cm from a cargo plinth, too close for the player capsule. The [standing approach](tideway/photo/ferryStep.webp) moves the camera 45 cm clear of that spot. Compare its [clay view](tideway/photo/clay.webp) to see the new rail sleeves and side plates without the paint.

## How the views changed

The entrance on the tram side gained a route map. At the opposite door travellers can check ferry departures. Each display has its own steel case and light. The screens use the same timetable and stops as the concourse. The game keeps its original destinations wherever a reference invented another name. A ridged threshold and tactile strip lead past kick plates and a contactless reader.

The first [platform retake](tideway/photo/tram-first.webp) picked up the shopfront colors, but two reflected light strips ran like painted lanes. On the [pier](tideway/photo/ferry-first.webp), the thin rails gained anchored feet and the ferry gained louvres, a pair of life raft canisters on cradles, two small radomes and cabin blinds. The first pass left matching scratches on adjacent metal panels. The [view underneath](tideway/photo/underpass-first.webp) showed cabin lights reflecting well beyond the ship.

The next revision reduced the brightest room lights, broke up the reflections and varied the wear around the mounting points. Slotted drains, backed stair lamps, glazing clips and a protective sill give the larger surfaces visible edges. The office windows now vary in color and illumination around a corner. Some distant lights still look like flat white squares. The [second view below the promenade](tideway/photo/underpass-second.webp) exposed another problem. The two guidance lines ran straight into the columns. Both lines now bend around the staggered pillars with 1.29 m between their centres at the narrowest point.

| Adjacent camera | Before | Revised |
|---|---|---|
| Promenade | [![walk before](tideway/photo/walk-before.webp)](tideway/photo/walk-before.webp) | [![walk after](tideway/photo/walk-after.webp)](tideway/photo/walk-after.webp) |
| Under the promenade | [![underpass before](tideway/photo/underpass-before.webp)](tideway/photo/underpass-before.webp) | [![underpass after](tideway/photo/underpass-after.webp)](tideway/photo/underpass-after.webp) |

The second [side view](tideway/photo/tram-second.webp) and [end view](tideway/photo/outertram-second.webp) left the tram interior dim and the lights barely visible on the ground. A third revision increased the light from the ceiling strips, sampled the bright header of each poster to soften its reflection and gave the headlights a warm pool on the wet paving. Check the [view facing the cab](tideway/photo/outertram.webp) for the result.

The [next platform view](tideway/photo/tram-previous.webp) shows a softer edge to the poster reflection. The canopy still had a continuous band of pink light. In the [standing pier view](tideway/photo/ferryStep-previous.webp), the lit cabin windows had a uniform amber glow. The next revision fitted the canopy lamps with metal housings and end caps. Separate ceiling lights and curtains stand behind the ferry’s window frames. Inside each lit cabin, the light fades towards the seat backs and sill. Only the area near the windows is modelled.

The [first pass with cabin interiors](tideway/photo/ferryStep-dim.webp) looked too dark through the glazed windbreak. A second lighting pass raised the brightest ceiling lights and widened the reflected pools of gold on the planks.

The [platform below the new canopy](tideway/photo/tram-canopy.webp) still had a deep shadow at the ticket windows. Hooded warm lamps now sit over both openings on each side. The shader samples a softer reflection beneath the advertisements and gives the film of rain under the canopy a more continuous sheen. The rougher patches still break up reflections at the tracks.

The [independent reviewer](PHOTO_REVIEW.md#tideway) confirmed the entrance displays, improved ferry rails, corrected lines below the promenade, amber light below DUNE and both headlight reflections. The warmer cabin lights kept their dark recesses in both ferry views. The last tram retake showed broad, softly broken reflections under JAZZ and DUNE and light across the station approach. The improvements passed review. Two differences remain clear on the platform. The station wall has a straight horizontal shadow boundary and the tram roof and door rails catch less light than in the reference. On the pier, the target shows brighter portholes through the wet glass, light catching every tread, a glossier handrail and longer gold reflections across the deck.

## Rendering and traversal

[TidewayFinish.js](../../src/world/maps/TidewayFinish.js) projects the static station lights and both sides of the advertising cases onto the wet ground. The viewer's position changes which lights reflect. The station atlas supplies one extra sampler to the ground materials. Two scales of existing world noise break up the wet film. Low omits the reflections and clear weather dries the ground. These local approximations cannot reflect moving objects or account for all occlusion. There is no additional scene render.

[TidewayPier.js](../../src/world/maps/TidewayPier.js) uses the existing detail layers. The channel grates fit an unused strip on the print atlas. The new lamps use the existing light pool. The navigation and visibility bakes are unchanged. The 12 route checks included 48 player walks to the rotating sites, all 20 doorways in both directions, four lanes and 18 patrol points.

All 16 team starts passed the 41 m sightline check. None of the 27,864 combinations of offsets at two eligible spawn pads produced a direct line of sight. The wider `--ffa` check reports **26 of 32 pads clear**. Six free-for-all pads (indices 10–15) remain visible from parts of the field beyond 41 m. Running the same test on `f91fc3c` gave the same visibility counts and locations. A search within 6 m of each pad found no replacement set with comparable access and offset range. The original starts remain in place.

| Static inventory | Before | Revised |
|---|---:|---:|
| Level meshes | 73 | 73 |
| Level triangles | 160,205 | 175,923 |
| Unique buffer bytes | 8,602,332 | 9,914,380 |
| Canvas pixels | 5,246,976 | 5,246,976 |
| Detail batches | 5 | 5 |
| Detail triangles | 85,976 | 100,712 |
| Detail triangles submitted across 28 frustums | 1,146,030 | 1,376,004 |

### Repeat the checks

Use the [shared runner](../../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser) for the first command. `--default` keeps the terminal's rainy preview. The 1088 × 612 game captures use a 95° field of view, Medium quality, native resolution and SwiftShader. The inventory and software images do not measure hardware frame time.

```sh
node tools/qa/map_photo.mjs tideway ferryStep westSpawn eastSpawn tram ferry outertram underpass walk --default --clay
node tools/qa/map_routes.test.mjs --all-starts tideway
node tools/qa/map_detail.mjs --profile tideway
node tools/qa/spawn_sightlines.mjs 0.5 2 tideway
node --test tools/qa/signage.test.mjs tools/qa/detail_layer.test.mjs tools/qa/material_wear.test.mjs tools/qa/surface_noise.test.mjs tools/qa/map_textures.test.mjs
```

| Capture | QA job |
|---|---|
| Baseline at `f91fc3c` | `1797451498292_maps_tidewayPhoto` |
| First revision | `1797451616181_maps_tidewayPhoto` |
| Second revision | `1797452027239_maps_tidewayPhoto` |
| Tram lighting and underpass | `1797452643101_maps_tidewayPhoto` |
| Reflection filtering and edge falloff | `1797453123977_maps_tidewayPhoto` |
| Cabin windows and tram canopy | `1797453392178_maps_tidewayPhoto` |
| Cabin light and deck reflections | `1797453650318_maps_tidewayPhoto` |
| Tram platform lighting | `1797453874989_maps_tidewayPhoto` |

To check the captures locally, run `node tools/qa/check_photos.mjs` followed by the job IDs above in order. Seven standing views repeat from the original baseline. The reverse tram angle repeats from the first revision. The standing approach to the pier was added in the second revision. Draw counts stayed constant across the nine repeated standing views. The inspection camera at the plinth is excluded throughout.

## Reference prompts

Both entrances use the matched baseline. The ferry and tram targets use the earlier game frames from `1797433141812_maps_tideway`. Those frames predate the updated tram-door inserts and a small change in field of view. The two game columns use identical camera settings.

### West entrance

[Source game frame](tideway/photo/westSpawn-before.webp) · [Generated reference](references/tideway/westSpawn.webp)

> Transform this game frame into a convincing real architectural photograph taken with the same wide-angle lens from the exact same viewpoint in a rainy coastal ferry terminal at blue hour. Preserve every opening and sight line, crop, eye height and perspective. The camera stands under a shelter facing a dark-blue metal wall with a rectangular entrance. Keep the litter bin on the right, the rose pink strip lighting, TRAM LINK sign and yellow DUNE poster straight ahead and TIDEWAY sign on the right. At left, imagine the full-scale illuminated tram stop route diagram that travellers pass, with a metal case and a small wall-mounted card reader. Make this look like a busy, well-kept terminal just after the last passengers have passed through, with tactile paving, wet scuff marks or a mat at the threshold, realistic steel fasteners, construction joints and occlusion, imperfect contact shadows and natural fluorescent light bounces. Deep focus across the whole composition. No people or vehicles, no HUD, no overlays, no fantasy neon or illustration.

### East entrance

[Source game frame](tideway/photo/eastSpawn-before.webp) · [Generated reference](references/tideway/eastSpawn.webp)

> Transform this game frame into a convincing real architectural photograph taken with the same wide-angle lens from the exact same viewpoint in a rainy coastal ferry terminal at blue hour. Preserve every opening and sight line, crop, eye height and perspective. The camera stands under a shelter facing a dark-blue metal wall with a rectangular entrance. Keep the litter bin on the right, the cyan linear lighting, PIER 06 sign and ferry schedule straight ahead and TIDEWAY sign on the right. At left, imagine the full-scale illuminated ferry departure timetable that travellers pass, with a metal case and a small wall-mounted card reader. Make this look like a busy, well-kept terminal just after the last passengers have passed through, with tactile paving, wet scuff marks or a mat at the threshold, realistic steel fasteners, construction joints and occlusion, imperfect contact shadows and natural fluorescent light bounces. Deep focus across the whole composition. No people or vehicles, no HUD, no overlays, no fantasy neon or illustration.

### Tram platform

[Source game frame](references/tideway/tram-source.webp) · [Generated reference](references/tideway/tram.webp)

> Turn this exact screenshot into a convincing real-world full-frame architectural photograph on a rainy blue-hour evening. Camera position, wide angle, vanishing point, scale, aspect and crop unchanged. Keep the stopped maroon 03 NIGHT LINE streetcar at left, its doors and tram handles, overhead lines, the black and white worn concrete barrier at bottom, 2 backlit poster kiosks (JAZZ and DUNE), yellow safety strip, openings in white station at right and skyline in precisely their original positions. Make the tram believable in its detailing, panel transitions, and reflections. Look closely at the used, uneven surfaces of an actual well-maintained ferry terminal platform and station frontage. Show credible wet paving joints, drainage, glancing light in broken rain reflections, and signs of daily passenger use. True photographic materials and contact shadows. Same dark navy palette with restrained pink strip lighting. No people, extra vehicles, HUD, graphic overlays, dramatic bloom, shallow depth of field or concept art.

### Pier staircase

[Source game frame](references/tideway/ferry-source.webp) · [Generated reference](references/tideway/ferry.webp)

> Use this exact screenshot as the camera layout for a realistic night architectural photograph in a rainy working ferry terminal. Preserve the lens, perspective, crop and full wide composition. Keep the large passenger ferry with two red funnels behind the glazed wall at left, the dark staircase and aqua tread lights in the centre, AURORA poster at right, yellow mooring bollard, black deck and distant city in exactly the same positions. Show believable marine engineering on the ship, windows, rescue equipment, roof and illuminated bridge, an authentic glass curtain wall with traces of rain, physically supported handrails, anti-slip treads, worn surfaces and wet floor reflections. Capture the subtle materials, construction joints, industrial fastenings and ordinary traces of use of the real place. Preserve the cool blue twilight and warm highlights, accurate exposure with legible shadow detail. No people, HUD or overlays, exaggerated glow, shallow focus, illustration or game look.
