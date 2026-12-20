# Camera color

A wet red tram, a yellow lemon and a white wall all need to survive changes in exposure. The earlier camera warmed highlights and cooled shadows even on perfectly gray surfaces. When a bright color clipped in the fitted ACES operator, the following grade had little information left to recover the hue. The effect was strongest in red lamps, blue light and sunlit paint.

[CameraGrade.js](../src/render/CameraGrade.js) now maps HDR input to the display with a curve fitted to photographs. At full health it keeps gray input neutral. The sky, nearby walls, materials, fog and fixtures supply the color of the light. A deep recess stays dark while wood grain and seams in the next few stops are easier to see.

## Reading the chart

**Earlier game** is the camera in `1ff07d2`. It applied a shadow lift before Three.js fitted ACES, then a second curve with a shadow tint, highlight tint, gain and saturation adjustments. **Current game** is the analytic response in [CameraGrade.js](../src/render/CameraGrade.js), given below with its day and night settings. Both the world and first-person model use it. **Adjusted ACES** is an experiment that retained the ACES fit and replaced only the following grade. The other operators are comparison cases.

![At matched gray, the current daylight curve follows the photo medians and holds red paint closer to red. The hue plot compares day and night for six operators.](camera-response.png)

The left plot compares each daylight curve with the five exposure bands measured in all six development photographs. The right plot and the strips below it use synthetic colors.

## Review checklist

- [x] Follow the transfer from the world render target to the canvas, including both paths for the first-person model.
- [x] Register ten sets of photographic RAW and JPEG files. Use six to study the response, then check four additional scenes after choosing the curve.
- [x] Test equivalent middle gray for all six operators, including AgX and Khronos PBR Neutral.
- [x] Check the black point, the slope through bright snow, saturated paint and lamp hues across eight stops.
- [x] Compile the composed shader, compare both camera paths at different exposures and health values, and import the exported tables with OpenColorIO.
- [x] Compare the previous camera and the new camera on identical HDR frames across six maps, including bad weather and artificial light.
- [ ] Inspect actual game captures of the fruit stand and wet tram at native resolution and FSR Balanced.

## What the renderer does

[Renderer.js](../src/render/Renderer.js) uses linear sRGB in a half-float composer with Three.js tone mapping disabled on individual draws. World effects such as bloom operate on HDR values before the camera. With the normal first-person model path, the model joins the image before grading. The camera reads the current exposure after the sky draw. Vignette, optional grain, SMAA and sharpening follow. Damage can also shift the red and blue samples before grading. The final pass encodes sRGB once. The old shader's approximate gamma conversion and its inverse surrounded a creative grade. The pipeline audit found no extra sRGB encoding at the canvas.

With FSR upscaling, [Fsr.js](../src/render/Fsr.js) uses a temporary gamma-2 image for EASU and RCAS. It returns to linear color for compositing. The optional output-resolution model takes the same camera function and the same current-frame uniform, then receives its vignette. The health effect retains the previous fraction of saturation for each profile. Opaque model pixels receive the same curve on both paths. Translucent edges can differ because the optional output-resolution path composites against an already graded background.

[Conditions.js](../src/world/Conditions.js) still chooses direct light, sky fill, wetness and haze. Saffron and Orchard retain their warm reflected light. Keel keeps its cooler daylight. Dawn, dusk, mist and rain on the five daylight maps all use the day profile. [DayMeter.js](../src/render/DayMeter.js) reads sky visibility near the eye, opens up to 0.83 stops in shelter at full strength and adapts faster on exit. Only Tideway uses the night profile. Its [incident meter](../src/world/Level.js) uses light from the lamp bake, with separate responses inside and outside. The night sky compensates for that meter to keep the horizon stable as the player moves under a roof.

## Fitting a response

