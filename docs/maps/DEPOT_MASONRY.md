# Depot office brickwork

[Depot field walk](DEPOT_FIELD.md) · [Material](../../src/world/DepotMasonry.js) · [WebGL check](../../tools/qa/depot_masonry_gl.mjs)

## Checklist

- [x] Trace the repeated wear and the two vertical cuts under the stairwell window to their separate causes.
- [x] Measure unit proportions, mortar, surface colour and relief against photographs and construction references.
- [x] Compare shifted rows and individual brick faces at the approach, the jambs, a grazing angle and close range.
- [x] Test distance filtering during a pan. Exercise the weathering modes, reduced map set, daylight and contact shader keys.
- [x] Verify the placement, collision dimensions, navigation input and geometry cost against the original map.
- [x] Review the first daytime game frames after the change, including the projectile bounce and the return wall.
- [ ] Review the same walk at frames 32, 95 and 142 after the lighting rebuild. Check the exterior and interior against the recorded office views.

## What the player saw

In `1797763877285_graphics_smokeWalk`, start at (14.1, 0.02, 36), looking west. Shoot the window of the two-storey office, throw smoke below the sill and walk up to it. At frame 32 the eye is 3.95 m from the wall. A diagonal band of damaged bricks appears several times across that one sightline. At frame 95, just 1.02 m out, a vertical cut runs down from each jamb. The window was broken in both frames.

