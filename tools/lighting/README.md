# Diffuse transport and contact charts

The client reads ordinary binary assets in parallel with map content. Building or playing the game needs no ray tracing library. Regeneration uses Node, C++17 and [Intel Embree 4](https://github.com/RenderKit/embree) headers and library on a little-endian host. These tools were tested on Linux with GCC. OpenMP is optional.

## Regenerate after a geometry or lighting change

From the repository root, with Embree 4 available on the compiler and library paths, run

```sh
g++ -O3 -std=c++17 -Wall -Wextra -fopenmp tools/lighting/transport.cpp -lembree4 -o tools/lighting/transport
g++ -O3 -std=c++17 -Wall -Wextra -fopenmp tools/lighting/contact.cpp -lembree4 -o tools/lighting/contact
export OMP_NUM_THREADS=4
node tools/lighting/bake.mjs depot
node tools/lighting/contacts.mjs depot
node tools/lighting/contacts.mjs tideway
```

Use `DAYLIGHT_SOLVER` and `CONTACT_SOLVER` to specify other executable paths. If the installation has only a versioned shared object, use the compiler flag `-l:libembree4.so.4` with GCC on Linux. Recompile when either solver or the shared header changes. Omit map names to build all supported maps. Tideway has its own night lighting and only uses the contact tool here. Run one writer per asset type at a time. Commit the generated `public/assets/{daylight,contacts}/<map>.bin` and `src/render/{daylight,contacts}.versions.js` together.

### Verify without Embree

```sh
node tools/lighting/bake.mjs --check
node tools/lighting/contacts.mjs --check
node --test tools/qa/transport.test.mjs
node tools/qa/map_detail.mjs --profile
```

Checks re-extract the levels and hash the solvers and their actual inputs, including chart coordinates, dimensions, sun directions or interior light positions. Check the files even if the number of surfaces stayed the same. Name and position alone cannot detect a lamp moving. The browser compares an embedded 128-bit fingerprint against the compiled asset version, then validates format and bounds. A failed request, stale response, decode failure or browser without gzip stream support leaves the analytic lighting path available. The timeout is six seconds per optional request. Network measurements should always report whether the assets were available.

## How it works

**Inputs.** The same level fixture as the navigation tests exports the primary static draw surfaces. A batched prop contributes its active geometry range and transform per instance, in deterministic prop order. Glass, cutout foliage, decals, emissive details and transparent materials are excluded from the occlusion mesh. Reflectance is an approximation from paint, vertex colours, surface category and metalness. UV texture detail does not enter the ray solver.

**Daylight.** The grid pitch is 0.625 m. Each probe launches 288 stratified directions, traces up to two diffuse encounters and tests all three sun positions at each bounce. Direct solar shadows still follow the live directional light. The solver estimates open-sky moments, reflected sky, dawn, day and dusk transfer, a shared chromaticity, return elevation and near obstruction. A six-neighbour pass filters linear samples across unobstructed segments and extends into adjacent solid cells. It cannot recover a hidden sub-cell recess.

Three RGBA8 planes per cell are delta encoded along X before gzip. The browser reads the three slabs of one trilinear 3D texture in world coordinates. The sampling point is offset towards the visible side of the geometric surface. The normal map determines the shading direction. Changing cloud or time only changes the coefficients. A camera meter samples the same aperture field near the eye and adapts by at most 0.83 stops, so flashes, brilliant signs and first-person weapons do not drive exposure changes. Continuous walking and a camera cut follow different rules.

**Contacts.** Connected planar portions of indexed geometry receive separate rectangular charts. The generator also checks the connectivity of the reduced detail levels so an edge collapse cannot join distant atlas islands. Two normalized 16-bit coordinates per vertex address the charts. Unmapped surfaces and additional local text use a neutral texel. An instanced prop can cast onto a mapped surface even when it has no independent chart. A millimetre-quantized receiver key prevents unrelated geometry from borrowing coordinates.

The first channel stores a distance-weighted 1.65 m cosine visibility estimate with 48 rays per sample. The second stores the fraction of local fixture irradiance blocked, using 16 source samples per contributing fixture. This is one weighted fraction over the permanent lights. The approximation is least accurate where several lights with different colours overlap. Dynamic flashes and the direct sun are separate. Stationary contacts remain under the desk when its legs leave the frame. Screen-space occlusion supplies additional small and moving detail.

**Furnished surfaces.** A 37 mm grid cannot separate keys at a 19.05 mm pitch. A 6 mm ray offset can also put the underside of a 3.6 mm mat behind the ray. [The offline pass](detail.mjs) indexes the actual occluding triangles in half-metre cells, including transformed props. On small horizontal planes it measures occupancy in 5.6 mm cells and requires coverage of at least six of 256 regions. Features 1–28 mm above the surface have full weight. From 28–95 mm their weight drops to 24%. Split vertices and repeated faces occupy the same cells. This is a heuristic. It can miss a single slender object or give a complex hidden assembly more coverage than a visible railing.

The candidate work budget is 1.55 million extra samples per map before chart rounding, padding and packing. The finest request is 640 samples per metre. [The solver](contact.cpp) puts the ray origin 0.54 mm plus 7.9% of the grid spacing above a surface when both spacings are under 22 mm. Coarser surfaces retain 6 mm. The triangle area cutoff drops from 100 to 1 mm² in this bake only. Curved upholstery and complex moving objects can cast across a desk without receiving their own chart. The four top corners on each keyboard tray and mouse mat have independent UVs, with the same positions, normals and faces as their rims.

On the first six-map bake, the left office desk used 520 × 260 samples and the keyboard 204 × 72. The shipway valve flange reached 350 samples per metre, up from 28.5. The charted draws and sampler count are unchanged. These costs compare the shipped assets at `0ba1fe3` and the first adaptive bake. Caldera, Keel and Tideway also changed some fixtures.

| Map | Finer faces | Atlas height at width 4,096 | Additional RG8 MiB | Added compressed bytes |
| --- | ---: | ---: | ---: | ---: |
| Depot | 269 | 3,259 | 3.72 | 372,965 |
| Orchard | 125 | 1,737 | 3.12 | 255,071 |
| Keel | 25 | 1,522 | 0.30 | 40,295 |
| Saffron | 119 | 2,429 | 2.39 | 268,152 |
| Caldera | 85 | 1,784 | 0.77 | 108,901 |
| Tideway | 199 | 1,708 | 3.32 | 243,909 |

Run `node --test tools/qa/contact_detail.test.mjs tools/qa/transport.test.mjs` for duplicate vertices, filled and empty plates, a dense budget case, the daylight cutoff, attachment and fallback. Inspect a desk side-on to distinguish the soft area under the monitor from the narrow mark under the cable. Also inspect the raised valve flange and pallet boards in [Keel](../../docs/maps/KEEL_FIELD.md).

**Sun.** The directional comparison filter uses receiver-plane depth derivatives and fixed, weighted pairs of adjacent comparisons. A 2048 map uses four bilinear comparisons for the 3 × 3 footprint. At 4096 the 5 × 5 footprint takes nine. Low retains a single comparison. The shader patch checks the Three.js source signature so an incompatible upstream change falls back to the original chunk.

## What to check in game

Use the [capture checklist](../../docs/FIDELITY.md) and inspect the `script` result for installed versus expected receivers. Isolate the layers with `--only=contacts` or `--only=daylight` on the daylight capture tool. In both cases the other layer remains enabled. A comparison includes the meter response when daylight changes. The first-person weapon uses its own lighting. Inspect moving characters and close props in addition to empty architecture.

Workloads include decompression, a CPU copy of the grid, texture upload, one 3D sampler, one 2D sampler on charted materials, and one extra vertex attribute. The browser loads one map at a time. To budget the uncompressed layers, count 12 bytes per probe, two bytes per atlas pixel and four bytes per charted vertex. Report CPU and GPU allocations separately. The atlas does not create additional draws. Shape changes still require the usual navigation, visibility or precomputed reflection checks for the level.

## Photographic skies

The daylight maps share four [Poly Haven](https://polyhaven.com/license) CC0 pure skies. The fifth panorama used for night reflections on Tideway stays on its own path.

| File in `public/assets/skies` | Source | Credit | Where to check it |
| --- | --- | --- | --- |
| cumulus.bin | [Kloofendal 48d Partly Cloudy](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal and Jarod Guest | Orchard gate, Saffron arcade |
| cirrus.bin | [Aristea Wreck](https://polyhaven.com/a/aristea_wreck_puresky) | Greg Zaal and Jarod Guest | Keel stairs, Depot yard, Caldera ravine |
| morning.bin | [Table Mountain 1](https://polyhaven.com/a/table_mountain_1_puresky) | Greg Zaal and Jarod Guest | Dawn and dusk with clear air or mist |
| overcast.bin | [Kloofendal Overcast](https://polyhaven.com/a/kloofendal_overcast_puresky) | Greg Zaal | Rain at all three times |

Rebuild with the installed project dependencies. The [manifest](../../src/render/skies.versions.js) records SHA-256 of each raw input and the first 16 hex digits of the digest of each compressed result. Review the source hashes if an upstream file changes.

```sh
mkdir -p /tmp/ironline-skies
for id in kloofendal_48d_partly_cloudy aristea_wreck table_mountain_1 kloofendal_overcast
do
  name="${id}_puresky_2k.hdr"
  curl -fL "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/$name" -o "/tmp/ironline-skies/$name"
done
node tools/lighting/skies.mjs /tmp/ironline-skies
node --test tools/qa/skies.test.mjs tools/qa/map_conditions.test.mjs
```

The packer estimates the azimuth of the strongest solar illumination, rotates all four images to the same bearing and softens the original solar core. It saves the upper hemisphere as 2048 × 512 logarithmic luminance (80 codes per stop) and two 1024 × 256 colour ratios. The three planes use delta coding followed by gzip. Serve these as ordinary binary assets. Decoding expects the gzip stream in the response body.

A daylight map requests three records at load. The CPU keeps about 7.5 MiB of decoded planes and reuses one 2048 × 1024 half float texture for display and reflection filtering. Ground colour below the horizon varies from snow to limestone to asphalt. A change of panorama replaces the filtered environment in both scenes and disposes the old target before play. Time and camera changes rotate the world and weapon reflections. The visible solar limb follows the match shadow direction to avoid baking in a second highlight.

With the shared capture runner active, use `node tools/qa/sky_walk.mjs orchard --track` to inspect the gates, then the sun from the opposing approach. Check noon, dawn, dusk, rain, mist and the return to noon. Each view reports the camera, sky record, shared environment, exposure and texture count. Compare texture counts after both views have warmed their materials. A small pixel difference is expected as foliage and particles continue moving.