The [Columbia response archive](https://www.cs.columbia.edu/CAVE/software/dorf/response/) and [Grossberg and Nayar's study](https://www.cs.columbia.edu/CAVE/publications/pdfs/Grossberg_CVPR03.pdf) illustrate how widely imaging responses vary. A finished photo can include camera processing, exposure edits, localized changes, different white balance and lens correction. The following experiment estimates a useful response for this game and display.

The registered photo pairs are Poly Haven backplates. For each asset use `raw` and `jpg_plain` for the named frame. The [Poly Haven API](https://polyhaven.com/our-api) gives the files and checksums under [backplates for each scene](https://api.polyhaven.com/files/comfy_cafe). The full-resolution sources stay outside the game.

| Study | Photographic pairs |
| --- | --- |
| Development | [Café DSC_6840](https://polyhaven.com/a/comfy_cafe), [warehouse DSC_0020](https://polyhaven.com/a/empty_warehouse_01), [yard DSC_0378](https://polyhaven.com/a/factory_yard), [pump station DSC_0108](https://polyhaven.com/a/pump_station), [courtyard IMG_0896](https://polyhaven.com/a/urban_courtyard), [night street DSC07540](https://polyhaven.com/a/vignaioli_night) |
| Additional checks | [Terminal DSC_0812](https://polyhaven.com/a/abandoned_hopper_terminal_01), [wet street DSC02654](https://polyhaven.com/a/cobblestone_street_night), [bus depot DSC_0727](https://polyhaven.com/a/old_bus_depot), [harbour IMG_0151](https://polyhaven.com/a/simons_town_harbour) |

1. Decode RAW through LibRaw with as-shot white balance, half-size demosaicing, no automatic brightening and 16-bit linear sRGB output. Reduce to 640 px wide. Convert tagged JPEGs to sRGB and account for orientation.
2. Match SIFT features, reject outliers with RANSAC, then fit a quadratic warp with radial corrections. Withhold every fifth match from this last fit. Across ten plain JPEGs, the median error on those inliers was 0.15–0.23 pixels per image. The 90th percentile stayed below 0.67 px.
3. Keep corresponding regions away from RAW clipping, invalid borders and steep edges. Smooth gently in linear light to reduce registration noise. For each photo, find the median RAW luminance associated with a JPEG luminance near middle gray. Match this anchor to each operator's neutral 18% output. This controls for unknown exposure. It does not test metering.
4. Fit a smooth monotone curve to the development medians in eighth-stop bins. Adjust shadow slope and highlight roll-off against dark interiors and snow. Freeze the response before the four additional photo comparisons. In this study, JPEG luminance means `255 × sRGB(0.2126 R + 0.7152 G + 0.0722 B)` with linear RGB inputs.

The six development images yielded median display values of 43, 76, 118, 163 and 212 at −2, −1, 0, +1 and +2 stops from the anchor. The chosen response gave 46, 77, 118, 165 and 208 using the same image samples. The range outside these stops has fewer observations.

### Comparison at matched middle gray

Each photo contributes its median absolute luminance error and its median Euclidean [Oklab](https://bottosson.github.io/posts/oklab/) error ×100. The table gives the median across photos. Lower values mean a closer match to those particular JPEGs. The final two columns measure hue stability separately.

| Operator | Six photos, luminance | Oklab | Four more, luminance | Oklab | Day hue p95 | Night hue p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier game camera | 4.19 | 2.67 | 4.07 | 2.05 | 24.1° | 25.6° |
| Three.js ACES fit alone | 4.41 | 2.05 | 3.95 | 1.60 | 22.1° | 19.5° |
| Three.js AgX | 12.09 | 5.81 | 7.38 | 3.08 | 8.3° | 8.1° |
| Khronos PBR Neutral | 5.00 | 2.50 | 3.51 | 2.10 | 9.1° | 8.5° |
| Fitted correction after ACES | 3.25 | 1.73 | 3.11 | 1.41 | 18.0° | 13.6° |
| Current camera | 3.57 | 1.86 | 3.06 | 1.45 | 9.0° | 8.6° |

The new camera reduced both median errors in three of the four additional scenes. On the wet night street the new response increased median luminance error from 6.45 to 7.25 levels and Oklab error from 4.81 to 5.93. The yard and courtyard also favored the previous camera in development. The sample is small. A single global response cannot recover an unknown white balance or local adjustments.

The hue test sweeps 20 synthetic colors, including wood, stone, paint, foliage and colored lamps, over 81 exposures from −4 to +4 stops. It measures absolute Oklab hue angle change from the input. To avoid assigning hue to nearly gray patches, require input chroma/lightness above 0.055 and output chroma above 0.031 for **every** operator. That leaves 949 day and 950 night samples of 1,620 each. On a separate sweep of 3,169 RGB directions along the boundary of a 33³ grid, day hue p95 fell from 17.7° to 5.2°. PBR Neutral reached 4.2° there and kept more saturation.

AgX controlled hue well and lifted the darkest areas while compressing much of the bright range on these plates. The fitted correction after ACES matched the photographs closely but retained larger hue errors as single channels saturated. The current camera combines a similar tone fit with more stable paint hues. For the three reference operators from Three.js, the CPU versions differed from the actual GLSL by less than 0.005 of one display level on 32,768 synthetic HDR inputs at each of three exposures.

See the [Three.js r186 shader](https://github.com/mrdoob/three.js/blob/r186/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js) for these particular ACES, AgX and [PBR Neutral](https://www.khronos.org/news/press/khronos-pbr-neutral-tone-mapper-released-for-true-to-life-color-rendering-of-3d-products) implementations. The fitted ACES shader differs from the current [Academy output transform](https://docs.acescentral.com/system-components/output-transforms/). These measurements apply to the tested implementations and settings.

## What changes at game exposure

The camera multiplies the metered linear channels by 7.2 for daylight or 8.5 at night. It brings each channel 32% toward luminance and evaluates the following curve on those channels and on luminance itself.

```text
n = z × (z × (z + 3.4) + 0.14)
f = n / (n + z × (0.30 × z + 14.1) + 5.8)
```

The curve maps zero to zero. The final color blends the developed channel differences with some of the original color direction. As highlights approach white, the camera reduces that contribution and compresses the entire color difference vector once it uses 74% of the distance to a gamut boundary. A very bright red light can become pale pink before white. Night uses an additional white scale of 1.105 so bright fixtures can reach white.

| Metered gray input | Earlier day value | Current day value |
| ---: | ---: | ---: |
| 0.005 | 5.3 | 5.0 |
| 0.020 | 20.8 | 28.3 |
| 0.180 | 124.4 | 136.2 |
| 0.720 | 212.5 | 221.5 |
| 1.000 | 223.3 | 233.3 |
| 16.000 | 247.1 | 254.6 |

These neutral checks use weighted display RGB on a 0–255 scale before vignette and sharpening. At fixed meter settings, middle gray moves by about +0.27 stops in daylight and +0.19 at night. The daylight slope at input 1.0 goes from 19.1 to 20.8 display levels per stop. The very brightest inputs above 2.0 compress more strongly.

## In-game comparison

The comparison covers seven views per map from [MapViews.js](../src/world/MapViews.js) and the [inspection tool](../tools/qa/map_inspection.mjs). Each view ran at Medium quality and 640 × 360 native resolution in Chromium with ANGLE SwiftShader. The sequence covers daylight, dawn, dusk, mist, wet surfaces and Tideway at night. Grain and the first-person model were off. Twelve positions informed development. Thirty more combinations of view and conditions were reserved to check the chosen response.

The capture read the half-float image immediately before the earlier camera, the exact meter and vignette, and every eighth pixel in both dimensions immediately after grading. A separate EGL run replayed each input through both camera shaders and the Medium SMAA and sharpening passes. This holds the scene, materials and light fixed within each pair, even where the map changed during development. It isolates a camera change from a change to the scene.

On the earlier camera, the replay differed from the captured grade by at most 0.17 of one display level over 453,600 sampled channels. On final screenshots, 99% of pixels agreed to within one level in all three channels. Isolated edges differed much more after the spatial passes. Treat the replay as an estimate at those edges.

For these screenshots, Y′ is the weighted sum of display-encoded RGB at 8-bit scale. A bright object and its surroundings can change the whole-frame numbers. Inspect the same part of the same view to judge an individual material.

Each cell is the median of per-frame measurements. The hue test compares the camera output before vignette and antialiasing with the linear HDR input. It uses the same color thresholds as the synthetic test, applied to the two cameras. The median qualifying area was 23% of each additional frame.

| View set | Camera | Y′ p05 | Y′ median | Y′ p95 | Y′ below 16 | Y′ at least 250 | Hue drift p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 12 development | Earlier | 19.5 | 81.3 | 201.6 | 2.67% | 0.00% | 10.04° |
| 12 development | Current | 26.9 | 96.3 | 202.7 | 1.24% | 0.08% | 2.63° |
| 30 additional | Earlier | 22.1 | 75.4 | 192.8 | 2.11% | 0.00% | 11.55° |
| 30 additional | Current | 30.1 | 90.2 | 200.1 | 0.68% | 0.03% | 2.90° |

In Depot’s west bay at dawn, the area below Y′ 16 shrank from 26.2% to 13.5%. At Keel’s ice wall, Y′ p95 rose from 224 to 235. Less than 0.01% reached Y′ 250. Hue drift p95 decreased in all 42 views.

Local contrast in the 30 additional views rose by a median of 13.9% in shadows and 0.8% in bright areas. Tideway traded some highlight contrast for clearer shadows. Across its seven views bright contrast fell by a median of 8.0%.

For this check, blur Y′ at σ 0.85 and 4.5 pixels. Take the 75th percentile of their absolute difference on the same pixels of both frames. On the earlier frame select shadows where the wider blur reads 8–60 and the narrower blur reads 2–95. For bright areas use 190–237 and 173–242 respectively. Exclude strong edges where the blurs differ by 28 or more. Compare the ratio per frame with over 220 qualifying pixels. In the additional set, 29 frames qualified for shadows and 26 for highlights. This measures visible contrast at this scale. The camera cannot add missing texture.

Separately, 36 rectilinear views of Poly Haven panoramas and 45 Wikimedia Commons photos provided visual context in eleven families of places and weather. These included [loading docks](https://commons.wikimedia.org/wiki/File:Helsinki_Malmi_Koivunen_Oy_1.jpg), [cellars](https://commons.wikimedia.org/wiki/File:Muga_Wine_cellar.jpg), [snow](https://polyhaven.com/a/pylons), [industrial equipment](https://commons.wikimedia.org/wiki/File:Air_handling_unit.JPG) and [tram stops](https://commons.wikimedia.org/wiki/File:Metro_Brussel_Boileau.jpg). The 39 development images and 42 additional images have distinct source URLs. Some locations also contributed backplates. The photos vary in field of view, sky fraction, lighting, processing and subject matter. Use them as context, especially when comparing a shaded route to an open yard.

Ten groups had both additional game views and additional photos. Comparing group medians, the typical absolute gap for median Y′ narrowed from 38.6 to 35.3 levels. The gap in the darkest fifth percentile widened from 17.0 to 23.0. Matching the photographic response helps with individual colors and tones. The lighting and composition in these scenes still differ substantially.

### Material checks in the game

The follow-up uses four views at Saffron’s fruit stand and four around Tideway’s tram. Compare the lemon peel, oranges, signs, red paint, headlights and wet surfaces at 1088 × 612 with native rendering and FSR Balanced.

## Export the camera as a 3D LUT

The game evaluates the function directly. It needs no table download, additional texture sample or interpolation. The [standalone exporter](../tools/lighting/export_camera.mjs) writes 33³ and 65³ Iridas `.cube` tables for both profiles at full health.

```sh
node tools/lighting/export_camera.mjs /tmp/ironline-camera
node tools/lighting/export_camera.mjs --check /tmp/ironline-camera
node --test tools/qa/camera_lut.test.mjs tools/qa/fsr_toe.test.mjs
```

1. Start with scene-linear sRGB, D65, and apply only the meter exposure. The table includes the fixed camera scale.
2. Apply the input shaper per channel, `u = clamp(log2(1 + 64 × max(0, x)) / 13, 0, 1)`. The last input sample is 127.984375. Values above that clamp.
3. Use the 65³ table for reference work. Use trilinear interpolation and red-fastest order. For a 3D GPU texture, sample `(u × (N − 1) + 0.5) / N` with clamp wrapping, linear float storage and no mipmaps.
4. The result is display-linear sRGB, before vignette, antialiasing and output encoding. Apply the sRGB transfer once at display. An ordinary JPEG or finished screenshot has already discarded the HDR information needed here. Stacking this table on an existing tone map gives incorrect results.

The tests guard the shader version, compare the CPU mirror with shader measurements and verify neutral ramps, channel order and both rendering paths. After changing the shader, remeasure the probes before updating the fixtures. The exporter's `--check` compares all four files with regenerated values.

OpenColorIO 2.6 and an independent trilinear reader agreed within 0.00002 linear RGB. Finite grids still approximate the analytic response. In a stress test of 110,000 synthetic HDR colors per profile, the 65³ table's 95th percentile maximum channel error was 0.30 display levels by day and 0.38 at night. Worst cases reached 4.8 and 7.4. The 33³ table reached 1.01 and 1.30 at the 95th percentile and 8.3 and 17.0 in the worst cases. The analytic game shader avoids these interpolation errors.

For the 9,676,800 pixels in the 42 game frames, the largest metered channel was 34.6. All values were below the upper limit of the shaper. With the 65³ table, p95 maximum channel error was 0.20 levels by day and 0.28 at night. Peaks reached 2.02 and 2.98. Fewer than 0.05% of pixels in each profile exceeded one level of error.

Further reading includes [Three.js color management](https://github.com/mrdoob/three.js/blob/r186/src/math/ColorManagement.js), [Filament's color grading pass](https://github.com/google/filament/blob/main/filament/src/materials/colorGrading/colorGrading.fs), [GPU Gems on LUT sampling](https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-24-using-lookup-tables-accelerate-color) and [OpenColorIO transforms](https://opencolorio.readthedocs.io/en/latest/api/transforms.html).