The existing [ambientCG Bricks097](https://ambientcg.com/a/Bricks097) scan has 16 courses alternating eight stretchers and sixteen headers. Stretchers show the long side of the brick and headers show the end. [Materials](../../src/world/Materials.js) already doubles the vertical texture repeat for this 2∶1 scan. With a 2 m horizontal and 1 m vertical repeat the nominal unit was 250 × 62.5 mm including mortar. All three material channels repeated the same worn patch. The adjacent [yard wall](../../src/world/Sidings.js) used a still wider 2.6 m repeat.

The [office](../../src/world/Level.js) is assembled from rotated wall sections. The horizontal texture coordinate came from the centre X plus the local width coordinate before rotation. Along the east face every section has centre X = 10 regardless of its centre Z. At Z = 36.8 the pieces met at texture distances 7.75 and 10.8 m. The opposite edge at Z = 35.2 jumped from 9.2 to 11.6 m. The cuts were in the image even though the geometry met.

To measure the original 1280 × 720 frame 95, project the vertical edges from eye (11.17001, 1.66978, 36.000635) at yaw 90°, pitch 3.144708° and horizontal FOV 95°. In rows 326 through 539 the left cut runs from X = 183 to 173, the right from 1098 to 1107. For each boundary take the mean absolute difference between the two adjacent pixels in 8-bit Y′ = 0.2126 R + 0.7152 G + 0.0722 B. Compare with the median of the same measure 5–40 pixels to either side. The two cuts measured **10.76 vs 3.08** and **13.86 vs 3.49**. This crop avoids the sights and health display.

## What to keep from the references

[Brick Industry Association Technical Note 10, table 1](https://www.gobrick.com/media/file/10-dimensioning-and-estimating-brick-masonry.pdf) gives a nominal modular unit of 203 × 68 mm, a specified face of 194 × 57 mm and a common 9.5 mm joint. The office uses a **200 × 68 mm module** so eight units span a 1.6 m opening and 50 courses fit a 3.4 m floor. The reduced nominal length is a design choice. Exposed horizontal returns use the 200 × 100 mm bed.

I measured the apparent width of horizontal mortar stripes as a fraction of the local course pitch. For each short strip about 0.8 course heights wide, take the median colour by row. Use the lightness and loss of red chroma to find the mortar centre, reversing lightness for dark joints. Measure the width at half contrast to the neighbouring clay. The values include chipped edges, shadows and perspective and are approximate. They do not give absolute dimensions.

| Reference | Strips sampled | Median bed fraction | Observation |
| --- | ---: | ---: | --- |
| [Collins Barracks](https://commons.wikimedia.org/wiki/File:English_bond_at_Collins_Barracks.jpg) | 44 | 14.2% | A continuous, relatively dark bed separates alternating short and long faces. |
| [New York wall](https://commons.wikimedia.org/wiki/File:NY-american_bond.jpg) | 180 | 15.4% | Lighter mortar, irregular brick colour and straight bedding continue to the return. |
| [King's Cross Coal Drops Yard](https://commons.wikimedia.org/wiki/File:King%27s_Cross_Central_development_Coal_Drops_Yard_wall%2C_London%2C_England.jpg) | 55 | 17.9% | Pits and rounded arrises soften the joint. |
| [Older wall in Burgum](https://commons.wikimedia.org/wiki/File:English_bond_on_an_old_building_in_Burgum.jpg) | 52 | 30.6% | Deep erosion and raking shadows exaggerate apparent width. |
| Source scan | 538 | 23.4% | Very broad mortar beside patches of heavily damaged brick. |

[Castlecomer shop window](https://commons.wikimedia.org/wiki/File:English_bond_at_a_shop_fa%C3%A7ade_in_Castlecomer.jpg) shows an intact sill over a darker base. [National Park Service Preservation Brief 2, figure 2](https://www.nps.gov/orgs/1739/upload/preservation-brief-02-repointing.pdf) shows mortar loss concentrated by a leaking downspout. Those cues inform the concentration of damaged units at the splash line and around the existing corner stacks. The downpipes in Depot are static scenery.

## Material and distance tests

[GLSL Studies on Flemish bond](https://github.com/gokayfem/glsl-studies/blob/fbd8580b87b6b29578f3a4a0f9249128a7de64c9/construction/lib/08_flemish_brick_bond.glsl) separates the module, brick identity and joint. Depot keeps the alternating courses and staggered stretchers in the scan. Each face receives one of 24 header or 24 stretcher rectangles. Another eight of each shape contain damaged faces. Neighbours choose from disjoint groups. A deterministic [Wellons lowbias32](https://github.com/skeeto/hash-prospector#readme) permutation selects among them. The same source rectangle drives colour, roughness and normal. A horizontal reflection also changes the tangent normal's X sign. The mortar centres blend over a few millimetres.

The [scan metadata](https://ambientcg.com/api/v2/full_json?id=Bricks097) omits real dimensions. Integrating the normal slopes after removing the broad tilt gave a median clay-to-mortar relief of about one source texel, with deeper pits in the damaged band. This estimates relative relief. No measured physical displacement is implied. Retaining the scanned slopes and the shared wall tangent frame keeps the chipped edge aligned with its highlight.

A separate CPU projection at 149 px/m compared the material under fixed light. I smoothed luma by 5 px and subtracted each row's mean to suppress the regular horizontal bedding. The old horizontal 2 m and vertical 1 m correlations were 1.00 and .99. Shifting pairs of courses moved the horizontal repeat to 1.624 m and left correlation 1.00 there. Selecting individual units brought the two original periods to .10 and −.01. Apparent bed width at 480 px/m went from 23.3% to 18.4%, including the damaged edges. These are prototype measurements. The WebGL check below uses raw rendered pixels, where the 2 m offset spans exactly ten modules and the real bond remains visible.

An early explicit-gradient version showed alternating bands near two pixels per course on llvmpipe with 8× anisotropy. At a one-pixel pan its aligned 99th-percentile error was 29.22 luma levels. At 1× it was .07. The installed material chooses a mip from the continuous wall footprint. It accounts for map resolution, reduces blur along grazing courses and blends towards the measured mean as details fall below a pixel. The other materials keep their sampler settings. In the same isolated Mesa ES 3.2 trial, row-to-row deviation of contrast at 30 px/m went from 4.94 to .89. Over five warmed 480 × 240 draws the isolated surface took a median 6.56 ms before and 7.01 ms after on one low-priority software thread. This does not estimate game frame time.

## Repeatable checks

```sh
node --test tools/qa/depot_masonry.test.mjs tools/perf/indoor.test.mjs
node tools/qa/depot_masonry_gl.mjs
```

All six CPU checks passed. The [isolated WebGL stage](../../tools/qa/depot_masonry_stage.js) uses the actual three scans and a rotated wall, with no camera grading. The error scale is 255 times the square root of scene-linear luma. The first local run measured the following.

| Check | Result |
| --- | --- |
| Correlation at 2 m across and 1 m up, 149 px/m | 1.000 and 1.000 before, .628 and −.164 after |
| Split vs continuous wall at the two real jamb locations, 575 px/m | Mean absolute error .0051 |
| One-pixel pan aligned to the preceding frame | 99th-percentile error .0079 |
| Contrast, standard deviation at 1050 px/m, 149 px/m, 5× foreshortening and 30 px/m | 15.30, 14.60, 13.52 and 5.04 |
| Deviation in row contrast at 30 px/m | .60 |
| Dusk mean with full, reduced and disabled weathering, then colour only | 46.62, 49.11, 47.72 and 46.97 |
| Chromium software WebGL compile wait, original, office and colour only | 77, 387 and 110 ms in one low-priority run. Scheduling and cache state affect these values. |

The new material covers 76 of 164 Depot brick boxes. The original material remains on broken plaster, debris, other buildings and other maps. The loaded map comparison retained identical position, normal, original UV and box dimension arrays, navigation input `e01af329`, 618,647 static triangles and 34,436,046 geometry bytes. The exterior material split took the static mesh count from 174 to 175. There are no new samplers, texture files or render passes. The [lighting input](../../tools/lighting/geometry.mjs) keeps the existing .32 diffuse weight for brick. The changed batch identities require refreshed visibility and contact data.

## Game follow-up

The first explicit clear-day run `1797764844826_graphics_smokeWalk` shows the long and short faces below the broken pane in frames 50 and 53. The dark splash line follows the pavement. There is no diagonal band of repeated damage. The small white object crosses the lower wall and bounces once between these frames, confirmed by the throw trace. Frame 190 sees the shadowed side wall from close range. The earlier turn in this route omits the near frontal check at frame 95. These frames predate the refreshed bake review.

The original walk preserves range lighting. Run the same walk with the explicit options `--time=day --weather=clear` for a separate lit comparison. The two native office views match the angles from `1797757727171_maps_depotPhoto1080`.

```sh
node tools/qa/traverse.mjs smoke --width=1280 --quality=2 --camera=action --frames=16,32,48,95,142,174
node tools/qa/map_photo.mjs depot office handover --native=1080 --camera=mirrorless
```
