# Checking for flicker and overlapping map surfaces

Two faces at the same depth can take turns winning the depth test as the camera moves. The checks below look for that geometry, then compare rendered views for other causes of flicker.

## Map audit

The table counts pairs of overlapping triangles with a clear sightline from at least one sampled eye position. A single window frame can produce several pairs. These counts measure geometry at risk of flickering. They do not count visible flashes.

| Map | Eye samples | Before (5c3034f) | After | Areas reviewed in motion |
| --- | ---: | ---: | ---: | --- |
| Depot | 474 | 6,141 | 0 | Office desk, southeast yard, warehouse |
| Caldera | 300 | 617 | 0 | Turbines, boiler, ravine |
| Saffron | 330 | 1,420 | 0 | Arcade, terrace, alley |
| Orchard | 183 | 1,772 | 0 | Cellar, château, east loft |
| Keel | 282 | 1,337 | 0 | Winch, north shore, hull ribs |
| Tideway | 312 | 1,896 | 0 | West gate, tram, hall |
| **Total** | **1,881** | **13,183** | **0** | **18 locations** |

The practice gallery on Depot passed a separate scan at 81 eye positions with the stands active.

The extended scan checks spawns, named views, patrols and both sides of doorways at standing, crouching and prone heights. It transforms regular, batched and instanced geometry into world space. For triangles facing the same way, it clips their projected footprints, compares the planes over the intersection and tests sightlines back to the camera positions. It also checks exposed edges of larger intersections. Windblown cloth and cutouts cannot hide a conflict behind them.

The detector groups similar normals, allows up to 0.05 mm of plane separation, and requires at least 1 cm² in the dominant-axis projection and 0.5 estimated square pixels at a 1,000 px focal length. It skips transparent layers, polygon-offset decals and shader-generated berries. It cannot rule out every grazing angle, animation, detail transition, transparent sorting issue or GPU-specific artifact.

## What the browser caught

The 54 matched views used Chromium with SwiftShader at 768×432, Medium, clear daytime, a 95° field of view and fixed output resolution. At each location the camera moved 6.5 cm left and right of center with rotation held constant. Each baseline and retake pair passed the standing clearance, camera, settings and browser log checks.

In Caldera a camera jump left the previous room's lights in the rendering budget while they faded out. The new room now gets its lights immediately after a jump over four metres in one update. The same first boiler view appears below. Ordinary walking still uses the gradual transition.

| Before the lighting fix | After the lighting fix |
| --- | --- |
| ![Dim boiler after jumping from turbines](overlap/boiler-before.png) | ![Warm light on the boiler wall immediately after the same jump](overlap/boiler-after.png) |

The chain-link texture lost all wires at the 64 px mip level under a hard alpha cutoff. It now blends fractional wire coverage in one pass, receives shadows and leaves shadow casting to the solid frame. Grating keeps its cutout material. Crack decals also keep a larger transparent margin so distant filtering does not mix adjacent scorch and tape artwork into their edges.

## Repeat the checks

Run the offline scan from the project root. Add individual map names to narrow it down. The optional range scan includes the practice stands on Depot.

```sh
node tools/qa/map_overlap.mjs --extended --check
node tools/qa/map_overlap.mjs range --extended --check
node --test tools/qa/{map_overlap,decal_atlas,chainlink}.test.mjs tools/perf/{clean_prop_faces,probe_lighting}.test.mjs
```

Without visibility flags the scanner includes buried faces. Use the reported probe coordinates, materials, normal and triangle indices to inspect a join. Preserve deliberate layering and fix duplicate surfaces at the source. Run `node tools/perf/clean_prop_faces.mjs` for a dry run against the eight cleaned static props. Use `--write` with an individual prop directory name to regenerate it after re-export.

Start one shared runner with `node tools/qa/runner.mjs`. Submit these jobs in a second terminal on each revision. After both jobs finish, compare IDs from the same map and review the PNG sequences in `tools/qa/results/`.

```sh
node tools/qa/map_flicker.mjs
node tools/qa/map_flicker.mjs --fence
node tools/qa/check_photos.mjs BASELINE_JOB_ID RETAKE_JOB_ID
```
