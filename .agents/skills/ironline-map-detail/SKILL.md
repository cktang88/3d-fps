---
name: ironline-map-detail
description: Improve Ironline's Three.js map geometry and inspect it in game. Use for rebuilding blocky props, dressing empty areas, sculpting terrain, capturing matched clay views, or reviewing visual quality and playability.
---

# Ironline map detail

Work from the repository root. Start with the requested map and a named object or approach.
For a review-only request, skip editing and follow [the independent review brief](../../../docs/maps/DETAIL_PROMPTS.md#independent-review).

For real-world photo studies, use the [location brief and exact image prompts](../../../docs/maps/studies/PROMPT.md). Save the untouched view and compare the retake from nearby paths as well.

## Choose the view before touching the mesh

1. Read the map's page in `docs/maps/`, its overhead plan and the [previous review](../../../docs/maps/ART_REVIEW.md). Depot uses `docs/depot-routes.svg`.
2. Pick a close approach, a side or rear view, and a route where the object must read at a distance. Use player height. Identify the missing shape, physical contact or route cue in each frame.
3. Capture the original before editing. Use the same pose, settings, light and weather for the retake. See [the command examples](../../../docs/maps/DETAIL_PROMPTS.md#capture-and-check).

## Build from large forms down to contact points

- Start in `src/world/maps/<map>.js` and its `<Map>Detail.js`. Depot uses `src/world/Level.js` and `src/world/DepotDetail.js`. Look up the parent dimensions, axes, collision and walking surface. Units are metres, Y is up.
- Choose one recognizable silhouette and define a local origin. Derive mounts, trim and fittings from the same dimensions. Check the underside, back and joins before adding texture. Use the [map examples](../../../docs/maps/DETAIL_PROMPTS.md#choose-a-modeling-technique) to select a profile, sweep, bevel or displaced surface.
- For decorative parts on all six maps, reuse the existing [DetailLayer](../../../src/world/DetailLayer.js). Feed world-space geometry into its existing batches. Finish once per layer. Use shared finishes and vertex colors. Keep generation deterministic and outside the frame loop.
- Choose a finish by its real surface. Reuse its color, roughness and normal scans with matching scale and orientation. Check the relief on bevels and near-parallel faces under grazing light. Compare sheltered and exposed patches in rain. Keep signage on its own legible atlas.
- Put walkable, blocking and climbable shapes in the map's physical geometry. Never make a large visible obstacle that a player can pass through. Preserve door clearance and test the space above steps and jump landings.
- Compare [measured costs](../../../docs/maps/SURFACES.md#rendering-cost) before and after. Spend segments on visible curves. Cut hidden surfaces or duplicate fittings if the cost rises without a visible gain. Use triangle counts to track cost and rendered views to judge quality.

For moving objects and location sound, follow the [motion and listening brief](../../../docs/maps/GRAPHICS_PROMPTS.md#location-sound-and-moving-scenery). Use the existing scenery clock and wind. Compare a fixed pivot with the moving part from two angles, and check the sound from both sides of the nearest wall. Run the [position, stereo and motion checks](../../../docs/QA_REPORT.md#replaying-map-checks) before publishing.

For signage and working surfaces, use the [wear inspection brief](../../../docs/maps/DETAIL_PROMPTS.md#signs-and-surface-wear). Pair a close view with the normal approach. Check which parts of the assembly would actually be touched, rained on or serviced. Check repeated props side by side.

## Verify and hand off

Run the applicable [capture and route checks](../../../docs/maps/DETAIL_PROMPTS.md#capture-and-check). Inspect the images themselves, including a clay comparison where available. Check the runner log and job snapshot. Retake any frame that predates the edit.

When independent review is requested, hand off the plan, captures, test results and changed paths using the review brief. Keep the verdict pending until a separate reviewer has checked the final version. Reproduce each blocker at its reported camera, correct it and repeat both that view and an adjacent one.

Report the before and after views, measured cost changes, traversal results, reviewer verdict and remaining limitations. Distinguish software-rendered image checks from hardware frame timings. Keep temporary jobs in the ignored QA directories. Publish selected frames and update the map page when a gallery is part of the task.

## Compare against a photographic target

1. Start the shared QA runner. Use `node tools/qa/map_photo.mjs keel` for both spawns and six common approaches. Add `--default` for preview lighting on Depot, Tideway and Saffron. For the original Orchard angles use `node tools/qa/orchard_compare.mjs`. Pin the weather preset, resolution, field of view and camera for every retake. Add an opposite angle and an overhead route check.
2. Inspect the actual PNG before generating a reference. Ask for a photograph with the same crop, scale, architecture, sky direction and openings. Save the target and exact prompt in the map gallery. Keep the original frame too. Distinguish source frames, generated targets and runtime assets in captions.
3. Give an independent reviewer all three images at native size. Request exact objects, locations and defects. Check material scale, reflected sky, contact, silhouette, uneven wear and what changes at the reverse angle. Repeat at the affected cameras after revising the geometry or shader.
4. Run `node tools/qa/check_photos.mjs <baseline-id> <retake-id> [more-ids]` before counting matched views. Exclude inaccessible angles from player coverage. The tool only checks metadata. The reviewer judges the images. Preserve an unresolved verdict when it still looks synthetic.
5. Verify `node tools/qa/map_detail.mjs --profile <map>`, the route checks above and current visibility bakes. Report total buffer cost separately from visible draws and hardware frame times.
