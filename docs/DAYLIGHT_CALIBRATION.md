# Separating sunlight and open shade

A lighter wall and a darker shadow can both have the correct exposure. In the first Orchard comparison the ground in open shade received 39% of the diffuse light it would receive in full sun. The same ratio in a partly cloudy panorama at a similar sun angle was 32%. In a clear high-altitude photograph it could fall as low as 8%. The aim here is a plausible change at the shadow boundary while preserving a readable view through a doorway.

## Measuring the reference skies

[The meter](../tools/lighting/sky_meter.mjs) reads the 2048 × 1024 linear Radiance downloads from the [Poly Haven Pure Skies collection](https://polyhaven.com/hdris/skies). Each entry in the table links to the source. The measurement uses the upper hemisphere, including haze above the horizon. It excludes ground reflection, nearby walls and hills below the horizon. It assumes a level capture with the sky in the upper half. These are ratios within a photograph. Different exposures can be compared without absolute photometric calibration.

1. Place a matte card level and two more vertically, facing towards the brightest direction and away. Weight each pixel by its row's solid angle and the positive cosine of incidence. Integrate RGB for all three cards.
2. Replace the 2° cap around the brightest pixel by the solid-angle-weighted mean of the surrounding 2–4° ring. The solar disc is about 0.53° across. A wider cap also collects nearby flare. Repeat with radii of 1° and 3° to see how much the choice affected the result.
3. Divide the horizontal reading with the disc by the same reading with the replacement. Luminance uses linear coefficients 0.2126, 0.7152 and 0.0722. A ratio of 4 is two stops. Divide each RGB channel by its own card's luminance before taking the ratio of shade to full light, to isolate the shift in hue.
4. A bright patch of cloud can win the peak search. The cap then measures the local contrast of that patch. A low ratio alone cannot identify the original weather, recover a clipped sun or determine the direction of light through clouds.

| Sky | Peak elevation | Full / shade | 1° and 3° | Relative shade R, G, B |
| --- | ---: | ---: | ---: | ---: |
| [Qwantani noon](https://polyhaven.com/a/qwantani_noon_puresky) | 49.8° | 12.57 | 12.13 / 12.80 | 0.69, 1.03, 1.65 |
| [Qwantani afternoon](https://polyhaven.com/a/qwantani_afternoon_puresky) | 40.9° | 11.24 | 10.87 / 11.43 | 0.68, 1.03, 1.67 |
| [Qwantani mid morning](https://polyhaven.com/a/qwantani_mid_morning_puresky) | 40.2° | 7.52 | 7.36 / 7.61 | 0.72, 1.03, 1.57 |
| [Pizzo pernice](https://polyhaven.com/a/pizzo_pernice_puresky) | 53.2° | 7.28 | 6.85 / 7.45 | 0.69, 1.03, 1.62 |
| [Drakensberg solitary mountain](https://polyhaven.com/a/drakensberg_solitary_mountain_puresky) | 33.5° | 6.17 | 6.04 / 6.22 | 0.69, 1.03, 1.60 |
| [Autumn field](https://polyhaven.com/a/autumn_field_puresky) | 29.1° | 5.84 | 5.65 / 5.92 | 0.58, 1.04, 1.82 |
| [Kloofendal 48d partly cloudy](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | 47.9° | 3.14 | 3.05 / 3.25 | 0.90, 0.99, 1.33 |
| [Table mountain 1](https://polyhaven.com/a/table_mountain_1_puresky) | 12.9° | 2.56 | 2.48 / 2.58 | 0.86, 1.00, 1.46 |
| [Kloofendal 38d partly cloudy](https://polyhaven.com/a/kloofendal_38d_partly_cloudy_puresky) | 37.9° | 2.10 | 1.88 / 2.22 | 0.95, 1.00, 1.12 |
| [Hilly terrain 01](https://polyhaven.com/a/hilly_terrain_01_puresky) | 11.3° | 1.23 | 1.22 / 1.24 | 0.89, 1.01, 1.15 |
| [Kloofendal 28d misty](https://polyhaven.com/a/kloofendal_28d_misty_puresky) | 28.6° | 1.14 | 1.08 / 1.18 | 1.00, 1.00, 1.01 |
| [Rocky ridge](https://polyhaven.com/a/rocky_ridge_puresky) | 5.7° | 1.06 | 1.06 / 1.07 | 0.95, 1.01, 1.05 |
| [Aristea wreck](https://polyhaven.com/a/aristea_wreck_puresky) | 47.2° | 1.02 | 1.00 / 1.04 | 1.01, 1.00, 1.00 |
| [Wasteland clouds](https://polyhaven.com/a/wasteland_clouds_puresky) | 7.6° | 1.01 | 1.01 / 1.01 | 0.99, 1.00, 1.01 |
| [Drackenstein quarry](https://polyhaven.com/a/drackenstein_quarry_puresky) | 5.9° | 1.01 | 1.01 / 1.01 | 1.00, 1.00, 1.01 |
| [Industrial sunset 02](https://polyhaven.com/a/industrial_sunset_02_puresky) | 2.2° | 1.00 | 1.00 / 1.00 | 0.99, 1.00, 1.00 |
| [Kloppenheim 07](https://polyhaven.com/a/kloppenheim_07_puresky) | 38.2° | 1.00 | 1.00 / 1.00 | 1.00, 1.00, 1.00 |
| [Quarry 04](https://polyhaven.com/a/quarry_04_puresky) | 5.9° | 1.00 | 1.00 / 1.00 | 1.00, 1.00, 1.00 |
| [Overcast soil](https://polyhaven.com/a/overcast_soil_puresky) | 34.7° | 1.00 | 1.00 / 1.00 | 1.00, 1.00, 1.00 |
| [Kloofendal overcast](https://polyhaven.com/a/kloofendal_overcast_puresky) | 23.1° | 1.00 | 1.00 / 1.00 | 1.00, 1.00, 1.00 |
| [Snow field](https://polyhaven.com/a/snow_field_puresky) | 16.6° | 1.00 | 1.00 / 1.00 | 1.00, 1.00, 1.00 |
| [Citrus orchard](https://polyhaven.com/a/citrus_orchard_puresky) | 7.5° | 1.00 | 1.00 / 1.00 | 1.00, 1.00, 1.00 |
| [Mud road](https://polyhaven.com/a/mud_road_puresky) | 61.8° | 1.00 | 1.00 / 1.00 | 1.00, 1.00, 1.00 |
| [Snow field 2](https://polyhaven.com/a/snow_field_2_puresky) | 7.5° | 1.00 | 1.00 / 1.00 | 1.00, 1.00, 1.00 |

Qwantani and Pizzo Pernice show a strong, blue shadow under clear air. [Kloofendal at 48°](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) gives the warm locations a more useful goal because of the cloud cover. Keel needs a shallower transition, with bright snow surrounding shaded objects. The cirrus map based on Aristea Wreck contains little isolated direct beam in the raw capture. The game supplies its own direct sun and grades the remaining environment. Using the 1.02 ratio as the clear-weather target there would make the cast shadows nearly invisible.

## Measuring the game

[The live stage](../tools/qa/daylight_stage.js) loads the shipped panoramas, PMREM and weather setup. It renders a neutral 18% rough nonmetallic material over open ground with unit sky access, no local bounce in the volume, no fog and no postprocessing. Separate bands of a floating-point target contain the actual direct diffuse term, indirect diffuse term, albedo and complete reflected light. The diffuse terms include the material response, hemispherical light, residual environment and the fill floor. Adding light intensities alone misses several of those terms.

At clear midday, solve for a new shade reading from the desired ratio and relative hue. Subtract the fixed environment offset to obtain the sky term. Assign the difference from the original fully illuminated RGB to the direct beam. The cosine comes from the map's elevation, with the BRDF evaluated at the card normal. The colors below are rounded to the renderer's available settings. Repeat the GPU readings after rounding. The original full diffuse RGB values and tolerances are in [the test](../tools/qa/daylight_gl.mjs).

| Map | Full / shade before | After | New difference in stops | Relative shade R, G, B | Largest full-light channel change |
| --- | ---: | ---: | ---: | ---: | ---: |
| Depot | 1.88 | 2.75 | 1.46 | 0.88, 1.00, 1.29 | 0.26% |
| Caldera | 1.88 | 2.75 | 1.46 | 0.88, 1.00, 1.29 | 0.26% |
| Keel | 1.66 | 2.28 | 1.19 | 0.92, 1.00, 1.15 | 0.13% |
| Saffron | 2.48 | 3.45 | 1.79 | 0.89, 1.00, 1.33 | 0.10% |
| Orchard | 2.59 | 3.56 | 1.83 | 0.89, 1.00, 1.34 | 0.15% |

The 20 control readings for rain, mist, clear dawn and clear dusk across the same maps are unchanged in the floating-point captures. Tideway runs at night. Starting the practice range without selecting conditions preserves the previous sky. Angled surfaces, specular highlights, indoor bounce, fog, exposure and the camera curve can all move the screen result away from this open-card ratio.

## At player height

In the paired captures, `-base` replays the previous sun color, energy and skylight. `-lit` reapplies the new balance. Both retain the same geometry, current haze, bakes and camera. Verify that position, standing clearance, gain, resolution and conditions match in the JSON. Wind, settling temporal samples, dust and reflections contribute small differences, so inspect broad patches away from thin silhouettes.

Orchard, native 1920 × 1080, Action camera. Display brightness here is the median of encoded RGB weighted by the same coefficients used above. It cannot be divided to recover a physical light ratio. Rectangles use the top-left corner and width × height.

| View | Patch | Rectangle | Before | After |
| --- | --- | --- | ---: | ---: |
| pressCourt | shaded oak | 915,471 · 286 × 271 | 50 | 44 |
| pressCourt | sunlit paving | 724,956 · 154 × 85 | 201 | 207 |
| chateau | lit plaster | 317,462 · 77 × 269 | 238 | 240 |
| chateau | paving | 530,883 · 480 × 56 | 178 | 184 |
| chateau | view into portico | 948,632 · 168 × 173 | 47 | 47 |
| cellar | whole frame | 0,0 · 1920 × 1080 | 55 | 55 |

The first pair kept the gate itself legible, with 0.05% of pixels at or below four codes in either frame. The choice still leaves some dark wood in the passage and a few clipped reflections. Local surface treatments need separate checks.

## Reproduce

```sh
node tools/lighting/sky_meter.mjs /path/to/*_puresky_2k.hdr
node --test tools/qa/sky_meter.test.mjs tools/qa/map_conditions.test.mjs
node tools/qa/daylight_gl.mjs
node tools/qa/daylight_gl.mjs --json
node tools/qa/daylight.mjs orchard chateau pressCourt cellar --only=balance --native=1080 --camera=action
node tools/qa/daylight.mjs depot eastBay southeast warehouse --only=balance --native=1080 --camera=action
node tools/qa/daylight.mjs caldera ravine turbines --only=balance --native=1080 --camera=action
node tools/qa/daylight.mjs keel ice ribs hall --only=balance --native=1080 --camera=action
node tools/qa/daylight.mjs saffron tower arcTurn --only=balance --native=1080 --camera=action
```

The synthetic tests cover uniform overcast, a known two-stop beam, exposure scaling, yaw, the panorama seam and invalid inputs. The shader test runs with the shipped data alone. The last five commands submit jobs to the shared runner.
