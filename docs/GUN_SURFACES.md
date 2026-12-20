# First-person material study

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
| M1911 first set | 83, 82, 79 | 0% | 0.294 |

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
| Blued receiver | 0.039, 0.046, 0.046 | 0.466 |
| M4 | 0.038, 0.040, 0.043 | 0.449 |
| MP5 | 0.021, 0.021, 0.022 | 0.419 |
| P226 | 0.019, 0.020, 0.020 | 0.468 |

Two differently scaled representations of one patch gave identical four-channel results. Check the actual moving model separately for edge flicker, missing fasteners, palm clearance, mismatched light and drift between a sight, its mount and the receiver. Native and upscaled game frames also need their own comparison. Keep camera response, weather, pose and output extent fixed within each pair.
