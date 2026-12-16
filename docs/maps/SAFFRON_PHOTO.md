# Saffron at player height

[Map and routes](saffron.md) · [Independent review](PHOTO_REVIEW.md#saffron)

Three **AI-generated photographic references** guided this pass through [Saffron](saffron.md). Each started from one frame of the running game. The two right columns show actual game captures at the same camera pose and settings. Open any image to inspect the full frame.

| Photographic target | Before | Revised |
| --- | --- | --- |
| [![Western lane target](references/saffron/westSpawn.webp)](references/saffron/westSpawn.webp) | [![Western lane before](saffron/photo/westSpawn-before.webp)](saffron/photo/westSpawn-before.webp) | [![Western lane after](saffron/photo/westSpawn-after.webp)](saffron/photo/westSpawn-after.webp) |
| [![Fountain and campanile target](references/saffron/tower.webp)](references/saffron/tower.webp) | [![Fountain and campanile before](saffron/photo/tower-before.webp)](saffron/photo/tower-before.webp) | [![Fountain and campanile after](saffron/photo/tower-after.webp)](saffron/photo/tower-after.webp) |
| [![Covered market target](references/saffron/arcade.webp)](references/saffron/arcade.webp) | [![Covered market before](saffron/photo/arcade-before.webp)](saffron/photo/arcade-before.webp) | [![Covered market after](saffron/photo/arcade-after.webp)](saffron/photo/arcade-after.webp) |

**Western lane.** The blank short wall now carries a fired tile with a right arrow. The west side uses a cream MERCATO plaque, while the east side uses a teal CISTERNA plaque. Downpipes and iron lantern brackets mark the two shutters on the near façades.

**Campanile.** The original bell sat behind the sill. The replacement has a turned lip, an inner casting, a visible clapper and a timber yoke attached to the belfry beams. The entrance has two boarded leaves, inset wooden rosettes and iron ring pulls. Curved terracotta caps and folded, wind-bent palm leaves change the skyline.

**Arcade.** Look above the lantern for individual deck boards crossing the joists. The timber grain follows each long edge. Price cards identify the fruit, which changes in shape and colour across the crates. Two slats with nail heads enclose each tray. Scalloped canvas hangs over the shopfronts and fringes follow the curved hems of the rugs.

## What changed after the first retake

The [first west entrance](saffron/photo/westSpawn-first.webp) showed daylight beneath the outer roof tiles and angular flowers hanging from the coping. The second pass seats the arches of the tiles in a continuous course, gives the downpipe a flared outlet, and bends separate flowering shoots over a real planter lip. Compare the [neutral entrance view](saffron/photo/clay-after.webp) to check the support bracket and stonework. The cutouts and decals retain their colour in that view.

In the [first tower retake](saffron/photo/tower-first.webp), the front ledge still hid the lower edge of the bell. Moving its timber support 96 cm toward the square exposes more of the casting. The [stair view](saffron/photo/towerrear-after.webp) checks the shutters, tile edges and rear approach to the same tower.

The [arcade trial](saffron/photo/arcade-first.webp) showed the top of the piles, while the [side view](saffron/photo/stalls-first.webp) revealed angular lemons and dark, coarse spots. The outer fruit now has more segments, a softer taper and finer mottling. The interior fruit uses fewer segments to save geometry.

## Other approaches

| Camera | Before | Revised |
| --- | --- | --- |
| Eastern lane | [![Eastern lane before](saffron/photo/eastSpawn-before.webp)](saffron/photo/eastSpawn-before.webp) | [![Eastern lane after](saffron/photo/eastSpawn-after.webp)](saffron/photo/eastSpawn-after.webp) |
| Fruit stand and fountain | [![Fruit stand and fountain before](saffron/photo/stalls-before.webp)](saffron/photo/stalls-before.webp) | [![Fruit stand and fountain after](saffron/photo/stalls-after.webp)](saffron/photo/stalls-after.webp) |
| Silk market | [![Silk market before](saffron/photo/souk-before.webp)](saffron/photo/souk-before.webp) | [![Silk market after](saffron/photo/souk-after.webp)](saffron/photo/souk-after.webp) |
| Cross street | [![Cross street before](saffron/photo/alley-before.webp)](saffron/photo/alley-before.webp) | [![Cross street after](saffron/photo/alley-after.webp)](saffron/photo/alley-after.webp) |
| Cistern walk | [![Cistern walk before](saffron/photo/terrace-before.webp)](saffron/photo/terrace-before.webp) | [![Cistern walk after](saffron/photo/terrace-after.webp)](saffron/photo/terrace-after.webp) |

## Captures and checks

With the [shared runner](../../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser) active, run the following commands from the repository root.

```sh
node tools/qa/map_photo.mjs saffron --default westSpawn eastSpawn tower stalls arcade souk alley terrace towerrear --clay
node tools/qa/map_routes.test.mjs --all-starts saffron
node tools/qa/map_detail.mjs --profile saffron
node --test tools/qa/signage.test.mjs tools/qa/detail_layer.test.mjs tools/qa/material_wear.test.mjs tools/qa/surface_noise.test.mjs
```

The before job `1797451498411_maps_saffronPhoto` used the map from `f91fc3c`. The first retake was `1797451641208_maps_saffronPhoto`. The final retake was `1797452108816_maps_saffronPhoto`. The captures used 1088 × 612 native Medium in Chromium with SwiftShader, 95° horizontal field of view, the default map lighting and a reset ambience clock. The shared [sunlight update](../../src/world/MapSun.js) also fits the shadow map to the town. Software captures establish visibility and framing. Hardware frame times remain unmeasured.

All 10 route checks passed, including 48 walks from the 16 team starts to three sites, 13 doorways in both directions and the shipped navigation data. I rebuilt the [visibility table](../../public/assets/pvs/saffron.json) using `node tools/perf/bake_pvs.mjs --offline --map saffron --jobs 2`. It covers 57 targets with hash `d73c3381`. The detail check verified 20 camera projections and found no dropped visible triangles or invalid normals. The 11 surface and geometry tests passed.

### Rendering cost

| Inventory | Before | Revised |
| --- | ---: | ---: |
| Level meshes | 49 | 56 |
| Level triangles | 294,197 | 305,559 |
| Geometry buffer bytes | 17,199,998 | 16,637,122 |
| Canvas pixels | 1,347,584 | 1,611,008 |
| Shared detail batches | 6 | 6 |
| Detail triangles | 99,877 | 98,263 |
| Detail triangles submitted across 20 projections | 880,066 | 923,938 |

The eight map-specific WebPs total 2,644,666 bytes on disk. Palm and flower cutouts replace much of the individual leaf geometry. The palm reuses its colour texture in the emission slot, as do the directional plaques. The citrus, price cards and flowers each sample a colour map. The two new surface sets replace existing colour, normal and roughness slots. No additional render pass runs per frame.

## Image prompts and sources

The images in the left column are for review only. The game loads four separately generated textures on Saffron, along with linear maps derived from two of them.

### [Western lane](references/saffron/westSpawn.webp)

The [input frame](saffron/photo/westSpawn-before.webp) was `westSpawn.png` from `1797451498411_maps_saffronPhoto`. This is the same frame used for the baseline.

> A crisp wide 16:9 documentary photograph on location in an old coastal Sicilian town, made by recreating this exact video game screenshot in reality. Preserve the camera height, framing, sunlight direction, all original shapes, shadows, cobblestones, the low stucco wall, window shutters and the very narrow footpath continuing on the right. Every inch is rich with authentic old Mediterranean vernacular construction and signs of life. Traditional glazed ceramic direction plaque for MERCATO with worn blue border and right pointing arrow hung on the low left wall. On the near right wall a few worn wooden shutters, an iron lantern, rain pipe and delicate curling vines. Trailing pink bougainvillea spilling over terracotta ridge tiles above the low wall. Old stone visible beneath flaking render. Warm sunlight and open shade, sharp realistic details everywhere. Keep the path free. No people, HUD, vehicles, weapons or watermarks.

### [Fountain and campanile](references/saffron/tower.webp)

The [input frame](saffron/photo/tower-input.webp) was `tower.png` from `1797433148843_maps_saffron`. This earlier capture shares the gallery pose and has a slightly wider field of view.

> Rebuild this exact 16:9 video game screenshot as an authentic eye-level architecture photograph of the same place, an old Mediterranean market square in Sicily or coastal North Africa. Match the crop, camera, relative scale of all objects, open walking routes, blue sky, sunny midday light direction and composition precisely. Keep all landmarks in place including the octagonal tiled fountain, ochre tall belfry with open bell and green dome, circular blue rosette window, timber doors, balcony, draped kilims, side archway and striped AGRUMI fruit stall. Recreate the small details of the construction as it would really exist. Lime plaster flaking from masonry, streaks of patina on hand-laid stone, carved door, worn brass, hand-glazed tiles, wrought iron balcony railings and spilling flowers, green date palms and distant terracotta roofs, citrus crates piled with varied fruit, subtle reflections and wet stone by the fountain. Photoreal, deep focus, lifelike sunlight, subtle optical details and natural colors. No people, HUD, weapons, added signs or watermarks. The goal is a photographic environment reference for 3D artists.

### [Covered market](references/saffron/arcade.webp)

The [input frame](saffron/photo/arcade-input.webp) was `arcade.png` from `1797433148843_maps_saffron`. This earlier capture shares the gallery pose and has a slightly wider field of view.

> Photograph of exactly the same scene from this video game screenshot as a real Sicilian or North African old covered market street. Match the 16:9 crop, first person eye level, camera lens, sunlight direction, alignment of all doorways, proportions and left-right arrangement exactly. Keep the foreground AGRUMI fruit stall on the left with real ripe citrus and leaves heaped in wooden crates with price cards, woven kilims hanging on the right stall, scalloped striped fabric awnings, terracotta walls, warm iron lantern hanging center, cobbles, round stone arches, luxuriant date palm beyond. Real materials and traditional craftsmanship throughout, natural folds, handmade frayed tassels, slatted wood ends, peeling paint, worn paving, lime plaster spalled at the bases, dirty hand-cut stone joints and rain streaks. Deep focus, rich natural shade with soft bounce lighting and sun beyond. Shoot it like documentary photography with a modern full frame camera. No people, HUD, weapons, watermarks. This is the photorealism target for the game environment.

## Material prompts

All four assets started from text alone. The palm and bougainvillea cutouts have alpha channels. The two opaque colour maps repeat. For each colour map, central differences of luminance at one and two texel offsets provided approximate tangent-space normals at 512 × 512. Roughness rises in darker crevices and at steeper edges. Both data maps use the same UVs as their colour map.

### [Date palm](../../public/assets/textures/Saffron/palm.webp)

> Produce a single production-quality botanical cutout on transparent background, a photographic specimen of one single green date palm frond fully isolated, elongated landscape frame 3:1. Entire leaf viewed from precisely overhead laid flat on a light table without any bend in the central midrib. Its single stem at the far LEFT edge runs straight horizontally along the CENTER of the frame to the fine tapering tip at the far RIGHT edge. Long thin naturally spaced narrow pointed pinnate leaflets on both sides tapering irregularly, swept toward right. Medium warm olive greens with a few golden brown tips and fresh golden lime green highlights, visible veins and imperfections. Only one leaf, 3 percent breathing space. Crisp photorealistic detail, diffuse daylight, absolutely no shadows on the background. Transparent gaps between leaflets.

### [Flowering shoots](../../public/assets/textures/Saffron/flowers.webp)

> Square transparent 2x2 photorealistic botanical specimen texture atlas of four SEPARATE isolated cutouts. Each of the four quadrants contains one entire distinct spray of Mediterranean bougainvillea trailing downwards, a single woody stem forking into a few branching tendrils with many delicate green oval leaves and clusters of bright papery fuchsia flowers. The stem starts at TOP CENTER of its quadrant. Its shoots reach toward the lower edge. TOP LEFT: dense flowering spray rounded triangular with vivid pink bracts. TOP RIGHT: long thin trailing vine with many dry tips, olive green leaves and a handful of deep pink bracts. BOTTOM LEFT: Airy vivid green trailing bougainvillea with small white flowers. BOTTOM RIGHT: Irregular leaf and flower spray with many salmon pink bracts, dry brown leaves and hot pink flowers. Botanical realism and beautiful texture with warm daylight from above. Pin sharp botanically accurate fine details, translucent leaf veins, fine branches. Isolated, NO pots, NO ground, NO shadows underneath. Leave clear transparent gaps between the leaves. No object overlaps another, 5 percent of each quadrant at edge is empty. No text or borders or grids.

### [Weathered timber](../../public/assets/textures/Saffron/timber.webp)

[Normal](../../public/assets/textures/Saffron/timber_normal.webp) and [roughness](../../public/assets/textures/Saffron/timber_roughness.webp) maps

> Square seamless TILEABLE authentic weathered timber albedo scan. Photorealistic CLOSE UP of the grain of one gigantic worn plank of chestnut wood. Horizontal wood grain along the left-right direction with many fine fibers, small long drying cracks and nail holes, knots, scuffed patches and brown weathered patina with flecks of ancient worn off ochre paint. Warm medium brown. This is the aged wood used in old market crates and rafters in Sicily. The grain must run straight horizontally all the way across. Absolutely no seams, no borders or joins between planks, only a single continuous flat wood surface fills the frame. Orthographic straight-on scan, flat even diffuse lighting without shadows or glare. A game ready albedo map.

### [Flaking plaster](../../public/assets/textures/Saffron/plaster.webp)

[Normal](../../public/assets/textures/Saffron/plaster_normal.webp) and [roughness](../../public/assets/textures/Saffron/plaster_roughness.webp) maps

> A square photoreal seamless TILEABLE albedo texture reference photograph for a video game material. Old sunbleached sandy cream lime plaster in coastal Sicily on a rough stone wall. Field of view covers 4 by 4 metres, 100 percent full frame old warm ivory pale lime stucco. Random fine surface grain, crumbly spalling with a few clusters of chipped edges exposing beige caked mortar, flaking and peeling layers and some worn patches, fine cracks, dusty grey stains in delicate vertical trails, water damage and a scattering of mineral deposits. Very pale warm cream plaster occupies more than 80 percent of the surface, irregular patches of old buff darker earth visible beneath. This is still a beautiful inhabited village. Flat head-on orthographic scan, even illumination no directional light, no shadows, no corners or edges or objects. Diffuse map only, fills every pixel, uniform average brightness, fine natural detail.
