# Street and courtyard scale

## Check the parts of the scene which fill the view

Watch from standing height as a path runs away from the eye. Count stones between two door jambs, then look across a shadow edge and along the base of the wall. A clean, level dark strip on every wall and an identical green joint every few metres both survive a change in colour grading.

### Measured scale

The area of a scan and the size of its image are independent. The old UVs used a separate artistic scale on each patch. The texture loader already sets the vertical repeat from the image aspect ratio. The only scale needed for these scans in the geometry is the **width in metres**.

| Surface | Old width in game | New width | Source |
| --- | ---: | ---: | --- |
| Orchard court and cooperage | 3.00 m | 1.25 m | [PavingStones138](https://ambientcg.com/a/PavingStones138), 1.25 × 2.50 m |
| Saffron alleys and outer square | 2.80 m | 1.25 m | Same sett scan, with separate limestone trim and ceramic centre |
| Depot office approach | 2.50 m | 1.25 m | Same sett scan |
| Tideway footway and ramps | 1.20 m | 1.25 m | Same sett scan |
| Depot yard soil | 3.20 m | 2.10 m | [Ground110](https://ambientcg.com/a/Ground110), 2.10 × 2.10 m |
| Depot screen walls | 2.20 m | 1.10 m | [Concrete034](https://ambientcg.com/a/Concrete034), 1.10 × 0.55 m |

The [source catalogue](https://ambientcg.com/api/v2/full_json?id=PavingStones138,Tiles139,Ground110,Asphalt031,Concrete034,Concrete047A,Concrete048,Plaster003) gives approximate dimensions. Where the catalogue gives zero, keep scale decisions tied to the actual object. The central tiles in Saffron are 333 mm on a side. Depot's smaller 250 mm floor tiles have a plausible 3 mm grout line and retain their pitch. The estate's wall rubble uses a separate projection from the paving.

### What should stay fixed while walking

All three paving channels follow a continuous shift of the courses in world space. The shift varies slowly enough to preserve individual blocks. Mip selection comes from the undisturbed coordinates so the eye moving over a recess cannot select a coarser mip across an entire stone. The distance fade runs from 4 to 11 m. Very shallow views fade out the offset. Low skips both the depth reads and the displacement.

The normal and height scans describe the same relief. Decoding the tangent normals and comparing their slopes against the differentiated height image gives approximately 21–23 mm per unit of displacement at blur radii of two to eight source pixels. The middle 90 percent of the height samples span only 5.5 mm at the chosen 22 mm scale. The top is placed near 0.72 on the height map. A second sample corrects the estimate beside a lip. This changes which point on the stone is shaded. Physics and depth silhouettes stay flat.

[The packing script](../tools/pack_paving.sh) takes the extracted CC0 [2K JPG source](https://ambientcg.com/get?file=PavingStones138_2K-JPG.zip). It places displacement, roughness and cavity visibility in red, green and blue. Green is still the standard roughness lookup. This retains the 512 × 1024 footprint of each map. The compressed roughness texture grew from 59,238 to 84,920 bytes.

### Rain and wall contact

Large porous surfaces use two scales of the existing 25 cm obstacle and roof field. Vertical faces sample 54 cm in front of themselves. Roof coverage and underside height reduce precipitation and runoff underneath a canopy. A point above its roof can still receive rain. At pavement height an adjacent raised edge collects a rougher, darker band. The old roughly metre-high continuous wash on walls gives way to irregular splash, drying in shelter. This is a static approximation. The field cannot describe all floors of stacked interiors, and the splash reference is the map's ground datum.

| Controlled WebGL sample | Measurement |
| --- | ---: |
| Exposed wall contact, mean over 1.2 m | 0.220 |
| Sheltered wall contact, same patch | 0.018 |
| Wetness of open street / below canopy / on top | 0.751 / 0.030 / 0.717 |
| Paving luma correlation over 1.25 m and 2.50 m, control | 1.000 / 1.000 |
| Same periods with the full material | 0.078 / 0.218 |
| 99th percentile error after shifting the camera by one pixel | 0.758 levels on a 255 scale |

The paving test compares a whole patch with two adjacent meshes. It measures a display-like square root of linear light independent of the camera profile. The correlation includes all material effects. Check the sunlit and shaded surfaces in the game as well. No performance or perceptual multiplier follows from these numbers.

```sh
node tools/qa/site_weather_gl.mjs
node tools/qa/paving_gl.mjs
node tools/qa/map_photo.mjs orchard --study --native=1080 --camera=action
node tools/qa/map_photo.mjs saffron --study --native=1080 --camera=action
node tools/qa/map_photo.mjs depot --study --native=1080 --camera=action
```

### Repeated wear on ceramic, soil and concrete

From the Caldera boiler return, the same pair of stains appeared at regular intervals along the marked lane. At Depot the most conspicuous marks on the floor reappeared every six tiles. The cuts across the slab should repeat. The stains inside the cuts should not.

For the loose materials, [SurfaceSampling](../src/world/SurfaceSampling.js) chooses two translated samples using a slowly varying field. The members of a pair are consecutive. The second member of one pair becomes the first of the next, which keeps the transition continuous. Colour, normal and roughness share the translation and the initial derivatives. Correct the blend around each scan's measured linear mean to retain contrast. This is related to [texture repetition by Inigo Quilez](https://iquilezles.org/articles/texturerepetition/) and the variance correction in [Heitz and Neyret](https://eheitzresearch.wordpress.com/722-2/). Low keeps the original lookup.

The [ceramic scan](https://ambientcg.com/a/Tiles139) needs a different treatment. Its five inner grout centres lie at pixels 170, 341, 511, 682 and 853 on each axis of the 1024 image. Choose one of the 36 whole tiles at each grid coordinate, changing the sampled piece at the joint. Return to the original filtered grid when one pixel can cover a significant part of the tile. Preserve the existing geometry and the position of drains, thresholds, the fountain rim and slab cuts.

Run `node tools/qa/aggregate_gl.mjs` to repeat the test. Both columns use identical lighting and weathering on a 512 × 448 orthographic target. Each pair shows correlation at one horizontal and one vertical scan interval. The last column is the mean brightness ratio. The measurement is for the isolated material.

| Material | Standard lookup | New lookup | Mean ratio |
| --- | ---: | ---: | ---: |
| Ground110 | 0.895 / 0.891 | 0.367 / 0.412 | 0.994 |
| Concrete047A | 0.444 / 0.500 | 0.059 / 0.124 | 1.001 |
| Tiles139 | 0.772 / 0.791 | 0.105 / 0.153 | 0.995 |
| Concrete floor | 0.312 / 0.377 | 0.030 / 0.113 | 1.001 |
| Concrete034 | 0.236 / 0.533 | 0.030 / 0.323 | 1.000 |

The first one-pixel pan on gravel exceeded two levels at the 99th percentile. A matched test of the unchanged gravel gave 2.099. The revised sample widens the footprint of the fine aggregate and gives 2.072. Fine gravel remains the most susceptible to shimmer. The other four materials stayed below 0.34. Full-quality loose surfaces can take one field read plus three extra texture reads per pixel. There is no extra render pass or sampler.
