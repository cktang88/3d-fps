# Surface and lighting checks

## Repeated wall stains

On a large blank surface the old mineral mask repeated every 1.961 m across or 1.471 m up. A low frequency warp changed the perimeter of each stain a little, leaving the same distinctive islands visible side by side. A tiling solution must keep water running down, curb wear against the ground, and the rust and its gloss at the same world coordinates.

I studied the [Heitz and Neyret paper and presentation](https://eheitzresearch.wordpress.com/722-2/), the [Three.js implementation by Ameobea](https://github.com/Ameobea/three-hex-tiling/blob/b27c1107495eb5c85d5ceab4ea3cb6d03fe2e1bb/src/shaders/tileBreakingNeyret.frag), [Mikkelsen’s hex tiles](https://github.com/mmikk/hextile-demo/blob/43c3ed7e18e1e4539fa9323f72d5e2a65147ebb3/hextile-demo/hextiling.h) and a [TSL port](https://github.com/crapthings/tsl-hex-tiling/blob/2700dff9c75131f32087ec0d02cb890ccbac2c5e/src/index.ts). The surface shader uses a small part of these ideas.

- Project in world metres, then offset the lattice by the plane depth. Parallel walls get independent patterns. The noise remains fixed as the eye moves.
- Translate the sample for each of three triangular lattice vertices. Use the derivatives of the continuous UVs for mip choice. Adjacent cells share both edge samples. Smooth the weights before blending.
- Subtract the measured four-channel mean before the blend. To avoid a low-contrast stripe at every cell boundary, divide by 82% Euclidean weight length plus 18% weight sum, then add the mean back. The correction is approximate. The underlying noise has correlated, bounded channels.
- Leave painted lettering, material scans, panel joints, vertical runoff, ground contact and artist-placed damage in their original coordinates. The change costs two extra filtered reads for the mineral layer on the full weathering path. It uses the existing mask and sampler.

**Measurement.** Sample three simulated 768 × 384 elevations at 128 samples per original period, with lower left coordinates (−8, 0.06), (22.1, 0.06) and (−17.6, 0.06) and plane depths −7.4, 10.3 and 31.5 m. Use wrapped bilinear samples from the 512² RGBA surface mask and apply the low frequency BG warp. Compare each row to itself shifted 128 samples. The red channel's correlation dropped from 0.95–0.96 to 0.02–0.07. Green standard deviation went from 0.244 to 0.229–0.230. The uncorrected three-way blend reduced green deviation to about 0.19. These are source mask measurements. The camera and the underlying photographed plaster also affect the finished frame.

See [Materials.js](../src/world/Materials.js), [SurfaceNoise.js](../src/world/SurfaceNoise.js) and the [shader and byte checks](../tools/qa/surface_noise.test.mjs).

## Light from a printed panel

The original lamp extraction assigned 0.35 times the tint to every lit map. That treats a few amber dots on a black destination panel much like a white backlit fare sheet. From the side, the spill could be stronger than the visible source suggested.

For opted-in canvas atlases, [Emitters.js](../src/world/Emitters.js) reads the finished pixels once for each extraction. Interpolate the actual triangle UVs, respect vertical orientation, expand sRGB into linear light, average, then apply emission tint and strength. The usual normal, area, clustering and local occlusion steps still follow. An unavailable canvas uses the earlier estimate. This path assumes opaque faces and untransformed clamp-to-edge UVs.

A regular grid sometimes lined up with a dot matrix and systematically missed the lit pixels. The [R₂ sampling example in the collection](https://github.com/gokayfem/glsl-studies/blob/fbd8580b87b6b29578f3a4a0f9249128a7de64c9/showcases/volume/fn-252-distanceFog.glsl#L241-L244) suggested a deterministic sequence with increments 1/g and 1/g² where g³ = g + 1. Fold the square across the diagonal to cover a triangle uniformly. Use 576 points per triangle, generated once and reused. No frame-by-frame pixel reads are needed.

**Street atlas check.** Compare all pixels in 92 card rectangles on the 2048² Tideway street canvas to the 184 triangle estimates, area weighted over 77.24 m². The reference is the linear Rec. 709 luminance of the texture before tint and intensity.

| Method | Mean | Mean absolute error weighted by card area |
| --- | ---: | ---: |
| Full reference | 0.20001 | 0 |
| Constant | 0.35000 | 0.21057 |
| Folded sequence | 0.20012 | 0.00132 |

These figures measure source estimation. They do not measure the error of indirect illumination after clustering. The [automated cases](../tools/qa/emitter_atlas.test.mjs) exercise known pixel values, orientations, tint and fallback behaviour independently of a browser.

## Hands at a threshold

The world camera and weapon camera differ in field of view and position. [ForegroundDaylight.js](../src/game/weapons/ForegroundDaylight.js) projects the point between the two grips back into the world from the posed rig. The sample stops within 68 cm of the eye and at least 45 mm before an obstruction where possible. It uses the same trilinear sky field and direction as the room. The hemisphere turns toward the brighter opening. With very little available light it returns toward vertical.

One directional light serves both hands. Direct sun is 70% grip visibility, 22% eye visibility and an 8% floor, smoothed over time. This lets the weapon enter light before the player's head. A narrow moving shadow across individual fingers remains beyond the resolution of this approximation. The [tests](../tools/qa/hand_light.test.mjs) include contact with a wall and the west office entrance in the shipped daylight data.

For the interior metal response, Three r186 keeps dielectric F0 and the metal-weighted reflection color separate. Use the latter for the local fill and the radiance replacing blocked sky reflections. Retain only the dielectric contribution for diffuse light.

## Inspection commands

Keep the QA runner active when submitting captures.

```sh
node --test tools/qa/{surface_noise,emitter_atlas,hand_light}.test.mjs
node tools/qa/traverse.mjs threshold --trace
node tools/qa/traverse.mjs threshold --stride=8
node tools/qa/weapon_finish.mjs m4 ak p226
node tools/qa/weapon_finish.mjs --indoor m4 ak p226
```
