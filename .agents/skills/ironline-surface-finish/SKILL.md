---
name: ironline-surface-finish
description: Improve or audit Ironline environment materials, worn signage, control panels and camera color. Use for aligned PBR scans, local scratches and stains, printed atlas relief, legibility and native versus FSR checks.
---

# Ironline surface finish

Work from the repository root. For a review, inspect the evidence and report defects without editing the game. For a build, fix one reproducible defect at a time. Use [ironline-map-detail](../ironline-map-detail/SKILL.md) for geometry, placement and traversal.

## Pick a defect you can see

Choose a player approach and a close-up of the same object. Read the [photo and game comparisons](../../../docs/maps/WEAR_REVIEW.md). Name a specific cause of wear in the reference. A handled latch picks up bright edges. A sheltered paper notice can stay clean beside a rusty frame.

Save the current revision, camera names and full-size frames before editing. Reuse the [shared runner](../../../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser). Choose the command for the location.

```sh
node tools/qa/map_wear.mjs --clay --only=manifold,switchpanel,apron,galleryplate,drum,gallery caldera
node tools/qa/map_wear.mjs --only=beanbar,platformseat,timetable,oblique,boarding,hall tideway
```

Open `tools/qa/results/<id>/result.json` and its PNGs. Confirm the map, build stamp, field of view and logs. Inspect the 64° horizontal close-up for joins and the 100° approach for legibility. In this script the clay frame repeats the first **selected camera in source order**. It retains decals, cutouts and transparent materials. Compare lighting and weather before attributing differences to the edit.

## Choose the smallest effective change

- **Loose or floating part.** Find the supporting face and its local axes. Derive both mounts from its dimensions. Inspect the exposed edge obliquely. Use geometry for the return, depth and silhouette. Check support, intersections and route clearance before painting.
- **Plastic-looking paint.** Trace `detailMaterial` and `combine` in [DetailLayer.js](../../../src/world/DetailLayer.js). Keep color, normal and roughness scans aligned. Project each triangle on its broadest plane and split vertices where charts meet. The paint finish borrows the `containerRed` scan at a 1.34 m UV scale. Its starting values are 0.19 metalness, 0.54 roughness multiplier and 0.46 normal scale. Preserve orientation at seams and check glancing light before increasing relief.
- **Uniform wear.** In [Materials.js](../../../src/world/Materials.js), check the full shader and the Low path separately. The [offline generator](../../../tools/surface_wear.mjs) packs oxide in red, exposed metal in green and residue in blue. Treat the texture as linear data. Oxide dulls, exposed edges catch light and residue raises roughness. Medium and higher sample this mask. Low skips the sample. A missing mask leaves the base finish intact. The mask changes color and reflectance without adding displacement. Keep it off paper and vegetation. Rebuild with `node tools/surface_wear.mjs` only when changing the mask. This runs FFmpeg and overwrites `public/assets/textures/wear.webp`.
- **Blank or flat signs.** Give each legend its own cell in a shared sheet. Use [Signage.js](../../../src/world/maps/Signage.js) to clip wear to the cell, seed variations, and form the beveled lip. Place drops beneath washers and abrasion along exposed edges. Compare adjacent duplicates for identical marks. Preserve the silhouette of the letters at walking distance.
- **Misaligned controls.** In [CalderaPrint.js](../../../src/world/maps/CalderaPrint.js), draw a control and call `raised` from the same logical rectangle. A 256 × 336 layout becomes a 512 × 672 cell. Four physical pixels of padding per side leave 252 × 332 logical units. Keep the inverse mapping in [caldera.js](../../../src/world/maps/caldera.js) synchronized. Watch for y-axis flips and marks crossing cell boundaries.
- **Missing signs of use.** Match a service tag to the [maintenance sheet](../../../src/world/maps/CalderaMaintenance.js) and shift log, or a receipt to the [café menu](../../../src/world/maps/TidewayPrint.js). Ground the item at its edges. Check that clean aisles and thresholds still guide players.
- **Glare or color cast.** First isolate lamp strength, sign emission and wetness at one camera. For a scene-wide problem, review [CameraGrade.js](../../../src/render/CameraGrade.js), [Renderer.js](../../../src/render/Renderer.js) and [Fsr.js](../../../src/render/Fsr.js) together. Compare native, FSR internal and FSR output at the same health and light. The world passes through the grade before upscaling. With output-resolution foreground rendering, the FSR composite grades the foreground separately. Check dark blue paint, a bright white label and the ungraded HUD. Preserve camera framing and controls.

## Prove the improvement

Repeat the same capture and inspect at full resolution. Include one adjacent or reverse angle. Check every real connection in the clay view, then compare printed details in the regular frame. Report what remains weak.

```sh
node --test tools/qa/signage.test.mjs tools/qa/detail_layer.test.mjs tools/qa/material_wear.test.mjs tools/qa/surface_noise.test.mjs
node tools/qa/map_detail.mjs --profile caldera tideway
node tools/qa/map_routes.test.mjs --all-starts caldera
node tools/qa/map_routes.test.mjs --all-starts tideway
```

Run the route command once per affected map. For a shared change omit map IDs to cover all six. For a camera change also submit `node tools/qa/submit.mjs graphics tools/qa/suites/fsr_compare.json` to the shared runner. Review actual output sizes and images.

Compare [the inventory](../../../docs/maps/WEAR.md#rendering-cost) before and after. Record meshes, triangles, buffer bytes and canvas pixels separately. Include any extra sampler or render pass. Report hardware timings only when measured. Give the independent reviewer the original and revised frames, the reference and the exact camera names.
