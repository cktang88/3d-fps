# Camera study

[Camera color](CAMERA_COLOR.md) describes the final S4 response, chart, game results and LUT export. This page separates three questions.

1. **How do cameras develop a given scene?** Compare a RAW file with its processed JPEG from the same exposure. Remove differences in overall exposure at middle gray.
2. **How does color behave as light changes?** Follow fixed colors through an exposure sweep. Inspect the difference between lighting a surface and making a single channel clip.
3. **What happens during play?** Hold the renderer input, exposure and pose fixed. Check whole frames, local texture and individual materials. [The wider review](PHOTOGRAPHIC_REALISM.md) also considers lighting, motion and scene scale.

[Camera files](#camera-files) · [Hue and saturation](#hue-and-saturation) · [Phone processing](#what-varies-across-a-phone-picture) · [Exposure sweeps](#following-one-color-through-exposure) · [Game brightness](#color-by-display-brightness) · [Export checks](#shader-and-table-verification)

## Camera files

Each number is a sample in a Photography Blog review. We selected subjects from previews before scoring the response. Streets, doors, barriers, glass, foliage, portraits, night lights and some close details give a mix of materials and illumination. The 12 additional pairs stayed outside the curve fit. We scored them after fixing the provisional `095b2c5` response. Following that review, a further change restored some shadow color. We chose its strength on game frames and development inputs, then checked these same 12 photographs again. The final S4 results below are a follow-up on the same sample. Both groups include related locations and cameras. They cannot establish a universal camera response.

| Source | Development | Additional checks |
| --- | --- | --- |
| [iPhone 12 Pro and Pro Max](https://www.photographyblog.com/reviews/apple_iphone_12_pro_max_review/sample_images) | 02, 05, 11, 14, 15 | 08, 13, 16 |
| [iPhone 13 Pro](https://www.photographyblog.com/reviews/apple_iphone_13_pro_review) | 01, 11, 15 | 03 |
| [Nikon D850](https://www.photographyblog.com/reviews/nikon_d850_review/sample_images) | 01, 30, 39, 57 | 36, 68 |
| [Nikon D780](https://www.photographyblog.com/reviews/nikon_d780_review) | 02, 08, 19, 20 | 04, 21 |
| [Sony α7C](https://www.photographyblog.com/reviews/sony_a7c_review) | 04, 19, 37, 70 | 07, 67 |
| [Sony α7 III](https://www.photographyblog.com/reviews/sony_a7_iii_review) | 05, 13, 37, 45 | 09, 41 |

The first phone gallery contains two models according to EXIF. The α7C files report `MODEL-NAME`, so identification relies on the review. The published D780 JPEGs had different capture times from the correspondingly numbered RAW files. We used embedded JPEGs for all six D780 files and all twelve iPhone files. For the other cameras we required a match on original capture time, model, shutter time and focal length. The source photos remain outside the repository.

### Getting corresponding pixels

1. Develop NEF and ARW files through [LibRaw](https://www.libraw.org/docs/API-datastruct.html) with camera white balance, half-size demosaicing, no auto brightening and linear 16-bit sRGB output. Matrix choice, channel clipping and demosaicing can all affect color.
2. Apple [ProRAW](https://developer.apple.com/videos/play/wwdc2021/10160/) contains already processed and demosaiced data. Apply its 4,096-entry linearization table, black and white levels and analog balance. Exclude overrange pixels and their immediate neighbors. At most 0.0171% of pixels were overrange. Interpolate the two color matrices in reciprocal temperature, solving for the as-shot neutral with the Robertson method. Apply Bradford adaptation to D65 and convert to linear sRGB. See [Adobe DNG 1.7.1, chapter 6](https://helpx.adobe.com/content/dam/help/en/photoshop/pdf/DNG_Spec_1_7_1_0.pdf).
3. Orient both images and reduce to a 1,088-pixel long edge. Read JPEG color profiles. Convert the phones’ [Display P3](https://registry.color.org/rgb-registry/displayp3) previews to sRGB in linear light, clipping outside the display gamut. This affected a median 2.37% of pixels per phone preview, ranging from 0.25% to 16.18%. Bright color estimates are sensitive to this step.
4. Match SIFT features after adaptive histogram equalization. Require a nearest-to-second-nearest distance ratio below 0.72 and remove homography outliers by RANSAC at 5 pixels. Fit displacement with a centered quadratic plus third- and fifth-order radial terms. Withhold every fifth match from this final fit. Those points participated in outlier detection. The 90th percentile error on withheld inliers ranged from 0.36 to 0.71 px per photo.
5. Exclude invalid borders, saturated regions, linear RAW channels outside (0.00035, 0.965) and sharp edges. For the latter compare encoded luminance to its Gaussian blur at σ 1.35 px and require an absolute difference below 0.038 on both images. Smooth linear RGB with a 3 × 3 Gaussian at σ 0.6 px. Across 36 pairs, 22,536,537 pixels passed, a median 80.3% per image. Sample every third pixel in each axis for the following global tests.

### Measuring the curve

For the registered pairs use `255 × sRGB(Y)` display levels, where `Y = 0.2126 R + 0.7152 G + 0.0722 B` uses **linear** input. For each photo find the median RAW luminance where the JPEG lies within 0.018 of sRGB(0.18) on the 0–1 scale. Adjust exposure independently for each operator so a neutral input at that anchor gives 18% display-linear gray. The test deliberately removes overall metering differences. The inputs around the anchor include colored surfaces.

For the [chart](CAMERA_COLOR.md#reading-the-comparison), use stops relative to the anchor, bins of ±0.15 stops and at least 80 samples per image and bin. All eight development files per family contributed between −2 and +1 stops. At +2 the counts fell to eight phones, seven Nikon and six Sony files. At +3 they fell to five, three and three. For night scenes use the night profile on iPhone 12 samples 13–16 and D780 samples 20–21.

For each file take the median absolute difference from the JPEG in display levels. The color columns instead use median Euclidean distance in [Oklab](https://bottosson.github.io/posts/oklab/) ×100, with the final column restricted to its two color axes. Each table entry is a median across files. Lower values mean a closer match to these JPEGs.

| Response | 24 images, levels | Oklab | 12 additional, levels | Oklab | Color axes, additional |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 4.44 | 2.45 | 4.95 | 2.20 | 0.94 |
| First pass | 6.53 | 2.85 | 5.91 | 2.57 | 0.89 |
| Fit to Nikon and Sony | 3.92 | 2.13 | 4.40 | 2.02 | 0.98 |
| Stronger black and muted color | 6.87 | 3.86 | 7.41 | 3.70 | 1.55 |
| Final | 4.14 | 2.78 | 4.31 | 2.49 | 1.33 |

Comparing the final response to the first pass, luminance errors fell in nine of the twelve additional scenes. Family medians changed from 9.54 to 6.89 for phones, 7.92 to 4.19 for Nikon and 4.26 to 3.44 for Sony. Full Oklab errors fell in six scenes. Color-axis errors rose in all twelve. If the priority is matching these JPEGs in color as well as brightness, the direct Nikon and Sony fit was closer.

### Hue and saturation

Define relative chroma `S = 100 × C / max(L, 0.02)` from Oklab chroma C and lightness L. Above the floor, uniform exposure changes in unclipped linear RGB leave this ratio unchanged. A display curve and gamut compression change it. Use input levels within 2.5 stops of the anchor and JPEG lightness from 0.17 to 0.95. Require 90 samples per image and band.

For input S below 3.5, median S was 2.42 in the JPEGs, 1.84 with the first pass and 1.45 with the final response. For input S from 9.5 to 24 the medians were 17.30, 12.35 and 11.35 respectively. This is one reason to avoid treating the impression of excessive color as evidence that real cameras uniformly mute a scene.

| Input hue in degrees, S above 5.5 | JPEG S | First pass S | Final S | Final absolute hue error | Files for hue |
| --- | ---: | ---: | ---: | ---: | ---: |
| Red 13–38 | 12.22 | 9.30 | 7.62 | 4.49° | 15 |
| Orange 38–74 | 12.03 | 8.37 | 7.08 | 3.73° | 21 |
| Yellow 74–110 | 10.77 | 7.60 | 6.45 | 3.39° | 24 |
| Yellow-green 110–134 | 16.13 | 11.10 | 10.11 | 2.35° | 18 |
| Green 134–175 | 13.84 | 8.71 | 7.23 | 2.70° | 11 |
| Cyan 175–225 | 10.50 | 7.01 | 5.43 | 5.13° | 5 |
| Blue 225–270 | 10.02 | 6.45 | 5.31 | 4.75° | 15 |
| Violet 270–310 | 9.29 | 6.88 | 5.95 | 5.16° | 8 |
| Magenta 310–13 | 9.10 | 7.57 | 6.54 | 3.91° | 8 |

For hue error, additionally require S above 5.5 in the JPEG and 2.5 in the prediction and C above 0.011 in both. Measure the shorter angle to the JPEG. This removes one file each for blue and violet compared with the S columns. The sector names are approximate. Differences include conversion, white balance and the camera’s own processing.

### How much of the error is hue?

Measure first pass and final on the same pixels from the twelve additional camera pairs. Use the ±2.5-stop range, JPEG S above 5.5, both predictions above 2.5 and C above 0.011 in all three outputs. For this test impose no further JPEG lightness limits. This retains a median of 32,620 sampled pixels per photo. Each row gives medians across the twelve per-file statistics.

| Response | Median absolute hue error | Hue p90 | Median absolute chroma error | Median hue component | Chroma share of squared color error |
| --- | ---: | ---: | ---: | ---: | ---: |
| First pass | 3.07° | 7.48° | 1.33 | 0.20 | 94.40% |
| Final | 3.08° | 7.34° | 2.09 | 0.21 | 97.37% |

The Oklab a,b difference has two components. In units of chroma ×100, the radial part is the absolute difference in chroma. The angular part is twice the geometric mean of the two chromas times the absolute sine of half the hue angle difference. Their squares add to the squared a,b distance for each pixel. Sum squares within each file before taking the proportion. The hue component stays small even where the measured color difference increases. The game applies less color than the JPEG to most of these pixels.

### Looking at materials

Hand-marked areas check whether a global statistic holds on a particular subject. The 61 retained areas from 23 development photos use the same exposure and lightness limits as the hue test, with every eligible pixel in each rectangle. For each material, take the median within an area, then per image, then across images. These are small samples, particularly skin.

| Subject | Areas / files | RAW S | JPEG S | First pass S | Final S |
| --- | ---: | ---: | ---: | ---: | ---: |
| Foliage | 11 / 9 | 11.14 | 16.90 | 11.23 | 10.22 |
| Paint | 8 / 7 | 16.20 | 19.52 | 15.79 | 13.09 |
| Masonry and paving | 17 / 13 | 2.08 | 2.91 | 2.11 | 1.75 |
| Skin | 8 / 3 | 8.67 | 14.07 | 8.96 | 7.53 |

Separately, 110 game rectangles use the actual metered light, before vignette, antialiasing and sharpening. Relative to the first pass, foliage S rose from 14.11 to 14.95 in three areas. The stronger muted trial had reduced it to 10.36. Paint changed from 9.49 to 7.72 in 27 areas, masonry from 2.86 to 2.23 in 43 and sky from 11.10 to 8.84 in eight. The photographed objects differ in material and lighting. These values describe sensitivity to the curve. They are unsuitable as targets for individual textures.

## What varies across a phone picture

The twelve selected ProRAWs contain a `ProfileGainTableMap`. Depending on the file, the grid has 6 × 8, 25 × 32 or 48 × 62 positions, each with 257 values. Feed the same neutral 0.18 value into each position. The difference between the 95th and 5th percentile log gains ranges from 0.45 to 1.00 stops, with a median of 0.72. Identical input can reasonably have different outputs on opposite sides of the frame.

To test how much this matters, fit **one flexible luminance response per image**. Divide it into 64 × 64 checkerboard tiles. Use alternating tiles to train, predict the others and then swap sides. Fit a monotone curve by weighted isotonic regression of the median display value in 1/12-stop bins with at least 15 training samples. Weight by sample count. Evaluate only within training support shared by all methods, a median of 99.5% of the valid phone samples.

For the map variants, convert to [linear RIMM RGB](https://github.com/colour-science/colour/blob/v0.4.7/colour/models/rgb/datasets/rimm_romm_rgb.py) with Bradford adaptation to D50. Apply `BaselineExposure`, form the DNG’s weighted combination of RGB, minimum and maximum and interpolate the table in two spatial dimensions and intensity at pixel centers. All images here have unrotated full active areas without a warp opcode. The local gain modifies luminance before the fit.

| Input to the fit | Median absolute error | 90th percentile |
| --- | ---: | ---: |
| Global response alone | 3.70 | 13.35 |
| Spatially averaged gain | 3.68 | 13.27 |
| Gain map rotated 180° | 5.99 | 21.56 |
| Gain at the corresponding position | 1.23 | 4.55 |

The spatial map improved the median in every phone file. The analogous global fit alone had a median error of 2.15 for Nikon and 1.38 for Sony. This tests an explanation for one source of variation. A game would have to estimate any spatial adjustments from its own scene, maintain temporal stability and avoid halos. The map supplied by a phone already contains information about its photograph.

For a separate detail test reduce encoded luminance to a 640-pixel long edge. Compare the 75th percentile absolute difference of two Gaussian blurs on corresponding regions with over 99.5% valid blur support. A ratio of 1 means the game response applied to the RAW image gives the same measured contrast as its JPEG. All twelve files per family contributed.

| Family | First pass, σ 0.85–4.5 | Final | First pass, σ 4.5–11.5 | Final |
| --- | ---: | ---: | ---: | ---: |
| iPhone | 0.81 | 0.86 | 0.90 | 0.94 |
| Nikon | 0.87 | 0.98 | 0.86 | 0.99 |
| Sony | 0.92 | 1.05 | 0.93 | 1.07 |

The remaining differences can include JPEG sharpening, noise reduction, lens correction, alignment and local tone changes. The two bands give different answers on the same image. A single contrast slider cannot control them independently.

## Other photographic evidence

The first pass used ten [Poly Haven backplate pairs](https://api.polyhaven.com/files/comfy_cafe). The [API](https://polyhaven.com/our-api) lists `raw` and `jpg_plain` files and checksums by asset.

| Group | Assets and frame numbers |
| --- | --- |
| First development set | [Café DSC_6840](https://polyhaven.com/a/comfy_cafe), [warehouse DSC_0020](https://polyhaven.com/a/empty_warehouse_01), [yard DSC_0378](https://polyhaven.com/a/factory_yard), [pump station DSC_0108](https://polyhaven.com/a/pump_station), [courtyard IMG_0896](https://polyhaven.com/a/urban_courtyard), [night street DSC07540](https://polyhaven.com/a/vignaioli_night) |
| Four further scenes | [Terminal DSC_0812](https://polyhaven.com/a/abandoned_hopper_terminal_01), [wet street DSC02654](https://polyhaven.com/a/cobblestone_street_night), [bus depot DSC_0727](https://polyhaven.com/a/old_bus_depot), [harbour IMG_0151](https://polyhaven.com/a/simons_town_harbour) |

Use the same LibRaw settings and registration approach at 640 px wide. The 90th percentile withheld inlier error stayed below 0.67 px. Fit a monotone curve to the first six scenes in eighth-stop bins. These images gave display levels 43, 76, 118, 163 and 212 from −2 to +2 stops. On the same six inputs the median luminance and Oklab errors were 3.57 and 1.86 with the first pass, rising to 5.03 and 3.10 with the final curve. On the next four, the corresponding pairs were 3.06 and 1.45, rising to 6.56 and 2.75. This flatter set favored the first pass.

The [Columbia response archive](https://www.cs.columbia.edu/CAVE/software/dorf/response/) and [Grossberg and Nayar](https://www.cs.columbia.edu/CAVE/publications/pdfs/Grossberg_CVPR03.pdf) give broader context on variation across cameras. A separate visual check used 36 rectilinear views of Poly Haven panoramas and 45 Wikimedia Commons photos including [loading docks](https://commons.wikimedia.org/wiki/File:Helsinki_Malmi_Koivunen_Oy_1.jpg), [cellars](https://commons.wikimedia.org/wiki/File:Muga_Wine_cellar.jpg), [snow](https://polyhaven.com/a/pylons), [equipment](https://commons.wikimedia.org/wiki/File:Air_handling_unit.JPG) and [tram stops](https://commons.wikimedia.org/wiki/File:Metro_Brussel_Boileau.jpg). Some locations recur. These images and the wider scene survey have different framing and lighting from the game.

## Following one color through exposure

The [chart](CAMERA_COLOR.md#reading-the-comparison) includes 20 synthetic colors, from stone and wood to paint and lamps. Normalize each to the operator’s gray exposure and step from −4 to +4 in tenths of a stop. Measure the absolute Oklab hue angle from the input. Require input C/L above 0.055 and output C above 0.031 for **all seven operators**. Of 1,620 samples, 886 qualify by day and 904 at night. Changing the set of operators changes which samples count.

| Operator | Day hue p95 | Night hue p95 |
| --- | ---: | ---: |
| Original | 21.45° | 23.80° |
| Three.js ACES fit | 17.99° | 17.35° |
| Three.js AgX | 8.00° | 8.10° |
| Khronos PBR Neutral | 8.08° | 8.01° |
| Adjusted ACES | 15.28° | 12.45° |
| First pass | 7.97° | 7.91° |
| Final | 7.63° | 7.61° |

Adjusted ACES kept the ACES fit and changed the subsequent grade. Some compressed channels were already very close to white before that correction. On a second sweep of 3,169 RGB directions on the outer faces of a 33³ grid, day p95 was 3.92° for PBR Neutral, 5.04° for the first pass and 4.96° for the final curve. The hue results depend on which colors are lit.

The references use [Three.js r186](https://github.com/mrdoob/three.js/blob/r186/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js), including its [Khronos PBR Neutral](https://www.khronos.org/news/press/khronos-pbr-neutral-tone-mapper-released-for-true-to-life-color-rendering-of-3d-products) implementation. The CPU versions differed from those three shaders by less than 0.005 display levels over 32,768 HDR inputs at each of three exposures. Three.js fitted ACES differs from the [Academy output transform](https://docs.acescentral.com/system-components/output-transforms/).

## Replaying the game

The 42 fixed frames show earlier layouts and signage. They use seven positions per map from [MapViews.js](../src/world/MapViews.js) and the [map inspection tool](../tools/qa/map_inspection.mjs). Twelve were used to develop the first pass, followed by thirty additional checks. We reused all 42 when choosing the final response. Treat those 42 comparisons as development results.

Read back the half-float HDR buffer before the camera, the meter, vignette and every eighth pixel along each axis after the grade. In a separate EGL context on Mesa llvmpipe, replay each input through the actual camera GLSL, Medium SMAA and sharpening. Grain, weapon and HUD are off. This isolates the response even as maps change. The original camera replay agreed with its captured grade within 0.17 display levels over 453,600 sampled channels. After spatial passes, 99% of pixels agreed within one level in all three channels. Isolated edges can differ much more.

### Checking the fruit stand and tram

We took 16 further captures from standing positions on Saffron and Tideway. Four views show the fruit stand, lemon peel, Tarocco oranges and fruit in direct sun. The other four show the red tram body, shopfronts, the saloon and the tail lamps. These captures came from later builds while object and sign revisions were underway. They isolate the camera at a particular time. They cannot document the finished geometry.

Each view has two separate runs, native 1088 × 612 with CAS and FSR Balanced from 729 × 410 to 1088 × 612. Both use Medium SMAA. The Saffron snapshot ran with the provisional camera in `095b2c5`. Tideway used final S4. Compare each screen capture to a replay of the camera that was actually active. Over 366,144 sampled channels the largest difference after grading was under 0.182 display levels. Across the 5,326,848 output pixels per mode, 99% agreed within one level at native size and three under FSR. Large errors over 12 levels occurred in 0.12% and 0.14% of pixels respectively. More than 99% of these outliers were near an edge with a Y′ range of at least 24 over a 3 × 3 area.

For the camera comparison we replayed both Original and Final on **each** HDR input. The following entries are medians of each display channel, red / green / blue. Weather, reflections, animation and meter can change across runs. Only the first three columns of values in each row use the very same input.

| Area | Original, native | First pass, native | Final, native | Final, FSR Balanced |
| --- | --- | --- | --- | --- |
| Lemon | 125 / 111 / 40 | 137 / 124 / 52 | 142 / 128 / 54 | 141 / 127 / 53 |
| Blond orange | 119 / 65 / 29 | 135 / 81 / 38 | 133 / 76 / 33 | 131 / 74 / 32 |
| Tarocco | 118 / 59 / 28 | 134 / 75 / 37 | 132 / 69 / 31 | 129 / 68 / 29 |
| Red tram paint | 129 / 11 / 22 | 133 / 29 / 32 | 137 / 24 / 28 | 136 / 24 / 28 |
| Light tram body | 216 / 196 / 167 | 209 / 191 / 170 | 222 / 211 / 199 | 221 / 209 / 197 |
| Wet track | 42 / 32 / 26 | 55 / 43 / 36 | 49 / 39 / 33 | 50 / 40 / 34 |
| Dark aisle | 57 / 54 / 48 | 71 / 69 / 64 | 69 / 67 / 62 | 68 / 66 / 61 |
| Red lantern | 255 / 103 / 62 | 252 / 145 / 141 | 253 / 174 / 171 | 253 / 172 / 169 |

Use the same depth-tested fruit material masks on the crate views. Require all 7 × 7 pixels around each sample to belong to that fruit. This retains 14,060 lemon pixels, 9,634 blond orange and 8,741 Tarocco. Three reference areas had no measurable integer translation in either run. The tram checks use fixed image rectangles. For red paint, use x 466–575 and y 384–398 from the upper left. For light paint use x 413–471 and y 417–433. The lantern sample at x 592–645, y 179–226 is a failure case for preserving saturated color near white. An overbright material may need its own emission corrected.

### Color by display brightness

A low whole-frame chroma can coexist with bright objects that look too colorful. We used the [wider review’s source sets](PHOTOGRAPHIC_REALISM.md#comparing-the-light-in-the-image) and [sRGB conversion and 600 × 338 center crop](../tools/lighting/photo_stats.py). Compute Y′ on display codes with the usual 0.2126, 0.7152 and 0.0722 weights. Inside each open interval take the 90th percentile of Oklab chroma ×100. Require more than 150 pixels per frame. The cells give the median and number of qualifying frames.

| Set | Dark, 16–64 | Middle, 64–176 | Bright, 176–242 |
| --- | ---: | ---: | ---: |
| Location photographs | 5.47 (75) | 7.32 (77) | 5.53 (77) |
| Bodycam store stills | 2.56 (14) | 5.35 (14) | 5.13 (12) |
| Original | 3.46 (42) | 7.10 (42) | 4.67 (41) |
| First pass | 3.34 (41) | 6.62 (42) | 6.43 (41) |
| Final | 3.13 (42) | 5.81 (42) | 5.58 (41) |

The bright band had higher median chroma in the first pass than in the photographs. This also held in the 160–240, 184–230, 192–248 and 200–245 bands. Requiring at least 2% of the frame in the 176–242 band gave 5.61 for the photos, 6.44 for the first pass and 5.62 for the final camera. Recompressing every 600 × 338 crop with JPEG quality 88 and chroma subsampling gave 5.49, 6.03 and 5.17 under the original area threshold.

Changing the curve changes which pixels enter the band. Use the first-pass bright mask on both game versions to keep those pixels fixed. All 41 qualifying views lost chroma in that region, by a median of 1.47 points at C90. On a fixed dark mask 39 of 41 lost chroma. The median change was −0.57 points. Selecting dark pixels separately in each version, shadow recovery brought the median back up from 2.60 in `095b2c5` to 3.13. Dark areas are still less colorful than the location-photo median.

This is an exploratory comparison. Half of the location photos had a bright-band C90 between 3.19 and 7.89. A frame’s bright area can be a sky, snow, signs, lamps or a painted surface. The samples differ in content, white balance, framing and JPEG compression. Their medians cannot identify a target shade for one surface.

### Alternative looks

Fit a monotone rational curve in log-parameter space with a neutral gray constraint. First use the mean of Nikon and Sony development medians near the middle and taper to black and white. Vary the target ramp, color weights and night exposure. The five trials below use the actual game meter. Span is the difference between the 95th and 5th percentiles of Y′ and C90 is the 90th percentile of Oklab chroma ×100. Take the median across frames for each statistic.

| Trial | Span | Y′ below 16 | All channels ≥245 | C90 |
| --- | ---: | ---: | ---: | ---: |
| First pass | 165.2 | 1.10% | 0.05% | 5.93 |
| Fit to Nikon and Sony | 179.8 | 1.67% | 0.32% | 5.76 |
| Stronger black and muted color | 193.3 | 5.38% | 0.44% | 4.39 |
| Most aggressive contrast | 211.4 | 10.68% | 1.30% | 3.21 |
| Softer highlights | 167.1 | 2.57% | 0.02% | 5.64 |
| Warmer paint | 189.9 | 4.21% | 0.26% | 5.30 |
| Final | 186.0 | 1.97% | 0.26% | 5.12 |

The stronger black trial made good use of the display in bright yards. It pushed a median 22.46% of the night map below Y′ 16. Adjusting the near-black slope and night scale in the final response reduced that area to 11.36%. The first pass had 10.02%. On the 35 daylight-map frames the final response had 1.76%, compared with 0.57% in the first pass.

For the [exposure comparison](CAMERA_COLOR.md#what-changed-in-the-game), multiply the first pass input by 0.136666 / 0.133376 by day or 0.106610 / 0.093088 at night. This matches the input that yields 18% linear gray under the final curve. For the tone comparison, change the curve, exposure and white point while keeping the first pass color coefficients. For the two color checks start at Final and disable either yellow recovery or shadow recovery. Disabling yellow recovery lowers C99 more than C90 because the weight applies mainly where blue is already weak. Disabling shadow recovery has a larger effect on C90.

At the game meter a neutral daylight input of 0.020 moves from 28.3 to 21.8 display levels. At 0.180 it moves from 136.2 to 143.5 and the slope rises from 47.8 to 60.4 levels per stop. At 1.000 it moves from 233.3 to 241.1 and the slope falls from 20.8 to 15.3. The brighter image can lose texture contrast in a pale snowfield even as it gains in a workshop.

To measure detail, use the absolute difference between Y′ blurred at σ 0.85 and 4.5 px. Take its 75th percentile on the same pixels and compare the ratio per frame. On the first pass exclude differences ≥28 to reduce strong edge effects. Require at least 220 pixels per frame. Bright and very bright masks overlap.

| Region | Wider blur | Narrower blur | Frames | Median change |
| --- | --- | --- | ---: | ---: |
| Shadow | (8, 60) | (2, 95) | 41 | −0.55% |
| Middle | (78, 155) | (62, 170) | 42 | +21.36% |
| Bright | [190, 237) | [173, 242) | 38 | −5.97% |
| Very bright | [222, 242) | [212, 245) | 29 | −19.65% |

For a separate hue check use every other pixel in both axes before vignette and AA. Require input L above 0.08 and C/L above 0.055. Require C above 0.031 after each of the original, first pass, Nikon and Sony fit, stronger black and final responses. That leaves a median 18.61% of the frame. The median per-frame 95th percentile hue drift from the HDR input was 10.76° originally, 2.82° in the first pass and 2.95° with S4.

## Shader and table verification

- Compile the composed world shader, a variant with the grain stage present at zero strength and the FSR output-resolution model path. Use 32,768 half-float RGB samples per pass, both profiles and four meter/damage pairs, (0.4, 0), (1, 0), (2.6, 0.6) and (1.4, 1). The maximum difference against the numerical response was 0.000152 display levels in 2,359,296 channel comparisons.
- [Camera tests](../tools/qa/camera_lut.test.mjs) guard the shader version and compare the [exporter](../tools/lighting/export_camera.mjs) with shader measurements. After a shader change, remeasure the probes before updating the fixtures. The exporter’s `--check` regenerates and compares all four files. [FSR tests](../tools/qa/fsr_toe.test.mjs) check path integration.
- Read exported cubes with [OpenColorIO](https://opencolorio.readthedocs.io/en/latest/api/transforms.html) 2.6 and an independent trilinear reader. Their largest discrepancy was 0.000013 in linear RGB. The table below instead measures error against the analytic function, taking each pixel’s largest channel difference after sRGB encoding, in levels out of 255. The stress set includes 110,000 synthetic HDR values per profile. The game set includes 8,064,000 day and 1,612,800 night pixels. The largest metered channel was 34.59, below the input shaper limit of 127.984375.

| Grid and profile | Stress p95 | Stress peak | Game p95 | Game peak | Game over 1 level |
| --- | ---: | ---: | ---: | ---: | ---: |
| 33³ day | 1.181 | 10.483 | 1.218 | 7.273 | 19.1% |
| 33³ night | 1.338 | 11.173 | 1.522 | 5.383 | 28.5% |
| 65³ day | 0.330 | 5.556 | 0.318 | 3.213 | 0.110% |
| 65³ night | 0.391 | 5.069 | 0.415 | 2.672 | 0.726% |

Read more about [Three.js color management](https://github.com/mrdoob/three.js/blob/r186/src/math/ColorManagement.js), [Filament’s grading pass](https://github.com/google/filament/blob/main/filament/src/materials/colorGrading/colorGrading.fs) and [GPU Gems on 3D texture sampling](https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-24-using-lookup-tables-accelerate-color).

## Review checklist

- [x] Trace linear light through both camera paths and the final sRGB conversion.
- [x] Register 36 device pairs and 10 Poly Haven pairs. Record exposure anchors, alignment quality, limited gamut and source selection.
- [x] Compare hue, chroma and local detail, including a separate phone gain-map test.
- [x] Review synthetic lamps, paint, foliage and neutral ramps over exposure.
- [x] Compare game cameras on identical HDR frames across six maps.
- [x] Check compiled shader samples, CPU export and both cube sizes with an independent reader.
- [x] Capture the fruit stand, tram exterior and interior at native output and FSR Balanced.
