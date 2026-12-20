# Art pipeline — how every asset is made to belong

Ironline's look: **stormy golden hour just after rain** at the edge of a war zone. Photoreal CC0 scans
(Poly Haven / ambientCG) only look like one world if they share one material response, one weathering
layer, one light and one grade. This file is the contract; follow it for anything you add.

## 1. Sourcing & import
- World art: CC0 photoreal PBR sources (Poly Haven models/HDRIs, ambientCG materials). Weapons, characters and
  vehicles may be CC BY (licence rules in `docs/QUALITY_BAR.md`). Record every shipped asset in the README credits.
- Props: download the 1k glTF, then optimise into a single `.glb`:
  `gltf-transform optimize in.gltf out.glb --compress false --texture-compress webp --texture-size 1024 --simplify true --simplify-ratio <r>`
  (target ≤ ~8k tris for anything placed more than a few times). Put it in `public/assets/models/props/<id>/`.
- Level surface sets live in `public/assets/textures/<Set>/{Color,NormalGL,Roughness}.webp`
  (alpha sets: `ColorA.webp`). Bake ambient occlusion into Color for ground sets. 1K is the budget
  (`tools/perf/compress_textures.py` converts JPGs to WebP and caps the size).
- Level geometry uses world-space UVs (`Geo.worldBox`, `Level.mesh(..., {worldUV})`, `Level.cyl` length-correct UVs),
  with metres per horizontal scan. Check physical dimensions before picking a repeat. A 1.25 × 2.5 m
  scan takes a width of 1.25. Material loading handles the aspect ratio. The [surface review](STREET_SURFACES.md)
  covers the height, roughness and occlusion channels packed into the paving roughness map.

## 2. The unify pass (`Materials.applyUnify(mat, preset)`)
One shader patch applied to **every lit material** (level, props, bots; viewmodel with the `viewmodel` preset).
`Level.applyInteriorOcclusion()` runs it over the whole world scene after load, so new world content gets it for free;
call it yourself for anything spawned later (`game.materials.applyUnify(mat, 'prop' | 'character')`).
It does, in order:
1. **Normalisation** — albedo luminance clamped to a PBR band (≈0.02–0.70 linear), saturation pulled to the palette,
   roughness remapped into `[rmin, 1]` (nothing plastic or chalky), normal-map intensity clamped to a common band.
2. **Shared weathering** — world-space triplanar grime/tint variation (breaks tiling, ties surfaces together),
   ground contact on vertical faces and dust on indoor floors. On porous architecture with the site pass
   enabled, nearby roofs and raised edges affect splash height, drying and deposits. The simpler contact
   mask remains on props and boots.
3. **Global wetness** (`Materials.unify.uWet`) — exposed up-facing surfaces darken and gloss, walls get rain streaks,
   ground sets (`puddle: 1`) collect mirror puddles in low areas of a world noise field. Indoors stays dry.
   `Materials.unify.uRain` (0..1) adds animated ripple rings in puddles if it is raining.
4. **Indoor IBL attenuation** — inside the building volumes the sky light is reduced so interiors read darker and
   practical lights (sodium / fluorescent) carry them.

Presets: `level`, `prop`, `character`, `viewmodel` (`Materials.PRESETS`), or pass an object
`{ grime, wet, puddle, rmin, sat, contact, streaks, site }`. Transparent materials are skipped unless `alphaOK`.

## 3. Grounding
- Every prop/container/sandbag/pallet placed on the ground gets a soft contact blob (`Level.blob`), N8AO adds
  small-scale contact occlusion; rain-streak decals (`leakDecal`) run down walls under roofs and windows.
- Nothing floats: `Level.prop()` rests the (tilted) bounding box on `y`; use `mount: true` for wall/ceiling fixtures.

## 4. Light
- One HDRI (Poly Haven *Bambanani Sunset*) re-oriented at load so its sun sits SSW; the same image drives the sky
  (GroundedSkybox) and the IBL (sun-clamped copy, so the IBL never double-lights shadowed areas).
- One shadowed directional sun on the same azimuth (raised to ~14° for readable long shadows), warm; cool sky fill.
- Height fog (global `ShaderChunk` override in `LevelEnv.installAtmosphere`): thick near the ground, thinning with
  height, coloured from the HDRI horizon and glowing toward the sun. Every fogged material shares it.
- Practicals: warm sodium (warehouse, wall lamps, street lights), cool fluorescents (office, one flickering).
  Keep the number of real PointLights small (each one costs every lit fragment); fake the rest with emissive.
- Fake volumetrics: crossed additive cards through sunlit openings + dust motes (`LevelEnv.buildLightShafts/buildDust`).

## 5. Postprocessing

[Renderer.js](../src/render/Renderer.js) keeps the scene in linear HDR through the depth-masked sun shafts, highlight bloom and lens pass. Dirt responds to bloom. Glare requires an unoccluded sun disc in the frame.

The [camera response](CAMERA_COLOR.md) uses the current exposure to render the world and the weapon. It rolls off bright channels together, keeps neutral grays neutral and reduces color when health is low. For offline comparisons export a LUT with [export_camera.mjs](../tools/lighting/export_camera.mjs) and apply it to a linear scene capture before display encoding. The runtime evaluates the same response directly.

Vignetting darkens the edges on damage or aim. The display pass adds optional chromatic aberration and fine grain, then SMAA. Native resolution uses CAS sharpening. Upscaled frames use FSR 1 EASU and RCAS in [Fsr.js](../src/render/Fsr.js). If the weapon renders at output resolution, RCAS composites it with the same camera response and vignette.

The optional effects have settings `fxBloom`, `fxGodRays`, `fxLens`, `fxCA` and `fxGrain`.

## 6. Performance rules
- Static level boxes merge per material and zone; props are one `BatchedMesh` per material part (per-instance
  culling and LOD). Details and budgets: `docs/PERF.md`.
- Small props (< ~0.3 m) don't cast shadows; glass/decals never do.
- Verify with the QA runner (`tools/qa/suites/perf_profile.json`): draw calls and triangles per pass. After moving
  level geometry or props, re-bake the PVS and navmesh (`tools/README.md`, "Bakes").
