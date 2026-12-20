# First-person material study

See the [glove and sleeve study](GLOVE_SURFACES.md) for the skinned materials, thumb shadow checks and stitching scale.

The nearest object often fills a quarter of the frame. Its finish should stay attached to it through an inspection, reload, reflection change or doorway. A white scratch that wanders across the stock, a panel-sized patch of grain on one pin, a grey wood grip and a polished rubber surface each give the rendering away.

## What the eye can compare

The [rear sight](https://commons.wikimedia.org/wiki/File:AK47-rear-sight.jpg) and [side view](https://commons.wikimedia.org/wiki/File:03_akm.jpg) show dark protected metal, a much narrower bright line on the high edges, and different returns on apparently similar dark parts. In the [collection photograph](https://commons.wikimedia.org/wiki/File:AKMS_and_AK-47_DD-ST-85-01270.jpg), the tonal separation between warm furniture and the receiver survives an overall exposure change. The [moulded magazines](https://commons.wikimedia.org/wiki/File:Bakelite_AK_magazines.jpg) have their own pigment, streaks and sheen. The [black oxide screw](https://commons.wikimedia.org/wiki/File:Screw_Head_-_Slotted-Phillips_%28pan_head%2C_black_oxide%29.jpg) is useful for the amount of edge reflection on a small coated part. These photographs give relationships within a frame. Their lamps, white balance and post-processing are uncontrolled. No photo is used as a texture or as a calibrated measure of reflectance.

## Where the differences went

Run [weapon_surfaces.mjs](../tools/lighting/weapon_surfaces.mjs) on the installed GLBs. Each rig and material contributes 16,384 samples distributed by transformed triangle area. This skips unused atlas margins. Interpolate UVs inside the selected triangle, decode the sRGB colour, apply the linear material factors and read roughness, metalness, normal amplitude and occlusion from their own channels. Record the proportion for which even the largest channel was below the previous 0.018 linear floor, including the earlier M4 gain in that diagnostic.

| Source | Median sRGB codes before the old floor | Samples below in all channels | Median source roughness |
| --- | --- | ---: | ---: |
| AK laminated wood | 17, 6, 2 | 100% | 0.608 |
| AK moulded magazine | 16, 8, 4 | 100% | 0.647 |
| AK worn bolt | 16, 16, 16 | 100% | 0.416 |
| M4 main atlas | 86, 87, 88 | 24.8% | 0.365 |
| MP5 body | 31, 31, 31 | 60.6% | 0.306 |
| MP5 magazine | 22, 22, 22 | 96.1% | 0.314 |
| P226 atlas | 0, 0, 0 | 99.9% | 0.329 |
| M1911 first set | 83, 82, 79 | 0% | 0.290 |

A linear value of 0.018 corresponds to roughly 36 in an 8-bit sRGB file. Raising each channel to that value removed the ratio between red and blue on a large part of the AK. On the P226 the atlas has very little diffuse signal, while a separate specular colour channel contains much of the visible variation. Lifting the black level across the finished frame could never recover those differences.

## Implementation

[GunSurface.js](../src/game/weapons/GunSurface.js) applies per-source linear gains before luminance compression. It uses a small dark contribution which fades smoothly with luminance. The specular-colour variant can borrow a controlled fraction of that texture. The gains compensate for the particular bundled source data. Reassess them on replacement assets. They are artistic approximations, especially the reconstruction of diffuse shading from specular colour.

The original model coordinates are independently quantised per component. A single texture scale there makes an entire panel and a tiny catch appear to carry marks of the same *relative* size. Multiply the vertex components by the lengths of the three model basis vectors before projection. Translation and orientation of the moving part then leave its grain in place.

A 256² tile spans 128 mm. Separate channels carry handling variation, directional grain, fine tooth and sparse scores. Three filtered samples, one per plane, provide all four. Roughness varies on intact surfaces. A signed normal change per metre concentrates stronger wear at rounded exposed edges. Only a sufficiently metallic source can expose bright metal. The mask cannot infer the full use history of the object or add missing bevels to a flat source mesh.

## Verification

Use the normal QA runner for the last two commands. The first two run independently.

```sh
node tools/lighting/weapon_surfaces.mjs
node tools/qa/finish_gl.mjs
node tools/qa/weapon_finish.mjs --all --width=1920
node tools/qa/weapon_finish.mjs --all --indoor --width=1920 --fsr=quality
```

The [live shader check](../tools/qa/finish_gl.mjs) exercises representative input values and reads the linear material result before lighting, exposure and display conversion. These are controlled patches. A through-the-lens screenshot includes different effects.

| Sample | Linear red, green, blue | Roughness |
| --- | --- | ---: |
| Laminated wood | 0.194, 0.055, 0.017 | 0.569 |
| Moulded magazine | 0.171, 0.041, 0.012 | 0.577 |
| Blued receiver | 0.040, 0.046, 0.047 | 0.466 |
| M4 | 0.038, 0.040, 0.043 | 0.449 |
| MP5 | 0.021, 0.021, 0.022 | 0.419 |
| P226 | 0.018, 0.019, 0.019 | 0.603 |

Two differently scaled representations of one patch gave identical four-channel results. Check the actual moving model separately for edge flicker, missing fasteners, palm clearance, mismatched light and drift between a sight, its mount and the receiver. Native and upscaled game frames also need their own comparison. Keep camera response, weather, pose and output extent fixed within each pair.

## What the source meshes changed

The two rolls in the first daylight pass covered eleven loadout choices.
The P226 picked up an almost white slide and the AK had a diagonal grating.
A sample of diffuse colour and roughness alone missed both faults. A full
mesh exposes three more variables – the imported index of refraction,
the scale of the UVs and the way the finish follows an edge.

The [rig test](../tools/qa/rig_gl.mjs) now imports the actual compressed
GLBs, WebP images and material extensions with the game loader's decoders.
It runs the same gun preparation and shader at the model's physical scale.
A floating-point target records linear pigment, **F₀** (the fraction
reflected at normal incidence) and roughness over the visible side.
The camera position is fixed relative to the part. All other surfaces
are hidden for the measurement. These are visible-pixel statistics.
The earlier surface samples weight by area, including the back.

| Part | Visible samples | Median F₀ before | Median F₀ after | New 5th to 95th percentile | Median roughness |
| --- | ---: | ---: | ---: | ---: | ---: |
| P226 atlas | 74,288 | 0.3991 | 0.0472 | 0.0299–0.0488 | 0.6314 |
| M1911 primary steel | 49,485 | 0.0858 | 0.0599 | 0.0391–0.0881 | 0.4719 |
| AK receiver | 118,403 | 0.0450 | 0.0432 | 0.0426–0.0488 | 0.4873 |
| AWM stock material | 31,438 | 0.0001 | 0.0400 | 0.0400–0.0400 | 0.6463 |

The [glTF specular extension](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_specular)
scales dielectric F₀ by a colour. The importer preserved an index of
1,000, giving a base factor near unity on these two sources. The pistol
multiplied that by five and a texture. The green stock multiplied it by
about 0.00171 and another texture. Either could look plausible in a
diffuse-only check. A 1.5 index now gives the stock a 4% base. The pistol
keeps the grip, serrations and model lettering using 0.024 plus 0.29
times its linear mask, limited to 0.17. No pixels in the repeat crossed
0.95 F₀. The former pistol reached that range on 1.64% of the sample.
These are coating approximations. The shaders do not claim a measured
reflectance for a particular manufacturer's finish.

The three AK steels reused one brushed pattern on both pigment and
roughness. From this angle a line repeats once every 13.08 pixels on the
top cover. A 314 × 20 pixel crop of the diagnostic image at (142, 129)
gives a pigment modulation of 0.00584 at 24 cycles across the crop.
It fell to 0.00035 when the steel began using measured base colours and
the physical finish tile. The separate UV1 occlusion channel still
shades the recesses. The test reads the harmonic directly in linear
light and rejects a return above 0.001.

```sh
node tools/qa/rig_gl.mjs --images=/tmp/ironline-rigs
node tools/qa/weapon_finish.mjs ak p226 m4 mp5 --width=1920
node tools/qa/weapon_finish.mjs ak p226 m4 mp5 --width=1280 --fsr=quality --indoor
```

The four output images per model show the lit result, a false-colour
material diagnostic, occlusion and normals. The second uses six times
the linear pigment and F₀ in red and green. Blue is roughness. Check the
actual moving gun against the sky and inside the operator's office as
well. When a pair stays equipped, the inspection now uses the regular
holster and draw. A model change waits for the requested slot to load.

## Pistol close-ups

- [x] Compare both sides, two inspection angles and four photographs.
- [x] Check the installed texture charts and isolate each lighting contribution.
- [x] Repair the blank panels, preserve the model lettering and test the shipped files in WebGL.
- [x] Verify that the offline step reproduces the same files without changing other model data.
- [x] Repeat the full in-game captures with the final assets.

The [outdoor P226](https://commons.wikimedia.org/wiki/File:SIGSAUER_MK25_AND_SUREFIREX300ULTRA.jpg) has a dark side below a narrow reflection. In [brighter light](https://commons.wikimedia.org/wiki/File:SIG_Sauer_P226_neu.jpg) the whole side can turn light grey. The two side and grip pairs measured 72/34 and 144/55. The [first](https://commons.wikimedia.org/wiki/File:Colt1991A1ORM-01.JPG) and [second](https://commons.wikimedia.org/wiki/File:Smith%26WessonSW1911.JPG) 1911 examples gave 79/37 and 101/37. These are median display values from selected regions, using Rec. 709 luma weights on 8-bit sRGB. The photographs show how much the angle and the finish matter. Their exposures differ.

### Removing the rectangles

The M1911 rectangles were already present in the 1024² `set1` colour and roughness images. The earlier removal of the manufacturer's marks had left rows of repeated pixels and abrupt changes of gloss. The largest texture footprint on each sampled fragment of the visible side had a median of about 2.4 texels per pixel at the second inspection pose. Trilinear filtering and 4× anisotropy left the broad discontinuities visible.

[The repair](../tools/lighting/refinish_fp.py) continues the undamaged ends of each chart with a feathered transition and seeded, neutral grain. It retains the existing side normals and also cleans the small emblem. The primary panel's 95th percentile roughness in the source G channel dropped from 136 to 52 out of 255. Its median moved from 51 to 50. The reverse panel's 95th percentile dropped from 77 to 53. The second material is unchanged.

The P226 maker marks, address and a mismatched donor airgun stamp survived in the 2048² tangent normal alone. Those four regions now carry the surrounding surface direction. The model, serial, other relief and separate occlusion map remain. The [credits](../README.md#credits--licences) identify Alexcanot and egorbelous and link the licensed originals.

### Checking reflections in the range

The initial control was `1797760689483_graphics_weaponFinish`. The instrumented repeat `1797770160409_graphics_gunEnergy` used the same Depot range at 1920 × 1080, High, Action, clear daylight, native resolution and a 52° vertical viewmodel field of view. Range mode keeps the original sky orientation. Applying the regular match's day rotation to a test scene missed the reflection. At 70% of the inspection, the sky reflection supplied 69% of outgoing side luminance on the P226 and 85% on the M1911. Direct specular added another 16% and 4% respectively.

A controlled WebGL replay used the recorded object, camera and light transforms, the same cirrus environment, the game shader and the Action response. The side samples exclude the silhouette and stay on the same UV chart across variants. The replay omits the live local exposure field, shadow pass and final screen effects. Agreement here applies to these exposed regions. The table compares median display luma on the broad side, with each pair ordered by 36% then 70% inspection time.

| Surface | Game before | Replay before | Replay with repaired textures and roughness alone | Replay with balanced finish | Game after |
| --- | ---: | ---: | ---: | ---: | ---: |
| P226 | 49.0 / 143.1 | 48.7 / 142.7 | 46.8 / 130.8 | 41.3 / 120.2 | 41.2 / 120.3 |
| M1911 | 69.1 / 172.1 | 69.2 / 171.9 | 75.6 / 157.4 | 55.0 / 135.2 | 54.9 / 135.1 |

The rougher finish alone spread the highlight into the dark M1911 side. The chosen finish also reduces the steel's linear colour and preserves a slight cool tint. On P226 the earlier atlas correction measured 0.0575 median F₀ in the studio. Reducing that to 0.0472 keeps a 0.0189 spread between the 5th and 95th percentiles. In the game at 36% inspection, the share of the sampled primary material brighter than 185 fell from 11.2% to 5.4% on P226 and from 17.3% to 12.6% on M1911.

The final in-game check used `1797771503000_graphics_gunEnergy`, build `1797772267438`. All four views kept the same action timing, sky and exposure. At 70% the M1911 rectangles disappeared, with a broad highlight and fine streaks still visible. The P226 retained its model lettering beside the blank panel. The replay predicted all four final medians within 0.1 display levels.

To measure the remaining marks at 70%, I subtracted luma blurred with a 1.5 px Gaussian from each native frame. I selected pixels by the replay UV coordinates, trimming three pixels inside each region. In the M1911 panel (502–541, 304–698 on the 1024² texture) the standard deviation of that residual fell from 11.75 to 2.84 over 4,616 pixels. In the P226 panel (1332–1439, 15–43 on 2048²) it fell from 14.33 to 1.20 over 633 pixels. These figures describe the two blank regions only.

### Reproducing the four image edits

The offline repair expects the shipped atlases at the revision below. It checks each input WebP digest and writes to a separate directory. The untouched YUV samples are carried into the final encode. Lossy WebP at quality 88 still changed some pixels outside the masks. The 99th percentile maximum-channel difference there was 4–6 code levels. The two GLBs together shrank by 20,988 bytes. The comparison preserved all 92 compressed geometry spans, all unrelated image payloads, nodes, animations and material records.

The verified toolchain used Python 3.12.14, NumPy 2.3.5, Pillow 13.0.0, SciPy 1.17.0 and FFmpeg 7.1.5 with libwebp. Other encoder versions may produce different bytes. The chart tests check local roughness, grain and normal relief directly.

```sh
study=$(mktemp -d)
mkdir "$study/input"
for id in m1911 p226; do
  git show "ecf8dd06293aad8814c8e69fdd206d331da45cb3:public/assets/models/fp/$id.glb" > "$study/input/$id.glb"
done
python3 tools/lighting/refinish_fp.py "$study/input" "$study/output"
for id in m1911 p226; do
  cmp "$study/output/$id.glb" "public/assets/models/fp/$id.glb"
done
node --test tools/qa/pistol_finish.test.mjs
node tools/qa/rig_gl.mjs
node tools/qa/finish_gl.mjs
node tools/qa/weapon_finish.mjs p226 m1911 --width=1920 --camera=action
```
