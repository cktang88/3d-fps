# Camera color

At Saffron’s clock tower, hold the camera still and compare the blue sky with the shaded shopfront. The first camera revision brightened the scene. Across 42 views the distance between dark and bright surfaces narrowed slightly. Changing exposure alone barely affected that distance.

[CameraGrade.js](../src/render/CameraGrade.js) now gives midtones more contrast. On those same inputs, the median span between the 5th and 95th percentiles of display brightness rose from 168 levels in the original game to 186 in the final version. Strong colors became less intense in most views. Separate adjustments recover color in shadows and yellow paint. Gray input stays neutral, so light from the sky, walls and fixtures supplies the color casts.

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
