# Camera color

Choose **Camera** in the graphics settings. **Action** is the default. **Mirrorless** preserves the original measured result on this page. **Phone** uses a local exposure field. These are rendering choices inspired by different capture conditions. No proprietary camera response was extracted. For the latest controls and measurements, see [the camera comparison](#three-camera-settings).

At Saffron’s clock tower, hold the camera still and compare the blue sky with the shaded shopfront. The first camera revision brightened the scene. Across 42 views the distance between dark and bright surfaces narrowed slightly. Changing exposure alone barely affected that distance.

[CameraGrade.js](../src/render/CameraGrade.js) now gives midtones more contrast. On those same inputs, the median span between the 5th and 95th percentiles of display brightness rose from 168 levels in the original game to 186 with Mirrorless. Strong colors became less intense in most views. Separate adjustments recover color in shadows and yellow paint. Gray input stays neutral, so light from the sky, walls and fixtures supplies the color casts.

## Reading the comparison

- **Original** is the game camera in `1ff07d2`. It lifted shadows before the Three.js ACES fit and added a tinted display grade.
- **First pass** is the shared response in `91f039f`, also present in `8631fe4`. It reduced hue shifts and compressed midtone contrast.
- **Final** is the shared S4 response described below, with daylight scale 7.48 and night scale 10.56. Both the world and first-person model use it. The intermediate version in `095b2c5` is the chart’s **No shadow boost** comparison.

![The final response gives midtones more contrast. Colored strips and a seven-way hue test show how paint, leaves and lamps change with exposure.](camera-response.png)

The upper left compares real camera output with three game curves after matching middle gray. The upper right isolates the effect of exposure, curve and color at the **actual game meter**. The lower panels use synthetic colors. [The camera study](CAMERA_STUDY.md) lists the photos, measurement methods and limitations. [The wider review](PHOTOGRAPHIC_REALISM.md) covers lighting, scene scale, motion and comparisons with store images from Bodycam.

In the accompanying offline comparison, switch between **Original** and **Final** or hold **B** to see the same frame change. Use the native-size control to inspect pixels. **Difference** multiplies the absolute change in each channel. Black marks unchanged pixels. The crop tool always reads the two unamplified frames. Earlier layouts and signs appear in the first set. The later Saffron and Tideway captures show revisions in progress.

## What the camera files showed

We registered 36 RAW files to processed JPEGs from the same exposures. We used eight images per family to develop alternatives, then tested on four further images per family. After reviewing those results, we adjusted shadow color using game frames and repeated the checks on the same photos. The table shows display levels out of 255 at stops from matched gray. A larger gap between −1 and +1 means more contrast near the middle.

| Development sample | −2 | −1 | 0 | +1 | +2 |
| --- | ---: | ---: | ---: | ---: | ---: |
| iPhone ProRAW and embedded JPEG | 42.2 | 81.0 | 117.8 | 149.9 | 183.0 |
| Nikon DSLR | 38.0 | 69.9 | 117.7 | 176.0 | 224.8 |
| Sony mirrorless | 40.2 | 71.2 | 116.9 | 168.0 | 217.2 |
| First pass on the Nikon inputs | 45.6 | 76.5 | 117.6 | 164.9 | 207.7 |
| Final on the Nikon inputs | 35.5 | 67.1 | 117.7 | 176.0 | 219.8 |

**The dedicated cameras supported a steeper curve.** On the 12 additional images the median absolute luminance error fell from 5.91 display levels with the first pass to 4.31 with the final response. Nine of twelve improved. The new curve moved further away from a separate set of relatively flat Poly Haven JPEGs.

**The photographs often had more color.** On the same 12 additional RAW inputs, the median C90, the 90th percentile of Oklab chroma ×100, was 7.74 for the actual JPEGs, 4.92 for the first pass and 4.51 for the final response. The quieter palette is a creative choice for large painted surfaces and skies in the game. It raised median error in the two Oklab color channels from 0.89 to 1.33. Most of the error came from [the amount of color](CAMERA_STUDY.md#how-much-of-the-error-is-hue). In the game, sky color, surface area, light and context all affect the impression of saturation.

**Brightness mattered.** We measured display brightness Y′ on a 0–255 scale. On the wider scene survey’s 600 × 338 crops, areas between Y′ 176 and 242 had a median C90 of 5.53 in the location photos and 6.43 with the first pass. The final global response brings it to 5.58. Shadows were already less colorful than in those photos. Between Y′ 16 and 64, the extra shadow adjustment brought C90 from 2.60 to 3.13, still well below 5.47 in the photographs. The [brightness comparison](CAMERA_STUDY.md#color-by-display-brightness) shows how scene content limits this interpretation.

**A phone can adjust different parts of the image independently.** In 12 iPhone files, using the recorded local gain at the correct position reduced the typical error of a fitted global luminance curve from 3.70 to 1.23 display levels on separate test tiles. Averaging that gain over the frame gave 3.68. A single 3D lookup table cannot choose a different output for identical input RGB at two positions.

## What changed in the game

Seven views in each of six maps cover sun, shelter, dusk, dawn, mist, rain and artificial light. We recorded the half-float HDR input and meter before the camera in Chromium with ANGLE SwiftShader. We replayed the same pixels through each shader and the Medium antialiasing and sharpening passes. These frames have **earlier map geometry and signs**. Each comparison isolates the camera.

The numbers use the full 640 × 360 output with no HUD, weapon or grain. Y′ is the weighted sum of sRGB **display codes** on a 0–255 scale. Span is the 95th percentile minus the 5th. C90 and C99 are the 90th and 99th percentiles of [Oklab](https://bottosson.github.io/posts/oklab/) chroma ×100. Each cell is a median across 42 frames. The wider review uses a 600 × 338 crop for comparison with photographs.

| Fixed HDR comparison | Y′ median | Span | Below 16 | All channels ≥245 | C90 | C99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 80.6 | 167.8 | 2.25% | 0.00% | 5.55 | 9.71 |
| First pass | 95.7 | 165.2 | 1.10% | 0.05% | 5.93 | 9.77 |
| First pass at the final gray exposure | 97.1 | 165.8 | 1.03% | 0.07% | 5.94 | 9.86 |
| Final tone with first-pass color settings | 92.1 | 185.8 | 1.96% | 0.23% | 6.32 | 10.67 |
| Final without yellow recovery | 92.3 | 186.1 | 1.97% | 0.26% | 4.59 | 7.59 |
| Final without shadow recovery | 92.3 | 186.0 | 1.96% | 0.26% | 4.73 | 9.78 |
| **Final** | **92.2** | **186.0** | **1.97%** | **0.26%** | **5.12** | **9.78** |

Compared with the original, span increased in all 42 views and C90 decreased in 35. Compared with the first pass, span increased in 40 and C90 decreased in 40. On the same midtone pixels, detail contrast rose in all 42 views from the first pass, by a median of 21.4%. In shadows it changed by −0.6%. Bright and very bright areas lost 6.0% and 19.7% respectively.

The compromise is most visible in snow and near lamps. At Keel’s ridge, 0.55% of pixels reached 245 in all three channels. A more aggressive trial reached 2.34% there and pushed 49% of Depot’s west bay below Y′ 16. The final response brought that dark area down to 23%.

### Material checks in the game

We also checked eight later poses at 1088 × 612 with native output and FSR Balanced while the map revisions were in progress. These views include some of the object and sign revisions. On a patch of red tram paint, the native median moved from RGB (129, 11, 22) in the original to (137, 24, 28) in the final replay. The adjacent light body changed from (216, 196, 167) to (222, 211, 199). A bright red lantern looked pale pink. Its output suggests checking the light source itself before adjusting the whole camera. [Material measurements and replay accuracy](CAMERA_STUDY.md#checking-the-fruit-stand-and-tram) include the fruit, wet pavement and lamp results.

## How the global response works

[Renderer.js](../src/render/Renderer.js) uses a linear sRGB half-float composer. HDR effects such as bloom precede the camera. In the normal path the first-person model joins the scene before the grade. The grade reads the current exposure after the sky draw. Vignette, optional grain, SMAA and sharpening follow. Display encoding happens once.

With upscaling, [Fsr.js](../src/render/Fsr.js) uses a temporary gamma-2 image for EASU and RCAS. It returns to linear color for compositing. The optional output-resolution model uses the same camera function and current-frame uniform, then receives its vignette. Translucent edges can differ because that path composites against an already graded background. Low health reduces saturation after gamut compression.

[Conditions.js](../src/world/Conditions.js) and [DayMeter.js](../src/render/DayMeter.js) supply lighting and exposure on the five daylight maps, including shelter, dawn and dusk. Tideway’s [incident meter](../src/world/Level.js) uses light from its lamp bake and a separate indoor response. Only Tideway uses the night profile.

| Profile | Fixed scale after metering | White multiplier |
| --- | ---: | ---: |
| Day | 7.48 | 1.040 |
| Night | 10.56 | 1.064 |

Let `x` be the nonnegative linear RGB after metering and scale. Let `l` be its linear luminance. Each channel moves 37% toward `l` before the curve. The fourth sample follows neutral gray.

```text
z = (l + 0.63 × (x − l), l)
n = z × (z × (z + 0.09) + 0.041)
f = n / (n + z × (0.88 × z + 3.55) + 0.95)
```

The response starts at black with a nonzero slope. Let `m` be the linear luminance of `f.rgb`. The neutral sample `f.a` controls the amount of the original color direction mixed into the developed color.

```text
chroma = 1.10 − 0.70 × smoothstep(0.29, 0.97, f.a)
shade = 1 − smoothstep(0.005, 0.16, f.a)
gain = (0.316 × chroma + 0.18 × shade) × f.a / max(l, 0.00001)
d = 0.455 × (f.rgb − m) + (x − l) × gain
```

The shadow term in S4 falls to zero by 16% linear light on the neutral curve, below middle gray. Removing it reproduces the global response in `095b2c5`. The center is the white multiplier times `0.55 × m + 0.45 × f.a`, clamped between 0 and 1. Where blue falls well below luminance, the shader increases the color vector `d` by up to 35%. This also affects warm lights. It cannot identify materials. The shader applies the white multiplier to the vector, then compresses it smoothly as a whole once it reaches 74% of the distance to a gamut boundary.

## Export the camera as a 3D LUT

The game evaluates the equations directly. The [dependency-free exporter](../tools/lighting/export_camera.mjs) writes 33³ and 65³ Iridas `.cube` files for both profiles at full health. From the project root run

```sh
node tools/lighting/export_camera.mjs /tmp/ironline-camera
node tools/lighting/export_camera.mjs --check /tmp/ironline-camera
node --test tools/qa/camera_lut.test.mjs tools/qa/fsr_toe.test.mjs
```

1. Start with scene-linear sRGB, D65. Apply only the camera meter exposure. The table contains the fixed profile scale.
2. Shape each input channel with `u = clamp(log2(1 + 64 × max(0, x)) / 13, 0, 1)`. Values above 127.984375 use the last sample.
3. Prefer 65³ for comparisons. Use trilinear interpolation with red changing fastest. For a GPU texture of side N, sample at `(u × (N − 1) + 0.5) / N` with linear float storage, clamp wrapping and no mipmaps.
4. The result is display-linear sRGB. Apply the sRGB transfer once when writing to the display. Finished screenshots and JPEGs have already discarded HDR information. The table omits exposure adaptation, spatial effects, vignette, damage, antialiasing and sharpening.

The 65³ grid’s 95th percentile maximum channel error was 0.318 display levels by day and 0.415 at night over 9,676,800 game pixels. Peaks reached 3.21 and 2.67 levels respectively. [See verification details](CAMERA_STUDY.md#shader-and-table-verification) before exporting a changed shader.


## Three camera settings

All three settings use the same measured tone curve. They share the scene meter, sky, white point, health response and the final screen encoding. The same uniforms reach the world and the weapon, including when the weapon is drawn at output resolution with FSR. The labels identify the look and controls. The measured files span several camera models and lighting conditions.

* **Mirrorless** keeps the global reference from the [camera study](CAMERA_STUDY.md). The older color gallery calls this response *Final*.
* **Action** increases contrast around middle gray before the highlight shoulder. The extra gain in daylight is 0.20 times the base-two logarithm of the scaled luminance divided by 1.1, minus 0.115 stops, limited to ±0.62 stops. In the terminal use 0.105 for the slope, add 0.005 and stay between −0.26 and +0.55 stops. Retain 78% of the post-compression chroma in daylight and 86% at the terminal. The sharpening control uses 65% of the normal gain.
* **Phone** meters the scene in 48 × 30 cells and evaluates a broad gain field in 24 × 15 cells. Each cell sees a neighbourhood with standard deviations 11.25% of the frame width and 15% of its height. Smooth deviations from the whole frame before applying a gentle top-to-bottom correction in stops. The combined change is bounded between −0.32 and +0.38. Chroma rises by 5.5%. The GPU does this in two small draws before the weapon enters the image. Both weapon paths sample the same field. This is a single-exposure approximation to broad spatial adjustments. It cannot recover a clipped sensor signal or perform multi-frame fusion.

### Why the phone adjustment is separate

In twelve phone DNG files, applying the profile gain maps to one gray value produced a median spatial spread of about 0.72 stops between the 5th and 95th percentiles. To test whether a low-frequency model helps, fit a monotonic conversion on alternating 64-pixel tiles, predict the other tiles and exclude clipped values and samples outside the fitted range. Keep four images per camera family separate when choosing coefficients. On those four phone pairs, median absolute display error fell from 2.90 to 2.46 levels. With the same correction the mirrorless result worsened from 1.07 to 1.40 and the DSLR result from 2.20 to 2.55. Each group is small and the scenes differ. This supports offering the adjustment separately.

### Same light, different response

The following is a controlled replay of 42 earlier 640 × 360 linear inputs with the same meter, vignetting and no weapon, HUD or grain. The monitor and signage in those earlier frames have since changed. These are simulated changes before the display sharpening pass. The phone estimate uses area averages and a full Gaussian reference blur. The live version uses sparse GPU sampling. Values are medians across frames. The span is measured within each image before taking its median. Dark pixels have display Y′ below 16. White pixels have all three codes at least 245. C90 is 100 times the 90th percentile OKLab chroma.

| Camera | Y′ 05 | Y′ 50 | Y′ 95 | Span | C90 | Dark | White |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mirrorless | 22.90 | 92.20 | 218.28 | 185.58 | 5.10 | 1.57% | 0.24% |
| Action | 15.26 | 82.11 | 225.19 | 201.28 | 3.78 | 5.61% | 0.65% |
| Phone | 24.07 | 94.34 | 216.83 | 182.56 | 5.42 | 1.39% | 0.18% |

Among seven night views, the strongest tested contrast variant put 31.8% of the pixels below 16. Action reduced that to 15.77%. Mirrorless measured 10.75%. Check the dark railings and wet platforms while moving. Bright lamps, signs and the sky alone can make a dark view score well on a contrast metric.

### Focus across the frame

Across 58 native High views at 1920 × 1080, slanted edges took a median 0.58 pixels to pass from 20% to 80% contrast. Twenty architectural photographs from the [camera study](CAMERA_STUDY.md) measured 0.79 pixels at the same long-side resolution. For edges matched by brightness, contrast and angle, the median width rose by 0.08 pixels from centre to corner in 28 photos and fell by 0.02 in 49 game views.

Action’s native sharpening pass blends 11–22% of the four neighbouring samples at normal settings, easing off below 900 lines and near zero sharpness. FSR skips this blend. The 1080p estimate of the resulting 0.72 pixel transition is an offline simulation. The separate live shader check measures a 0.049 increase in loss of peak intensity between two field positions on a one-pixel test stripe, with integrated light within 0.00007 of the input.

### Walking, turning and aiming

**Motion blur** only affects the Action camera. Walking past a railing moves it across the frame faster than the wall behind it. Action estimates that movement from the last change in eye position and the current depth, then combines it with camera rotation. It uses the current world image in armed play and unarmed Explore. The HUD, sight and hands stay clear. Aiming, reduced motion, a pause, a camera cut or a sudden zoom suppresses the shutter.

The [HERO6 sample](https://github.com/gopro/gpmf-parser/blob/40a3826be167b7683a1500d68ef8faad560e7148/samples/hero6.mp4) in [GoPro's metadata parser](https://github.com/gopro/gpmf-parser/tree/40a3826be167b7683a1500d68ef8faad560e7148) has 689 aligned shutter observations. Its 1st, 50th and 99th percentile intervals are 0.662, 1.608 and 8.332 ms. ISO varies too. Applying the entire 9.09 ms interval on an open, bright yard smeared the same cables and fine lettering that we had just resolved in the stills.

For a clear day, map the incident meter's 0 to 0.83 stop range to 1.5 to 9.09 ms. Interpolate these intervals logarithmically with the previous draw's damped gain. The same duration applies to rotation and travel. The color curve and stored LUT stay fixed as it changes. Dawn, dusk, mist and rain keep the 1/110 s interval. The night terminal remains at 1/72 s. The settings are a fit to one use case. Camera models, auto ISO policies and lighting differ.

The nominal shutter span is capped at six source pixels or 0.6% of source height, whichever is smaller. A turn uses five symmetric samples. Bilinear filtering already spreads light during short moves, so the shader tapers travel on each axis below 2.65 source pixels. It limits the added displacement of either outer sample to one pixel at 720p and above, half a pixel at 360p. For straight travel, two offsets per side fit in the same bilinear cell. One sample at a third of the span with weight 0.36 replaces the two at 0.2 and 0.4 with weight 0.2 each. This preserves their linear and quadratic weights.

At 960 × 640, feed one bright pixel column through the live lens while turning 0.02 radians per 1/60 s. Across the meter range the peak output was 0.803, 0.514 and 0.293 at 0, 0.415 and 0.83 stops. Integrated light remained within 0.000007 of 1. Run the tests below for 24 to 240 Hz, zoom, quaternion sign reversal and input suppression. Inspect fences and fine branches in motion at low resolution as the shutter shortens.

The same live check moves the camera 8 cm to the right in 1/60 s with a 1/110 s exposure. At one metre, a bright column kept 0.849 of its peak at 321 × 181 and 0.400 at 1279 × 721. Shortening the near plane from 50 to 18 mm preserved both peaks. At the larger size a 0.005 radian turn opposing the movement gave 0.737, while reinforcing it gave 0.288. Integrated light during straight travel stayed within 0.000022 of 1.

In a local test, 33 separate renders per exposure gave a linear-light reference on textured walls, openings and rails. Adding travel to the five-sample shutter reduced visible-world luma RMS error by a median 31% across ten moving poses at 1280 × 720 after the Action curve and native antialiasing. This measures the fixture. A bright strip can still leak into a dark row. Near the night bars, error on pixels beside an edge that kept seeing the same surface rose from 3.39 to 7.45 eight-bit codes. Sampling across the area of a pixel as well as through its center changed the result on some edges. Center depth cannot recover a hidden surface, independently moving objects or a hand visible for only part of an exposure.

The isolated lens draw on a single-worker Mesa software renderer took 1.04× the previous CPU time at rest, 1.02× in a turn, 1.24× walking and turning and 2.72× walking straight. These are median paired ratios from 15 blocks at 1280 × 720. Straight travel previously skipped the filter. Combining the offsets reduced that case from 3.77× to 2.72×. The figures exclude the rest of the frame and cannot predict hardware GPU time.

Both the incident meter and the night fog now use the game clock. A long software draw used to advance night exposure by up to 250 ms at a time, even in paused captures. One 24 Hz simulation step advances it by 41.7 ms. A second draw at the same simulation time leaves it still. A backward time jump, camera jump over 1.5 m or explicit meter-strength change snaps the response to the new target.

### Looking from a bright exit to a dark wall

![Exposure timing in TUM sequence 05, GoPro HERO6, a Depot run and an open-air camera turn](temporal-camera.png)

A photographer can stand still, turn towards a dark desk and see the camera change its exposure. The sky above the player cannot detect this. In the HERO6 recording the median reading went from 2.31 ms at ISO 100 beside a window to 8.33 ms at ISO 239 over the table. It fell to 0.83 ms at ISO 100 outside. The product of shutter time and ISO moved about 4.6 stops between the table and pavement. Only the duration determines how far a fixed edge travels on the sensor during a turn.

Four doorway crossings in [TUM monoVO](https://cvg.cit.tum.de/data/datasets/mono-dataset) sequences 05 and 44 shifted exposure by 5.7–6.9 stops. The exposure midpoint trailed the estimated change in scene light by roughly 0.4–0.8 s. The Depot run in the lower left shows the incident meter alone. It gains 0.83 stops on entry and loses 0.81 on exit. Midpoint delays against the sky target were 0.28 and 0.21 s. Preserving the difference between a yard and a room is intentional. The walk speeds, scene contrast and starting gain differ across the three examples.

**Action** now adds a small camera-facing correction with lens effects enabled. A single GPU fragment reads a 16 × 10 grid from the world before hands or HUD. It averages the base-two logarithm of incident-adjusted linear luminance between −7 and +1, with more weight near the centre. Aiming holds the correction steady. Reduced motion disables this extra correction. The same one-pixel result reaches foreground and world, including the FSR path. No pixels go back to the CPU during play.

| Scene | Reference log₂ light | Fraction of error followed |
| --- | ---: | ---: |
| Day | −3.15 | 21% |
| Outdoor dawn or dusk | −4.45 | 21% |
| Lit room at dawn or dusk | Ease to −3.15 between 0.50 and 0.83 stops of shelter | 21% |
| Night terminal | −4.55 | 14% |

Ignore the first 0.18 stops of error and cap the total adjustment at −0.18 to +0.20 stops. Reduce exposure with a 0.35 s time constant, raise it with 0.60 s and limit either change to half a stop per second. Those are gameplay choices. A turn towards a picture window should register without pumping exposure when someone moves past it. Surveying 42 archived HDR scenes with simulated 36° turns, the 160 taps agreed with a dense reference on the direction of all 22 changes larger than 0.04 stops. Static error was 0.030 stops at the 95th percentile. The largest difference during a pan was 0.047 stops. This sampling check predates the sheltered twilight adjustment.

In the WebGL check a transition to black added 0.01342 stops after one 24 Hz step, stayed still for a pause and aim, then moved to −0.00741 after the bright step. The same adjusted 1/16 input yielded −0.0567 outdoors at dusk, +0.1407 in a lit room then −0.0518 with the night program. Invalid samples are skipped, with a neutral target when no sample survives.

The chart uses cropped, response-corrected luminance and recorded durations from Engel, Usenko and Cremers, [*A Photometrically Calibrated Benchmark for Monocular Visual Odometry*](https://arxiv.org/abs/1607.02555) (2016), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GoPro measurements use its [published GPMF fields](https://gopro.github.io/gpmf-parser/). The bottom right models a 1280 × 720 screen and a 95° horizontal field of view.

The WebGL fixture also checks a split illumination field. A dark constant patch next to a bright one gained about 17% in the phone setting. The bright patch lost about 5%. In an output-resolution FSR composite a flat card matched the native grade within 0.002 in encoded RGB. Re-run these checks alongside the visual review.

```sh
node tools/qa/camera_gl.mjs
node --test tools/qa/camera*.test.mjs tools/qa/fsr_toe.test.mjs tools/qa/quality_settings.test.mjs
node tools/qa/map_photo.mjs depot southeast office --native=1080 --camera=all
node tools/qa/map_photo.mjs tideway hall walk --native=1080 --camera=all
node tools/qa/traverse.mjs intake --camera=action
node tools/qa/traverse.mjs intake --camera=action --no-shutter
node tools/lighting/export_camera.mjs --action /tmp/ironline-action
node tools/lighting/export_camera.mjs --check --action /tmp/ironline-action
```

The Action tables cover the global full-health response. The spatial field, motion integration, sharpness and simulation are separate. Use the same input shaper and linear output convention as above. For a matched historical shot, explicitly select `--camera=mirrorless`. Keep the pose, weather, resolution and quality unchanged.

The live shader agreed with the exporter’s curve within 0.000002 linear RGB over 384 day and night patches. Across 42 HDR replays (9,676,800 pixels), the 65³ tables’ 95th-percentile maximum channel error against the shader was 0.371 by day and 0.386 at night on the 0–255 sRGB scale. The 33³ pair measured 1.467 and 1.512.
