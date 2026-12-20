# First-person gloves and sleeves

The glove has two jobs. It needs a tough, supple palm and thumb where it rubs against the grip and a breathable back where the mesh stretches over the knuckles. A fine ripstop sleeve meets the cuff. Use the lower-left wrist during a walk to judge the balance of the three materials. Inspect the thumb on the P226 to judge the thickness of stitching.

## Evidence and checklist

- [x] Inspect both rolls of the AK, M4, MP5 and P226 in daylight, the native AK and P226 close-ups, all 160 frames of the range take at 24 fps and six walking crops from the smoke route. The range player stays in place, which makes it easier to follow the folds through a reload. Frames 70–76, 96–101 and 106–114 expose the back of the left glove. Frames 136–145 show the right thumb.
- [x] Compare real material boundaries, wear and how often the cloth wrinkles. [Mechanix Original Covert](https://www.mechanix.com/us-en/all-work-gloves/MG-55.html) has a 0.8 mm synthetic palm, fitted fingertips and a texture change across the back. The bent hand in the [Specialty Vent gallery](https://www.mechanix.com/us-en/tactical-and-military-gloves/MSV-55.html) has a 0.6 mm palm and few long creases. [Black Diamond Crag](https://www.blackdiamondequipment.com/en_US/product/crag-gloves/) reinforces the web between index and thumb.
- [x] Check near-field photographs. The [GoPro chest harness gallery](https://gopro.com/en/us/shop/mounts-accessories/chesty/AGCHM-001.html) shows a sunlit white knit glove against a handlebar and a tan glove beside a red ski shell. The cable fittings pick up narrow, intense highlights. The stretched fabric stays quiet apart from fine repeating holes. Most large folds occur where the wrist bends and the material bunches. The [70D fabric sheet](https://ripstopbytheroll.com/products/1-9-oz-ripstop-nylon-1) gives a useful scale for fine ripstop, a 3 × 3 mm grid. These are construction references. No photographed pixels or logos are in the shader.
- [x] Measure scale after skinning. Compare roughness, normals, baked shadow and pigment independently under fixed lights. Check daylight from three directions and a soft fill without the key.
- [x] Test material setup on all ten GLBs, their active joints, shader signatures, legacy fallback and texture reuse.

## Why it looked shiny

[GunModels](../src/game/weapons/GunModels.js) used the common gun finish with wear disabled, a 0.5 roughness floor and full-strength normal mapping on the gloves. The authored glove and sleeve share one material. Both carry bright lines in the colour texture where the normal texture already has ridges. The same sharp outlines survived as the fingers moved.

Measure the 1K maps at triangle centroids, weighting by the area of the posed triangles. Use the M4 at rest. Take the square root of texel area divided by area in mm² to estimate the local linear density. The values below omit degenerate faces. Raw colour is luma on 8-bit sRGB codes. The normal angle is the tilt in texture space, before tangent construction or texture filtering.

| Surface | Median texels/mm | 5th / 50th / 95th colour | Source roughness | Normal tilt |
| --- | ---: | ---: | ---: | ---: |
| Glove | 2.71 | 37 / 51 / 70 | .43 / .56 / .71 | 2.6 / 10.8 / 32.6° |
| Sleeve | 1.84 | 45 / 56 / 72 | .51 / .73 / .81 | 1.7 / 8.1 / 24.6° |

[GloveSurface](../src/game/weapons/GloveSurface.js) keeps the source leather grain, lockstitch spacing, handed normal scale, material UVs, moving finger joints and depth. Joint weights blend into the sleeve. The dorsal panel follows the long seams. The short curved seams at the base of the thumb retain stronger local relief. The repeat on the long stitch measures about seven texels, roughly 2.6 mm. One filtered tile spans 34 source texels. That gives a mesh pitch near 1.57 mm and a ripstop pitch near 3.08 mm at the median density. Perspective and joint motion change both.

The old packed blue channel left about 4% metalness on the palm. All three materials are now dielectrics. Nominal roughness is 0.73 on the leather and about 0.82 on the fabric, with local variation from the existing material map. The dark cloth has the broadest, weakest reflection. These are approximate material settings chosen by visual comparison.

### Two dark wedges at the thumb

The skinned vertices at UV splits stayed together through the tested poses. The visible dark triangles had continuous surface normals and colour UVs. In the M4 reload, two adjacent triangles covered 125 pixels of a 720p projection. Their separate UV1 island sampled occlusion bytes 0–6 near (498, 135) while neighbours sampled 228–255 near (527, 665). At the former 0.76 intensity, those few dark texels removed three quarters of the indirect light. A second island had the same symptom on the outer palm. The revised occlusion response keeps the strongest contribution inside the cupped palm. The thumb and moving fingertips receive very little of this static occlusion.

## Check the result

The numerical comparison below uses the shipped posed vertices and standard material fragment shader with a software rasterizer. The opaque equipment supplies depth. A fixed 52° vertical view, warm directional key, cooler rim and hemisphere fill isolate the response. The P226 and walking samples use different light directions from the M4 reload. Within each row the pose, light and lens stay fixed. Sample all visible arm pixels before post-processing and report the 95th percentile of linear specular luminance and of the angle between the perturbed and skinned normals. There is no scene probe or shadow map in this comparison.

| Pose | Specular before → after | Normal tilt before → after |
| --- | ---: | ---: |
| M4 reload, step 16 at 60 Hz, 1080p | .1541 → .0499 | 34.0° → 17.7° |
| AK, 36% inspect, 1080p | .0906 → .0419 | 25.4° → 15.9° |
| P226, 36% inspect, 1080p | .0540 → .0246 | 36.1° → 18.9° |
| P226, 70% inspect, 1080p | .0559 → .0262 | 34.9° → 18.1° |
| M4 walking, 720p | .0730 → .0238 | 31.2° → 19.8° |
| M4 reload, step 16, soft fill only, 720p | .0215 → .0049 | 33.5° → 17.4° |

At 720p an earlier isolated pass changed just the metalness and roughness response on the M4 reload. P95 specular fell from 0.152 to 0.043, which identified this as the dominant source of glare. The final leather retains a little more reflected light at the seams. The soft-fill case above includes the rim.

The mesh still has 14,852 triangles. No additional draws, vertex attributes, render passes or asset requests are required. The one shared 128² RGBA8 tile adds 65,536 bytes on the CPU and 87,380 bytes for a full GPU mip chain before driver overhead. The garment program samples it once in place of three grunge projections and drops the extra metalness lookup. The gun still uses its own grunge texture. There is no hardware timing claim.

Run the focused tests independently. The last three commands require the shared QA runner.

```sh
node --test --test-concurrency=1 tools/qa/glove_finish.test.mjs tools/perf/shared_arm_maps.test.mjs tools/perf/rig_resources.test.mjs
node tools/qa/weapon_finish.mjs ak p226 m4 mp5 --width=1920 --camera=action
node tools/qa/weapon_finish.mjs ak p226 m4 mp5 --width=1280 --fsr=quality --indoor --camera=action
node tools/qa/traverse.mjs range --width=1280 --quality=2 --camera=action
```

Look for a visible seam through the two inspection rolls, folding at the wrist, a quieter thumb and stable knit as the left hand returns. Watch for a line darkening across a single triangle in the palm. The treatment follows the existing UVs. It cannot animate individual creases or repair stretched UVs between fingers. A replacement arm pack would need new panel boundaries and joint checks.
