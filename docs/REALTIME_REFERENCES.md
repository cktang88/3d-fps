# Real-time rendering references and field checks

This is the source review behind the [realism checklist](FIDELITY.md). See the [collection studies](GRAPHICS_COLLECTION.md) for the door clearance and daylight measurements. The examples below identify what to inspect, what changed in IRONLINE and which ideas still need a trial. Source links point to the revisions reviewed. The projects were inspected for their techniques. Their scenes, assets and implementations stay with their authors.

## Does the light agree with the weather?

At `b1dcb00`, the existing panorama orientation routine found the brightest sampled sky texel at **3.60°** elevation in [Bambanani Sunset][ref-poly_sunset] and **47.90°** in [Kloofendal][ref-poly_day]. These readings come from the 2K RGBE files, taking the luminance maximum every other column and row in the upper hemisphere. They measure a feature of the image. They do not establish the astronomical position of the sun.

Rotating a panorama around the vertical axis can line up the bearings while leaving a large height error. Depot at noon cast shadows for 51° with the bright patch 47.4° lower. In Orchard at dusk the patch was 37.9° **above** the 10° light. Increasing bloom would enlarge both cues.

- [Bruneton's demo][bruneton-code] evaluates sky radiance and adds the attenuated solar disc along the same light vector. [Hillaire's paper][ref-hillaire] and [sky shader][hillaire-code] show how to separate the sky lookup and direct source. [Epic's atmosphere guide][ref-epic_sky] explains the broad forward scattering that remains visible around the sun.
- [Neuchâtel][neuchatel-sky] selects skies by solar height, finds their bright azimuth and regenerates the filtered environment on a change. [Qatar Pearl][pearl-sky] derives wisps from a panorama's color ratios so the photographed disc can be suppressed. [Takram][takram] softens the solar limb over a pixel's angle. [PlayCanvas][playcanvas-sky] limits bright light behind cloud cover and before bloom.

**In this build** the [sky packer](../tools/lighting/skies.mjs) limits each photographed core against its surroundings. [DaySky](../src/render/DaySky.js) draws an angular disc with the shadow light's direction. [SkyLibrary](../src/render/SkyLibrary.js) switches between a daytime deck, low sun and overcast, then shares the filtered result with the weapon scene. This moves the convolution to profile changes. The set of cloud formations is fixed. Three 2048 × 512 source hemispheres cost 7.5 MiB decoded, plus 16 MiB for a shared RGBA16F panorama before GPU filtering. Tideway keeps its rainy night setup.

**Repeat check.** The [sky walk](../tools/qa/sky_walk.mjs) ran at 960 × 540 on SwiftShader. Two views each at Keel, Depot and Orchard crossed noon, dawn, dusk, rain at dusk, daytime mist and noon again. The world and weapon shared the environment texture on all 36 frames. Per-map texture counts stayed constant through the changes. Repeated noon frames differed by 0.58–1.18 levels on average per RGB channel out of 255. This checks restoration across switches. It says little about performance or how natural the light looks.

Use `--track` to follow the light in the second pose. The Keel gantry can block the disc. The fixed view of the ice steps shows cloud detail and shadow contrast more clearly. In Depot, inspect the stacked container during the rain sequence. The diagonal shadow on its ribs should weaken with the sun.

## Do a steel pipe, its painted label and the weapon belong together?

[Three r186's material setup][standard] stores the base color separately from the diffuse fraction. At 90% metalness, using raw color in a Lambert term adds **ten times** the intended contribution of that term. The error affects the custom fill, so a tenfold difference in final pixel brightness would be an incorrect prediction. Three uses [diffuseContribution for Lambert lighting][standard-fill] and [the blended reflectance for GGX][ggx].

[Materials](../src/world/Materials.js) and [Daylight](../src/render/Daylight.js) use the diffuse fraction for the corresponding custom terms. The weapon camera has its own coordinate frame. [Three's environment transform][env-rotation] and [ViewModel](../src/game/weapons/ViewModel.js) explain why the inverse camera rotation must compose with the world's environment rotation. Turn slowly under a doorway with a metal rail, painted wall and the receiver in sight. At dusk both metal surfaces should respond to the same bright side of the room.

For exposure, [One More Shift][viewmodel] smooths a sampled local light estimate and tests five view rays. [Forest Drive Bench][meter] meters a weighted 128 × 64 grid of the exterior using clamped log luminance, with separate counts for highlights and shadows. That is an offline Vulkan example. [IRONLINE's daylight meter](../src/render/DayMeter.js) samples the CPU copy of the sky visibility field at five positions around the eye. This avoids GPU readback and excludes the weapon. Hold a fixed view through a doorway while reloading and check that the room stays at the same exposure as the bright magazine crosses the frame.

## How much detail survives movement?

[AMD's CAS implementation][amd-cas] uses a ceiling of one for its five-sample cross. The limit rises to two only when the filter adds the diagonal range to the cross range. IRONLINE's earlier native pass combined the small footprint with the larger ceiling. [Renderer](../src/render/Renderer.js) now uses the matching ceiling, a common weight limited by the most constrained color channel and a partial blend. Those last two choices are local tuning. The [upscaler's RCAS path][amd-rcas] needs separate testing.

### Paired detail measurements

Use the [inspection poses](../tools/qa/map_inspection.mjs) with [cameraPose](../src/world/MapViews.js), prioritizing the `joins` list. For each revision, capture every camera twice on SwiftShader at 832 × 468, Medium, clear day, 95° horizontal FOV, native resolution, fixed quality and standard normal strength. Leave SMAA on, use the default 80% sharpness setting and toggle only the native sharpening pass. Allow four frames per view. Each pair had matching reported exposure.

The statistic is the median absolute difference between display luma and its Gaussian blur at σ = 1.1 pixels. Use encoded 8-bit RGB with weights 0.2126, 0.7152 and 0.0722. The units are display code values. Large values can indicate real subject detail, aliasing or oversharpening.

| Camera | Earlier on | Earlier off | Revised on | Revised off |
| --- | ---: | ---: | ---: | ---: |
| Orchard · entry | 3.22 | 1.73 | 2.31 | 1.69 |
| Orchard · pressCourt | 3.65 | 2.19 | 2.93 | 2.31 |
| Depot · eastBay | 3.75 | 2.05 | 2.75 | 2.05 |
| Depot · officedesk | 3.31 | 1.78 | 2.41 | 1.77 |
| Caldera · transfer | 3.75 | 2.09 | 2.60 | 1.92 |
| Caldera · boilerReturn | 2.75 | 1.56 | 1.78 | 1.36 |
| Saffron · arcTurn | 3.89 | 1.96 | 2.70 | 1.97 |
| Saffron · coveredArcade | 4.80 | 2.61 | 3.62 | 2.70 |
| Keel · crew | 3.75 | 2.14 | 2.85 | 2.15 |
| Keel · ridge | 1.83 | 0.94 | 1.55 | 1.21 |

Averaged across the ten views, turning on sharpening raised this statistic by **1.56 levels** in the earlier version and **0.64** in the revised version. Compare on and off *within* a revision. Lighting and geometry also changed between revisions. Across the same pairs, the mean fraction of pixels where at least one RGB channel newly reached 0 or 255 fell from 0.318% to below 0.001%. These still-image checks cannot establish temporal stability or photorealism.

A 3× inspection of 64 × 44 pixel crops showed why a single global target would be misleading. The wall was much busier than its counterpart. The older pavement was already close to the courtyard in this one respect.

| Surface and top left (x, y) | Earlier on | Earlier off | Revised on | Reference crop |
| --- | ---: | ---: | ---: | --- |
| Depot wall · `eastBay` (712, 188) | 3.23 | 1.61 | 2.37 | 1.50 · [Empty Warehouse](https://polyhaven.com/a/empty_warehouse_01) (550, 116) |
| Depot pavement · `eastBay` (525, 399) | 6.71 | 2.95 | 4.50 | 6.68 · [Industrial Courtyard](https://polyhaven.com/a/overcast_industrial_courtyard) (490, 388) |
| Saffron plaster · `arcTurn` (630, 218) | 4.23 | 1.81 | 2.87 | 0.59 · [Stone Alley](https://polyhaven.com/a/stone_alley) (30, 42) |

To reproduce the photo crops, decode the Poly Haven tone-mapped JPEGs at half size (4096 × 2048). Reproject to 832 × 468 with a 95° horizontal field, pitch −4.5° and bilinear sampling. Center the view at 0.55, 0.04 and 0.45 of panorama width respectively, in table order. Apply the same statistic inside each crop using reflected borders. The materials, sunlight, optics and JPEG processing differ. Preserve local variation between quiet plaster and coarse aggregate.

### Further trials in motion

- For thin shutters, [Tokyo Nightflight][tokyo-filter] integrates coverage on each axis independently. When seen obliquely, vertical bars can reach their average coverage while horizontal floors still resolve. Test the arcade on a sideways walk and through the scope. Inspect letters and grille openings after lowering render scale.
- For moving highlights, [Tokuyoshi and Kaplanyan][ref-aa19] limit how much normal variation can broaden the highlight. Filament [samples geometric normals][filament-lit] and [filters in roughness space][filament-filter]. Three already broadens highlights at geometric edges. Additional filtering of mapped detail can erase glossy patches. Check the tail of a reflection during a slow turn.
- For temporal filtering, [PlayCanvas][playcanvas-taa] constrains history in premultiplied color and increases current-frame weight with motion. [realism-effects][temporal] treats sharp specular history separately. A pilot needs extra history storage, valid motion and [rejection at newly exposed surfaces][ref-epic_temporal]. Resolve reflection metadata before using alpha as coverage. The [reflection pass](../src/render/Ssr.js) temporarily stores material data there. Keep the HUD out of the history and test sights, muzzle flashes and opening doors. The native sharpening change requires no history buffer.

## Which parts of a building should be real?

| Walk and question | Evidence and decision |
| --- | --- |
| Orchard gate and Saffron arcade · Where is the floor behind the glass? | [Listing in 3D][listing] checks reverse views and the size of shared openings. [Caltech Explorer's tests][window-tests] bind an arched crown and sash to one room and compare floor bands around the corner. [Shibati][shibati] relates sills and guards to the adjoining steps. Follow the window head, sill, lintel and door threshold from both sides. |
| Depot office · Can a person actually work at this counter? | Align an eye-level view and its reverse using the jamb, sill and worktop. Check chair travel, knees, cabinet swing, printer reach and which way the active display faces. [Interior mapping][ref-facadespaper] can give inaccessible upper rooms parallax. Walkable offices and breakable panes require matching geometry, sightlines and collision. |
| Caldera boiler return · Which light feeds this surface? | [Caltech][window-light] separates the receiver floor from the filtered light level. [Kowloon][kowloon] bakes spill near lit rooms. Test the underside of the gallery directly below a fixture. A coarse volume can leak between levels. Check the actual lamp, cable path, operator panel and drain together. |
| Keel crew exit · Why is this part wet or worn? | [Forest Drive][road] separates repairs and further cracking. [Neuchâtel][neuchatel-wall] relates facade staining to sill positions. Follow runoff and the sheltered path past each threshold. Compare cut tracks with the undisturbed snow several metres away. |
| Tideway ticket window · What would a passenger do next? | [Seoul Line 2][services] keeps route, platform side and departure logic together. Follow [Tideway's bulletin](../src/world/maps/TidewayService.js) to the actual gate. Distinguish the last update from the advancing clock. Read the delay and pier with the lamp reflection crossing the screen. |

At distance, [Tokyo's grouped occupancy][tokyo-power] lets several windows share one tenant's schedule around a corner. Use this for unreachable blocks. Close to a lit interior, verify its source, switch state and spill. A repeated random lit pane can otherwise make one room look like several incompatible spaces.

## Contact, rain and moving feet

[Jiménez et al., §4.2][ref-contact] estimate indirect return from albedo and visibility. Filament distinguishes [diffuse return][filament-bounce] from [directional specular masking][filament-specular]. Test a pale stone arch beside a dark recess before increasing contact strength. Check for duplicate darkening where a polished floor already traces an obstructed reflection.

Lagarde's [observations][ref-lagarde1], [accumulation study][ref-lagarde2b], [wet surface analysis][ref-lagarde3a] and [reflection examples][ref-lagarde4a] distinguish film, saturated rims and standing water. [IRONLINE's reflection pass](../src/render/Ssr.js) already varies the blur with hit distance and roughness. Walk beside a bollard. Its base should remain attached to its reflection as the distant light stretches. Check the underside of the canopy for impossible splashes. A [planar reflection with several roughness samples][road-model] can show off-screen geometry but requires another scene view and a suitable plane. For distant lamps, [Neuchâtel’s shared map][neuchatel-city] of light pools on land and streaks on water avoids a second scene draw. The streaks stay fixed as the camera turns, so check them from the quay as well as the hall.

For interaction, [BF-Squad][contact] weights a short contact footprint by ankle height. [Pip & Pigment][wake] clears newly exposed strips in a moving, world-aligned disturbance field. A small trial could use the existing planted-foot signal to trigger short-lived ripples only inside standing water. Reject lifted feet and other floors. Check frame cost and avoid leaving a long-lived opponent trail.

## What the project credits support

These authors credit Astra 6.3 for a project or specific run. A project credit cannot establish who wrote a particular shader.

- [Caltech Explorer][Robertboy18-credit] also names Skydive. [Neuchâtel][jean-bovet-credit] also names Claude. [Seoul Line 2][freeboxwork-credit] describes the division of work.
- [Listing in 3D][Sdefendre-credit], [Shibati][magicgh-credit], [Tokyo Nightflight][libraz-credit], [Kowloon][duliangkuan-credit], [Pip & Pigment][LinusKon-credit], [Forest Drive Bench][ammosu-credit] and [One More Shift][weewooo-credit] each document their own context. Source visibility does not grant asset rights. See [One More Shift's terms][viewmodel-terms] and [Listing's photography exclusions][listing].

**Opus Next remains unverified.** The [observatory's author][mmacedok-credit] uses the name while reporting official 5.5 endpoints. Its [single lighting state][obs-sky] still makes an instructive comparison for sky, room emission, fog, water and exposure. The author of [Gece Yağmuru][fornhere-credit] also reports a 5.5 session ID. [Coastal Ride][Luzbel33-credit] attributes a reference video separately from the recreation. These labels alone cannot establish which model served a run.

[ref-poly_sunset]: https://polyhaven.com/a/bambanani_sunset
[ref-poly_day]: https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky
[bruneton-code]: https://github.com/ebruneton/precomputed_atmospheric_scattering/blob/34f14e745cff948f4ca3157d1b62a445ffa7286f/atmosphere/demo/demo.glsl#L354-L390
[ref-hillaire]: https://diglib.eg.org/items/8a3e5350-18b3-46bd-9274-3add5af88c75
[hillaire-code]: https://github.com/sebh/UnrealEngineSkyAtmosphere/blob/183ead5bdacc701b3b626347a680a2f3cd3d4fbd/Resources/RenderSkyRayMarching.hlsl#L328-L343
[ref-epic_sky]: https://dev.epicgames.com/documentation/en-us/unreal-engine/sky-atmosphere-component-in-unreal-engine
[neuchatel-sky]: https://github.com/jean-bovet/neuchatel-3d/blob/16bdba08eeac6f4efadb5a433b6d8a0b84ad36e3/src/atmosphere.ts#L76-L144
[pearl-sky]: https://github.com/magrathean-uk/qatar-pearl-astra6.3/blob/7a42855cd3264dacda99b7dc94a06b01359cf4d2/src/ClearSky.metal.h#L6-L25
[takram]: https://github.com/takram-design-engineering/three-geospatial/blob/b012ad06d858fc035d88aacfd73f092f93c994e4/packages/atmosphere/src/shaders/sky.glsl#L48-L59
[playcanvas-sky]: https://github.com/playcanvas/engine/blob/02f355152a79ec95c50d1f9e6c80790df963746d/src/extras/effects/dynamic-sky/glsl/sky-ps.js#L72-L94
[standard]: https://github.com/mrdoob/three.js/blob/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8/src/renderers/shaders/ShaderChunk/lights_physical_fragment.glsl.js#L2-L51
[standard-fill]: https://github.com/mrdoob/three.js/blob/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js#L546-L566
[ggx]: https://github.com/mrdoob/three.js/blob/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js#L158-L163
[env-rotation]: https://github.com/mrdoob/three.js/blob/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8/src/renderers/webgl/WebGLMaterials.js#L238-L252
[viewmodel]: https://github.com/weewooo/one-more-shift/blob/7032e63a17adb21e09ec4ffede554b05ad2fc1de/source/game/weapons/viewmodel_light.gd#L81-L156
[meter]: https://github.com/ammosu/forest-drive-bench/blob/4fd1e312564a6c31eaa8a58f567c478bda0cb93b/runs/gpt-6.3-astra-persistent/shaders/meter.comp#L33-L55
[amd-cas]: https://github.com/GPUOpen-Effects/FidelityFX-CAS/blob/9fabcc9a2c45f958aff55ddfda337e74ef894b7f/ffx-cas/ffx_cas.h#L448-L493
[amd-rcas]: https://github.com/GPUOpen-Effects/FidelityFX-FSR/blob/a21ffb8f6c13233ba336352bdff293894c706575/ffx-fsr/ffx_fsr1.h#L692-L760
[tokyo-filter]: https://github.com/libraz/tokyo-nightflight/blob/5cb7c63a8de8903fbe1d0a69de5fb9859bcca719/src/city-shaders.ts#L69-L75
[ref-aa19]: https://yusuketokuyoshi.com/papers/2019/ImprovedGeometricSpecularAA.pdf
[filament-lit]: https://github.com/google/filament/blob/3cd45c525741b83078ae0559b2ec213b70f60462/shaders/src/surface_shading_lit.fs#L241-L248
[filament-filter]: https://github.com/google/filament/blob/3cd45c525741b83078ae0559b2ec213b70f60462/shaders/src/surface_lighting.fs#L101-L131
[playcanvas-taa]: https://github.com/playcanvas/engine/blob/02f355152a79ec95c50d1f9e6c80790df963746d/src/extras/effects/taa/glsl/resolve-ps.js#L139-L164
[temporal]: https://github.com/0beqz/realism-effects/blob/061daeaefb7773d8a1a8e10fa95a184fbcda1fb7/src/temporal-reproject/shader/temporal_reproject.frag#L81-L112
[ref-epic_temporal]: https://dev.epicgames.com/documentation/en-us/unreal-engine/temporal-super-resolution-in-unreal-engine
[listing]: https://github.com/Sdefendre/listing-in-3d/blob/2e5f9c159c9523779533d07b257b9783c589c107/README.md#L90-L104
[window-tests]: https://github.com/Robertboy18/caltech-explorer/blob/40fdf6e191495be4b78b4eb974c118b48d9668f1/tests/windowLighting.test.js#L18-L55
[shibati]: https://github.com/magicgh/shibati/blob/8a44166d8c2d6629eb6058c324bb0095234a7ef0/src/facade.js#L41-L81
[ref-facadespaper]: https://www.proun-game.com/Oogst3D/CODING/InteriorMapping/InteriorMapping.pdf
[window-light]: https://github.com/Robertboy18/caltech-explorer/blob/40fdf6e191495be4b78b4eb974c118b48d9668f1/src/lighting.js#L43-L75
[kowloon]: https://github.com/duliangkuan/kowloon-walled-city/blob/84c9aa4c61c6c795b46c8cb3e442e1101cd46636/src/bounce.js#L6-L69
[road]: https://github.com/ammosu/forest-drive-bench/blob/4fd1e312564a6c31eaa8a58f567c478bda0cb93b/runs/gpt-6.3-astra-persistent/shaders/road.glsl#L10-L38
[neuchatel-wall]: https://github.com/jean-bovet/neuchatel-3d/blob/16bdba08eeac6f4efadb5a433b6d8a0b84ad36e3/src/buildingMaterials.ts#L138-L204
[services]: https://github.com/freeboxwork/seoul-line-2/blob/7042be32c5c8258123033d05cc76e4e469ba6159/drive/src/services.js#L9-L42
[tokyo-power]: https://github.com/libraz/tokyo-nightflight/blob/5cb7c63a8de8903fbe1d0a69de5fb9859bcca719/src/city-shaders.ts#L406-L436
[ref-contact]: https://www.activision.com/cdn/research/Practical_Real_Time_Strategies_for_Accurate_Indirect_Occlusion_NEW%20VERSION_COLOR.pdf
[filament-bounce]: https://github.com/google/filament/blob/3cd45c525741b83078ae0559b2ec213b70f60462/shaders/src/surface_ambient_occlusion.fs#L176-L201
[filament-specular]: https://github.com/google/filament/blob/3cd45c525741b83078ae0559b2ec213b70f60462/shaders/src/surface_ambient_occlusion.fs#L104-L121
[ref-lagarde1]: https://seblagarde.wordpress.com/2012/12/10/observe-rainy-world/
[ref-lagarde2b]: https://seblagarde.wordpress.com/2013/01/03/water-drop-2b-dynamic-rain-and-its-effects/
[ref-lagarde3a]: https://seblagarde.wordpress.com/2013/03/19/water-drop-3a-physically-based-wet-surfaces/
[ref-lagarde4a]: https://seblagarde.wordpress.com/2013/09/08/water-drop-4a-reflecting-wet-world/
[road-model]: https://github.com/fornhere/opus-5-6-testleri/blob/1d72415aa99132bf9f6bae143401120f28d3a11f/isler/03-gece-yagmuru/index.html#L5325-L5342
[neuchatel-city]: https://github.com/jean-bovet/neuchatel-3d/blob/16bdba08eeac6f4efadb5a433b6d8a0b84ad36e3/src/cityLight.ts#L1-L23
[contact]: https://github.com/Inanis404/BF-Squad/blob/c5fa798124deeb5bba3212c3023975cf31eb2c16/Game/engine/contact-light.js#L85-L102
[wake]: https://github.com/LinusKon/pip-and-pigment/blob/e1e594f367813610df91dbce9003877be48d119b/src/wake.js#L4-L74
[Robertboy18-credit]: https://github.com/Robertboy18/caltech-explorer/blob/40fdf6e191495be4b78b4eb974c118b48d9668f1/README.md#L15
[jean-bovet-credit]: https://github.com/jean-bovet/neuchatel-3d/blob/16bdba08eeac6f4efadb5a433b6d8a0b84ad36e3/README.md#L34
[freeboxwork-credit]: https://github.com/freeboxwork/seoul-line-2/blob/7042be32c5c8258123033d05cc76e4e469ba6159/README.md#L68-L79
[Sdefendre-credit]: https://github.com/Sdefendre/listing-in-3d/blob/2e5f9c159c9523779533d07b257b9783c589c107/README.md#L67-L71
[magicgh-credit]: https://github.com/magicgh/shibati/blob/8a44166d8c2d6629eb6058c324bb0095234a7ef0/README.md#L125
[libraz-credit]: https://github.com/libraz/tokyo-nightflight/blob/5cb7c63a8de8903fbe1d0a69de5fb9859bcca719/README.md#L13
[duliangkuan-credit]: https://github.com/duliangkuan/kowloon-walled-city/blob/84c9aa4c61c6c795b46c8cb3e442e1101cd46636/README.md#L4
[LinusKon-credit]: https://github.com/LinusKon/pip-and-pigment/blob/e1e594f367813610df91dbce9003877be48d119b/README.md#L25
[ammosu-credit]: https://github.com/ammosu/forest-drive-bench/blob/4fd1e312564a6c31eaa8a58f567c478bda0cb93b/README.md#L21
[weewooo-credit]: https://github.com/weewooo/one-more-shift/blob/7032e63a17adb21e09ec4ffede554b05ad2fc1de/README.md#L5
[viewmodel-terms]: https://github.com/weewooo/one-more-shift/blob/7032e63a17adb21e09ec4ffede554b05ad2fc1de/README.md#L60-L61
[mmacedok-credit]: https://github.com/mmacedok/claude-next-3d-observatory/blob/ed56b464403a5eaab8f140283726010ccd75dc9a/README.md#L7-L15
[obs-sky]: https://github.com/mmacedok/claude-next-3d-observatory/blob/ed56b464403a5eaab8f140283726010ccd75dc9a/scenes/opus-next-solo.html#L1024-L1036
[fornhere-credit]: https://github.com/fornhere/opus-5-6-testleri/blob/1d72415aa99132bf9f6bae143401120f28d3a11f/README.md#L13-L16
[Luzbel33-credit]: https://github.com/Luzbel33/coastal-ride/blob/6dbbade40fae07a5bfc19b7829cf8e6e596fdab4/README.md#L11
