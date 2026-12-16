# Caldera at player height

[Map and routes](caldera.md) · [Independent review](PHOTO_REVIEW.md#caldera)

The four targets are **AI-generated photographic references** based on actual game frames. The two game columns below use the same camera positions, clear daylight and a 95° field of view. The original [gallery](caldera/photo/gallery-source.webp) and [cooling trench](caldera/photo/ravine-source.webp) inputs used the same positions with a slightly wider field of view and earlier sign artwork. The scene remains playable in 3D. None of the full-scene references are drawn in the game.

## Compare the frames

| Target | Before | Revised |
|---|---|---|
| [![West intake target](references/caldera/westSpawn.webp)](references/caldera/westSpawn.webp) | [![West intake before](caldera/photo/westSpawn-before.webp)](caldera/photo/westSpawn-before.webp) | [![West intake after](caldera/photo/westSpawn-after.webp)](caldera/photo/westSpawn-after.webp) |
| [![East outflow target](references/caldera/eastSpawn.webp)](references/caldera/eastSpawn.webp) | [![East outflow before](caldera/photo/eastSpawn-before.webp)](caldera/photo/eastSpawn-before.webp) | [![East outflow after](caldera/photo/eastSpawn-after.webp)](caldera/photo/eastSpawn-after.webp) |
| [![Gallery over the two generators target](references/caldera/gallery.webp)](references/caldera/gallery.webp) | [![Gallery over the two generators before](caldera/photo/gallery-before.webp)](caldera/photo/gallery-before.webp) | [![Gallery over the two generators after](caldera/photo/gallery-after.webp)](caldera/photo/gallery-after.webp) |
| [![Cooling trench target](references/caldera/ravine.webp)](references/caldera/ravine.webp) | [![Cooling trench before](caldera/photo/ravine-before.webp)](caldera/photo/ravine-before.webp) | [![Cooling trench after](caldera/photo/ravine-after.webp)](caldera/photo/ravine-after.webp) |

### Adjacent views

| Camera | Before | Revised |
|---|---|---|
| Turbine hall | [![Turbine hall before](caldera/photo/turbines-before.webp)](caldera/photo/turbines-before.webp) | [![Turbine hall after](caldera/photo/turbines-after.webp)](caldera/photo/turbines-after.webp) |
| Eastern chiller | [![Eastern chiller before](caldera/photo/eastcold-before.webp)](caldera/photo/eastcold-before.webp) | [![Eastern chiller after](caldera/photo/eastcold-after.webp)](caldera/photo/eastcold-after.webp) |
| Generator at the plinth | [![Generator at the plinth before](caldera/photo/drum-before.webp)](caldera/photo/drum-before.webp) | [![Generator at the plinth after](caldera/photo/drum-after.webp)](caldera/photo/drum-after.webp) |
| Boiler turn | [![Boiler turn before](caldera/photo/boiler-before.webp)](caldera/photo/boiler-before.webp) | [![Boiler turn after](caldera/photo/boiler-after.webp)](caldera/photo/boiler-after.webp) |

## What changed

The blue intake has a feed-water panel with wire tails routed into a junction box. The red outflow has twin pressure gauges, two return lines and a HOT RETURN plate. Their fixing rails sit against the walls on either side of the entrance. The chevrons still indicate both available turns.

The gallery handrail has a round profile, yellow paint worn down to steel and bolted feet. Breaks in the floor grating follow the lids and the cabinet bases. Steam pipes hang from the trusses. Clerestory windows sample a distant mountain panorama by viewing direction so the peaks continue across mullions as the player moves. The masonry behind the windows still blocks movement.

Fractured volcanic columns hang over the upper retaining wall of the cooling trench. Condensation lowers the pavement roughness near its drain even on dry days. The shared rain shader still handles rainfall. Mineral deposits and concrete seams reuse the existing weathering samples. The additional shader detail runs on Medium and above.

### What the first retake revealed

In [the east start](caldera/photo/eastSpawn-trial.webp), the pipe ends cut into the OUTFLOW sign. The dial on the right was difficult to read, and the conduit above the route arrows stopped abruptly. The second pass capped the pipes below the sign, changed the task light and ran both lines into junction boxes.

In [the cooling trench](caldera/photo/ravine-trial.webp), the bright pavement ran right up to the chiller. The reviewer asked for stronger contact around the base and less glare on the far vents. The second pass added a dark mounting strip and grease, moved the lamps, broke up the water edges and softened the repeated wall stains. At the turbines, the floor joints now fade as they get smaller than a pixel.

### Instrument review

The second review flagged the [shallow switch faces](caldera/photo/drum-trial.webp), bright upper opening behind the fan and hard-to-read pressure gauges. The third pass added rocker caps with tilted indicator lenses and rotary grips aligned to the printed panel. The same coordinates drive the panel artwork and the controls. Louvers now span the opening over the vestibule roof. Wider tick marks and a darker dial rim help the pressure gauges read from the aisle.

The reviewer could distinguish the raised controls even in the neutral pass and read the smaller gauges in daylight. The next review focused on glare from the turbine vanes and the faint shadows under the fan base and gallery bolts.

The fourth pass lowered the local fill light and gradually darkened the recessed edge of each vane. A darker steel finish keeps the support brackets visible under the fan. The fan feet and rail bolts now cast soft contact shadows using the existing shadow texture.

The reviewer could now pick out the fan bolts from either side of the turbine hall and the darker edges of the blue vanes from the gallery. The next comparison focused on the pools of window light on the concrete and the warm highlights along the rails.

### Window light and rail wear

In the [fourth gallery view](caldera/photo/gallery-fourth.webp) the upper grip looked as matte as the posts. The fifth pass dulls the exposed steel just below the polished crown. The reflected highlight moves around each tube as the camera turns.

The [fourth turbine view](caldera/photo/turbines-fourth.webp) shows the same concrete from floor level. The fifth pass traces the reflected sightline from the concrete to the five high windows on each wall and the roof opening. The existing roughness and wear patterns break up the light. This approximation handles fixed openings and omits reflections of equipment and players.

The reviewer saw broken reflections across the red lines from both angles and a highlight along both gallery grips. The walls behind the drums still look matte. In the target, the pipes near the ceiling pick up blue from the sky and bright reflections at the clamps.

## Repeat the checks

Run `node tools/qa/map_photo.mjs caldera` with the shared runner active. Add camera names to retake a subset. Use `--clay` to append a neutral pass of the first view. Game captures use native 1088 × 612 on Medium in Chromium with SwiftShader. The six jobs below logged no errors. Every retake matched the original camera position and weather.

| Capture | QA job | Build stamp | Frames used here |
|---|---|---|---|
| Original at `f91fc3c` | `1797451309350_maps_calderaPhoto` | `1797451309561` | All eight before views |
| First pass | `1797451667540_maps_calderaPhoto` | `1797451961724` | East spawn and cooling trench trials |
| Second pass | `1797452261778_maps_calderaPhoto` | `1797452544106` | Eastern chiller, generator trial and gallery geometry |
| Third pass | `1797452851421_maps_calderaPhoto` | `1797452902804` | Both spawns, cooling trench, boiler and generator geometry |
| Fourth pass | `1797453368121_maps_calderaPhoto` | `1797453368478` | Generator and the earlier gallery and turbine hall views |
| Fifth pass | `1797453835079_maps_calderaPhoto` | `1797453891096` | Gallery and turbine hall |

The [gallery geometry inspection](caldera/photo/clay-after.webp) keeps the clipboard, cutouts and window material visible. The neutral pass replaces opaque standard materials. The [generator geometry inspection](caldera/photo/drum-clay.webp) shows the instrument faces and knobs projecting from the door.

The offline visibility bake changed to `aad16560` with 107 targets. The shipped navigation binary `51dd9645` still matches the collision geometry. All 11 route checks passed, including 48 walks from the starts to the three rotating scoring areas. Players crossed all ten doors in both directions. The spawn check found no exposed pair among 25,920 jitter combinations, and all 32 pads passed the 42 m check across 13,648 sampled floor points.

```sh
node tools/qa/map_routes.test.mjs --all-starts caldera
node tools/qa/spawn_sightlines.mjs 0.5 2 caldera --ffa
node tools/qa/map_detail.mjs --profile caldera
node --test tools/qa/signage.test.mjs tools/qa/detail_layer.test.mjs tools/qa/material_wear.test.mjs tools/qa/surface_noise.test.mjs
```

### Cost

| Static inventory | Before | Revised |
|---|---:|---:|
| Meshes | 76 | 81 |
| Triangles | 225,393 | 246,965 |
| Unique buffer bytes | 11,934,854 | 13,866,762 |
| Canvas pixels | 3,117,056 | 3,117,056 |
| Draw calls across eight views before the fourth pass, min–max | 77–117 | 79–121 |
| Detail batches | 3 | 3 |
| Detail triangles | 85,222 | 104,314 |
| Detail triangles submitted across 20 camera frustums | 975,828 | 1,350,010 |

The fourth pass added 160 triangles to the existing shadow batch. Its three retakes preceded the new visibility bake. After that bake, the gallery used 88 draw calls and the turbine hall used 121. The counts held across the shader update, comparing the previous build `1797453771795` in job `1797453793232_maps_calderaPhoto` with the fifth pass.

The three new WebPs total 433,922 bytes on disk. Each adds one color sampler to its own material. The floor grates reuse the existing walkway maps. The shader changes reuse the existing texture samples. The added task lamps use the existing light pool. There are no new render passes. These inventory and image checks do not measure GPU frame times.

## Reference prompts

### [westSpawn](references/caldera/westSpawn.webp)

Input `westSpawn.png` from `1797451309350_maps_calderaPhoto`.

> Use this actual 16:9 game screenshot as the template for a real-world documentary photograph of a working geothermal station in Iceland. Match the identical camera, composition, clear walkway, warning triangle, blue stripe and TURBINES entrance. Rebuild it all as real materials, diffuse light reflected from concrete, chipped paint and brushed galvanized steel. Broad foreground left pier with a blue-green wall-mounted feed water instrument cabinet, working meters and control buttons, wire bundle below with clamps, local hooded fluorescent light and small WEST INTAKE sign. Add realistic service markings, joints in the concrete, galvanized conduits and brackets, bolted plates, subtle wear on the floor by the threshold. Preserve the glowing white arrows on the corrugated wall ahead and the location of both paths leading left and right. Sharp deep focus, natural light, restrained color. No people, no HUD or weapons.

### [eastSpawn](references/caldera/eastSpawn.webp)

Input `eastSpawn.png` from `1797451309350_maps_calderaPhoto`.

> Create a true-to-life, wide-angle location photograph of a real geothermal power plant using the identical 16:9 composition, framing, room architecture, camera and proportions as this game screenshot. Preserve the wide open threshold with lights, TURBINES sign, red stripe along the walls, warning triangle and chevrons pointing both left and right ahead. On the large concrete wall to the left, a pair of vertical hot water return lines in worn red and copper, two analog pressure gauges, metal clips and small HOT RETURN sign, with an amber lamp above. Let the surfaces tell the story of a working facility, discolored concrete, conduits, metal junctions, structural bolts, realistic worn floor, fastenings, brushed steel and hazard markings. Warm bounced light in balance with industrial fixtures, no cinematic contrast, deep focus. No people, HUD or weapons.

### [gallery](references/caldera/gallery.webp)

Input `gallery.png` from `1797433324689_maps_caldera`.

> Make a real, wide-angle, deep focus, detailed location photograph from the identical camera as this screenshot, as if this were an operating geothermal power station built into a volcanic ridge in Iceland. Extremely realistic natural materials, rich but believable color, balanced daylight from above and industrial lighting, soft reflected light, no cinematic filters. Preserve 16:9 crop, composition, room architecture, number of machines, square concrete plinths, colors and labels on the blue and cyan vertical cylindrical turbines, overhead black steam pipes, clerestory windows and steel trusses. Close foreground gallery walkway with worn yellow painted safety handrail, clipboard, vented steel tread floor plates attached with bolts. Rebuild every object as a real piece of industrial equipment with logical cable routing, fastenings, support structures, restrained signs of use at contact points, paint wear, patinated steel, weathered concrete. No people, weapons or HUD. A tangible real-world photographic reference for environment artists.

### [ravine](references/caldera/ravine.webp)

Input `ravine.png` from `1797433324689_maps_caldera`.

> Make a wide-angle, deep focus, extremely realistic daylight location photograph of this exact scene as an operating geothermal power station's outdoor cooling alley cut into a tall ridge of fractured columnar basalt in Iceland. Use the identical 16:9 framing, eye height, position, camera direction and layout as the input game screenshot. Keep the walkway clear and preserve cyan pipes on brackets, cross beams above, chiller 04 with two upright copper pipes, a pressure gauge, a red valve wheel, cooler fins and yellow-black warning stripes on its base, and the drain running along the floor. Rebuild every object as in real life. Show realistic moist weathered concrete walls below rugged fractured basalt ledges with tufts of moss visible above the alley, pipe supports and insulation, anchored conduit, cable slack, rust and mineral leaching around drips, crossing joints, damp pavement and gutter. Subtle patina of a real working plant. Natural bounced light, believable colors, fine detail. No people, no HUD or weapons. Photograph for use as an art direction target.

## In-game textures

These three separately generated textures use text prompts alone. The rock and handrail colors wrap around 3D surfaces. The ridge is a distant environment image. Only Caldera loads these files.

### [ridge](../../public/assets/textures/Caldera/ridge.webp)

> Create a very wide panoramic landscape photograph for a distant mountain view through industrial building windows in Iceland. Ultra-wide 3:1 horizontal composition. Telephoto view across an active geothermal highland valley, all features distant by at least one kilometre. A natural mountain skyline across the entire frame from left to right broken by irregular black volcanic mountains streaked with remnant snow patches, soft partly cloudy blue sky over the top 32 percent. Ochre and mossy green treeless ridges crossed by pale gravel tracks and winding streams through the lower half, two tiny distant rising plumes of white steam. Late spring side lighting, sharp and true to life field photography. NO window, NO buildings, NO people, NO text, NO foreground. Full bleed, sky and land extend right to the edges of the image.

### [basalt](../../public/assets/textures/Caldera/basalt.webp)

> Square seamless tiling rock texture for use on a 3D basalt cliff. Orthographic photograph, front on and frame-filling, showing a 4 meter area of cold Icelandic columnar basalt, unusually clear vertical joints, smaller cracks, some mossy turf hanging down over the fractured dark gray stone ledges and a scattering of ochre gray lichen in organic patches, damp near the fractures. Clear and bright diffuse overcast ambient light without harsh sunlight. Detailed variation, real photographic materials. Mineral stone dominates. Seamless in both dimensions, not a view of the landscape. Absolutely no horizon, border, edge, typography, sky, figures, objects or background.

### [rail](../../public/assets/textures/Caldera/rail.webp)

> Wide 3:1 texture atlas consisting only of one continuous painted metal surface with chipped, worn warm bright industrial yellow safety paint over dark charcoal steel. Seamless left to right. Orthographic close photograph in clear overcast lighting without reflections, a 150 by 50 centimeter piece of flat steel, no seams, borders, lines or fittings. Yellow paint covers 87% of the image and has a fine orange peel finish. Numerous tiny irregular chips of old dark rust showing through in small clusters in some areas with most of the paint intact and bright safety yellow. Also a few tiny specks of bright metal. Entire image is only the paint surface. No welding, letters, numbers, graphics, objects or shadows. A photorealistic color map for a game environment artist.
