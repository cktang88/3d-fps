# Performance (draw calls, triangles, load)

## Map loading

Each site now requests its own entries from the shared prop catalogue.
Previously all six requested 31 models from 30 GLB files. The table counts
unique file bytes on disk, before browser caching. It excludes map-specific
textures, characters, weapons, procedural scenery, lighting and sound.

| Map | Shared GLB files | Bytes |
| --- | ---: | ---: |
| Depot | 30 | 11,743,656 |
| Caldera | 13 | 5,258,408 |
| Orchard | 0 | 0 |
| Keel | 9 | 3,197,488 |
| Saffron | 4 | 2,836,468 |
| Tideway | 3 | 1,546,456 |

On Tideway the procedural bins and barriers still use the sizes or
collision bodies from the original assets. Keep those three models.
Orchard builds its own furnishings. A second rack crate on Keel uses
the ordinary wood crate as its source. When adding props, update
`siteProps` in [Level.js](../src/world/Level.js) and run
`node --test tools/qa/map_routes.test.mjs tools/qa/map_textures.test.mjs`.
The map fixture fails on a missing prop lookup even if the game could
otherwise continue with a fallback dimension.

### Building the scene

The loading screen uses `Level.buildForPlay` on all six maps. The builder
checks a 5 ms budget between sections, merged materials and chunks. When
the budget expires it returns control to the browser. A single operation
can still take longer. The offline path drains the same generators without
pausing, preserving the order of random draws and collision registration.

Breaks within a section include individual Tideway berth runs, ferry decks,
tram sections, parked cars and street fronts, Depot offices and freight
loads, and the two sides of Keel's ice cut. The first construction step on
Keel, Orchard, Saffron and Caldera used to build almost the whole map.

Compared with `8b05e65`, all 667 meshes and 3,040 colliders matched across
the six fixtures. We checked attribute and index bytes, instance matrices,
transforms, draw ranges, visibility, collision shapes and surface assignments.
We sorted the asynchronous prop groups by identity before comparing them.
In a Node run with the detail worker enabled, the largest single step on
Depot used 79 ms of main thread CPU, down from 360 ms. On Keel it took
56 ms, down from 428 ms. These are samples of build work, not frame times.

Each detail layer reserves its position in the scene, including the
transparent wire draw. A module worker merges a material, assigns texture
coordinates, bins its triangles for visibility and simplifies distant
geometry. The main thread sends up to 96 parts at a time, ending a message
when the payload reaches 512 KiB. It retains source buffers for collision,
shared meshes and recovery. Finished buffers transfer back without copying.
If the worker fails, only unfinished materials need local work. Inspect
`__game.level.detailBuild` for the number of worker and local jobs.

The six-map comparison covers 45 detail meshes. It checks the order, all
index and vertex streams, visibility and distance ranges, wind bounds and
fixed lettering. On this shared CPU, a Tideway fixture including navigation
and collision used 4.56 s of main-thread CPU time locally and 2.51 s with
the worker. These figures exclude GPU work and network time. They do not
predict frame rate. The fixture loads the shipped models and stubs the
canvas pixels. Run the fast checks and the full comparison with

```sh
node --test tools/perf/detail_worker.test.mjs
node tools/perf/detail_worker.mjs
```

### Concrete panels at the terminal

Tideway starts a worker with its map texture downloads. It builds the
512 × 1024 board-marked concrete and its normal map. Only the eight small
tie recesses need distance tests. The old code tested every pixel against
up to eight ties. The worker transfers the two finished RGBA buffers to
the loader. No canvas, WebGL resource or live geometry crosses threads.

When the hall needs the panels it takes the buffers once. A missing, late
or failed worker costs no extra wait. The same generator runs locally with
breaks between strips of 16 grain rows or 32 normal rows. One local cold
run took 201 ms of work in 115 pieces with a maximum of 8.5 ms. The test
compares all 4,194,304 bytes against the original two canvas paints and
checks the blocked, late and malformed cases.

```sh
node --test tools/perf/formwork.test.mjs tools/qa/map_textures.test.mjs
```

### Combat effects

Every level needs the same smoke, muzzle flash and explosion sheets.
The bullet marks, blood and scorch patterns vary per load. Sample the
shapes once, then build all fourteen sheets in one worker while the level
takes shape. The worker needs only the random shapes and a small noise
function. It sends back 4,538,368 bytes of RGBA data. The loader still owns
the canvases, color spaces and linear textures. Depot uses one smoke atlas
for the background battle, fires and player effects.

The old scorch pass tested 70 craters at every pixel. Visit the bounding
boxes of the craters and blood drops instead. Give the deeper mark priority
in overlaps. A late or unavailable worker uses the same generator with
breaks between strips. In one local run the fallback used 365 pieces with a
maximum of 9.7 ms. Both paths matched all fourteen original arrays with
the same random inputs. In two instrumented Tideway starts on SwiftShader,
the task at the end of navigation and start of effects took 783 ms before
and 71 ms after. A later task for physics still took 240 ms.

```sh
node --test tools/perf/effect_bake.test.mjs tools/qa/{impact_fx.test,explosion_motion,flash_motion}.mjs
```

### Panoramas

Tideway uses a 2K sunset photograph. The other sites use packed skies
unless the library is unavailable. For the original HDR files, a worker
runs Three's decoder, locates the sun, shifts the panorama by a whole
number of columns and builds the clamped lighting copy. The displayed
sky remains full resolution. Only software rendering uses a smaller
lighting copy. Two contiguous row copies replace a remainder and a channel
loop at every pixel of the rotation.

The original file stays available during decoding, so a failed worker
can use it locally. The worker transfers the two half-float arrays.
GPU filtering still runs on the WebGL thread with a task boundary before
and after it. The test checks the two photographs, the four lighting
buffers, color spaces, orientation and recovered lighting values. A
profiled 371 ms HDR parse on the main thread disappeared from the next
Tideway load. Image uploads and GPU filtering have separate costs.

```sh
node --test tools/perf/panorama.test.mjs tools/qa/{skies,sky_meter}.test.mjs
```

### Shader submission

The world compile visits the same ordered meshes, points, lines and sprites
as Three r186, including hidden ones. A flat group presents four draws at
a time. It adds no lights and never changes the object hierarchy. The
third argument to `compile` supplies the original scene and its lights.
After each group or special pass, a 5 ms budget decides when to yield.
Poll for link completion once all the jobs are submitted. A lost or
replaced context stops later submissions as well as status queries.

In a pair of Low Tideway startup traces, the original 177 world materials
submitted 119 new programs in one 229 ms call. The same stage took at most
13 ms per call with batching. Total measured time in world compiles over
2 ms was similar at 233 and 227 ms. The browser's 324 ms task during
shader preparation disappeared, with no task reaching 50 ms between
submission and link completion in the second run. Individual drivers can
still block inside one compile. These are loading measurements.

```sh
node --test tools/perf/{boot_compile,compile_target}.test.mjs
```

### First physics step

The first call into Rapier can be slow even for an almost empty world.
In a test with 536 Tideway boxes, splitting insertion into groups still
left a long first step. Later steps on fresh worlds in the same process
were cheap. The game now tries to run the first static step, ray and
character move in a temporary world on a worker. Chromium can reuse
the compiled WebAssembly. No gameplay state crosses the boundary. The
game still inserts all its real colliders on the loader before play.

The worker uses the same hashed Vite module as the game. With no cache
headers, requesting a worker unconditionally caused a second 4.3 MB
transfer. Check for a fresh entry with a cache-only request first.
Skip the job when the module is missing, stale, marked for revalidation,
when data saver is on, or on devices reporting fewer than four threads.
Other browsers may share less compiled code. This optimization is optional.

A production Tideway run with a reusable module took 7.1 ms for the
game's first step. A run with caching disabled took 99.8 ms. Each server
sent the physics module once. Both runs used Chromium on the same host.
The loader never waits on this worker.

```sh
node --test tools/perf/physics_warmup.test.mjs
```

### Lamps and 2D canvases

Lamp emission depends on each browser’s lettering and canvas pixels. Keep
the input check on a warm load. On a cold load, scan the geometry in
slices, give the cache key’s packed Float64 emitter records to a worker
and transfer the two half-float textures and the meter values back. On
failure the loading screen runs the same integration in small batches.
Inspect `__lampBake.stats()` and `__game.level.lampBakeInfo`. A restored
record does zero lighting evaluations. In the Tideway Node fixture, all
184,675 cells matched the earlier single-threaded result byte for byte.
The worker moves work off the main thread. It adds messaging time.

Chrome can block at the end of a 2D canvas frame waiting for earlier GPU
commands. This can happen outside the measured game update. The minimap
layers and the few canvases read back for glyphs, LED dots and illuminated
artwork request CPU storage using `willReadFrequently` when first created.
The map still uses the same CSS transforms and 30 Hz marker sampling.
In a 35 s simulated Tideway bot match on SwiftShader, a trace of the
original canvases contained 226 waits of at least 3 ms labelled
`GPU backpressure via GL_COMMANDS_COMPLETED_CHROMIUM`. The minimap change
alone left zero such waits in the repeat. Both used the main draw skip
for isolating CPU and HUD work. The environment was shared, the inputs
were scripted and the bot paths varied. Compare traces on the same GPU
before inferring a change in frame rate.

```sh
node --test tools/perf/lamp_bake.test.mjs tools/perf/minimap.test.mjs tools/qa/emitter*.test.mjs
```

### Rain at the terminal

The static physics step now runs before play. The loader checks each lamp,
samples the ground in 177 × 165 half-metre cells and locates the drips along
each canopy. A four-metre wall query also supplies its 1.2 m test. The
ground loop can yield at every row. The overhead depth camera draws after
the world buffers are warm, with the visibility filter temporarily disabled.
The resulting depth texture shelters the rain throughout the match. The
weather update no longer builds textures or submits that pass.

Run `node --test tools/qa/map_conditions.test.mjs` for the one-draw test,
the visible glass roof and the transparent light proxies that let rain through.

### Tideway geometry storage

Run `node tools/perf/tideway_geometry.mjs` with Node 24. At `051edc1`,
the 188 geometries add up to 96.875 MiB. Counting the same vertex buffer
once across tram bodies and their simplified shadows brings this to
94.010 MiB. Installing all 75 contact charts adds 8.405 MiB. They occupy
different ranges of a shared file and Three uploads them separately.

| Distinct streams with contacts | MiB |
| --- | ---: |
| Position | 28.362 |
| Near and far indices | 24.045 |
| Normal | 16.296 |
| Colour | 14.647 |
| UV | 10.368 |
| Contact UV | 8.405 |
| Wire radius | 0.124 |
| All streams including small custom attributes | 102.416 |

The detail batches account for 86.776 MiB of that total. There are
39,052 source parts, including 17,556 ordinary boxes and 7,568 cylinders.
Even a plain box needs different normals and sometimes different scan
and lighting coordinates on the three faces meeting at a corner.
Welding by position alone would change those faces.

These figures count a single copy of each attribute and index buffer
in the built level, before glass registration and shadow consolidation.
They exclude driver allocations, FastRender scratch space, textures,
collision, characters and the rest of the scene. Reducing image
resolution would save zero bytes in this measurement.

The same command verifies a compact representation against every vertex
and every near and far element. The first pass at `00530f5` covered
twelve large immutable detail batches.
The test counts the padded integer textures as geometry. The 85.164 MiB
of source arrays fit in 11.836 MiB of page tables and local index data.
Together with 17.251 MiB outside that set this gives 29.087 MiB, before
draw scratch and culling data. This is a storage check. A browser also
adds font-dependent outlines and splits breakable glass.

For the wider test, first let the game consolidate shadow casters and
reorder the static tile indices. This adds two geometries and 0.193 MiB.
Compare the same set of meshes at the same point in setup.

| Tideway after tile preparation | MiB |
| --- | ---: |
| Original distinct arrays | 102.024 |
| Original arrays in 65 eligible meshes | 97.188 |
| Vertex tables including row padding | 13.461 |
| Shared index patterns and ranges | 2.279 |
| Other geometry left in its original format | 4.836 |
| Combined after packing | 20.576 |
| Additional CPU cluster bounds | 0.625 |

This second pass reduces active geometry storage by **4.96×**. The
comparison includes both drawable levels of detail. A renderer keeps
the vertex lookup textures on the GPU and the index patterns on the
CPU. It uploads selected indices into a shared buffer each draw. These
figures describe the level representation and exclude staging and
driver copies. The table alone cannot predict a frame rate.

A material uses one pair of tables across all its meshes. A sunlit
configuration can share vertices between the tram bodies and their
shadow casters. At night the renderer skips building those casters.
The audit checks each range against its original draw and counts the shared columns once.
The rib masks on the freight containers and the full float normals
on painted shells retain every bit. Keep the original smooth ferry
hull, which occupied 0.500 MiB as ordinary arrays and 0.630 MiB in
the trial conversion.

Keep surface data separate from topology. A corner can reuse a coordinate
without sharing its normal, tint or lighting. Group up to 128 vertices
from a part and make a list of the distinct values in each column.
Repeated patterns of references into those lists share one copy.
Multiple parts can also share a list of local triangle indices, even
when their dimensions and orientation differ. The verifier compares
the original float bits, both signs of zero, half floats and normalized
shorts. No coordinate rounding or additional distance cutoff is needed.

On Tideway the page worker starts after contact lighting, shadow
consolidation and the final tile ordering. The original meshes stay available for window registration and
the room survey. After that survey the panes keep their two distances
and release the source arrays. Each draw expands the camera's selection
into one reusable 768 KiB element buffer. The shader fetches the exact
vertex values from two integer textures. The rain depth override uses
the same positions. Breakable panes retain writable vertex arrays.

Use `?map=tideway&meshpages=0` to compare ordinary buffers. Under
`__game.level.pageStats`, `source` counts the replaced streams,
`tables` the two integer textures, `topology` the CPU index patterns
and `bounds` the culling boxes, all in bytes. The optional SIMD
`arena` **includes** the tables, topology, draw buffer, projection
cache and alignment.
Count it once. A cold Chromium run including local font outlines and
excluding the four unused tram shadow meshes converted 65 meshes.
It used 105,148,484 source bytes, 14,659,584 table bytes, 2,403,560
topology bytes and 669,624 bytes of bounds. The SIMD arena occupied
18,022,400 bytes. This reduces storage after
loading. The worker still needs the source mesh during construction.

There is a second way the originals can stay resident. In the initial
twelve-batch experiment the 4096 × 1752
contact image and the UV attributes initially share one decompressed
23,166,776-byte buffer. After converting the first twelve batches only
15,485,756 bytes in it were still in use on the Node fixture. At load
time `releaseContactCharts` copies the image and surviving charts in
chunks of at most 1 MiB, yielding on a time budget. This releases the
7,681,020 unused bytes without changing the image or its receivers.
The active geometry totals above already omit these unused bytes.
`level.pageStats.releasedCharts` reports the actual backing-store saving
for a browser load. The current conversion released 8,485,812 bytes
in Chromium. The geometry saving already includes those bytes.

If the page worker is unavailable the original draw path remains valid.
Without WebAssembly SIMD the same data expands in JavaScript. Rebuild
the checked-in module from the repository root with Zig 0.14.1.
The module imports a fixed memory from the renderer. It expands four
local indices at a time. With optional per-triangle filtering it projects
only the positions it needs and compacts that same output in place.
All clip and winding tests keep double precision. The 4,096-entry cache
checks both vertex identity and draw identity. Stale entries are harmless
even if three corners of a triangle all choose the same slot.

```sh
zig cc -target wasm32-freestanding -nostdlib -O3 -ffp-contract=off -msimd128 \
  -Wl,--no-entry,--import-memory,-z,stack-size=8192 -Wl,--export=expand,--export=filter \
  -Wl,--strip-all -Wall -Werror src/render/PageIndices.c -o src/render/PageIndices.wasm
```

The tests exercise both decoders, cuts through the middle of a span,
clipping, shader overrides, buffer reuse and interrupted draws. The
reference filter skips an extra upload if over 90% of the faces survive.
Pages stream on every draw so can omit those invisible faces too.

```sh
node --test tools/perf/static_pages.test.mjs tools/perf/page_draws.test.mjs
node tools/perf/tideway_batches.mjs --original
node tools/perf/tideway_batches.mjs --scalar
node tools/perf/tideway_batches.mjs
npm run build
node tools/perf/tideway_pixels.mjs --width=512 --quality=0 --no-zoom
node tools/perf/tideway_pixels.mjs --width=1920 --quality=2 --out /tmp/tideway-frames
```

The pixel test uses two isolated browser contexts and starts each with
empty caches. Check the reflection cells from the first load, including
the overhead canopy as seen from the water. A wet deck calls the steel
material's shader hook and must keep its own vertex source. Sharing the
steel reader there once made the canopy disappear from the reflection.
The Low run matched all 6,291,456 reflection bytes and all eight 512 × 288
frames, with rain enabled and simulation time fixed. Both runs used the
rain roof target and registered 353 window depth stops. Before removing
unused nighttime geometry, High also matched at 1920 × 1080 across all
eight cameras, their 3.75× zooms and eight cold reflection records.

Tideway has no direct sun, even in the lobby. Omit the building bake,
parked vehicle and prop proxies and actor shadow geometry at construction.
This removes 18,885 potential tram triangles and four ranges. They cost
setup time and storage only, as the sun pass was already disabled. The
contact bake now contains 73 receivers. Two former charts were on tram
shadow copies. Lamp visibility, contact shadows and rain cover remain.

### Reflection capture and weapons

On a cold load, the first cube face can see most of the level. Resolve
linked uniforms and upload the world textures in groups first. Fence the
queue before capture. Both capture and the optional warm-up of a restored
atlas yield after 4 ms of work, or after a single operation on software
WebGL. Clicking Play no longer raises the warm-up budget to 50 ms. A
transition that bypasses the wait cancels the remaining warm-up and uses
the complete atlas. A single GL call can still exceed the slice budget.

Before either a fresh or cached Tideway load, visit each static geometry
once. At `051edc1` meshes of at least 64 KiB accounted for about 95.6 of
the 96.9 MiB in the fixture before deduplication and contacts. Submit
the large ones in groups with a 4 MiB target. One
geometry can exceed that size. Three r186 uploads vertex attributes during
projection and index buffers during binding, even with zero indices drawn.
A one-pixel temporary target therefore suffices. Restore each range, index,
target, face and mip before yielding. Wait on a nonblocking GPU fence
before the next batch. The tests cover cancellation and throw paths.

FastRender may need a second index buffer. Prepare it alongside the first,
including the bounds used for culling. Copy only the selected runs into
this buffer. Also visit the shader uniforms for shared maps and the two
lamp volumes. Leaving any large transfer for the first real face can make
it wait for the preceding draw. A cache hit decodes one cell per task and
publishes only after the last cell.

In paired cold Low runs with Chromium software WebGL, the first face task
took 7,570 ms before staging and 361 ms after. The longest observed
`bufferData` call fell from 7,016 to 24.9 ms. Time to first frame remained
about 83 seconds on the CPU rasterizer. Fences let the page handle events
while it waits. They do not make the rasterizer faster. Both runs trimmed
11,323,786 triangles. Of 6,291,456 encoded reflection bytes, 406 RGB
mantissas differed by one and every exponent matched (eight 128 px probes,
two passes). A second pair on the final staging code and its cache restore matched every byte. No GL errors occurred. Repeat the image check on upgrades to
Three, especially if zero-count draws no longer bind index buffers.

A repeat capture with the final staging code matched the original bytes,
and its IndexedDB save and reload also matched every byte. Decoding eight
cells took 8 ms on that reload. It exposed another cost. A software driver
could spend seconds in a program query after the first world draw. On
software WebGL, draw the small warm-up cube on the loading screen before
postprocessing. Give the queue up to 30 s to signal a fence asynchronously
rather than issuing a synchronous query after 5 s. A signaled fence returns
immediately. Hardware still warms this cube from the menu. Compile enabled
bloom, grading, anti-aliasing and reconstruction shaders using the correct
output color space alongside the scene shaders.

In a replay with the saved atlas, the longest task following restore fell
from 16,489 ms to 295 ms. This is a responsiveness result. The software
rasterizer still took tens of seconds to present the first frame.

The player requests two weapon slots. The roster requests only the variants
bots can use. Choosing another weapon joins an existing request or starts
one. The default loadout avoids downloading and parsing the AWM and M1911
rigs (2,942,448 bytes of GLB data). Tests that need the full inventory can
still call `gunModels.loadRest()` without an argument.

## FastRender in WebGL

**Settings → Video → FastRender** is on by default at every quality level,
including High and Ultra. It combines visible tiles into fewer draws without
changing resolution, shaders or quality settings. The switch works immediately
and the game remembers your choice across reloads and preset changes.

**Triangle filtering** is an optional second step. It starts off because
projecting triangles on the CPU can slow down some devices. Turning off
FastRender bypasses both steps and preserves the filtering preference for
the next time you turn FastRender on.

For comparison runs, the following URL options override the saved choice at
launch. Loading a URL alone does not change the saved preferences. Use `&`
after an existing map selection. No separate FastRender checkout is required.

| URL option | Work done |
| --- | --- |
| `?fastrender=0` | Bypass both steps. |
| `?fastrender=batch` | Combine visible tile runs and trim groups outside the camera on fixed map geometry. This is the default. |
| `?fastrender=1` | Combine runs and filter eligible triangles. |

In the console, toggle `window.__game.renderer.fastRender.enabled` to compare
the same match. Its `batch` and `triangles` switches can isolate either operation.
The object counts `batchPacks`, `batchReuses`, `runsMerged` and `culledTriangles` separately from the
triangle filter's `tested`, `removed`, `uploads` and `reused`.

### Visibility inside a batch

A single visible section of cliff used to submit the entire glacier on Keel.
The same problem occurs with long roofs, fences and building shells across
the other levels. After static shadow consolidation and tile ordering,
register indexed fixed surfaces with at least 2,000 triangles. Inside
the currently selected draw runs, reject only contiguous groups whose
three-dimensional bounds miss the current camera. Use 48 triangles per
box or 96 above 100,000 triangles per mesh to limit CPU work. Keep the
48-triangle interval on thin wires with the expanded bounds described below.
Recompute the frustum for scopes and reflection cameras. Moving fruit,
wind, displacement and ordinary transparent batches skip this registration.

On Keel, eight High views with baked visibility and FastRender batching on
averaged 161,203 → 138,136 submitted triangles per frame (−14.3%). All
eight complete RGBA buffers matched at 512 × 288 in Chromium with SwiftShader.
Simulation time was frozen for comparisons, including the weather.

| Keel camera | Batching | Batching and group rejection |
| --- | ---: | ---: |
| Ribs | 212,982 | 174,338 |
| Ridge | 116,188 | 105,543 |
| Ice gate | 64,440 | 48,721 |
| Crew | 287,537 | 263,104 |
| Gantry | 203,806 | 176,279 |
| North shore | 79,054 | 55,387 |
| Blue pass | 155,109 | 130,259 |
| Hall | 170,510 | 151,457 |

Run the following for just the relevant static batches with a moving
1920 × 1080 camera, without PVS or a GPU. These counts and the CPU
thread time measure work submitted to WebGL, and cannot predict FPS.

```sh
for map in depot keel orchard caldera saffron tideway; do
  node tools/perf/map_batches.mjs "$map" --clusters --original
done
```

| Map | Views | Batching | With group rejection | CPU ms per moving frame with rejection |
| --- | ---: | ---: | ---: | ---: |
| Depot | 15 | 170,115 | 144,566 | 0.217 |
| Keel | 23 | 126,373 | 106,618 | 0.178 |
| Orchard | 16 | 205,618 | 181,752 | 0.214 |
| Caldera | 16 | 135,258 | 114,204 | 0.193 |
| Saffron | 15 | 173,147 | 152,804 | 0.238 |
| Tideway | 21 | 600,950 | 407,719 | 0.648 |

Tideway already used group rejection on selected batches. This table
isolates the full operation by disabling it for the first column on every map.

### Automatic reductions during play

The quality controller skips sun shafts on a dark map and skips the
shadow resolution step where the directional light casts no shadows.
The saved level still applies the cumulative reductions when loading a
different map. Disabling shafts sets the existing HDR weight to zero
and stops the extra passes. Reducing bloom keeps its large targets and
both blur materials. A later manual preset change can grow the pyramid
again. These reductions preserve the warmed world batches.

In a Chromium WebGL replay at 512 × 288, cutting Tideway bloom from
seven levels to three used to delete 13 textures, create five and link
two programs. Now it deletes eight small textures and creates and links
nothing. Keel Medium released four small textures for the same cut from
five to three. Both checks forced each step with native rendering and
read the GL calls through the first completed frame. Changing the actual
render resolution or replacing a shadow map still costs allocations.

When a controller can switch from native to upscaled, prelink the
former last screen pass for a linear intermediate target too. Load the
upscaler programs before play even when dynamic scaling is off and only
adaptive quality can reduce resolution. On Keel, forcing a native start
and then lowering resolution linked three programs in the first live
draw before this change and zero afterward. With the Apple Auto Medium
features and Balanced upscaling all the steps already linked zero
programs. The final reduction created 12 textures in that replay before
staggering the bloom resize.

During a live scale change, depth, color and edge detection still resize
together. Bloom uses normalized coordinates and the dimensions of each
actual input, so it can filter the current frame through its previous
targets. After the draw, resize the luminance target, then one pair of
blur targets per frame. A new request replaces the pending dimensions.
This uses one pyramid throughout. Manual changes and window resizes
still take effect immediately. At intermediate sizes the width of a
bright halo can vary slightly.

A second Keel WebGL replay on Balanced, at the same 512 × 288 output,
recorded 6, 1, 2, 2 and 1 texture creations across the five frames
starting with the last reduction. Both following frames recorded zero.
There were no program links or GL errors in those frames. This count
excludes underlying driver work and says nothing about a guaranteed
maximum frame time.

```sh
node --test tools/perf/{resolution,adaptive,visibility,frame_recovery}.test.mjs
```

### Bot matches over time

Keel, fixed Ribs view, 11 bots, FastRender on. Selected the Apple desktop
Auto Medium features on a test WebGL context (Balanced, 2,048 shadow,
no viewmodel readback or shadow). Simulated 30 steps per second with a
frozen camera, moving player and active opponents. Submitted the renderer
between checkpoints with raster commands suppressed, then drew the full
image at each checkpoint. Dynamic scaling and automatic step-downs were
held constant to keep the comparison at the same quality. This is a
submission count on a software renderer, **not an M2 benchmark**.

Before the shadow and projected detail changes, the medians were

| Interval, seconds | Median draws | Median triangles | Texture writes | Buffer updates |
| --- | ---: | ---: | ---: | ---: |
| 1–5 | 143 | 339,135 | 13 | 3 |
| 15–30 | 256 | 543,676 | 14 | 9 |
| 45–60 | 260 | 552,850 | 15 | 10 |
| 60–90 | 257 | 511,966 | 15 | 9 |
| 150–180 | 263 | 518,619 | 15 | 10 |

The early view had no visible fighters. By 90 seconds the color pass
alone had 31 draws for living bots and 36 for falling and fallen bodies,
before counting detached magazines, weapons and impacts. At 90, 120,
150 and 180 seconds the sampled shader count held at 121 and textures
at 269. Geometry rose once from 212 to 213. This does not establish the
cause of a particular device's sustained FPS drop.

After shadow rejection, projected detail and pose reuse (`31359bb`),
the same route gave the following medians. The replay held the quality
and internal scale fixed throughout. It measures the renderer's work
including shadows, postprocessing and first-person equipment. Program
and texture counts are sampled only at the ends of the intervals.

| Interval, seconds | Draws | Triangles | Triangle reduction | Texture writes | Buffer updates |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1–5 | 123 | 238,654 | 29.6% | 1 | 3 |
| 15–30 | 211 | 326,107 | 40.0% | 7 | 9 |
| 45–60 | 247 | 358,927 | 35.1% | 7 | 10 |
| 60–90 | 247 | 334,074 | 34.7% | 7 | 9 |
| 90–120 | 253 | 323,513 | 31.6% | 8 | 9 |
| 120–150 | 234 | 305,699 | 45.1% | 7 | 10 |
| 150–180 | 256 | 372,708 | 28.1% | 6 | 9 |

The new run held 121 programs at all ten checkpoints, with 268–269
textures after 90 seconds. The extra detail ranges use shared vertex
data but distinct geometry objects. The renderer counted 261 of these
at 90 seconds and 276 at 180. All 32 detail parts and eight shadow
proxies were available. All checkpoints returned zero GL errors.

**What remains.** The last interval still issued more than twice as
many draws as the empty opening. Different opponents crossed the
camera in each run. At 90 seconds the old and new scenes contained
three and one lingering bodies respectively. Treat these as samples
of the same scenario. Use paired frames below for exact image comparisons.
For actual frame times on an M2 Air, compare the first and last minute
with the same viewport, Auto Medium and FastRender on. Record the
internal size, P10 FPS and slow-frame stages from Settings → Video.

```sh
node tools/perf/match_work.mjs --map=keel --apple --submissions --checkpoints=1,5,15,30,45,60,90,120,150,180
```

**Actor shadows.** The colors still use the original seams. The depth
pass can share a corner split for UVs or normals if its position and all
joint influences match bit for bit. This reduced the tactical body caster
from 3,614 to 1,661 vertices with the same 3,141 triangles. The VSS
caster went from 32,349 vertices to 8,432 before simplification.

At a 200-face budget, direct simplification took 16.65% out of the
animated body's projected area and could delete an entire gun. Instead,
`tools/perf/shadow_hull.mjs` carves the intersection of silhouettes from
several directions, meshes the surface and simplifies it. Each new body
vertex inherits a complete set of skin weights from the nearest original
vertex. High and Ultra retain the welded body's original skinning at
887 triangles. A single opaque weapon part gets its own local caster.
Hiding the weapon behind cover keeps that child eligible to cast.

| Bot part | Previous triangles | Low / Medium | High / Ultra |
| --- | ---: | ---: | ---: |
| Tactical body | 3,141 | 200 | 887 |
| M4 | 8,412 | 200 | 600 |
| AK | 2,536 | 200 | 600 |
| MP5 | 3,217 | 200 | 598 |
| VSS | 16,729 | 196 | 592 |
| SCAR | 4,307 | 198 | 596 |
| M870 | 2,999 | 200 | 598 |
| M24 | 5,598 | 200 | 600 |
| One of each weapon | 43,798 | 1,394 | 4,184 |

The two ranges share a buffer per part. A shadow map of 2048 or smaller
uses the cheaper range, including adaptive changes. The 93,224-byte
`shadows.bin` downloads alongside the models. Each entry is keyed by
the original depth geometry and joint data. If unavailable or stale,
the corresponding actor keeps its regular caster. Rebuild with
`node tools/perf/bake_actor_shadows.mjs` and verify with `--check`.

These are **approximate shadows**. All seven visible weapon models
retained identical triangle positions. Projected in 157 directions at
25 and 50 mm per shadow texel, each cheaper weapon silhouette differed
in aggregate area by under 2% at both scales. Before filtering, 6.76%
to 18.58% of the covered sample count changed along those outlines.
Across ten animated poses and 19 light directions at 29 mm per texel,
the 200-triangle body covered 0.59% more area with 12.8% changed samples.
The higher tier changed 3.5% of the body samples. These comparisons
isolate each caster and exclude overlap with other shadows.

#### Visible characters in the distance

The main camera selects indices by projected size, accounting for the
actual vertical field of view, zoom and internal resolution. A floor
of 720 lines protects detail during automatic reductions. Hysteresis
keeps walking or swaying near a boundary from repeatedly switching.
Body, carried weapon and dropped weapon use their own transforms.
First-person and secondary cameras retain full geometry. Shadows use
their separate silhouettes.

| Visible model | Full | Middle | Distant |
| --- | ---: | ---: | ---: |
| Tactical body including bands | 25,943 | 8,969 | 4,085 |
| M4 | 9,298 | 3,369 | 1,499 |
| VSS | 20,622 | 4,882 | 2,580 |
| M870 | 2,999 | 464 | 222 |

The optional 232,020-byte file covers 32 parts. The alternatives share
all vertex inputs, skin weights and materials. Unavailable or stale
data leaves the former body distance switch and full weapons in place.
Rebuild with `node tools/perf/bake_actor_detail.mjs` or use `--check`.

In ten paired Keel frames at 960 × 540 with 11 bots, the ungraded world
pass drew 3,124,470 triangles with **full detail forced** and 2,327,844
with projected detail. Of 5,184,000 pixels, 3,242 changed, 56 by at
least 32 levels in any RGB channel. This measures approximation against
the original assets. The previous game also simplified distant bodies,
so this is not a 25.5% gain over the previous release. In separate
1920 × 1080 crops following moving bots, the 8 m view and 2.8× zoom
at 16.8 m matched exactly. At 16.8–17.6 m without zoom, one to three
pixels per 480 × 270 crop changed by at least 32 levels in five frames.
The long sightline at 39 m included a closer actor crossing the view.

```sh
node --test tools/perf/actor_detail.test.mjs
node tools/perf/match_work.mjs --map=keel --apple --width=960 --detail --checkpoints=1,5,15,30,45,60,90,120,150,180
```

#### Settled bodies

After the fall solver reports rest, the renderer reuses the last
propagated joints and bone texture across frames. A changed parent or
root transform, the start of sinking, a fresh spawn or an independent
matrix update ends that reuse. Detached weapons and loose magazines
continue their own motion. The rematch test checks 30 consecutive frames
with zero additional bone uploads, moves the parent and checks sinking
and reuse. It compares the palette to the bone and inverse bind transforms.

### Shadow visibility

The sun map covers the full playable area. Keep static structures in it
so a roof can shade a doorway from outside the camera. Static triangles
draw once per bake. A changed light direction, resolution, framebuffer
or invalidation can cause a new bake. Walking and turning cannot.

For moving casters, express the camera frustum in sun coordinates and
intersect it with the region **behind** the caster in the light direction.
Expand for filtering, bias and normal offsets. A bot hidden by a corner
can still cast into a visible lane. The nearby first-person body also
uses the small caster. On Low, Medium and High or Ultra, skip actor
shadows whose entire possible receiving region is beyond 32, 44 and 70
metres respectively. Zoom increases those distances. An active scope
retains shadows inside its own view without a distance cap. Large
structures have no distance cutoff. Unsupported deformations always draw.

In a first Keel run with 11 bots at Medium, forward and reverse views
at 1, 35, 70, 130 and 180 seconds had 264 dynamic shadow draws in total.
Of those, 138 could not reach either current view and 22 more were
beyond range. The remaining 104 draws produced identical ungraded world
buffers in those ten tests. A distant visible actor can lose a shadow
in a longer sightline. Depth restoration fell from 4,203,238 to 1,050,857
pixels across those views. Each restore cleans the **previous** frame,
so repeat each mode before measuring it.

```sh
node --test tools/perf/shadow*.test.mjs tools/perf/actor_shadows.test.mjs
node tools/perf/match_work.mjs --apple --shadows --checkpoints=1,35,70,130,180
node tools/perf/match_work.mjs --apple --moving --submissions
```

The Apple switch selects the desktop Auto settings. The submissions
option runs the renderer between checkpoints with raster commands
suppressed. Only use it for workload counts. The shadow comparison
forces fresh world renders and reads pixels in the test harness only.

#### Buildings and covered actors

After each static bake in a bot match, reduce the private depth copy
to 256² (Low) or 512² (Medium and above). Each cell stores its **farthest**
depth rounded up. An asynchronous GPU transfer reads the small table once.
Until ready, keep drawing possible shadows. Reject a caster only when
every cell overlapping its padded light-space bounds lies in front of
its nearest point. No hardware queries or pixel reads run per frame.
The table expires on the next bake. This catches actors behind walls
or under roofs with no direct sunlight. A gap or an uncertain depth
keeps the draw. The camera and sun have different lines of sight.

At seven checkpoints from 1 to 180 seconds in a new Medium Keel match,
including the cover check, 14 forward and reverse tests gave these
totals. Use `--checkpoints=1,5,20,60,90,130,180` with the command above.
The match includes movement, combat, falls and respawns, so counts
can vary. The GPU stage test checks a one-texel hole at every resolution.

| Dynamic sun pass | Draws | Triangles | Depth pixels restored | Changed world channels |
| --- | ---: | ---: | ---: | ---: |
| All casters | 372 | 75,864 | 6,831,794 | 0 |
| Visible and uncovered | 35 | 5,732 | 981,323 | 0 |
| Also limit actor distance | 23 | 3,336 | 799,307 | 0 |

On Depot, repeating the same test from **moving** viewpoints gave
422 → 85 draws, 205,618 → 65,829 triangles and 23,367,488 → 5,409,814
restored pixels. All 14 world buffers matched. The counts include
other moving objects, including the environment. Reproduce with
`--map=depot --apple --moving --shadows --checkpoints=1,12,35,60,90,120,180`.

`ShadowSetup` sends only building positions, transforms and indices to
a worker while the sky loads. The scene keeps its original objects until
the worker finishes. Static cutout fences keep the full alpha mask.
Drop unreferenced vertices, weld bit-identical positions and release
the original unsimplified mesh. Expanding every index produced identical
position bits and order for all solid building shadows on all six maps.
Tideway needs none. The table excludes cutout and instanced props.

| Level | Triangles per bake | Previous bytes | Packed bytes |
| --- | ---: | ---: | ---: |
| Depot | 153,034 | 4,944,828 | 3,160,800 |
| Keel | 25,206 | 713,028 | 318,648 |
| Caldera | 26,399 | 766,890 | 332,166 |
| Saffron | 26,868 | 1,444,080 | 380,592 |
| Orchard | 12,284 | 509,112 | 161,280 |

Run `node tools/qa/shadow_cover_gl.mjs` for the depth reduction and
`node --test tools/perf/shadow*.test.mjs` for worker fallback, frustum
tests, context changes, filtering, distance and camera turns.

### Compare on a graphics card

Load Tideway and keep the window size fixed. In the browser console, run

```js
await __bench.run(__game, { compareFastRender: true })
```

This replays the ferry, walk, tram, kiosk and scope views five times.
The first and last tours have FastRender off. The three middle tours
measure batching alone, batching with group culling (the default), and
the default with triangle filtering. Every step uses the same camera
positions, warm-up and 24 timed frames per view. The normal graphics
benchmark still compares lighting and post-processing features.

Compare median and p95 frame times, game update time, draws and submitted
triangles. Check the two runs with FastRender off first. If they differ as
much as the change being tested, repeat after the device settles. The GPU
column needs a complete set of timer queries. A missing time means the
browser could not measure it. To see one location, inspect
`__benchResults.steps.map(s => [s.name, s.views.find(v => v.name === 'tram')])`.

Press **Esc** to cancel. The test restores the live switches and leaves
saved preferences alone. It interrupts play, so start it between matches.

A short Tideway tour on software WebGL (two timed frames per view) averaged
345 and 342 draws in the two runs with FastRender off. The default used 257
draws and 746,182 triangles, down from 1,176,859 and 1,123,197 triangles.
Optional triangle filtering reached 404,228. The two control runs had
radically different frame times as the rasterizer queue filled. Use these
figures to compare submitted work only. They cannot predict hardware FPS.

Batching preserves tile order, LOD selection and material bindings.
Ordinary multi-run index buffers use an extra index copy. When the camera selects
different runs or the source index changes, rebuilding the copy costs CPU time
and may require another upload. A single surviving run can use the original
index and draw range. Paged detail batches stream the selected runs
through the shared element buffer, using the vertex ID as the page
address. Transparent materials keep their original draws except
for the explicitly tagged wire geometry described below. Three's wireframe
mode keeps its original draws.

Triangle filtering trades CPU projection work and index uploads for fewer submitted triangles.
Use **Run graphics benchmark** with the same settings in each mode before choosing a
default for a device. CPU-bound devices can slow down. The filter keeps the game's shaders,
postprocessing and resolution settings. It runs inside the static tile wrapper, so it
receives the final range for each camera. It skips instancing, skinned meshes, morph
positions, wireframes, displacement and custom shader materials. Only selected rigid
Depot and Tideway meshes opt into filtering when their material has a compile hook.

Run `node --test tools/perf/triangle_filter.test.mjs` for coverage of face winding, MSAA,
cache invalidation, shader exclusions and draw range restoration. After `npm run build`,
run `node tools/perf/triangle_filter.mjs` with Playwright Chromium or set `CHROMIUM`
to a local executable. Run again with `--ultra` to check Ultra instead of High.
The browser check exercises the Video switches and compares canvas bytes, calls
and triangles across all four combinations in two paused Depot views. Synchronous pixel
readback makes this unsuitable for timing.

### Tideway terminal

On this map it is always night and the sun contributes zero light. Skip the
solar shadow buffers, sun disc and god rays. The ceiling lights, local
shadows, reflections, rain and light from the sky still work with FastRender off.

An 8 m tile can include most of a platform. Inside each selected tile the
default path tests bounds around consecutive groups of 48 or 96 triangles.
It also tests large batches that span the whole site, including the tram
body, cars, signs and harbour fittings. Identical vertices in these batches
share an index only when **every** attribute agrees bit for bit, including
normal, colour and UV seams. The renderer retains the source order. It
clips each selection to the current tile and level of detail.

The wire shader thickens distant lines to keep them visible. Testing the
original positions at the edge of the screen could delete a visible cable.
Use groups of 48 triangles and expand the frustum by the maximum possible
offset at the farthest point of the batch. Keep the original blend order
and skip this test for non-perspective cameras. Per-triangle filtering
always excludes these wires.

To reproduce the measurements, run the [capture worker](screenshots/README.md#capture-instructions)
and submit the first command. The second command runs directly in Node.js 24.

```sh
node tools/qa/readme_views.mjs tideway --fast-render
node tools/perf/tideway_batches.mjs
node --test tools/qa/batch_runs.test.mjs tools/perf/triangle_filter.test.mjs
```

The WebGL job holds each view still, reads every RGBA byte, and logs draws,
triangles and the largest submissions under `data` in the job's `result.json`.
The `batch` row is a diagnostic with group rejection disabled. The `default`
row corresponds to `?fastrender=batch`. The `combined` row adds triangle
filtering. Compare the repeat against the first draw to catch a moving frame.

In the 1920 × 1080 WebGL run `1797784010460_maps_readmetideway1080`,
all modes and the repeated baseline matched the first image byte for
byte. The values are calls / triangles for each complete frame.

| View | Off | Batching only | Default | With triangle filtering |
| --- | ---: | ---: | ---: | ---: |
| Hall | 317 / 975,277 | 233 / 975,277 | 233 / 625,190 | 233 / 356,458 |
| Tram | 294 / 1,080,193 | 222 / 1,080,193 | 221 / 774,375 | 221 / 398,620 |
| Waterfront | 306 / 947,594 | 230 / 947,594 | 230 / 675,504 | 230 / 384,835 |

No solar shadow map was allocated. Restoring the old solar pass for the
waterfront check cost 312 calls and 973,167 triangles in total and kept
the same pixels. These three static views cannot establish moving FPS.

The Node test isolates 23 batches on 21 camera paths, with 336 movement
steps per mode. It omits baked visibility, the rest of the world, GPU
work and browser overhead. Times are main-thread CPU per step.

| Tideway storage | FastRender default | Optional triangle filter |
| --- | ---: | ---: |
| Original arrays | 0.538 ms | 24.403 ms |
| Static pages, JavaScript | 2.802 ms | 34.119 ms |
| Static pages, SIMD indices | 0.500 ms | 31.352 ms |
| SIMD indices and in-place triangle filter | 0.551 ms | 16.696 ms |

The default submitted an average of 388,025 triangles in all four runs. Streaming needed 19 calls instead of 18. The optional
filter submitted 159,101 triangles. The default results between 0.500
and 0.551 ms are within run-to-run variation here. The filter still incurs
a substantial CPU cost. Leave it off unless the graphics benchmark on
the device shows a net benefit.

## Glass and room depth

`GlassBreak.create` first registers the panes in short steps, before the
depth worker starts. It can yield between meshes, groups of 32 components,
panes and host colliders. Offline tools iterate the same registry synchronously.
In the six-map fixture the longest individual registry operations took
11.9–47.6 ms of main-thread CPU time. That excludes scheduling and the
depth worker. Both room depths and pane IDs matched all 841 old records.

A pane set into a solid wall needs two answers before it breaks. How far
can a ray see on each side, and is the gap large and clear enough to climb
through? The first question depends on the drawn, static level. Three of
five rays must meet a surface on that side. The second still uses the
current colliders at the instant of the break.

Previously a background queue spent up to 1 ms per frame surveying rooms.
A grenade could reach many panes before the queue did and force every
remaining probe for those panes into the same update. A Tideway trace
caught 267 ms inside one `GlassBreak.explosion`. The loader now sends just
the solid positions, main indices, transforms and spatial bounds to a
worker while shaders link. It rejects groups of 64 triangles beyond a
ray's reach and returns two double-precision distances per pane. A blocked
worker uses the same algorithm with browser yields. Round resets reuse
the results. Inspect `__game.glass.depthStats` after loading.

Both distances matched the old method across the six map fixtures,
including open sides. Depot had 144 relevant panes, Tideway 353, Keel 20,
Orchard 64, Saffron 180 and Caldera 80. On Tideway the original queries
used 3,352 ms of CPU in total. The accelerated worker took 951 ms elapsed
in one run, with 24 ms of main-thread CPU spread over the handoff. The
[regression test](../tools/qa/glass_break.test.mjs) breaks several panes
twice with synchronous measurement disabled. It also checks transformed
walls, line of sight and movement.

The 353 Tideway room checks are a subset of all breakable panes.
With the night shadow pass removed, a separate production browser run
of `tools/qa/suites/glass_coverage.script.js` hit, shattered and reset
all 927 panes. All 39 affected colliders opened. Follow-up shots and
lines of sight cleared 891 openings. The other 36 had solid backing.
Eight of the ten passable openings allowed walking. Both directions
through the other two passed the vault test. No cuts or disabled hosts
remained after reset.

## Glass instance updates

All modes draw cracks through the last occupied slot, retaining zero-scale
holes for correct decal ownership and ordering. After buffer initialization,
a first two-sided crack updates two 16-float transforms and two atlas indices
(136 bytes). The white instance colors stay fixed. Teeth and backing upload
only their active prefixes. Resting shards and cubes stop updating transforms
until they fade or change slots. Their colors only change on slot assignment.
Run `node --test tools/qa/glass_break.test.mjs` to check wraparound, compaction,
pending uploads and round resets.

## Live frame pacing

In **Settings → Video**, P10 FPS is the FPS at the boundary of the slowest
10% of completed live frame intervals. The game keeps up to 600 intervals in
a ring and sorts a copy on demand. It starts reporting at ten samples. Pauses,
failed frames, hidden tabs, benchmarks and QA fast-forward are excluded.
The match average and peak still span the whole match.

**Save report** includes `pacing.p10Fps`, `pacing.p90Ms` and `pacing.slowest10`.
The last object reports throughput over the full slowest tenth, computed as
1,000 divided by the mean interval in milliseconds. Its update stages, render
submission and callback gap all refer to those same frames. The gap includes
browser scheduling and waiting for presentation. It cannot isolate GPU time.

### Repeat the movement test

After `npm run build`, run `node tools/perf/match_stalls.mjs` with Playwright
Chromium or set `CHROMIUM` to the browser executable. The script launches
an 8v8 deathmatch, raises the score cap for that test and holds the player
invulnerable. It steers, sprints, jumps, aims, fires, reloads and switches
slots for 10,860 fixed updates. It yields to the browser after 4 ms or
12 updates. Every run starts from a fresh profile and loads the actual
WebGL page. The default skips draws during movement so GPU queue depth
does not masquerade as simulation cost. Bot encounters and travel vary.

- Add `--draw --frames 600` for ten simulated seconds with rendering. Read
  callback intervals separately from CPU submission times.
- Use `--quality 2`, `--map keel`, `--stock` (FastRender off) or
  `--dist path/to/dist` to change one condition. Keep the viewport fixed.
- `--strict` fails if any play task, update or measured draw interval reaches
  50 ms. It requires Long Tasks API support. Loading is reported separately.

For a pair of isolated Tideway runs on this host, Chromium + SwiftShader,
Low, FastRender on, the same inputs covered 678 and 684 m with 15 bots.
Numbers include browser scheduling. These are single trials.

| 181 simulated seconds | Before loading changes (`b8e29aa`) | After (`f41c555`) |
| --- | ---: | ---: |
| Browser play tasks ≥50 ms | 164 | 0 |
| Updates ≥50 ms | 5 | 0 |
| Worst update | 223.3 ms | 45.8 ms |
| Worst world physics phase | 219.9 ms | 11.4 ms |
| Median / p95 / p99 update | 1.3 / 3.6 / 8.9 ms | 1.1 / 2.5 / 11.6 ms |
| Elapsed, including browser waits | 51.8 s | 17.9 s |

The old physics peak was at 30 seconds. The p99 regression and the
variation across repeats matter. A second staged run reached 47.5 ms per
update and one 52 ms browser task. With another browser starting during
the test, a repeat reached 65.4 ms. In the separate 62-frame rendered
sample, 11 CPU submissions exceeded 50 ms while the program count stayed
at 168. The 50 ms target is still open for rendered play.

After slicing shader submission (`7c9a54b`), a warm Low run with FastRender
and 15 bots covered 804 m in 241 simulated seconds. Of 14,460 updates, one
took 52.5 ms. Median, p95 and p99 were 1.1, 2.4 and 4.6 ms. Two browser
tasks reached 50 ms, peaking at 59 ms. In a separate 62-frame moving
sample with four shots and a reload, two CPU submissions reached 50 ms.
The median was 19.4 ms and the peak was 139.5 ms. The program count held
at 168. Presentation on software WebGL took seconds per frame even at
512 × 288. CPU update times cannot predict frame rate on a graphics card.

Two more runs at `237e85e` started fresh Chromium sessions with Low,
FastRender, 15 bots and the default 10,860 updates. Each ran the
Tideway movement and firing route for 181 simulated seconds after a
real WebGL load. Continuous rasterization was off. The first run
overlapped the end of a Node test suite. No other test suite ran
alongside the second.

| Measurement | Run 1 | Run 2 |
| --- | ---: | ---: |
| Distance | 653 m | 646 m |
| First 10 seconds, maximum | 39.5 ms | 36.5 ms |
| Median / p95 / p99 | 1.2 / 2.5 / 4.1 ms | 1.2 / 2.5 / 4.1 ms |
| Updates ≥50 ms | 3 | 1 |
| Browser play tasks ≥50 ms | 3 | 2 |
| Worst update | 100.1 ms | 67.6 ms |

The slowest updates came at 39.22 and 108.15 seconds. The first
included 71.2 ms in bot updates and the second 51.4 ms in world
physics. These phase measurements include scheduling delays. A separate
run with concurrent native-resolution renders and tests recorded 19
updates above the threshold, peaking at 622.4 ms. No run establishes
a guaranteed frame budget or a fixed 30-second cycle.

### Depot replay

Run `node tools/perf/actor_matrices.mjs --low --pacing` to time 1,200 updates
after 900 warm-up ticks at 60 Hz. The Control fixture uses 15 bots, actor
matrix traversals and a moving player with zoom transitions. It skips WebGL,
HUD drawing, sound and most effects. Use `--verify` in a separate run to
compare poses against forced matrix traversals. That extra work changes timings.

In a paired comparison of the bot changes in `bff7b49`, the rest of the game
was held at `c2a5984`. The two versions ran in alternating order (AB, BA, BA,
AB) on this shared Linux host. Each value below is the median of four runs.

| CPU update metric | Previous bot code | Revised bot code |
| --- | ---: | ---: |
| Median | 1.64 ms | 1.67 ms |
| 90th percentile | 2.50 ms | 2.38 ms |
| Mean of the slowest 120 updates | 6.99 ms | 6.40 ms |
| Animation track evaluations per 1,200 ticks | 668,324 | 611,354 |

The animation mixer now drops bot fades below 10⁻⁷ and skips exact duplicate
quaternion restores. The simulation finished 13–1 in both versions. Shared-host
timings varied considerably. Hardware FPS and GPU time remain unmeasured.

With `--medium --pacing`, a matched run with the scheduling change disabled
produced 56 simultaneous zoom and lighting draws. The revised schedule produced
11, with 311 zoom draws in both runs and 139 versus 138 lighting faces within
the fixed window. A separate sustained-zoom check over 2,101 updates kept
1,041 zoom draws and 244 faces while moving all 238 overlapping faces off the
zoom frames. Immediate lens refreshes during transitions can still coincide.
Normal software rendering turns the lighting probe off. Particle culling
separately checks each active camera, with regressions for stretched sparks,
atlas warm-up and buffer uploads after skipped draws.

## Match interruptions

Three consecutive exceptions in the animation callback open **Game interrupted**.
The first failed stage and stack are visible in **Error details**, even when a
different error occurs during cleanup or resume. The stack stays local. The
separate WebGL context-loss and startup-timeout screens still require a reload.

One Chromium run of 4,920 updates with 502 shots and another of 3,600 updates
with 398 shots, active audio and intermittent rendering completed without an
exception. They did not reproduce the original player report.

Controlled reproductions found several ways the old loop could persist.

* A non-finite pointer sample contaminated the camera. Web Audio then rejected
  its orientation on every update, including a zero-time resume. Invalid input
  is now rejected at collection. A test bypassing that filter forced an invalid
  pitch. Retry restored the same live match, ammo and shot count for the next
  20 frames in Chromium with simulated pointer lock.
* Removing an ammo indicator or disabling the refill animation could throw on
  each HUD update. Both cases now complete without exceptions.
* An exception partway through a timed event or contact could dispatch it again.
  The event is now retired, the original exception remains observable and
  pending range scores can settle.

Run `node --test tools/perf/frame_{events,recovery}.test.mjs tools/qa/{hud_feedback.test,pointer_motion}.mjs` in Bash to check these paths.

## Performance budgets

The default **High** preset targets these limits in a typical 960×540 view, including shadows.

| metric | budget |
|---|---|
| draw calls / frame (all passes) | **≤ 400** |
| triangles / frame (all passes) | **≤ 1.2 M** |
| load to menu (fast connection) | **≤ 20 s** |
| frame rate | stable 60 fps on a mid-range GPU |

Low/Medium must be meaningfully cheaper (see *Quality presets*).

## Tools

* **`src/render/Perf.js`** (exposed as `window.__perf`, created in `Game.init`):
  * `const frame = await __perf.capture({ detail: true })` captures costs by pass on the next rendered frame. The passes include
    `world`, `shadow`, `ao_transparency` (N8AO's transparent re-render), `viewmodel`, `pip_scope`, `vm_light_probe`,
    `post_*`. With `detail: true`, every draw is attributed to `pass | owner | object`
    (`__perf.constructor.summarize(frame.objects)`).
  * `__perf.census()` returns scene counts by owner (`level`, `ambience`, `effects+viewmodel`, `bots`): meshes, instances,
    draw items, triangles, in-view, shadow casters, lights, materials. Owners are tagged in `Game.init` after each phase.
    `inView` and `inViewTris` use the main camera layers and each object's frustum test. Earlier estimates could
    include shadow-only meshes and offscreen effects. Use `capture()` for actual submissions.
  * `__perf.top(n)` returns the biggest geometries (tris x instances) and textures (texels).
  * `__perf.loadTimeline()` returns init phase marks (`renderer → physics → assets loaded → level built → ambience → navmesh →
    shaders compiled`) plus a per-resource fetch timeline (Resource Timing).
  * After a hitch, run `console.table(window.__perf.stalls)` for the last 16 live intervals of at least 50 ms,
    oldest first. Each row belongs to the frame that just finished. `updateMs` and `renderMs` measure main-thread
    elapsed time before and during render submission.
    Scope and probe draws submitted from the first-person update contribute to `updateMs`. `gapMs` measures the wait until the next animation callback.
    The gap can include browser scheduling and GPU backpressure. Use the benchmark's GPU timers to isolate GPU work.
    Check `renderScale`, `resized`, `programs` and `programDelta` for coincident resolution or shader changes.
    Pauses, hidden tabs, benchmark runs and fixed-step or render-skipping QA interrupt sampling. See the
    [live diagnostics](#live-diagnostics) for local downloads and the separate worker record.
* **QA job** `tools/qa/suites/perf_profile.json` runs `perf_profile.script.js` at 320×180.
  Match the internal resolution when comparing counts because render height changes the
  geometry selected for props and the sedan. Views include the courtyard, sun, warehouse,
  containers, office, zoom and a second courtyard pass with `window.__perfLegacy = true`
  to compare the old shadow-map behaviour.

      node tools/qa/submit.mjs perf tools/qa/suites/perf_profile.json

* **`src/render/Lod.js`**: runtime LOD built on meshoptimizer's simplifier (`three/addons/libs/meshopt_simplifier`,
  WASM, ~100 ms for 100k tris; Game.init awaits `lodReady`):
  * `simplifiedGeometry(geo, maxTris, error)` returns an index-only simplification. It shares all vertex attributes
    (skinning, UV seams), so it drops into a SkinnedMesh unchanged. Cached per source.
  * `simplifyObject(root, maxTris)` applies a whole-object budget.
  * `rigidLodTemplate(src, maxTris, error, drop)` builds a cached third-person LOD of a rigid model: simplified, with
    parts merged per material.
  * `addMergedShadowProxy(root, maxTris)` creates **one** simplified shadow-only caster for a multi-part object
    (rigid, or skinned parts sharing bones). The visible meshes stop casting.
  * `DistanceLod` swaps geometry by `distance * tan(fov/2)` (zoom-aware) with hysteresis.
  * Shadow-only layer (`SHADOW_PROXY_LAYER = 3`): three tests shadow casters against the *viewing* camera's layers
    after the main render list is built. `installShadowProxyLayer(renderer)` enables the layer only for the duration
    of `shadowMap.render`.
* **`__perf.cpuProfile(frames, render)`** gives main-thread ms per frame per subsystem (bots AI, Character, HUD,
  viewmodel, physics, ambience, …) at a fixed 60 Hz step. Run `tools/qa/suites/perf_cpu.json`.
  Both character rigs and inventory slots are tracked across swaps. Timings overlap.
  Character updates include ordinary pose sampling. Visibility can also trigger a pose
  update when a bot comes out of cover. Avoid adding these rows together.
* **`tools/perf/compress_textures.py [--delete] [--max N]`** converts PBR JPGs to WebP (q88, normal maps q90).

## Findings (baseline, before this pass)

Measured by the QA runner (SwiftShader/llvmpipe), one frame at High: **~1600 draw calls / 3.5 M tris**, load 48–100 s.
See the *Results* table for per-view numbers.

1. **The shadow map was rendered 3–4x per frame.** `shadowMap.autoUpdate` re-renders every shadow map on *every*
   `renderer.render(scene)`: the world pass, N8AO's two transparency passes (`transparencyAware` auto-detected), and
   the PiP scope. Shadow pass cost: ~170 calls / 735k tris, each time.
2. **Bot guns were full first-person assets.** `ak47.glb` alone is **97k tris** across 11 meshes. Every bot drew it in
   the world pass *and* the shadow pass, with `frustumCulled = false`. With 10 bots that is ~2M tris.
3. **Bots: 11 skinned parts (later 7 on soldier_tac) per body.** Each part was its own shadow draw. Full detail at any
   distance.
4. **The viewmodel light probe** (added during this pass) rendered the *whole* scene into one 32 px cube face every
   frame: 150–310 calls / 0.75–1.08M tris, as much as the main world pass.
5. **Props**: one InstancedMesh per prop part with a bounding sphere around *all* instances, so it is never culled and
   always draws every instance at full detail in world and shadow passes (crate ~87k, cardboard ~77k tris per pass).
6. **Load**: 50.6 MB of level PBR textures as high-quality JPEG (1–2 MB each at 1K), a 5.7 MB single JS chunk, the
   3.1 MB / 85k-tri UH-60 loaded before the menu, and ambience loading duplicate .gltf copies of three props with JPGs.
7. Point lights: 12 in the main scene (4 level interior, 3 fire, 1 flare, 4 muzzle-flash pool). Every lit fragment
   loops all of them, even at intensity 0.

## Fixes

| # | change | where | effect |
|---|---|---|---|
| 1 | Shadow maps render **once per frame**: `autoUpdate=false` + `needsUpdate=true` before the composer. | `Renderer.render` | -2 to -3 shadow passes per frame (scope, AO transparency) |
| 2 | Sun shadow-map size per quality (Low 1024 / Medium 2048 / High+ 4096), applied live from the menu. | `Renderer.applySettings`, `Level.setupEnvironment` | Low/Med cheaper; High unchanged |
| 3 | Bot gun: cached third-person LOD (≤ 3k tris, error 0.6%), SpareMagazine dropped, parts merged per material, normal frustum culling, merged shadow proxy (≤ 600 tris). | `Character.attachWeapon` + `Lod.rigidLodTemplate` | AK: 97k → ~5k tris, 11 → ~4 draws, 1 shadow draw |
| 4 | Bot body: one merged, simplified skinned shadow proxy (≤ 2k tris) instead of 7–11 shadow draws. Tiny rigid parts (eyes) no longer cast. | `Character` ctor + `Lod.addMergedShadowProxy` | bots shadow: ~10 → 2 draws per bot |
| 5 | Bot body distance LOD: ~30% mesh beyond `d*tan(fov/2) > 24` (~20 m at hip FOV; zoom-aware). | `Character` + `Lod.DistanceLod` | bots in view: ~30k → ~9k tris each |
| 6 | Props → `BatchedMesh` per part: still one (multi-)draw, but per-instance frustum culling (main, scope, shadow cameras) and a per-instance ~30% LOD beyond `d*tan(fov/2) > 28`. | `Level.finalizeProps` | prop tris scale with what's visible |
| 7 | Light probe draws only static level geometry, sky and lights (layer 4), one face every 2nd frame (High) / 4th (Medium), far 30 m. | `ViewModel` (viewmodel owner) | ~1M → ~100k tris, amortised |
| 8 | PiP scope RT per quality (256/384/512/768). It only renders while ADS (already the case) and is skipped on QA sim-only frames. | `ViewModel` | |
| 9 | Muzzle-flash light pool: 2 on Low, 4 otherwise. | `Effects` | -2 point lights on Low |
| 10 | Level textures JPEG → WebP at the same resolution: **50.6 MB → 13.7 MB** (normal maps q90, mean angular error ~4.5°, equal to a q90 JPEG re-encode). | `public/assets/textures`, `Assets.materialSet`, `Materials` | download -37 MB |
| 11 | Vite: vendor split into `three`, `postfx` (postprocessing + n8ao), `rapier`, `nav` (recast), plus game code (~400 kB). Separately cacheable chunks that load in parallel. | `vite.config.js` (`codeSplitting.groups`) | |
| 12 | UH-60 lazy-loaded after the menu (primitive heli as fallback), heli casts no shadow, burnt car uses a merged shadow proxy, ambience reuses the level's prop GLBs (ambience owner). | `Ambience`, `Flyover`, `Fires` | -3.1 MB before menu |
| 13 | Level: GroundedSkybox 96 → 48 segments, props re-simplified (level owner). | `Level` | |
| 14 | Props: shadow-only LOD (~12%, 2% error) chosen in `onBeforeShadow`; main-camera LOD in `onBeforeRender`, both chained in front of BatchedMesh's own culling hooks. | `Level.finalizeProps` | prop shadow tris roughly /3 |
| 15 | Bot occlusion culling: 6 rays per bot against thick static boxes only (fences, glass and grates never occlude). Hidden after 2 blocked frames; the merged shadow proxy keeps casting. | `render/Occlusion.js`, `Game.update` | ~15 draws saved per hidden bot |
| 16 | Point-light pool: every logical PointLight moves to a non-rendered layer, and N physical lights (Low 3 / Med 4 / High 6 / Ultra 8) mirror the most relevant lit, in-frustum ones. Fixed count, so no recompiles; fade-out 0.12 s. | `render/LightPool.js`, `Game` | lit-fragment light loop 12+ → ≤ 6 |
| 17 | Sun shadow map primed at init (`Renderer.primeShadows`), and a quality change no longer disposes it. Fixes `GL_INVALID_OPERATION ... sampler type` (three r186's array shadow sampler falls back to a compare-less empty depth texture). | `Renderer`, `Game.init` | correctness |
| 18 | Dynamic resolution (coordinator's `_updateDynRes`) made vsync-aware and oscillation-free: step down on misses; after 3 s at refresh rate, probe +5%; a failed probe is undone, its scale becomes a ceiling, and the next probe waits 4 s → 8 → … → 60 s. | `Renderer._updateDynRes` | converges; recovers after load drops |
| 19 | First-boot quality from the GPU tier (`WEBGL_debug_renderer_info`): Apple Silicon and integrated (Intel/UHD/Iris, Radeon iGPU) → Medium + FSR Balanced, software/mobile → Low + FSR Performance, discrete → High + FSR Quality. Applies only until the player picks a quality / upscaling mode (`settings.qualityAuto`, `upscalingAuto`). | `Renderer.autoQuality`, `Menu` | |

## Results

(QA runner, High, warm page; `calls / tris` for the whole frame including shadow, AO, viewmodel, PiP, post.)

Per-pass capture (`perf_profile`, fresh page, warm frame first). The light-probe frames (every 2nd frame on High)
add about 35 calls / 105k tris on top of the numbers below.

| view | baseline (20:24, before) | after (job `1791484000041_perf_profile`) | shadow pass | PiP scope |
|---|---|---|---|---|
| courtyard | 788 / 3.11 M | **343 / 1.01 M** | 36 / 349k | – |
| looking at sun | 609 / 2.26 M | **363 / 0.89 M** | 35 / 346k | – |
| warehouse | 840 / 3.29 M | **249 / 1.06 M** | 34 / 343k | – |
| containers | 766 / 3.04 M | **252 / 0.92 M** | 35 / 346k | – |
| office | 604 / 2.28 M | **259 / 0.88 M** | 34 / 343k | – |
| scope ADS (SCAR, ACOG) | – | **356 / 1.37 M** (over on tris) | 35 / 346k | 101 / 346k |

Full-res 960x540 screenshot job `tools/qa/suites/perf_visual.json` (`1791484000040_perf_visual`), renderer.info after one
frame: courtyard 318 / 0.98 M, sun 358 / 0.87 M, warehouse 249 / 1.03 M, containers 332 / 0.98 M, office 256 / 0.85 M,
bot close-up 187 / 0.56 M, bot far 329 / 0.81 M, scope 258 / 1.01 M.

Shadow pass: ~170 calls / 735k tris x 3–4 renders per frame → **35 calls / ~345k tris x 1**.

Load (QA runner, contended llvmpipe, local server): 48–100 s → **13–23 s to menu**. Init marks for the last run:
assets 5.9 s → level built 10.0 s → ambience 10.4 s → navmesh 10.8 s → shaders 12.7 s. Network payload before
the menu: JS 6.5 MB (split into 5 chunks; rapier's base64 WASM is 4.2 MB of it), HDR 6.3 MB, GLB 36.6 MB (30 MB of it
FP rigs, see open items), WebP 23 MB, audio 1.2 MB.

CPU (`perf_cpu`, live TDM, 11 bots fighting, fixed 60 Hz, container CPU): **game.update 2.75 ms/frame**. Bots AI
1.1 ms, Character animation 0.8 ms, HUD 0.37 ms, viewmodel 0.30 ms, physics 0.28 ms, ambience 0.21 ms, player 0.12 ms,
occlusion 0.11 ms, nav 0.10 ms. Expect 2–3x on a mid laptop (~6–8 ms). Render submission (~340 draws plus 34 post
passes) is the other main-thread cost.

### Open items at the end of round 1 (status as of round 3)
* FP rigs (`models/fp`): 30 MB, `ak47` 130k tris, arm textures duplicated, no meshopt. **Done in round 2**: 15.7 MB
  for all ten, meshopt-compressed, AK decimated, arm maps shared, only the loadout's rigs load before the menu.
* Scope ADS over on tris (1.37 M). **Done in round 2**: 0.54 M (PiP every 2nd frame on Medium/Low, PVS, cached shadows).
* `models/weapons/ak47.glb` (97k tris) as the viewmodel fallback. **Moot**: every weapon has an FP rig now; the
  `models/weapons/` guns only load if a rig is missing from `models/fp/manifest.json`.
* QA warm pages: `FPCamera.fovCurrent` could carry a huge value between jobs (seen 2e33). perf jobs still use
  `fresh: true`.

## Quality presets (what each level costs)

| | Low | Medium | High | Ultra |
|---|---|---|---|---|
| pixel ratio cap (internal, with FSR) | 0.75 | 1 | 1.5 | 2 |
| automatic upscaling by preset | FSR Performance | FSR Balanced | FSR Quality | Off |
| sun shadow map | 1024, 1-tap PCF | 2048 | 4096 | 4096 |
| N8AO | off | Low, half-res | Medium, half-res | High, full-res |
| bloom mip levels / god-ray samples | 4 / off | 5 / 32 | 7 / 48 | 7 / 48 |
| PiP target ceiling (steady refresh) | 256 (every 2nd frame) | 384 (every 2nd frame) | 512 | 768 |
| viewmodel light probe / viewmodel sun shadow | off / off | 1 face per 4 frames / 512 | 1 face per 2 frames / 1024 | 1 face per 2 frames / 1024 |
| physical point lights (`LightPool`) | 2 | 4 | 6 | 8 |
| material unify pass | lite | full | full | full |
| ambience particles / rain | 0.4x / 500 | 0.65x / 2200 | 1x / 4000 | 1.25x / 6000 |

Most rendering features come from `QUALITY_PRESETS` in `src/render/Renderer.js`. Choose **Auto** to
restore the GPU tier. Any explicit upscaling choice is preserved. Apple Auto disables both foreground
probe and shadow. Software rendering skips the probe even with a manual quality setting.
On software Auto Low, all FSR modes cap canvas density at one output pixel per CSS pixel
on each axis. The Video panel shows **Software limit 1×** when it applies. Choosing
a manual quality preset restores normal density. FSR Off has its own scale control.
Particle scale and density come from `Ambience.js` and `Weather.js`. Weather changes
on the next update. Texture resolution changes require a reload when the settings notice appears.

The menu benchmark runs between matches and uses temporary settings. Press Escape to cancel,
including while waiting for assets, compilation or a frame. Hiding the tab also interrupts it.
If the graphics context is lost, the benchmark releases pending waits and leaves the reload
dialog in control. Each step submits its two scene compiles with the HDR buffer bound, then
restores the previous target, face and mip level immediately, before waiting for the results.
Camera fields and display limits are documented in [First-person framing](FP_FRAMING.md#2-camera).

## Rules for new content

* **Repeated props** go through `Level.prop()` (BatchedMesh, culled, LOD'd). Never add per-instance `Mesh`es.
* **Multi-part movers** (characters, vehicles, guns) get `addMergedShadowProxy(root, budget)`, i.e. one shadow draw.
* **Heavy GLBs**: ≤ 15k tris for a hero prop, ≤ 5k for scattered props, ≤ 3k for third-person guns. Use
  `npx gltf-transform weld` + `simplify --ratio R --error 0.002`, or the runtime `Lod.js` helpers.
* **Textures**: 1K for props and surfaces, 2K only where it matters (ground, hero weapon). WebP, not JPEG
  (`tools/perf/compress_textures.py`).
* **Anything that renders the main scene from another camera** (probes, mirrors, scopes) must use a layer subset,
  render at a reduced rate, and never update shadow maps (`autoUpdate` stays false; `Renderer.render` owns `needsUpdate`).
* **Point lights**: every one costs every lit fragment. Pool them, keep the count fixed (changing it recompiles
  programs), and scale the pool by quality.
* Non-critical assets (flyovers, distant spectacle) load **after** the menu shows.
* Check with `perf_profile` before and after.

## Round 2: bake, cache, amortise, occlude

### Baked / cached (shipped as assets, or cached client-side)
| what | how | tool / file | effect |
|---|---|---|---|
| Navmesh | Recast navmesh serialised (`exportNavMesh`) and imported at boot when the FNV hash of `level.navGeos` matches; otherwise built as before | `node tools/perf/bake_nav.mjs` → `public/assets/nav/level.{bin,json}`; `Navigation.loadBaked` | 280 ms build → ~90 ms import |
| PVS | 4 m cells x 3 storeys; 15 eye points per cell ray-test samples on every level zone + prop instance; only thick static boxes occlude; each cell is dilated with its 8 neighbours (conservative) | `node tools/perf/bake_pvs.mjs [--jobs 6 --prio]` (runs in-game through the QA runner, ~20 s per job) → `public/assets/pvs/level.json` (90,238 bytes, 372 targets, 1,275 unique rows); runtime `src/render/Pvs.js` | culls hidden zones and prop instances; disables itself on a level-hash mismatch |
| Static sun shadow | Static casters (consolidated level + props) are drawn into the 4096 map **once**, and the depth is cached in a private RT. Each frame: three clears → a zero-draw "blitter" (first in traversal) `blitFramebuffer`s the cached depth back → dynamic casters draw on top. Re-bakes on resize or quality change. Same single map, so no shader changes | `src/render/ShadowCache.js` | shadow pass 35 calls / ~345k tris → ~33 calls / ~100k tris (only dynamic casters); pixel-identical (`perf_shadowcache.json` A/B) |
| Runtime LODs | meshopt results are persisted to IndexedDB, keyed by a content hash (positions + index + budget) and reused on later boots | `Lod.lodCacheLoad/lodCacheSave` | ~310–430 ms of simplification skipped from the 2nd boot on (verified: 86 entries stored) |
| Shaders | `compileAsync` (KHR_parallel_shader_compile) for both scenes during loading | `Game.init` | prepares programs before the menu, but some first-use queries still occur in play |

### Amortised
* Bots (bots owner): perception/LOS ~8 Hz staggered, decisions 0.4–0.6 s, path requests only on target change or a 1.5 s repath. Animation rate-LOD by k=dist·tan(fov/2), off-screen and occluded. IK is skipped when off-screen or occluded.
* Bot occlusion: visible bots are re-tested every 2nd frame (alternating halves), hidden bots every frame, so a bot is never drawn late.
* Light pool: selection every 3rd frame, or immediately when a light turns on (muzzle flash). Values and positions are copied every frame.
* Prop LOD distances: recomputed every 3rd frame.
* At this stage the minimap drew at 15 Hz. The current version caches the static layer and updates heading every frame.
* Ambience (ambience owner): fires beyond 40 m or out of frustum tick every 3rd frame; DistantBattle smoke sim/sort every 2nd frame.
* The scope refreshes every second frame on Medium and Low while stable, on first visibility
  and when projection scale differs by more than 5% from the previous capture. Output height and
  foreground FOV can reduce its dimensions below the preset ceiling.
* FP rigs (FP art lead): only the loadout's primary and secondary load before the menu, the rest in the background. AK decimated 110k → 33k. Arms maps are shared. `MeshoptDecoder` is enabled in `Assets` for meshopt-compressed GLBs.

### Level zoning (for culling)
`Level.finalize` groups each material by zone. The warehouse, office and shed use `I0`–`I2`. Both transfer hall
wings share `I3` so a shared material can draw once. Separate lighting, fog and weather bounds keep the road
between them outdoors. Exterior pieces use `E` and spans over 30 m use the global zone `G`.
A first attempt with a 24 m grid produced 369 chunks and 1000+ draws.
Exterior splits cost more draws than they save, so the exterior is one zone.

### Bugs found and fixed this round
* **Two tiny GLB glasses with `KHR_materials_transmission`** (generator gauge, hanging-lamp glass) made three render
  every opaque object a second time into a transmission buffer **every frame**, which doubled world-pass draw calls. `Assets.model` now converts
  transmission to plain alpha glass.
* Dynamic resolution ran during the 1-fps headless page load, ratcheted down to 85%, and stayed there in QA shots
  ("chunky" viewmodel). It's off and reset to 100% under `navigator.webdriver` / `__qaFixedDt`.
* PVS/nav fallbacks log with `console.info` (no warnings). The baked files are shipped, so there are no 404s.

### Results (fresh page, High, warm frame first; calls / tris incl. shadow, AO, viewmodel, post)

| view | round 1 end (`…041`) | round 2 start (`…050`) | **now (`…064`)** |
|---|---|---|---|
| courtyard | 343 / 1.01 M | 217 / 0.76 M | **181 / 0.24 M** |
| sun | 363 / 0.89 M | 441 / 1.37 M | **368 / 0.70 M** |
| warehouse | 249 / 1.06 M | 247 / 1.01 M | **222 / 0.40 M** |
| containers | 252 / 0.92 M | 325 / 1.00 M | **244 / 0.37 M** |
| office | 259 / 0.88 M | 259 / 0.84 M | **213 / 0.38 M** |
| scope ADS | 356 / 1.37 M | 375 / 1.33 M | **314 / 0.54 M** |

Full-res 960x540 screenshot run (`…066_perf_visual`): courtyard 280 / 0.45 M, sun 230 / 0.35 M, warehouse 214 / 0.42 M,
containers 216 / 0.45 M, office 211 / 0.37 M, bot close 179 / 0.29 M, bot far 205 / 0.34 M, scope 221 / 0.44 M.

Shadow pass: 35 / ~345k → **~33 / ~100k** (static depth cached; only dynamic casters drawn).

PVS popping check (`perf_pvs_check.json`): 23 positions strafing past the warehouse door, along the office front and
across the warehouse interior, each rendered with the PVS off and on. Pixel diffs show only HUD/killfeed/viewmodel
sway; no geometry differs.

CPU (`perf_cpu`, live TDM, 60 Hz step): game.update **2.86 ms/frame**. physics 0.39, viewmodel 0.29, ambience 0.25,
occlusion 0.19, player 0.14, HUD 0.10 (was 0.37), nav 0.08; bots ≈1.3 ms for 11.

Load (shared llvmpipe runner, fresh page, contended): 18.8–28.6 s to menu (**init done in 9.2 s** in the cleanest
run: assets 3.9 s, level 4.9 s, ambience 5.3 s, navmesh 5.5 s (baked), shaders 9.2 s).

### Not done this round (and why)
* **Baked AO / lightmaps / irradiance grid:** this needs a lightmap-UV + raytrace bake pipeline for the procedural
  level, so it's a project of its own. N8AO already runs half-res on High. The viewmodel light probe now renders only static
  level geometry (layer 4), one cube face every 2nd frame (~35 calls / 100k tris on those frames). It's the obvious
  consumer of a baked irradiance grid later.
* **Separate tight dynamic cascade:** with the static map cached and blitted, dynamic casters cost ~33 calls /
  100k tris. A second cascade would add a second shadow sampler to every lit material variant for little gain.
* **GPU occlusion queries:** the PVS plus the bot ray-occlusion covers the static map. Queries add a frame of latency
  (popping) for small extra gains.

### QA confirmation (QA lead, job `1791516320967_qa_e_keyart`, 960x540 full quality, fresh load)
sun 278/387k · courtyardN 257/404k · dock 203/375k · warehouse 206/414k · warehouse_rev 214/493k · catwalk 259/432k ·
office1 201/372k · office2 222/417k · containers 287/476k · ruins 202/359k · ruins_wall 219/382k · perimeter 163/239k ·
tower 187/306k · lane 261/402k. All 14 views are under 400 calls / 1.2 M tris. Fresh load 18.6 s, zero console errors or warnings,
dynamic res 100%, no visual regressions.

## Round 3: resolution scaling, adaptive quality, measurement

| what | where | notes |
|---|---|---|
| **FSR 1 upscaling** (EASU + RCAS, FP32 GLSL port of AMD `ffx_fsr1.h`, MIT). Modes Quality 0.77 / Balanced 0.67 / Performance 0.5 / Dynamic of the output size. The world and post chain run at the internal size; EASU upscales after SMAA, RCAS sharpens (Settings → Sharpness). | `src/render/Fsr.js`, `Renderer` (`UPSCALING`) | At 100% EASU is skipped. RCAS stays on when FSR is selected. |
| **CAS sharpening** with upscaling off (same Sharpness slider; a little stronger while dynamic resolution has dropped). | `Renderer` | |
| **Dynamic resolution**: either the *Dynamic* upscaling mode or the *Dynamic resolution* option on top of a fixed mode. Floors: 50% of the output with FSR (33% at effective output ratios of 1.5 or higher), 55% without. Off under QA / webdriver. | `Renderer._updateDynRes` | see fix #18 for the control loop |
| **Adaptive quality**: while `qualityAuto` and `adaptiveQuality` are on, < 30 fps over the first ~8 s of live play (after 2 s grace) or any later 10 s window steps one tier down (`ADAPTIVE_STEPS`: AO → god rays → shadow map → probe → bloom → render scale) with a toast. Never steps back up; the level persists; a manual quality pick resets it. Off in QA and during the benchmark. | `src/render/Adaptive.js` | |
| **Graphics benchmark** in Settings → Video | `src/render/Benchmark.js` | Five views per step compare individual features and groups. Reports mean, median, p95, p99 and maximum intervals, counts above 50 and 250 ms, the three slowest frames, CPU and GPU time, draws and program count. Incomplete views are flagged. Run `await __bench.run(__game, { framesPerView: 30, steps: [0, 3] })` to sample 150 frames per step. |
| **GPU timers** per pass (`EXT_disjoint_timer_query_webgl2`, non-blocking, off by default). | `src/render/GpuTimer.js` | used by the benchmark |
| **Upload ring** (opt-in, off by default): ring-buffers bone / BatchedMesh indirect data textures so Apple / ANGLE-Metal never rewrites a texture the GPU is still reading. | `src/render/UploadRing.js` | A/B step in the benchmark |
| **Physics step-skip**: `world.step()` is skipped while no dynamic bodies exist (the player is a KCC; all queries read collider poses directly); one step still runs after colliders change. | `src/core/Physics.js` | ~0.3–0.7 ms/frame saved |

## Depot revision, December 2026

### Cold start and live stalls

The biggest synchronous delay was inside WebGL. In a cold Chromium session the first shadow
pass spent 3.05 s in a single program log request. Later views triggered more links and texture
uploads. The loader now prepares the linear HDR scene and both foreground slots, initializes
textures in batches, and draws the first frame before play. A detached scene precompiles five
depth variants once with the active lights. The five program references live for the renderer's
lifetime. A change of preset or lighting after startup can still select different programs.

Texture uploads for optional bot equipment are limited to the active roster. Software graphics
use a 1024-wide image for indirect lighting instead of 2048. This reduces that filtered map from
24 to 6 MiB at the cost of some glossy detail. The visible sky keeps the original resolution.
Fence polls yield to the loading UI and have a deadline. A synchronous driver call can still
block JavaScript. The menu and solo practice can launch without waiting for the other bot models.
Optional audio can finish in the background. The model manifest and optional animation metadata
start together. Both requests have five-second deadlines that cover stalled response bodies.
With both requests stalled in a local HTTP test, fallback assets started loading after 5.01 s.
An invalid optional visibility table keeps all geometry available. A 30 s match-start deadline releases the menu
if its assets stall. Escape or hiding the page cancels that launch.

#### First-use trace

Chromium 156, SwiftShader, local production builds, 478×269 output, Medium, Balanced at 320×180,
team deathmatch with 15 bots, VSS and P226. Each fresh session ran two trips through five views
with a turn, zoom and both slot changes. The diagnostic manually submitted 48 updates at 1/15 s
of simulation each, suppressing automatic game updates. The elapsed interval spans the first
submission through the last return, including 47 intervening callback waits. It excludes boot,
initial match setup and any remaining GPU work after that last submission.

| Trace | Before preparation | With scene preparation | With depth variants, run 1 | With depth variants, run 2 |
| --- | ---: | ---: | ---: | ---: |
| Last loader mark, seconds | 14.62 | 27.41 | 19.59 | 23.89 |
| New program links in play | 44 | 5 | 0 | 0 |
| First game update including rendering, ms | 7,098 | 200 | 63 | 69 |
| Slowest game update including rendering, ms | 7,342 | 1,184 | 69 | 335 |
| Longest gap until the next callback, ms | 5,158 | 5,154 | 2,677 | 2,212 |
| Elapsed through 48 submissions, seconds | 52.04 | 40.84 | 27.40 | 29.11 |
| Texture count at end | 436 | 476 | 470 | 458 |

The original loader mark ended at shader compilation. Later marks include the first draw.
The longer load and higher texture counts are tradeoffs. The second stage still spent 1,019 ms
in a shadow program log request on frame 24. Both final runs stayed at 140 programs throughout.
The machine was shared, instrumentation differed slightly and bot equipment was randomized.
These are small samples on a software renderer. They establish neither desktop FPS nor a fix
for a permanent freeze. In a separate live match, 24 intervals with completion markers showed
one or two outstanding submissions at the following callback. Around 95% of elapsed time was
between a frame ending and the next callback. This cannot separate GPU execution from browser
scheduling, and the marker count did not keep growing.

For follow-up checks use [the paced runner](../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser)
and `tools/qa/suites/perf_first_use.json`. It uses the current defaults, separates setup time,
and adds eight unrendered ticks between trips so that both zoom sequences start fully equipped.
Verify the slot, state and zoom samples on each trip. In a separate High 6v6 test at native
478×269, the usual uncapped runner spent 33.31 s inside updates and 0.17 s in callback gaps.
The paced runner spent 1.46 s inside updates and 34.23 s in gaps. Uncapped submission can move
a long wait inside JavaScript. Compare both parts and keep the browser flags identical.

#### Match launch and texture uploads

The first-use replay now attributes WebGL image uploads to the matching bot
model and records a 25 ms page timer through match setup. The longest timer
gap includes both ends of the interval. A short launch can finish before
the first callback. A timer gap measures the opportunity for other page
work, and cannot predict input latency or when a frame reaches the screen.

The two initial Low runs used 478×269 output and a 239×135 internal view.
In the 25-image case, 739 ms of the 978 ms launch was inside WebGL uploads.
The 37-image case spent 1,044 ms of 1,179 ms there. Neither allowed a timer
callback. With the original images and batched preparation, the 25-image
case gave the page ten timer callbacks with a 196 ms maximum gap. A different
ordering of the same 37 images allowed 15 callbacks and a 314 ms maximum gap.

During pre-match setup the game yields after 6 ms of texture work or, on
software rendering, 8 MiB of newly allocated RGBA8 base levels. An individual
driver call can exceed either threshold. The simulation waits for setup.
Escape, hiding the page or the original 30 s deadline can abandon the
roster and release navigation agents. Holding a movement key through Play
still works. Completed taps and mouse motion during preparation are cleared.
A warm launch with no expensive uploads can still complete synchronously.

On Low and automatic Medium boots, asynchronous bitmap resizing limits
unselected rigid bot models to 256 px and 512 px respectively. Preparation
stops at the first active use of a model. Early Play or missing browser
support can leave some maps at original size. Shared sleeves, the selected
pair and other presets retain their normal resolution. Switching presets
in the menu does not rebuild the asset cache. The smaller maps can soften
details close to a bot. The decoded originals stay available. Extra decoded
copies for all seven families can cost up to 11.25 MiB on Low and 42 MiB
on automatic Medium. Selecting a model restores its originals for everyone using it,
releases the compact copies and prevents reallocation on subsequent rounds.

In four fresh Chromium pages on one SwiftShader worker the same build used either
the original maps or the Low copies. The diagnostic set the cap before boot
and reset the random seed to 11245 at roster creation. All four launches
used the same 15 bots, VSS and P226, and uploaded 37 images.

| Run order | Estimated RGBA8 base levels | Time in WebGL image calls | Launch | Longest gap during launch |
| --- | ---: | ---: | ---: | ---: |
| Original | 139 MiB | 975.4 ms | 1,194.1 ms | 350.1 ms |
| Low | 9.25 MiB | 3.1 ms | 132.0 ms | 132.1 ms |
| Low | 9.25 MiB | 3.1 ms | 116.6 ms | 116.6 ms |
| Original | 139 MiB | 513.6 ms | 714.5 ms | 158.3 ms |

Timing starts after boot and stops before the first display. It includes
synchronous driver waits but does not wait for all GPU work to finish.
Bytes are estimates from image dimensions. The first ten updates in each
run issued 2,506 draws and showed no change in the program count.
The first draw still allocated 32 additional Three textures. The two compact runs
still waited 2.02 and 2.03 seconds between callbacks. This result isolates
one launch cost and does not establish a frame-rate improvement or fix
a permanent freeze. Use [the paced runner](../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser),
compare the recorded rosters and exclude hidden launches and frames.

For automatic Medium run `tools/qa/suites/perf_first_use_medium.json` on
the paced runner. WebDriver keeps the requested preset on SwiftShader.
Check `launch.qualityAuto`, `launch.botTextureLimit` and the 37 attributed
images. For the same 15 bots, the estimated base-level RGBA8 uploads went
from 139 to 37 MiB. This excludes mipmaps and costs 34 MiB in additional
decoded copies for this roster. The two selected models and arms kept
their source dimensions. All three runs held at 139 programs.

| Automatic Medium, fresh page | Image calls | Match launch | Longest timer gap during launch |
| --- | ---: | ---: | ---: |
| Original bot textures | 1,055 ms | 1,317 ms | 463 ms |
| 512 px, first run | 405 ms | 570 ms | 279 ms |
| 512 px, verification run | 88 ms | 206 ms | 124 ms |

On verification, 3.58 s elapsed from the end of update 3 to callback 4
while the 25 ms page timer fired 144 times. That update included the first
scope refresh. Compare callback 0 to 7 with 24 to 31 to include delays
that shift between frames. The two windows took 8.65 and 4.20 s.
The two initial captures used additional instrumentation and different
live draw counts. Do not extrapolate these launch timings to play.

#### Late model shaders

On an ordinary 48-update Low replay the match took 131 ms to launch, then
update 2 took 4,374 ms before the first zoom. Shader queries of at least
4 ms accounted for 4,338 ms of that update. The program count rose by
four at update 2, one at 10 and two at 21. The original replay recorded
counts and elapsed time. Follow-up instrumentation also recorded each
new program key, its object and its camera.

The loader compiled the models present when the first actor pass began.
A model that finished streaming later could need a new world shader the
first time a bot entered view. In a test build we delayed optional downloads
by 3.85 seconds, kept the same roster seed and compared 24 updates in
Chromium with SwiftShader. All seven additions belonged to world props.
Both runs issued 5,727 draws with matching per-frame counts and input.

| Measurement | First pass only | With late shader preparation |
| --- | ---: | ---: |
| Page load | 18.502 s | 18.521 s |
| New programs during play | 7 | 0 |
| Longest update | 3,176.5 ms | 57.4 ms |
| Total time in updates | 5.030 s | 0.548 s |
| Total callback gaps after the first submission | 6.292 s | 9.153 s |
| Longest callback gap | 1.196 s | 1.972 s |
| First submission through last return | 11.324 s | 9.702 s |

These are single runs. The browser spent longer between callbacks in the
second run. The measurements exclude outstanding work after the last
return and cannot establish loader responsiveness, sustained FPS or the
cause of a permanent hang. Driver queries may block behind earlier work.

At the end of loading, the game now checks which missing models arrived.
It prepares their actual materials on detached clones under the world
lighting, without uploading images. Remaining models get another pass
after streaming completes and before starting a bot match. The range
skips that wait. An interrupted launch can retry. A driver without a
usable fence or parallel shader completion check can still defer work
to first display.

With a separate 16.5 s artificial download delay, seven programs were
prepared after the menu appeared. Play took 7.415 s including the rest
of streaming, with 256 timer callbacks and a 173 ms maximum gap. No new
programs appeared during 24 updates. This run had different draw counts.
A final 48-update replay with the 3.85 s delay confirmed only three source
groups had loaded when the first actor pass began. The extra seven programs
were ready before Play. All 48 updates ran with no further program additions.
The longest update was 55.9 ms. Of the 17.01 s from first submission to
last return, excluding the eight settling steps, 15.86 s went to callback
waits. The worst gap lasted 2.14 s with 86 timer callbacks. The tab stayed
visible. This is still a serious presentation delay on software rendering.
Three reported 38 net additional textures over five updates in the first
trip and no net change in any of the second trip's 24 updates. These
counters exclude settling and cannot rule out a leak over longer matches.

The artificial delays and shader tracing were confined to test builds.
Run `node --test tools/perf/{prepare_frame,match_wait}.test.mjs` to check
the delayed and interrupted paths without relying on network timing.

#### Late downloads in Range

We held eight unselected model files (12,858,176 bytes) immediately
before parsing, then released them together after the sixth of 30
rendered callbacks in solo practice. The fresh 478×269 child page used
manual Low and a 1/60 s time step in paced SwiftShader. The parent
page had already loaded, so the test shared caches and the GPU. It
simulates late arrivals, without measuring a cold network.

In the original replay, parser entry took 38 ms. All eight models were
available within 1.14 s. Preparing seven props for absent bots then
spent 246 ms synchronously, including 88 ms on one prop. The longest
gap in the capture preceded the release. A separate control held two
unused models outside the roster and saw its longest gap before release
as well.

Optional body and prop reduction now stops at the next batch boundary
during Range, including a pause. The menu or a request for a team match
resumes at the same batch. No timer polls while waiting. Downloads,
decoding and an explicit loadout edit can still run. Reproduce the
cancellation and retry path with `node tools/perf/bot_warmup.test.mjs`.

On the next browser replay, all eight models arrived. The first 30
draw counts matched frame by frame. No preparation batch ran during
practice, two pauses or three resumed draws. After leaving, all nine
batches ran once. All seven props and nine shader programs were ready
before the 15-bot roster spawned. The first team frame had 81 draws and
no WebGL errors. Launch took 5.59 s, including 858 ms for geometry and
4.65 s from roster creation to activation. The largest gap after release
rose from 771 to 1,261 ms on the two builds. These single runs verify
the placement of work and leave the cause of long waits open.

#### Slicing roster assembly

A cancellable launch from the menu builds both character models for each
bot, then deploys the bots in their original order. The game checks a 4 ms
budget between actors. A single actor can take longer. Once over budget,
assembly yields to the next animation callback, with a 32 ms timer fallback
if the browser stops delivering callbacks. Neither is a guaranteed deadline.
The first callback to arrive cancels the other. The match clock stays stopped
and the menu can cancel the partially built roster. Immediate restarts, the
built-in benchmark and direct calls without a launch signal keep the synchronous
path. Existing texture batches still run after assembly.

Run `perf_roster_slices.json` on a fresh manual Low page. In four paced
SwiftShader trials (478×269 viewport, 358×201 output), seed 11245 gave the
same 15 loadouts and order for 15 creation and 15 deployment calls. Each
burst measures the sum of elapsed times inside these calls, including any
scheduling or garbage collection delays. The baseline calls were synchronous.
The new fixture separates groups at the first timer or animation callback.

| Control launch | Groups | Largest group | Sum of bot calls | Start to activation |
| --- | ---: | ---: | ---: | ---: |
| Synchronous | 1 | 96.3 ms | 96.3 ms | 3.73 s |
| Synchronous repeat | 1 | 87.1 ms | 87.1 ms | 3.61 s |
| Sliced | 14 | 11.6 ms | 88.0 ms | 3.89 s |
| Sliced repeat | 15 | 7.5 ms | 76.1 ms | 4.06 s |

There were 13 and 14 animation callbacks between the first and last groups
in the sliced runs. This gave the page more opportunities to handle input
but increased total launch time. All four runs spent over 3.5 s between
the final bot call and activation. That interval includes graphics setup.

With `window.__qaRosterTiming = true`, a later fresh Low run took
2,696.9 ms to activate. Assembly spanned 275.8 ms. There were 54 texture
initializations, 34 new allocations and 4.1 ms of CPU submission time.
The 24×24 preview submitted 33 draws in 7.3 ms. Waiting for the existing
graphics fence took 2,374.9 ms, including earlier queued work. During
that wait the page delivered 91 timer ticks and 78 animation callbacks.
The game had yet to start. This measures a responsive loading screen.

A separate Chromium run triggered the launch controller from a timer,
first with one bot and no navigation agents, then with 15 bots and one
agent. Both attempts returned to idle with no bots. The next launch on
the same page reached 15 live bots. The Node tests cover Escape handling,
timeout, context replacement, stale callbacks and clearing partial rosters.

A delayed menu edit can also finish after Resume or Inspect. The shared
download continues, but the active pair stays in place. The next pause or
end-of-match menu retries the saved choice. See `menu_resume_loadout.test.mjs`.

#### First Range draw

The game prepares the target panel's mapped basic shader on a detached
mesh in the existing HDR compile. Three r186 includes the presence of
a position attribute in its program key. A zero-length attribute works.
Omitting it compiled a different variant and left the first-use delay
in place. The canvas and actual geometry still load only on Range entry.

For manual Low in paced SwiftShader, the first gallery draw took 234.2 ms
including 230.8 ms in log queries. With the matching shader ready, two
fresh pages took 0.5 ms each. One atlas upload still occurred in each
run. The first update went from 321.8 ms to 67.2 and 111.8 ms. From
Play through the sixth update and final fence, elapsed time was 2.95 s
before and 3.08 and 3.05 s after. That span did not improve on Low.

On Medium, two more programs first appeared when drawing foreground
shadows. The world depth programs use different lights. The loading
pass now compiles rigid and skinned depth materials with the foreground
lights and both selected rigs' actual morph attributes. This skips
configurations with foreground shadows off.

| Software Medium | First update | Program and shader log queries in first update | Gap after fourth update | Play through sixth update and final fence |
| --- | ---: | ---: | ---: | ---: |
| Gallery ready, first run | 3,794 ms | 3,547 ms | 598 ms | 7.63 s |
| Gallery ready, repeat | 3,209 ms | 3,066 ms | 1,583 ms | 9.00 s |
| Gallery and shadows ready, first run | 176 ms | 0 ms | 3,522 ms | 5.92 s |
| Gallery and shadows ready, repeat | 52 ms | 0 ms | 3,692 ms | 5.96 s |
| Also prepare double-sided rigid parts | 76 ms | 0 ms | 3,522 ms | 5.77 s |

These 478×269 tests waited for optional models and earlier GPU work
before entering practice. Each ran six native callbacks at a 1/60 s
simulation step. Medium submitted 115, 115, 115, 122, 123 and 124 calls
each time. Ambient geometry varied slightly. The program count went
from 142 to 144 before the change. With foreground shadows prepared,
the next two runs started and ended with 145 programs. The final build
also covers double-sided rigid models and held at 146. A shader query
can wait behind earlier graphics work. The longer gap after update four remains
a significant stall. These measurements exclude loading and do not
record when the display presented a frame.

Run `perf_range_first_draw.json` and `perf_range_first_draw_medium.json`
with the shared runner. These shorter regressions start from a fresh
menu without a GPU drain. They require the gallery and active foreground
shadows to reuse the pre-launch programs without discovery calls.
Changing presets or models after loading can still select a cold shader.

#### Locating the Range delay

`perf_range_queue_medium.json` waits for models and prior graphics work,
then measures six updates at 1/60 s. The diagnostic submits a fence after
update three, flushes and polls immediately with 8 ms retries. The default
continues updating. For the comparison, set `window.__qa.gate = true` in a
copy of the job. This withholds updates, input and drawing until JavaScript
observes the fence. The game does not use this gate.

| Paced SwiftShader, 478×269 | Time to observe fence | Gap 3 to 4 | Gap 4 to 5 | Play through final fence |
| --- | ---: | ---: | ---: | ---: |
| Continue | 3.25 s | 1.4 ms | 2,858 ms | 5.05 s |
| Withhold | 3.97 s | 3,986 ms | 3.6 ms | 5.98 s |

The programs held at 146, draw counts matched and the second run had 12
fewer triangles per update. The fence time overlaps the other intervals.
It includes scheduling and driver delays. A separate four-run comparison
with per-draw instrumentation gave 5.56 and 5.61 s continuing, versus
6.97 and 6.03 s withholding. Even before submitting the fourth update,
the page sometimes waited more than four seconds. Waiting explicitly
moved the delay earlier and increased total time in these runs.

##### Which draws caused the wait?

One update was sufficient. In a traced run, submitting it took 139 ms.
A fence immediately afterward took another 2.60 s to observe. The page
ran 283 timer callbacks during that wait and the trace showed no V8
pause there. The longest graphics-process swap took 1.85 s elapsed
and about 1.5 ms of thread CPU. Tracing itself adds cost. The evidence
points to waiting on queued graphics work. It does not identify a
specific native compiler routine or explain an unresponsive physical GPU.

The first draw of the local full body used six already-linked programs.
Nine color draws took 1,201 ms in driver timer queries on update one and
28–71 ms on subsequent updates. The avatar had disabled visibility
tests for every mesh. Even looking straight ahead it submitted the
torso, legs and bands, then rejected fragments above the camera cutoff.

To separate geometry from setup, `perf_range_body_medium.json` withholds
updates after the first submission. The control disables only local
color culling. The tiny variant submits the same attributes, programs
and buffers but one triangle per draw on the first update. It restores
the full geometry immediately. All three fresh pages below used the
same build before adding the offscreen body preview. The original
3,141-triangle shadow proxy drew on every update. Program count held at 146.

| First frame, straight ahead | Local draws | Local triangles | First fence | Play through sixth update and drain |
| --- | ---: | ---: | ---: | ---: |
| Full | 9 | 25,943 | 2,495 ms | 5,526 ms |
| Tiny | 9 | 9 | 2,228 ms | 5,375 ms |
| Live culling | 0 | 0 | 946 ms | 3,840 ms |

A separate same-build comparison gave 2,613 / 2,558 / 1,016 ms on the
first fence. Most of the cost survived reducing the triangle count.
Moving simulation code to a worker would leave this graphics work in place.

The color pass now bounds each bone's affected vertices once at setup,
transforms the small boxes with the pose and clips the union at the
same height as the shader. Across nine isolated HDR pose comparisons,
all color values matched, local draws fell from 81 to 10 and triangles
from 233,487 to 45,356. Looking down at standing and crouching height
showed the lower body in both versions. Prone produced no visible
pixels. All 18 renders submitted the same shadow proxy. A separate
six-pose rigid foreground test compared both color and shadow pixels.
They matched, with 373,502 → 294,979 foreground color triangles.

##### First downward turn and ordinary pacing

Culling alone postponed some first-use work. On software Medium only,
the existing loading fence now includes a 24×24 offscreen preview of
the parts exposed by looking down. The two shipped rigs use different
meshes. The bind-pose cutoff of 1.24 m matches the first downward view
on each. The gameplay cutoff and shadow pass remain unchanged.

* Starting with the camera down took 2,173 ms before and 1,336 ms after
  to observe the first fence. Play through the sixth update and drain
  took 5.39 and 5.07 s. Both runs submitted the same geometry.
* Turning down on update three took 6.55 s through the drain without the
  preview, then 4.70 and 4.33 s with it. The last four updates submitted
  four local draws each. These runs deliberately gated after update one.
* A separate test also drew the equipped foreground rig while loading.
  Its first color draws got cheaper, but the instrumented six-update
  interval changed only from 4.07 to 4.00 s while menu load rose from
  25.0 to 27.2 s. That extra preview was dropped.

With regular updates continuing past the fence on update three, two
later fresh Medium replays measured **1.32 and 1.80 s** for the largest
callback gaps, both after update four. Play through the final drain
took **4.19 and 4.24 s** versus 5.05 s in the earlier Continue run.
Six updates submitted 649 calls versus 714 earlier. These are different
revisions, including both foreground and body culling. The two later
runs used the same rendering code but differed in worker diagnostics.
They took 32.8 and 30.2 s to reach the menu. Loading varied considerably
across runs. No end-to-end speedup or hardware frame rate is implied.

The gallery also has a one-time cost. Submitting its 1536×1024 texture
took 0.5 ms in JavaScript and 125 ms in a graphics timer query. Moving
the upload before the first draw reduced that draw to 20 ms from 134 ms
but gave no total improvement. A separate split query measured 185 ms
through allocation and transfer, then 68 ms generating mipmaps. Query
boundaries can perturb scheduling. The game keeps the original texture,
filtering and lazy creation.

In a separate paired SwiftShader run, an explicit DataTexture upload
matched all 8,388,604 bytes across the 11 sRGB mip levels. Reading the
canvas back first blocked JavaScript for 129.8 ms. Submission took
another 5.0 ms versus 0.5 ms for the existing path. The graphics query
also grew from 138 to 203 ms. Six updates through the final fence took
4.65 s with the existing path and 5.11 s with the candidate. Work before
the drain varied slightly between runs. We kept the canvas upload.

#### Memory and first use

The burned sedan ships optional reduced color and shadow indices in
`burnt_car.lod.bin` (21,490 bytes). Run `node tools/perf/bake_car_lod.mjs --check`
after model changes. Both streams matched the runtime simplifier byte
for byte. Missing, late, damaged or stale data uses the existing cache
and runtime simplifier. In 20 fresh Node builds, median main-thread
work after model parsing fell from 32.6 to 6.4 ms. Downloads, parsing
and browser rendering are outside this measurement.

Run `node --expose-gc tools/perf/profile_models.mjs` in a fresh process with Node 24.
The fixture loads the Depot props, both actors, the foreground rigs and two ambience
models. It substitutes one-pixel images and keeps the models alive through collection.
Across 47 requests, dropping the completed glTF parsers reduced retained ArrayBuffers
from 86.79 to 22.70 MiB. The raw geometry and animation digest matched across 225 meshes
and 9,918 tracks. Browser process memory and graphics memory require separate measurements.

The foreground animation skeleton is attached only during a clip unless a fallback model
needs it. For the default pair this removes three texture uploads, about 16 MiB at RGBA8
with mipmaps. All three maps are still prepared for static fallback arms. One normal M4
view skipped 78 hidden transforms. A marker update visited 50 transforms instead of 241,
and a single anchor query visited nine instead of 200. The sampled poses matched for
3,944 ticks across all 11 choices.

Five merged shadow meshes now store only the vertices referenced by the simplified
triangles. The cache retains the original bounds. Shared geometry data went from
2,203,182 to 975,694 bytes, with identical attributes across 32,311 indexed triangles.
In 299,790 animated vertex comparisons the maximum displacement was zero. The median
thread CPU cost of preparing the five meshes with simplification fell from 40.6 to
34.0 ms over ten cold runs. Existing cache hits require no extra buffer allocation.

The sound bank now requests 99 samples instead of 118. Playback never used the remaining
19. Early requests share one offline decoder until the live audio context starts.
Each fixed delay line now requests its delay plus 10 ms of headroom. In a 35-second
15-bot replay there were 814 delays. At 48 kHz, peak requested delay capacity per channel
fell from 13.55 to 0.48 MiB. This estimate excludes browser allocation overhead.
The replay retained the same source, routing and automation events.

#### Interrupted audio

A stopped Web Audio clock can still accept new scheduled sounds. During
12 emissions on a frozen test clock, the core and ambience fixtures each
scheduled 48 sources before the change and zero after. Transient effects
are now dropped while the clock is stopped. That can include the click
that unlocks audio. Paused action cues retain their delay while valid,
and active ambient loops resume in place. A second gesture after five
seconds can retry one still-pending unlock. Two outstanding native requests
block further attempts until one settles. Gameplay never waits for them.

In `perf_audio_suspend.json`, a muted Chromium menu scheduled no new sources
across four batches during explicit suspension or the first 120 ms of
resume. A fresh batch then started three buffers and two oscillators,
and the test sample finished. The test measures new starts. It cannot
establish audible playback, operating system interruption behavior or
whether previously scheduled sounds are still synchronized.

#### Rendering measurements

The fixed-view browser comparisons used Chromium on SwiftShader, Medium with
478×269 output and 320×180 internal resolution. Camera, animation and shader time stayed
fixed for each comparison. Hardware GPU measurements remain outstanding.

* At 52° the visible zoom image spanned about 73 output pixels. Rendering into 160×160 instead
  of 384×384 reduced the mean time per refresh from 356 to 122 ms across two views with 16 timed
  refreshes per size. Inside the glass the mean absolute differences were 1.12 and 1.24
  per RGB channel on a 0–255 scale. Peak channel differences were 65 and 80. The size limit follows the output height and saved
  foreground field of view. It rounds up in 32-pixel steps with a 128-pixel floor and
  the preset ceiling. Changing internal resolution during a turn does not resize it.
* Three opaque wall batches share geometry with a depth pass. Drawing them early costs
  two or three extra calls in the measured views and prevents shading surfaces behind
  them. With this change and reuse of world transforms in both N8AO masks, combined world
  and zoom time fell from 453 to 329 ms. Five views, including two zoomed views, each
  used four blocks of four frames in original, changed, changed, original order.
  All ten changed RGB readbacks matched the originals. The comparison covers both
  changes together. A separate sky-order experiment was dropped after a depth replay showed it could hide distant aircraft.
* The N8AO transparency pass now uses one traversal and reusable arrays in place
  of four scene traversals and a temporary map. The pass restores the scene and target on interruption.
  In a separate CPU fixture with 15 actors, the masks and world transforms
  took 0.96 ms with transform reuse alone and 0.47 ms with both changes, measured
  as median thread CPU over 13 batches. This excludes the draw cost. When upgrading N8AO, compare the
  dependency against `tools/perf/ao_matrices.test.mjs` before changing the pinned version.

Batches of props now skip submission when the visibility table hides every instance.
In a CPU replay of 1,351 cells and seven additional views, main, zoom and shadow
cameras produced the same order and ranges for 48,673 instance draws. Empty batch submissions
fell from 33,871 to 24,253. Static prop instance IDs are dense. Revisit this test
if the level starts deleting individual entries from batches.

The renderer also reuses the instance ID texture when the required prefix matches
the previous upload. In three 48-update trips, `texSubImage2D` calls went from 3,010
to 2,522 with empty batches culled and to 1,052 with both changes, a 65% reduction.
The last two runs ended with 469 textures. All three held at 139 programs during play.
Bot equipment and triangle counts varied. In five frozen views, forcing an upload
once per batch took 198 calls versus 85 normally. Every output RGBA byte matched
and WebGL reported no errors.

The last trip took 30.69 s. Its longest gap between callbacks was 4.79 s after frame 3,
while the longest update took 65.5 ms including rendering and the slowest texture update
took 0.2 ms. The upload count alone cannot predict the wait until the next frame.

Two more moving replays using the first-use route took 33.06 and 28.34 s. They linked
no new programs during the 48 updates. The longest update including rendering took 131
and 236 ms, while the longest following callback gaps were 4.26 and 2.85 s. The first
replay included the wall pass and the second also included the visibility buffers.
These runs varied with machine load and roster. The isolated reductions have not yet
translated to a reliable improvement in end-to-end frame pacing. An artificial paused
draw before the first pose update stacked the actors at the origin, so that test was
excluded. A separate shader query took 373 ms on the first draw after changing the
selected model outside the replay. Check changes in the menu separately from slot
changes within the existing pair.

#### Tracking presentation delays

In two 11-update traces on Chromium with SwiftShader, the replay used 478×269 output,
15 bots and the same opening turn and zoom. A 25 ms page timer ran independently of the
animation callbacks. The diagnostic queued a WebGL fence after update 3 and polled
it without blocking. These probes run only in the diagnostic. Chrome recorded the
graphics service, compositor, V8 collections and frame markers without reported data loss.

| First gap after zoom began | Medium, Balanced | Low, Performance |
| --- | ---: | ---: |
| Internal resolution | 320×180 | 239×135 |
| Update 3 end to callback 4 start | 2,382 ms | 2,278 ms |
| Page timer callbacks during that gap | 96 | 91 |
| Main-thread garbage collection during that gap | 0 ms | 0 ms |
| Longest graphics service span | 2,173 ms in SwapBuffers | 1,699 ms in MakeCurrent |
| First fence completion observed after queueing | 4,785 ms | 3,231 ms |

On Medium, buffer swaps overlapped 6,633 of the 7,024 ms spent waiting before updates
4 through 10. Each callback began within 5 ms of a swap returning. The 2,173 ms swap
used 1.1 ms of thread CPU time. Low spent 2.1 ms of CPU time in its longest context
switch. Both elapsed intervals include waiting. Neither trace recorded a main-thread
collection in the seven gaps, though two earlier minor collections on Medium took
11 and 18 ms. The fence time includes queueing and the delay until polling.
These samples point to a graphics backlog on software. They cannot establish the
cause of a permanent freeze, isolate a shader or predict physical GPU timings.

Two subsequent runs of [the Low replay](../tools/qa/suites/perf_first_use_low.json)
took 20.31 and 21.69 s over 48 submissions, excluding the initial wait and settling.
The 47 callback gaps accounted for 94.4% and 94.8% of that time. In every one of
the 68 waits of at least 250 ms, the page timer ran at least ten times. The program
count stayed constant. The longest gaps were 1,976 and 1,930 ms after the first zoom
update and 308 and 336 ms at the same point on the second trip. During launch,
`texSubImage2D` calls of at least 4 ms accounted for 1.13 and 0.80 s before the first
measured update. This older measurement includes the unrendered lead-in.
Combine the current `launch` and `leadIn` intervals to compare.

Two separate controls used the same 15 bot model choices within each pair. The first
omitted only the initial picture-in-picture capture, moving its first draw from update
3 to 4. The two runs reached callback 7 in 4,209 and 4,205 ms. The next pair delayed
the whole input sequence by four updates. Total waits entering callbacks 3 and 4 were
2,090 ms normally and 2,032 ms with no zoom yet. The delayed run then waited 1,449 ms
before callback 8 after zoom started. An early stall can occur without zoom. Later
delays need separate measurement. Only the opening intervals are comparable because
the delayed run stopped four updates earlier in the sequence. The game keeps the original timing.

On a 2× display, software Auto Low with FSR Performance now processes 75% fewer
output pixels in each of the EASU and RCAS passes. At 1920×1080 CSS pixels, the starting world size falls from 1440×810 to
960×540. This trades detail for less work. Performance already reaches the 50%
dynamic floor at 1×. In a 478×269 CSS browser check, switching to manual Low
restored 956×538 output and changing back to Auto restored 478×269. Camera aspect
and CSS canvas size stayed constant. Chromium drew the initial backdrop once, reused it
over 30 pre-match menu updates and redrew it once per quality toggle. Home, Settings, Controls,
Gunsmith and Credits can share the still backdrop on software. Hardware Home
continues at 15 Hz. A changed FOV can first appear when the scene next redraws.

#### First draw costs on Low

Use a paced runner, one worker and a fresh browser page per job. Submit
[the GPU replay](../tools/qa/suites/perf_first_use_gpu_low.json) and repeat with
`gpuPasses: false` in its setup. Both use seed 11245 at roster assembly,
15 bots, a 478×269 canvas and a 239×135 internal view. The diagnostic now
pauses the replay generator during launch work after roster selection.
Compare the roster, input states and draws as well as the seed.

To separate measurement overhead from rendering work, keep
`gpuPasses: true` and set `gpuTimers: false`. The same updates still
record draw counts, triangles and visibility. A valid window reports
`disabled` and has no GPU timings. Use `detail: true` in a separate
diagnostic run for `frames[i].objects`, grouped by pass, owner and
object name. Per-object tracking adds CPU work.

Set `buffers: true` in `window.__qa.firstUse` to count WebGL
`bufferSubData` calls and submitted bytes in `data.script.bufferSubData`
and each `frames[i].bufferSubData`. This covers all 48 measured updates,
excluding launch, settling, initial `bufferData` uploads and textures.
For the turn replay use `timeline: 'turn', moveAt: 7, gpuTimers: false`
with the Low GPU job. Compare counts separately from timings.

`data.script.gpu.windows` reports exclusive mean GPU pass times for updates
0–2 and 24–26. Queries drain on subsequent ordinary draws. Only use windows
with status `ok`. A pass count includes all draws submitted to that pass.
A GPU timer cannot establish when the browser displayed the image. The
game build had 732 draws on first use and 786 on repeat. Actors keep moving.

Set `timeline: true` alongside `gpuPasses: true` in the replay setup for eight
updates per trip. Use `timeline: 'turn'` for 14 updates per trip including
full zoom and release. The remaining ten updates let queries drain.
Each sampled frame stores `gpuMs`, `gpuTotalMs` and the
first update that could read its query results in `gpuObservedBy`. A
later observation bounds availability. It cannot give a scanout time.

In one timeline capture the wait entering update 4 took 2,059 ms with
83 page timer ticks. No complete frame of queries was available at the end
of update 3. Updates 0 and 1 first had results at 4, update 2 at 5, and
update 3 at 6.
The first three submissions took 2,815 ms on the GPU compared with 1,018 ms
on repeat. Of the difference, 1,397 ms came from the world pass. The first
picture-in-picture pass at update 3 took 118 ms versus 85 ms on repeat.
Attributing the full gap to the most recent input would obscure this backlog.

A separate object trace pointed to first use of character and equipment
materials. A subset of body and equipment draws averaged 514 ms over three
opening updates and 50 ms with the preparation draw. The repeat means
were 9 and 7 ms. Per-object queries substantially change scheduling,
so use the pass replay for comparison.

| Paced Chromium with SwiftShader | Normal launch | Early actor draw | Game build, queries on | Game build, queries off |
| --- | ---: | ---: | ---: | ---: |
| Match preparation | 76 ms | 2,235 ms | 2,284 ms | 3,460 ms |
| Opening world pass | 1,337 ms | 604 ms | 616 ms | — |
| Repeat world pass | 230 ms | 176 ms | 187 ms | — |
| Longest callback gap | 2,841 ms | 1,856 ms | 1,797 ms | 1,418 ms |
| Longest game update | 94 ms | 163 ms | 194 ms | 54 ms |
| Launch plus 48 submissions | 23.70 s | 17.88 s | 19.43 s | 19.31 s |

The first two columns used one build with the draw toggled off and on.
The integrated version creates the scratch objects during boot. These runs
preceded isolation of the replay generator around asynchronous setup.
Inputs and opening draw counts matched, but triangle counts varied and
later actor paths diverged. Totals exclude boot, the lead-in, settling
and outstanding work after the last return. A separate unmodified run
took 18.01 s with a 1,896 ms peak gap. These results show work moving out
of the opening frames. They do not establish a sustained speedup or
explain a browser that never recovers.

The first eligible bot match draws one bot and each distinct active prop
into a private 24×24 target. This requires software rendering with Low or Medium
selected at boot and launch, and more than 500 ms left before the launch
deadline. Medium adds the local body when available. The loader polls a GPU fence
with zero wait, yielding to page events between polls for up to five
seconds within the existing launch deadline. Hardware, the range and
benchmarks skip this step. The target is disposed immediately and the
draw cannot repeat on a rematch. The integrated runs allowed 86 and
135 page timer callbacks during setup. In a separate Chromium check with
simulated pointer lock, Escape during the first graphics wait cancelled
setup in 13 ms. The test saw one disposed target and one released fence.
Retry activated in 176 ms with no extra preview, program or geometry.
The first live render had 15 bots, 15 navigation agents and 148 draw calls.
Time to activation excludes that render.

#### First visit to the second view

Use `timeline: true` in the Low GPU job. Run once at the default
`moveAt: 4` and once with `moveAt: 6`. Zoom stays on updates 3 and 27.
The first camera move shifts from 4 and 28 to 6 and 30. Compare
`frames[i].pose` and `frames[i].visibility` in both windows.
The destination stays the same, but the angle and zoom fraction on arrival
differ. Both paced jobs used the same build, Low settings, seed and roster.

| Event | Move at update 4 | Move at update 6 |
| --- | ---: | ---: |
| World pass at destination | 390 ms | 886 ms |
| Same update on repeat | 87 ms | 140 ms |
| New textures on first visit | 2 | 2 |
| First update reporting results for the destination frame | 7 | 9 |
| Gap entering that reporting update | 491 ms | 1,113 ms |

The cost followed the first visit to visibility row 290. Neither run added
programs. In the delayed run, the wait entering update 4 still took 2,266 ms
and the page timer ran 92 times. Even before the camera moved, the same
732 opening draws took 2.62 and 3.22 seconds. These timings vary substantially.

A separate trace matched both new WebGL textures to the exterior air
conditioning batch. Its transform and instance tables held just 256 and
16 bytes. Skipping that world draw removed both allocations, but the world
pass still took 564 ms versus 531 ms with the batch present. Both versions
had a wait of at least 1.94 s entering update 4, before the draw.

Substituting a plain light panel for two sign materials and two ember
materials gave no clear benefit. Across updates 0–2 the world pass took
2.106 and 2.101 s for 512 draws, including 15 substitutions in the trial.
The longest callback gap rose from 2.17 to 2.52 s. The game keeps the
original materials.

#### Longer turn capture

Nine earlier runs sampling through update 7 had a longer gap before
update 11 than before 35. The extended `timeline: 'turn'` capture did
not reproduce that pattern. Updates 8–13 took 1,498 ms of GPU time in
total versus 1,603 ms at 32–37. The gaps before 11 and 35 were 202 and
247 ms. A 703 ms gap appeared before update 17. This again falls three
updates after sampling stopped, though update 14 also changes the selected
slot and took 122 ms to submit. Compare several capture lengths against
a query-free run before attributing the later delay to a specific pass.

The larger delay entering update 4 persisted at 1,708 ms. The first
three GPU submissions took 1,619 ms longer than on repeat, including
1,182 ms of extra world time and 398 ms of extra foreground time.

#### Separating the measured stalls

The 48-update Low turn replay captured the same 15-bot roster in three
separate Chromium runs on SwiftShader. Times in the table are waits
between the end of one update and the next animation callback, in ms.
The runs differed in instrumentation. Normal gameplay issues none of
these diagnostic timing queries.

| Capture mode | Into 4 | Into 6 | Into 11 | Into 17 |
| --- | ---: | ---: | ---: | ---: |
| No pass capture | 1,596 | 1,367 | 197 | 176 |
| Draw counts without GPU queries | 1,354 | 1,166 | 232 | 160 |
| GPU queries through 13 | 709 | 268 | 213 | 850 |

The long interval entering 17 depends strongly on measurement. The
query-free runs still have large opening stalls. Compare the sequence
and cumulative elapsed time before drawing conclusions about an individual
frame. None of these jobs reproduced a browser that stopped responding
permanently.

With the first camera move held until update 7, delaying only the first
scope draw from 3 to 4 shifted the wait entering 6 from 1,160 to 182 ms.
The wait entering 7 rose from 283 to 1,322 ms, before the camera moved.
The two intervals together took 1,442 and 1,505 ms using unrounded data.
Both jobs ran without GPU queries and matched on roster, pose and subsequent
scope cadence. This test moves allocation, drawing and reading of the first
scope image together. The game keeps the original cadence.

Allocating the 160×160 framebuffer during launch and reusing it at 3
still left a 1,648 ms gap entering 6. In a four-way test the target was
always allocated, bound and initialized at 3. Clearing it in place of
the first scene draw delayed just that draw until 4. Muting the image
used the existing reflection-only shader branch for one lens draw.

| First scope image | Gap into 6 | Gap into 7 |
| --- | ---: | ---: |
| Normal | 1,506 ms | 294 ms |
| Muted | 1,396 ms | 257 ms |
| Cleared | 212 ms | 1,415 ms |
| Cleared and muted | 199 ms | 1,229 ms |

All four jobs used the same snapshot, roster and poses. The later pause
followed the first secondary scene draw with both lens settings. The
cleared variants omitted 26 calls on update 3. The next draw-count
difference was at 9. This test still includes render state, the scene
itself and first-use driver work in the same measurement.

Matching the main depth format left the peak in place. The combined waits
entering 6 and 7 took 1,727 ms with the default 24-bit depth renderbuffer,
1,433 ms with a 24-bit depth texture and 1,416 ms with a separate 32-bit
float depth texture. After subtracting the same intervals on repeat,
the three excess waits were 1,059, 993 and 971 ms. Each variant drew the
same 26 calls in the first scope view. The game retains the renderbuffer.

One additional test drew a static subset of the view during the existing
software launch preview. The 27 extra calls submitted 4,716 triangles and
created one texture. The live scene still ran on update 3. The gap into 6
was 1,203 ms in the control and 1,202 ms with the preview. Launch plus 48
updates rose from 16.42 to 17.70 s. The test skipped dynamic sky callbacks,
batched props and characters. This additional preview stays out of the game.

A separate experiment drew the selected foreground rig during match
preparation on the existing 24×24 scratch target. The first foreground
pass dropped from 383 to 42 ms. Launch grew from 2.59 to 3.64 s and
launch plus the 48 submissions rose from 19.21 to 19.47 s. Early world
time varied by 425 ms and draw counts diverged after update 13. The
experiment does not establish a net benefit. Only the existing actor
preview runs during launch.

An isolated sky test kept the existing weather callback and changed only
which draws reached the first scope image. With all draws the gaps entering
6 and 7 were 1,338 and 198 ms. Omitting only the sky gave 1,416 and 266 ms.
With only the sky the waits were 206 and 1,089 ms. The delay followed
the other scene draws. On the full image Three made 64 attempts to submit
geometry, of which 26 produced draws. All 26 object and material pairs had
already drawn in the main view. The 38 remaining attempts consisted of
20 empty batches, eight empty instanced meshes and ten empty instanced
geometries. Across 20 fresh scope passes, 730 of 1,294 attempts were empty.
Skipping setup left 564 emitted draws and a similar delay.

Holding the first move until update 7, we varied only the first scope
draws at 3. All ordinary draws resumed at 4. The following comparisons
used separate fresh pages, the same 15-bot roster and no GPU queries.

| First scope pass | Gap into 6 | Gap into 7 |
| --- | ---: | ---: |
| All 26 draws | 1,146 ms | 239 ms |
| Without five moving ambience systems | 394 ms | 1,191 ms |
| Without three weather systems | 1,158 ms | 199 ms |

The delay followed the first scope draw of the five moving systems.
In a follow-up with all 21 other draws held fixed, either of two
subsets reproduced the delay. With all five the wait into 6 was 1,301 ms.
With just the two lit smoke systems it was 1,302 ms. With just the
three additive systems it was 1,404 ms.
Before partial transfers, all three runs in the table updated 22,855,680
bytes of buffers in the main scene and none in the scope. A separate 2×2 scissor test still saw 1,134 ms into 6.
The 26 scope draws used 15 programs already seen in the opening world
pass. These checks narrow the search. They cannot distinguish driver
compilation, texture sampling or synchronization with subsequent updates.
Particle counts varied slightly across jobs.

Reducing anisotropy also failed to remove the wait. All
five moving effects use mipmaps and 16× anisotropy here. We prepared
independent copies of the four maps before launching, including in
the control. From update 3 through 10 the control took 5.41 s. Setting
anisotropy to 1× on the shared smoke texture took 6.21 s. Using 1× on
all four took 5.43 s. The shorter wait into 6 in that last run came with
a longer wait into 10. Particle counts and update cadence varied across
these single software runs.

For another comparison, we disabled the three new fire visibility tests
and held the distant smoke update cadence fixed. We drew one smoke
system on the first scope pass alongside the 21 other draws. Both smoke
systems used the same program and texture. The subsequent main pass
updated five buffers belonging to nearby smoke and none belonging to
distant smoke. The excess wait across 6 and 7 versus 30 and 31 was
1,004 ms with only distant smoke and 1,140 ms with only nearby smoke.
The delay can occur without rewriting the selected buffer in that update.
The original update order remains in use.

We also initialized the real 160×160 target during loading in two runs.
One run drew five live particle materials with private single-quad
geometry before the actor upload fence. Both runs submitted 23 draws on
the first zoom with fire culling enabled. The combined waits entering
6 and 7 took 1.44 s in the control and 1.51 s with the extra preparation.
Launch through 48 updates took 16.19 and 19.05 s respectively. Draw
counts diverged after update 4. We left the extra draws out of loading.

The next trial varied the moving particle draws in the scope during
updates 3–6. Elapsed times below sum the callback gap and the game
update over the stated inclusive interval, excluding replay setup.

| Moving particles in the opening scope | Updates 6–10 | Updates 3–13 |
| --- | ---: | ---: |
| Ordinary rendering | 3.06 s | 6.81 s |
| Limit these draws to one pixel | 3.17 s | 7.01 s |
| Omit these draws | 3.03 s | 7.96 s |

Omission reduced the waits into 6 and 7 to 272 and 212 ms. Submissions
resumed at 7, followed by a 1,936 ms wait into 10. In the one-pixel run,
none of the affected sprites even intersected the view during 3–6.
Nearby smoke bounds intersected it in the other two runs. All three used
the same roster, poses and other scope triangles. Initial ambient
particles vary between page loads. Omission can erase visible smoke
and offered no consistent time saving.

We also tried giving every scope refresh independent particle buffers.
Both trials made 160 temporary JavaScript copies. Binding the copies
added 850 WebGL `bufferData` calls and 3,045,912 bytes. The wait into
6 was still 1,220 ms. Updates 3–13 took 7.70 s with shared geometry and
7.88 s with separate geometry. Non-particle scope draw and triangle
counts matched. Particle draws numbered 70 versus 66. The game keeps
shared buffers.

#### Isolating a particle draw

Run `node tools/qa/submit.mjs perf tools/qa/suites/perf_first_use_particles.json`
on the shared runner. Compare `particlePools` for each camera across
updates 0–13 and 24–37. In one unmodified Low replay, both trips
submitted 213 scope draws across nine refreshes each. During 3–6 the only
moving effect in the scope was nearby smoke. Ambient layouts vary between
launches even with the same replay seed.

Separate Chromium experiments on SwiftShader forced one distant
smoke batch per fresh scope image and suppressed the seven other moving
effect groups in that pass. They kept normal world rendering. The aim
was to exercise the same draw on every opening refresh. These overrides
are confined to the experiments.

* Switching the destination of the four one-pixel draws from the scope
  to the main framebuffer still produced a large wait entering update 6
  (1,208 vs 1,581 ms). Both runs drew 76 smoke instances per refresh at
  3–6. The destination switch itself can change render-pass costs.
* With the scope target fixed, we repeated the setup but withheld only
  the four native WebGL draws on the second run. Program, uniforms,
  texture and vertex array setup still ran. The first actual scope smoke
  draw moved from update 3 to 7. The wait entering 6 fell from 1,239 to
  381 ms, while the wait entering 10 grew from 580 to 1,586 ms. From
  callback 3 to callback 14, excluding replay setup, elapsed time was
  5.88 and 5.93 s. This interval excludes the incoming wait before the
  first intervention. The usual inclusive 3–13 totals were 5.88 and
  6.90 s. The two runs attempted 78 and 85 instances per opening draw.
  Three still counts withheld calls, so the comparison used native
  dispatch counts.

We also prepared a live smoke draw during the loading screen. Both runs
drew to the main target and waited for the existing graphics fence.
Only one submitted the extra draw to the scope. Both reused the same
program, vertex array, framebuffer and atlas in play as in preparation.
The wait entering update 6 was 1,210 vs 1,197 ms. Opening smoke counts
differed (76 vs 73). We left the extra work out of loading.

#### Where the browser waited

A separate pair of Chrome traces captured all 96 callback and update-end
markers per run. The earlier shift from update 6 to 10 did not repeat.
For the six gaps entering 6–11, graphics readback inside the browser's
buffer swap overlapped 3.012 of 3.086 s with the four draws and 2.069
of 2.489 s without them. Most of that time was spent waiting inside
`ContextVk::finishImpl`. The page kept servicing timers. Neither trace
showed main-thread garbage collection in those six gaps.

These readbacks belong to Chromium's headless presentation path.
The captures show queued graphics work, but cannot attribute the wait
to a particular draw or shader. The runs differed in main-view geometry
on updates 9 and 33. Timing on physical GPUs and the reported permanent
freeze remain unverified.

For a separate diagnostic capture enable `gpu.angle`, `gpu.angle.gpu`,
`gpu`, `disabled-by-default-gpu.service`, `viz`, `blink.user_timing`,
`devtools.timeline`, `v8` and `disabled-by-default-v8.gc`. Mark the start
of each animation callback and the end of each update. Keep short
events and check for trace loss. Intersect the union of completed
readback spans with each end-to-next-callback interval. Adding nested
durations would count the same wait multiple times.

One further trace with `disabled-by-default-gpu.decoder` recorded
37,962 decoder commands. Waiting inside the swap readback overlapped
19.84 of the 20.55 s across 47 gaps. The 1.89 s wait before callback 10
used just 1.38 ms of CPU on the graphics service thread. The slowest
decoder command took 23 ms. This does not identify what the underlying
software renderer was doing. Two separate experiments tried flushing
after each scope pass and requesting a desynchronized canvas. Neither
reliably reduced stalls. The flush trial had a 721 ms game update and the
canvas trial added a 2.46 s gap before the first zoom. Neither ships.

#### Callback recovery and upload measurements

Run `lost_frame.json` on a fresh page. The Range test replaces the callback
queue and clock, then drops a scheduled callback. It uses the live game
update and suppresses drawing during the synthetic steps. On visibility
return, a persisted page restore or a document resume, the loop requests a
fresh frame. After five visible seconds without a callback, a new key or
pointer press can request one replacement. Additional presses cannot cancel
that replacement. A late delivery from the old chain cannot advance play.
All five cases left one pending callback, cleared held input on hide and
resumed with 0 and 16 ms of game time. This covers a lost request. It cannot
recover a blocked event loop or force a graphics driver to present a frame.

In a separate Low replay on software Chromium, 223 first-person buffer
allocations accounted for 1,738,588 bytes on the first model draw and
564,126 bytes on the second. Submission time was 0.7 and 16.5 ms respectively.
One 272-byte call took 16.3 ms. These are browser call durations including
scheduling and possible waits for prior work. There were no further buffer
allocations for these models on the second trip. The two largest callback
gaps, 2,026 and 1,136 ms, followed updates without a new buffer allocation
in any pass. No extra shader programs appeared during the 48 updates.
A separate Auto Medium run with `perf_first_use_medium.json` showed a
3,468 ms gap before callback 4 with 138 page timer ticks, also with no
program increase. The reported permanent freeze still needs a hardware trace.

The visible-tab retry now also interrupts a pending CPU profile. Losing
both callbacks could otherwise leave rendering disabled. The regression
in `visibility.test.mjs` verifies that rendering and simulation resume
and that earlier stall records survive. Losing the profiler callback alone
also ends the capture if a second game update arrives during the same sample.

The optional graphics tour also checks for a missing callback in either
loop during sampling. It releases its hooks on page resume or persisted
page restore. In paced Chromium on SwiftShader, an ordinary fixed tour
recorded one frame at each of five views. Dispatching a synthetic resume
during the next tour restored the original update function and settings
and returned to the menu. Separate Node tests drop each callback and
deliver it late. When both callbacks disappear on a visible page, fresh
key or pointer input after five seconds requests a check behind the
pending callbacks. If the game callback is still missing, the check
restarts one loop. The interrupted tour releases its hooks. In the test
a genuine 10,016 ms frame still counted as a sample. Recovery depends on
the browser delivering new callbacks. Escape can still cancel the tour.

Dynamic resolution keeps its 700 ms sampling window. When consecutive
visible stalls over 250 ms cause a reduction, the renderer can now go
straight to its existing floor. Replaying the recorded opening intervals
in `resolution.test.mjs` on a 1920×1080 viewport took one internal resize
instead of two on Balanced, four on high-DPI Quality and three with the
upscaler off. Output dimensions stayed fixed. This measures target
changes, independent of GPU execution time. Isolated interruptions, tab
suspension and disabled dynamic resolution keep their previous behavior.

When the game starts at native resolution and can still scale down, the
loader also compiles the missing EASU and RCAS programs. This needs no
temporary render targets. With upscaling set to Off, moving across native
resolution now changes a grain uniform. Changing its blend mode used to
rebuild the grade shader. Grain remains off on enlarged images.

A frame above 50 ms immediately after a resolution increase defers the
next increase for 60 seconds. This covers the first draw into the new
targets. It does not force an immediate rollback or prevent a needed cut.
A stall elsewhere does not trigger this hold. The timing report records
the size, resize flag and number of new programs for each slow frame.
The synthetic test covers 48, 80 and 900 ms frames and recovery. Browser
automation normally holds resolution fixed, so use the timing report on
the affected device when investigating a particular periodic freeze.

#### Paired first-use measurements

Run `perf_first_use_medium.json` and `perf_first_use_gpu_medium.json` on a
single paced worker. Submit them back to back on a fresh runner.
Snapshots expire after five minutes. Verify matching `build.stamp`,
the intended device and a visible tab without context loss. Check
`data.script.gpu.available` on the control before running the timed
job. Pass the saved `tools/qa/results/<id>/result.json` files to
`node tools/perf/first_use.mjs <control-result.json> <timer-result.json>`.
This replay advances simulation by 1/15 s per callback. Test display
sleep and tab switching separately.
The callback span from 0 to 7 includes the wait entering 7 but excludes
the work submitted at 7. The timer run contributes only GPU pass times.
Peak gap covers all 48 waits on the control run, including the initial
request and the request after the eight settling updates. The launch time
excludes QA placement and 1.1 s of simulated lead-in. The report flags
differences in draw counts and triangle totals separately.
Known snapshot mismatches, missing samples, different camera paths, hidden
tabs and disjoint queries invalidate the pair. Older captures lack snapshot
IDs. Check their runner logs before treating them as matched.

The following software Chromium runs used 478×269 output, 320×180 internal,
15 bots, seed 11245 and a Medium preset forced under WebDriver with automatic
texture sizing. A normal software Auto launch selects Low. The bot preview
draws once during match loading. The local character has a separate shader
and now joins that same offscreen draw on Medium.

| Preparation | Launch | Callbacks 0–7 | Repeat 24–31 | Peak gap over 48 | GPU world total on 0–6 |
| --- | ---: | ---: | ---: | ---: | ---: |
| No preview (historical) | 0.33 s | 10.17 s | 3.24 s | 3.47 s | 8.96 s |
| Bot preview | 3.77 s | 7.00 s | 3.23 s | 3.45 s | 5.82 s |
| Bot and local character | 4.75 s | 7.00 s | 2.86 s | 2.05 s | 3.52 s |

The historical control and timers used separate builds. Runner logs
confirmed one build per pair in the later tests. Recorded poses and
rosters agreed. Geometry varied, including ambient particles and some calls in the inset view. These single
runs show work moving into loading. Launch plus the first seven intervals
did not improve. The longest wait during the first seven intervals
remains far above a playable frame budget. Hardware performance and the
reported permanent hang still need verification.

A manual Medium check (snapshot 1797084108115) used the same inputs
without the 512 px automatic texture cap. It spent 5.26 s in setup and
6.24 s from callback 0 to 7. The largest gap was 1.75 s. No new programs
appeared. This was a separate configuration check on a shared CPU.

#### First world draw

A separate experiment on snapshot 1797084939431 held the camera and
simulation fixed on the first Medium callback. On two fresh pages the
renderer submitted the world pass three times to the 320×180 HDR target.
On the second page we suppressed only native world draw calls during
the first pass, including multi-draw. Both pages retained 31 shadow calls,
timed separately. Both submitted 168 initial buffer uploads (1,256,926
bytes), five buffer updates and 26 texture writes in the first world pass.

| Native world calls | First GPU time | Second | Third |
| --- | ---: | ---: | ---: |
| 172, 172, 172 | 1,314 ms | 244 ms | 947 ms |
| 0, 172, 172 | 0.002 ms | 1,319 ms | 435 ms |

The large cost followed the first actual draw. The second submission
made no texture or buffer writes on either page. The third had one
6,400-byte texture update. No new programs appeared. This isolates work
triggered by drawing, which could include deferred transfers or driver
initialization. It does not identify a particular shader or prove that
any single upload caused a stall. Draw signatures matched within each
triplet. The two pages differed by 66 instanced triangles and some
submission order. These instrumented triplets are unsuitable for FPS
or callback pacing comparisons.

On snapshot 1797085520458, four fresh pages repeated this experiment
with different first draws. All second and third passes drew the full
scene. Times are GPU query results in ms on software Medium.

| First pass | First | Second | Third |
| --- | ---: | ---: | ---: |
| Static geometry, including sky and wrecks | 1,074 | 575 | 988 |
| Animated objects and effects | 214 | 1,860 | 374 |
| No native draws | 7 | 1,180 | 528 |
| Whole scene | 1,924 | 382 | 1,314 |

The static group contained 151 submissions and 164,469 triangles. The
animated group drew without the normal static depth buffer. The groups
cannot be added together. Shadow restoration, ambient effects and
repeat costs varied across pages.

A follow-up on snapshot 1797086352355 separated 89 opaque level
draws (106,736 triangles and eight distinct program keys) from the
62 remaining static draws. With all 89, with one triangle per draw
and with all 89 skipped, first-pass times were 1,484, 1,117 and
800 ms. The next full pass took 579, 710 and 1,238 ms respectively.
All three preview fences missed the deadline. Verify completion of
the preview with a separate fence before repeating the experiment.

A separate trial matched the depth attachment of the 24×24 actor
preview to the floating-point composer target. Both versions submitted
42 draws and 83,703 triangles. The first world pass cost 943 ms more
than the repeat with the normal depth renderbuffer and 947 ms more with
the floating-point texture. Both fences signaled. A separate run
without GPU queries missed a five-second fence deadline on floating
point. We kept the original renderbuffer.

#### Bot allocation and draw collection

An instrumented Low Control replay used 15 bots, seed 11245, 900 warm-up
updates and 1,200 measured ticks at 60 Hz. We compared `87bfa2b` with
`2c5a0b1` on Node 24.22.3. The stock
`node tools/perf/actor_matrices.mjs --low --verify` checks poses. The
timing experiment omitted the forced reference traversal and measured
whole updates with the thread CPU clock. The final score, sight results and pose digest matched.
Four pairs of fresh processes with V8 allocation tracing and explicit
collections at the sample boundaries gave median allocations of 376.46
and 350.14 MiB. Three separate runs without tracing used 6.76 and
6.88 s of total main-thread CPU time respectively. The median of the
per-run 95th-percentile elapsed tick times fell from 2.761 to 2.435 ms. These
measurements do not establish a whole-game CPU speedup.

Reusing short-lived bot vectors removed 103,283 getter and clone calls.
The mask-only Rapier visibility query also skips a JS callback. Replaying
35,549 sight checks 16 times in alternating groups of at most 256 gave
1,440 and 1,346 ms of thread CPU time. Each API went first eight times
per group. A separate comparison including warm-up matched all 50,419
results. A later change to the normal-producing query retained all
10,640 tested hits and misses. A separate regression verified collision
groups and collider exclusions.

Skipping bone-only branches reduced main-camera scene nodes visited from
2,831,752 to 1,507,462 over 1,200 measured ticks in the default fixture.
All 5,513 draw lists across the complete replay matched, including shadows,
probes and zoom. Two isolated Chromium views matched all 193 main,
30 shadow and 137 zoom draws and every floating-point color channel.
Matrix updates still run on those joints. Attach visible children before
the initial branch check.

The tactical body, sedan, animation donor and two air conditioner finishes
now ship 2,785,076 fewer GLB bytes in four files. The body alone had
530 unreachable accessors. Decoded geometry, rig and animation data
matched. All 19 previously stored geometry reductions remained reusable
in a simulated IndexedDB reload. File sizes are before HTTP compression.
Sharing sedan vertices between detail levels also saves 371,648 bytes.

#### Render transfers and animation work

| Workload | Prior work | Revised work | Check |
| --- | ---: | ---: | --- |
| Live billboard uploads, nine pools over 240 steps | 9,120 writes | 2,160 writes | 860,910 consumed float components matched |
| All buffer updates, 48 Low submissions | 995 calls, 869,184 bytes | 195 calls, 732,452 bytes | Same player poses, no new programs in either run |
| Cached sun depth, one 4096² team start | 2,618,903 texels | 962,629 texels | 24 draws and 83,573 triangles each |
| Joint bounds, 1,200 Low simulation ticks | 262 ms | 151 ms | Isolated median CPU time across seven alternating trials |

`instance_updates.test.mjs` uses Three's actual update code with simulated
GL buffers. Position, size, rotation, tile and color now share a single
interleaved buffer per pool. Ambient pools include emission. Only stretched
billboards transfer velocity. Sorting and compaction finish before publishing
the live prefix. A separate deterministic comparison spawned one particle
per pool per step, cycling through 30, 60, 120, 144 and 240 Hz. It excluded
the unused velocity field. Bytes submitted fell from 4,153,404 to 3,443,640.

The two `perf_first_use_particles.json` runs measured all buffer updates,
including unrelated scene data. Randomized effects differed. Total draw
counts were 11,356 and 11,354. The longest callback gaps were 1,818 and
1,652 ms. This is evidence of fewer transfers, with insufficient timing
samples to establish a frame-rate improvement. Run `particle_winding.json`
and `perf_distant_visibility.json` to check visibility in both cameras.

The sun pass groups previous dynamic writes by their horizontal center in
light space. Each caster stays entirely in one group even when it spans the
middle. A second blit must save at least 1,048,576 texels and halve the
copy area after padding. Other frames keep the single rectangle. Unknown
draw types keep the full restore. In `perf_shadowrect.json` all 119,537,664
depth samples matched a full redraw across nine cases including movement,
removal and resolution changes. The CPU comparison used a fixed light and
20,065 skinned draws. All bounds matched the eight-corner calculation,
including the accumulated restore rectangle. Projective transforms keep
the original calculation.

One rig replayed 6,588 Low Control movement inputs with the mixer disabled.
Across 17 paired sweeps, reusing per-actor weights in selection order
reduced median thread CPU time from 11.93 to 5.89 ms per sweep. A separate
seven-pair Node measurement with an enlarged nursery and forced collection
before each sweep found median young-generation growth of 21.9 and 2.1 MB.
This measures short-lived allocations. It excludes mixer evaluation and
does not measure retained memory. Both `actor_matrices.mjs --verify` and the same command with `--low`
retained the original pose digest and 773,586 track evaluations at `9cf5415`.

#### Bot skin uploads

Run the [bot skin replay](../tools/README.md) with
`node tools/qa/submit.mjs perf tools/qa/suites/perf_bot_skins.json`.
The fresh 478×269 Medium page holds 15 animated bots in view over
six renders. Across the main, shadow and scope passes we saw 540,
90 and 120 skinned draws respectively. Three requested 213 skeleton
updates. Previously, the shadow pass repeated 90 calculations and
the main pass repeated 33. For the 33 skins already drawn in the
scope, the shadow pass sent an identical texture again.

| Work over six frames | Before | Reuse across passes |
| --- | ---: | ---: |
| Skeleton palette calculations | 213 | 90 |
| Bone texture uploads | 123 | 90 |
| Submitted bytes | 787,200 | 576,000 |
| Identical uploads in the same frame, bytes | 211,200 | 0 |

Each actor can now reuse a palette until its body transforms update,
even when several cameras draw it. A reveal in the same tick starts
a new traversal. Independent draws and hitbox updates bypass the cache.
The replay checks each CPU palette, inverse bind and the last submitted
image for the current texture. Both normal and rotating texture paths
passed with the same counts on SwiftShader. These checks copy
the submitted CPU arrays, so use the separate frame
replays for timings. No physical Metal device was available.

#### Ambient occlusion buffers

In eight Medium views, the depth-writing transparent mask had no writers.
A clear gave the same result as copying depth and traversing the scene.
All 460,800 HDR pixels matched. Substituting the wrong depth changed
274,598 pixels. The shortcut depends on the depth bias and equality
comparison in N8AO 2.0.1. Unrecognized depth configurations and possible
writers keep the full pass.

Both mask samplers read a uniform clear through normalized coordinates.
Until the first possible writer appears the target can stay at 1×1.
In a High replay the first injected writer expanded the mask to 239×135
and covered 724 pixels. Removing it kept the allocation. On a resize
and another Low → High switch the full target followed the new 320×180
size. Low made no AO submissions. Across seven active views all 327,195
HDR pixels matched a full-size reference. A deliberately incorrect
depth input changed 190,994. The one-texel path avoids the full color
and depth attachments, about 23.7 MiB at internal 1080p assuming four
bytes per depth sample. No extra target is allocated for the comparison
in ordinary play.

Where the internal HDR and composer output targets are compatible, the AO
pass also writes directly to the output. This avoids a full-screen copy
and a separate RGBA16F color attachment. At 320×180 that attachment
would use 450 KiB, at 1920×1080 about 15.8 MiB. A previous fallback can
keep a target allocated until resize or disposal. These are nominal image
sizes, not measurements of total GPU memory.

Run `perf_ao_output.json` for a direct, reference, direct sequence at
320×180 and 239×135 internally. The forced reference includes the original
linear sampling step. In three runs, 102, 87 and 89 of 1,028,656 final
pixels changed. The largest channel differences were 4, 5 and 4 out of
255. Repeated direct draws matched. The checks include the draw delta, an
intentionally incorrect depth input and target restoration. The explicit
readbacks make this unsuitable for timing.

A later check at fixed 320×180 found that selecting Low after High or
Ultra kept all the old private targets. The revised pass releases them
when the base preset is Low. Adaptive and benchmark feature cuts keep
their buffers warm. High previously held six framebuffers, eight textures
and two renderbuffers. Ultra held five, six and one respectively. All
these counts reached zero on manual Low. All shared composer targets
survived and the first restored HDR draw matched its repeat on 115,200
pixels across both tests. A separate switch to automatic Low released
1,036,811 bytes of private High targets and 1,209,611 bytes on Ultra at
320×180. Restoring either preset preserved the original HDR output.

The half-resolution downsample stores depth and normals in color textures.
Dropping its unused 24-bit depth buffer preserved both outputs across
59,146 pixels and saves about 1.48 MiB at internal 1080p. The full-resolution
AO accumulation target uses R16F with EXT_color_buffer_float, saving
11.87 MiB at that size. Six paired Ultra draws had identical HDR output
across 269,595 pixels. Forcing R16F
on the half-resolution path changed 14,416 of 32,265 HDR pixels, so that
path retains all four channels. These sizes exclude padding and driver
caches. WebGL object disposal does not measure physical memory returned.

#### Foreground geometry on Low

Run `node tools/perf/bake_foreground.mjs --check` after changing assets.
Omit `--check` to regenerate the optional 84,891-byte index file offline.
The loader accepts it only during Low startup. A missing, late or stale
file keeps the original geometry. Three meshes share vertex data with
the originals and add 167,238 bytes of decoded indices in total. The
renderer uses projected size to choose detail up to 720 px high. Higher
settings, inspection, shadows and close views keep full detail. Switching
from a higher boot preset to Low keeps full geometry until a Low restart.

`tools/qa/suites/foreground_detail.json` compares the isolated in-game
foreground in HDR at 269p, plus zoom at 540p. In four runs the M4, MP5 and RPK idle
views submitted 51,119, 46,605 and 57,132 triangles, down from 62,419,
69,520 and 80,047. Draw counts matched. The 48 reduced comparisons used 2,468,960 triangles
instead of 3,383,040 across these three models, a 27.0% reduction. Up to
27 pixels per pair differed by more than 0.01 in any RGB channel. None
did in the central radius of 3% of image height when zoomed. All twelve
inspection controls matched in RGB. Readback makes this an image check
only. The combined world pass and hardware timing need separate tests.

#### Feedback during play

Run `tools/qa/suites/hud_feedback.json` for four 30-count cycles, each
followed by a refill. The 124 synchronous HUD updates include 120 hit
events and 32 score events. The ammo panel now keeps its existing text
and pip nodes. A MutationObserver counted 4,588 inserted nodes before and
zero after. Explicit `offsetWidth` reads in hit, refill and score feedback
fell from 155 to zero. The script checks low and empty states, capacity changes,
the simulated range ammo display, reset and animation overlap. It excludes paint and input latency.

#### Skipping empty draws

Three r186 fills batch counts during camera culling. Skip the setup of an
empty draw only after that step, preserving the next camera's detail
history. A much earlier frustum rejection changed later model selections.

Run `tools/qa/suites/perf_scope_batches.json` with the shared runner.
A newly active particle atlas can require a preparation draw before
culling takes effect. Compare the initial image as well as each warmed
pair, measuring only the pair. Across nine Low views, all 230,400 HDR
pixels matched. In one run the wrapper skipped setup on 314 empty
attempts. Five skipped objects later returned. Both versions issued
206 draws and 87,121 triangles. Texture bindings fell from 1,730 to
424 and program changes from 296 to 140. The job alternates the order
of each pair and checks that an interruption restores the renderer.
Readback synchronizes the driver. Use these comparisons for image
correctness and counts only.

A separate instrumented Low replay used seed 11245 with the first move
at 7 and GPU timers off. The live probe counted program switches, texture,
buffer, framebuffer and vertex array bindings, active texture selection,
depth masks, front-face and culling changes, capability toggles, separate
blend functions and uniform writes. It excluded draw and upload operations.
Of 48 updates, 20 drew a fresh scope. Calls to
the selected state and uniform functions fell from 18,104 to 7,048 in
those scope passes. Across the 18 complete updates with matching draw
counts the same functions fell from 62,446 to 52,535 (15.9%). This
excludes updates 14 and 38 where non-scope draw counts differed.

The main view applies the same check only to its own scene, camera and
composer input target. The first successful draw after applying graphics
settings still prepares empty effects. Shadow and ambient occlusion passes
retain their previous behavior. See `ao_matrices.test.mjs` for the
preparation, retry and nested draw checks.

In nine separately instrumented frozen pairs using the main view, 211 of 1,392 attempts
were empty. All 1,181 draws and 1,129,327 triangles matched, along with
290,385 HDR pixels and 1,157,238 final canvas pixels. Of 40 skipped
objects, 23 appeared again. Across a separate Low turn replay, 41 of
48 updates matched on draw counts. Monitored WebGL calls across those
41 updates fell from 108,786 to 100,362 (7.7%). The seven other updates
differed by one particle draw. The setup savings here and in the scope
use different samples and should not be added.

#### Sky geometry

The scope now uses the same sky vertices, UVs, face order and weather
animation. It limits the draw to a conservative interval of indices using
the local bounds of each 96-face block. The range resets after the draw
and before other cameras render. Across six frozen views, the sky submitted
22,752 triangles instead of 54,144. The entry view used 2,496. The tests
compared the entire world in the 160×160 HDR scope target on software Low
with full and trimmed ranges. All 153,600 pixels matched bit for bit.
This covers those six images before lens compositing. See
`tools/perf/sky_ranges.test.mjs` for the geometric check, including a
transformed sky, the horizon, poles and interrupted draws.

The main camera also uses this range check. With six frozen views at
67.70° vertical FOV, Low and Medium each submitted 37,632 sky triangles
instead of 54,144 (30.5% fewer). The entry view used 7,200 of 9,024.
All 193,590 Low and 345,600 Medium HDR pixels matched the full draw in
all four channels. Other triangle counts and draw counts matched.
These paired readbacks check images. They do not measure frame pacing.

#### First visible frame after a turn

Three collects mesh geometry before calling its per-mesh render hooks.
A bot now selects its existing body indices at the parent pivot during
collection, with independent hysteresis for the main and zoom cameras.
The game also resolves map and bot visibility once after updating the
eye matrix, before the first fresh scope draw. Reveals can refresh their
poses before either camera caches bone transforms. Reused half-rate
scope images still follow the existing refresh schedule.

* In two first views, updates 2 and 10, the same 14 body draws submitted
  15,798 triangles instead of 51,774 each time. Bot triangles in the main world
  pass fell from 58,966 to 22,990 and from 65,265 to 29,289. Some later
  samples varied by one bot between runs. These counts measure geometry.
* A separate 19-pass Chromium test placed two bots 70 m away. Each
  body switched from 7,899 to 25,887 triangles for the zoom camera
  and back on the very next main draw. All 238 part submissions matched.
  The turn replay alone had no bot draws in its 18 instrumented zoom views.
* Of 20 fresh scope draws, 20 used the previous bot visibility update
  and four used the wrong map cell before the order change. The repeated
  run had zero of either. Visible scope draw counts matched in this path.
  Ambient particles can vary because emitters now consult the current
  cell. See `bot_lod.test.mjs` and `scope_visibility.test.mjs`.
* A rapid turn on open ground can reveal a low-rate pose without a
  wall transition. The first draw now consumes any elapsed animation
  time once, including on frames that skip the wall test. The spare
  model regression covers 20 and 35 m and the 98% horizontal position
  on the left at 120° and on the right at 128° in a 32∶9 view. The shared eye matrix
  replaces 17,664 calls to `getWorldDirection` in the 1,200-update Low
  replay. Both versions evaluated 773,586 tracks and scored 14–0. The
  revised poses matched a control that recomputed the camera matrix
  before every test. All 541 repeated draws matched forced bone updates.
* Occlusion checks reuse the six sample definitions and a Rapier filter.
  In a 300-update Depot replay with 15 moving actor positions, all
  17,724 ray samples and 3,870 world queries matched. V8 allocation
  estimates for a culling update fell from 58–66 kB to 35–37 kB across
  two run orders. CPU time varied too much to infer an FPS change.
  `occlusion.test.mjs` covers sample locations, early exits and an
  endpoint tie.

#### Geometry and visibility

The simplifier retains the source attributes and reduces the index. The
rigid merge now copies only vertices referenced by that index. The shadow
reduction still sees the original positions and bounds. Across nine batches
from seven bot visual families, 101,561 vertex records fell to 58,245 and
3,949,068 buffer bytes to 2,381,916. All 36,514 visible triangles retained
their positions and shading attributes. The four merged shadow streams
and 77 cache entries matched byte for byte. These counts exclude textures,
individual unmerged pieces and the original models.

Transparent level batches keep their original draw order. Before submission,
each camera rejects a batch only when every piece misses the frustum. Across
1,351 depot cells and seven route views, transparent draw counts fell from
14,765 to 12,922 in the main view and from 10,972 to 3,790 in a narrow view.
A separate frozen Chromium comparison on Low toggled this test on 17 meshes
with 15 bots present. Total draws fell from 788 to 770 over five main views
and from 126 to 88 over three zoom views. All 881,035 compared pixels matched
across those eight targets and five final canvases. The east main view saved
no draws. See `wall_depth.test.mjs`, `static_batch.mjs` and `merged_shadow.test.mjs`.

The burned sedan uses the two index buffers already simplified for its
shadow. Color draws retain the original positions, UVs, normals and
materials. The reduction uses position error, so texture interpolation
and edge pixels can still change. Each camera selects detail before Three
collects the meshes, based on distance, projection and target height.
A 12% margin prevents repeated switches near the threshold.

In a separate Chromium check at 50 m and 73 m, each 243p world draw
submitted 5,997 triangles. Switching immediately to a 256 px camera with
a 10° angle submitted all 71,434. The 5 m view also used the full scan.
The 13 camera checks retained the same collision and shadow geometry
without running the simplifier again. See `car_lod.test.mjs` for the
headless checks, including high resolution and independent camera history.

The paced replay compared forced full detail to automatic selection in
one build. The sedan appeared on 22 updates and kept both draws each
time. Each appearance saved 65,437 triangles. Other world geometry also
differed by 124 triangles on update 4 and 54 on update 28.

| Low, same build | Full detail | Automatic |
| --- | ---: | ---: |
| World triangles on update 4 | 166,584 | 101,023 |
| World triangles on update 28 | 166,578 | 101,087 |
| World GPU time on update 4 | 590 ms | 542 ms |
| World GPU time on update 28 | 101 ms | 111 ms |
| Longest gap between callbacks | 1,441 ms | 1,589 ms |

The first visit still costs much more than the repeat. The lower triangle
count did not yield a consistent reduction in frame time.

#### Changing the selected models

A menu edit schedules shader preparation after 32 ms. It prepares both lighting states
when foreground shadows are enabled and restores the original target before yielding. It checks for
another selection, a renderer change, a hidden tab or a closed menu before reading
programs. A busy driver can outlast the 1.2 s readiness budget. Play never awaits this
work. A single driver call can still block input even though the loop yields between
slow reads. The spare model and currently selected primary share the same preparation.

After each 48-frame trip, a separate paused-menu test changed the primary, left the
menu open for 1.3 s, then measured one update in the range. This includes texture
uploads and, on the first selection, the new range materials.

| First update in ms | M4 | MP5 | AK | SCAR |
| --- | ---: | ---: | ---: | ---: |
| Original menu | 1,360 | 54 | 402 | 141 |
| Menu preparation | 844 | 48 | 19 | 58 |

Each row is a single SwiftShader run. On the M4, the menu submitted 12 programs but
did not finish the queries before the range opened. An earlier trial with a 1.5 s
menu pause measured 245 ms on M4 and 123 ms on MP5. The AK queries in the second row
took 227 ms in the menu, including one 79 ms call. These measurements show the shift
in when work runs. They do not establish a stable speedup. Disabling diagnostic checks
left the first M4 update at 1,015 ms with waiting shifted to uniform discovery, so
the game keeps shader diagnostics enabled.

A first selection can restore as much as 48 MiB of full-size images on Low.
The menu prepares restored maps for the selected pair and active bot models,
including a previous selection still visible on another actor. It checks the
selection and the pause state between batches. On software it polls a WebGL
fence first because one upload behind the previous draw blocked a test menu
for 2.14 seconds. Resume never waits for this work.

In two fresh Low replays with matching rosters the test first let previously
submitted rendering finish. Selecting SCAR then staying in the menu for
two seconds moved all 12 model uploads and three program-log reads out of the
first update. That update took 34.5 ms versus 304.7 ms on immediate resume.
With two previous frames still queued in a separate pair, two seconds left
all 12 uploads for the first live frame and 5.5 seconds left none. These
single comparisons include other rendering and driver work. Returning
quickly can still hitch. No fixed delay is imposed by the game.

An optional bot model that failed to download used to leave the actor empty-handed.
If the player then selected that model successfully, the next bot respawn could
simplify it during play. In a failed VSS download replay, all 32 reductions moved
to the paused selection and both respawns ran zero. Until recovery the bot uses
another prepared model and its matching pose while keeping its original gameplay
selection. A cancelled download or one that finishes in play cannot publish an
unprepared model. It can take another paused edit and a respawn to see the correct
model. The normal startup still made 95 reductions in the same fixture.

A server returning success and then stalling after 4 KiB of an optional
model caused two consecutive 30 s Play timeouts. The shared background
request now has a 15 s head start before bot preparation uses the available
visuals. In a local HTTP replay, the first attempt reached roster assembly
after 14.8 s and the second immediately. Both used the same pending response.
Explicit player selections still wait for the requested model. If no bot
choice is available, the loader also prepares the fallback primary's world
shaders. The fallback needed three world shader signatures beyond its
first-person variants. A fallback swap clears the previous hand anchors.

#### Turning back in the office

`node tools/qa/door_reversal_traversal.mjs` drives the real keyboard bindings,
movement controller and crowd at 30, 50, 60, 75 and 120 Hz. The player blocks the
check-in door at (−1.55, 0, 38) for 2.5 seconds with two approaching bots on
each side. The player walks out and optionally doubles back after 3.4 s.
A fresh destination can send a bot straight back across the player.

The crossing now keeps the player's temporary crowd slot through a close
pass. It starts at 1.1 m and releases at 1.6 m on the new route. At the
original destination a stopped player can still be in the way. Check the
bot's next step as well as the last reported position. A larger fixed
radius caused a new missed crossing at 100 Hz.

Separate offline patrol sweeps used two start times for bot decisions, straight
and reversing inputs, seed 777 plus 1, 2029 and 5213 and rates from 30 to
120 Hz. Using one boundary for entering and leaving led to 282 temporary
slot creations across 70 runs and a 30.54 s stall. Two boundaries and the
next-step check brought these to 109 and 10.27 s. Minimum player clearance
was 12 mm. This earlier reversal change affected arrival times on 17 of
720 fixed routes. The largest slowdown
was from 3.84 to 4.61 s. The 95th percentile stayed at 5.36 s. Of 56
additional input checks at the ground-floor and upstairs check-in
openings, eight early and three late rightward exits had contact. These
scripted starts concentrate traffic and cannot establish a match-wide rate.

For a player turning across a queued follower, the lead bot can now
reserve a passing lane while the follower moves aside. This requires
opposing two-person queues. Reserving the lane for a single pair also
caused a new seven-second timeout in the upstairs control.

| Check-in replays | Before | With the queue change |
| --- | ---: | ---: |
| Contacts in 56 keyboard replays | 11 | 3 |
| Worst overlap in those replays | 584 mm | 302 mm |
| Contacts in 36 early right turns at 30, 60 and 120 Hz | 36 | 0 |
| Contacts in 36 late turns at those rates | 16 | 16 |
| Contacts in 32 new turns at 45, 75, 100 and 160 Hz | 24 | 8 |

The first set and the timing sweeps overlap. The last bot arrived later
in 24 of the 36 early turns. The worst delay was 2.17 s, and all 36
finished within seven seconds. The 720 fixed routes, 70 patrols, 48
upstairs checks and 32 smaller queues matched their earlier results,
including existing deadline misses. The timing sweep still reached 324 mm.

A follow-up gives the rear bot extra waiting space when the player
turns late with room to pass. The 120 Hz regression uses two pairs at
the ground-floor check-in, seed 777, negative direction and a 2.5 s hold.
From release, hold W on frames 0–86 and D on 58–74. A 302 mm overlap
became 144 mm clearance. The last bot arrived at 3.98 s. The test
includes the two adjacent turn times.

Replaying the 56 input checks reduced contacts from three to one. The
remaining 30 Hz turn overlaps by 234 mm over eight ticks. Among 100
right turns toward decreasing Z (26 early, 74 late, eight also in the 56),
contacts fell from 71 to 26. All four bots arrived in each replay. The
latest arrival was 5.94 s, though one arrival took 2.10 s longer than
before. Allowing the retreat with less space led to two missed
seven-second deadlines at seed 4533. Keep both as controls. All recorded
measures matched in the repeated 720 fixed routes and
70 patrols. The 45 Hz miss at seed 12018 and a 10.27 s pause in the
seed 777 patrol at 120 Hz both persist.

Two additional 30 Hz turns at the same door exposed seven-second
timeouts. A follower that has crossed to the opposite lane can now steer
around the jamb after the reservation expires. A stopped player also
moves the waiting spot back by enough room for a bot. With W on frames
0–21, D on 9–12 and D on 13–16 in separate runs, all four actors
arrived by 5.50 and 5.73 s. The latter left 13 mm of clearance. The
56 and 100 input suites retained their existing contact counts. The
largest additional delay in the 100 cases was 253 ms. The later 15–18
turn still had 234 mm of overlap at this stage.

The follow-up reserves room before a centered player turns across the
rear bot. At 30 Hz the turn on frames 15–18 now leaves 145 mm of space
and the last bot arrives in 4.00 s. Seed 4533 at 50 and 75 Hz also
cleared, in 4.42 and 4.20 s. Contacts in the 56 keyboard and 100 timing
cases fell from one and 26 to zero. There is a cost to yielding earlier.
On 719 completing fixed routes the 95th percentile of the last arrival
rose from 5.36 to 5.61 s. The largest increase was 1.74 s.

At (−2.4, 0, 32), with seed 12018, a follower stalled at the jamb after the
player left. For a blocked turn on the original route, local steering now
resumes once the player clears the doorway. The 45 Hz backward exit in
`door_queues_traversal.mjs` finished in 4.41 s, down from 14.74 s. All
720 fixed routes finished within seven seconds. A separate 46 Hz
replay with the same seed still blocked three bots at that stage.

In narrow doorways the follower now gives the opposing lead time to
step away from the jamb after the player has passed. At 46 Hz and seed
12018 the last arrival took 4.11, 4.33 and 4.11 s after holds of 114,
115 and 116 ticks respectively. All 720 fixed controls passed. Their
95th percentile fell from 5.59 to 5.54 s. The largest individual delay
was 0.93 s. A player turning at a shallow angle can still cross the
waiting spot, so bots also predict where that path will meet the queue.
A later reversal can cross the follower's lane after the initial
sidestep. The follower keeps that lane free until the crossing finishes.
All 618 shifted approaches in three sweeps finished without contact.
In a separate set of 96 wider starts near the desk, contact or deadline
failures fell from 35 to nine. Five missed the seven-second deadline, down from 14. One
existing contact at +0.11 radians worsened by about 9 mm. All 720 fixed
routes kept their prior arrivals through this last change. See the
[queue](QA_REPORT.md#queue-in-priority-order) for the remaining checks.

A repeated sweep of 70 patrols had no player overlaps. The longest
interval with less than 0.25 m of movement while pursuing distant goals
initially rose from 10.27 to 16.75 s. This measure can span changes of destination.
Reproduce at the check-in door facing decreasing Z with seed 5213 at
60 Hz. Hold for 150 ticks, enable patrol decisions on release, walk
forward on frames 0–43 and leave input idle for the rest of 35 seconds.
The second bot kept choosing a blocked route. When a player still
occupies the same doorway, a patrol now remembers which destination
timed out. The usual scoring penalty discourages another immediate
attempt. The 60 Hz stall fell to 4.72 s. The worst of the 70 replays
was 4.93 s at 30 Hz. A trial that picked a nearby waypoint instead
stalled for over 24 seconds in two other replays. Both reversals are
covered by the 18-second checks in `door_reversal_traversal.mjs`.

The latest check-in change predicts the crossing at the follower's
current position. The bot leaves a body width on late turns. Among 714
shifted starts, all four contacts and five deadline misses cleared. The
minimum clearance rose from −150 to +51 mm and the 95th percentile
remained 5.93 s. Of the completed routes, 124 took longer, by up to
1.83 s. The separate 720 fixed arrivals and 70 patrol results held.

#### Late sidesteps on the upper bridge

When a player starts stepping sideways into the passing lane, a nearby
bot can now brake and reserve room for one crowd update. Opposite
requests cancel the extra offset. The crowd never moves the player.
After passing, a bot can reserve the player's physical radius behind it.
An approaching bot takes priority. In mirrored 50 Hz replays at seed
2029, the 1.55 s sidestep left 54 mm of body clearance and the 2.25 s
reversal left 71 mm. At 1.68 s, a 28 mm overlap became 9 mm of clearance. Run
`node tools/qa/bridge_contact_traversal.mjs` to check both directions
and two 60 Hz controls from the far rail and on a diagonal.

In broader movement replays an overlap over 5 mm counted once per route.
The 108 seed 2029 cases at 50, 100 and 165 Hz went from 16 overlaps
to two with braking, then to zero with the extra space after passing.
In 132 held-out cases the count went from 28 to 12 to eight. Including
408 other routes, the last change cut the count from 21 to 13 across
648 routes without any new or deeper contacts. Among 96 nearby timings
it fell from 32 to 25. These sets can share schedules.

When a player crosses from the far rail, a bot can now start braking
while there is room for the 80 ms forecast and two reaction ticks.
A short step across the center line keeps the existing reservation
until the bot switches sides. On 125 distinct combinations of tick
and rate, contacts fell from 73 to 12. In two replays at seed 2029,
the player faced +x at x = 33.95 and stepped 0.31 m. The worst retreat
in 50 ms fell from 473 to 231 mm at 120 Hz (press at tick 177) and
from 577 to 263 mm at 240 Hz (tick 356). The 648 earlier routes kept
the same trajectories. Separate diagonal and far-rail checks fell
from 66 contacts to 62 in 144 runs, and 20 Hz checks from 100 to 96
in 208 runs.

On another 216 angled starts, contacts fell from 90 to 11. Some
previously clear routes took up to 1.51 s longer. Peak speed increased
in 63 of 216 runs. Two 240 Hz approaches with 0.24 rad of extra yaw
rose from 4.9 m/s to 8.04 and 8.35 m/s for one tick.

A long lateral step can exceed the navigation forecast's 25 cm cap.
The bot now brakes earlier if the player moves sideways and there is
still a full forecast interval before they pass. At seed 2029, x = 33.875,
yaw π and a 1.1 s delay, step 0.62 m toward +x at 1.47 s. Overlap of
341 mm at 120 Hz and 59 mm at 240 Hz became 179 and 204 mm of clearance.
The earlier 648 crossings, 48 under-deck and 216 angled controls were
unchanged. In 288 release variants, overlaps over 5 mm fell from 74 to
42 and peak speed from 19.10 to 7.56 m/s. Some short steps now delay
the bot by up to 1.5 s. A separate 240 Hz replay at yaw π + 0.04 and
1.46 s still has 56 mm of overlap and a one-tick spike to 18.98 m/s.

#### Streaming live effects

With the shared QA runner active, run
`node tools/qa/submit.mjs perf tools/qa/suites/perf_first_use_buffers.json`.
The replay uses a fresh Low page at 478×269 (239×135 internally), seed
11245, 15 bots, the first camera move at update 7 and no GPU timers.
It records `bufferSubData` for each of 48 fixed steps. Save the in-game
stall report in a separate live match. The fixed-step replay bypasses
the ordinary frame monitor.

Effects and ambient particle pools rewrite a contiguous prefix. The
renderer now marks that prefix for transfer and leaves idle buffers
alone. Initial allocations still cover the full capacity. An undrawn
update can flush once after reset. The next activation replaces all
live data. `instance_updates.test.mjs` checks the uploaded values using
Three's WebGLAttributes, including sorting, compaction and reuse.

In the 48-update Low replay above, WebGL `bufferSubData` calls fell from
3,192 to 1,280 and transferred bytes from 22,855,680 to 895,616 (96.1%).
On update 3, the first with a fresh scope image, the main scene
requested 447,360 versus 15,808 bytes. The scope itself requested none. All
48 draw counts matched. The first scope view differed by 50 particle
triangles. Over the two intervals entering 6 and 7 the waits totaled
1,385 and 1,464 ms respectively. The latter replay overlapped a CPU test.
There is no evidence here of a shorter pause. The GL census now accounts
for partial views and element counts in the WebGL2 upload overloads.

Static impact marks occupy a ring. Each change now queues only the
consecutive slots written since the last upload, split into two ranges
on wrap. After initial allocation one new concrete mark transfers 68
bytes instead of 14,960. A mark without an atlas transfers 64 bytes.
The test above uses real Three upload code with a simulated GL buffer
and checks two cameras, missed draws, multiple laps and rematches.

A bounce calculation had overwritten the surface normal before testing
for rest. In a ten-second Depot stress case at 60 Hz, 32 pieces on a
flat road issued 19,200 collision rays before the fix and 2,042 after.
On the south ramp the result was 19,200 and 2,431. Dirty matrix updates
fell from 600 to 65 and 81 respectively. The pieces remain in the scene
until normal expiry. The regression drops both sizes on level and
sloped Rapier colliders at 10–240 Hz, checks surface alignment, expires
an earlier entry and reuses a slot.

#### Fire visibility and particle orientation

The stretched particle shader used a left vector where it needed a
right vector. This reversed triangle winding and hid sparks and distant
streaks. The new basis has positive orientation for any velocity,
including a direction parallel to the eye. Keep back-face culling on.

The world and zoom cameras now check the full extent of each active
fire, ember and smoke sprite before skipping a pool. Include the atlas
aspect ratio and projected velocity. A new atlas gets a preparation
draw. Transformed pools retain the conservative fallback.

In Chromium on Low we compared nine frozen views with this culling
enabled and disabled, both with the corrected shader. The main camera
drew 21 pools instead of 27, and the scope drew 13 instead of 27.
The combined triangle count for these pools went from 8,148 to 5,216.
All 290,385 main HDR pixels, 230,400 scope HDR pixels and 1,157,238
final canvas pixels matched. Each pool later reappeared at least twice
per camera. A separate check suppressed individual pools. Removing
embers changed eight main and 105 scope pixels, confirming they were
visible in the comparison. For a spot check, stand at (31, 0.06, 38),
look above the burning car near (32.93, 2.17, 44.68), turn away and
return. Individual sparks vary with time. See `fire_visibility.test.mjs`.

The same per-camera check now covers five distant particle systems.
Run `perf_distant_visibility.json` with the shared QA runner.
Across ten alternating pairs, including an elevated view and a triggered
event, distant draws fell from 34 to 14 on the main camera and from 34
to 8 in the scope. The combined triangle count fell from 3,964 to 2,412.
All 322,650 world HDR, 256,000 scope HDR and 1,285,820 final pixels
matched. Omitting visible smoke changed 5,650 world and 25,600 scope
pixels. Smoke reappeared twice in the world and three times in the scope.
These frozen views were warmed before comparison.

In two separate live replays the number of distant draws across 20
scope refreshes fell from 54 to 4. The first zoom still included local
smoke. Updates 3–13 took 6.81 s in both runs. Ambient populations varied.
In a separate Node benchmark with 76–223 active sprites across Low
and Medium snapshots, the five sphere tests together took a median
of 0.26–1.73 µs per camera depending on the view.

For unstretched cards touching a side plane, the renderer now checks
the rotated rectangle against the view at that depth. Stretched sprites
keep the conservative sphere. The first use of each atlas still draws.
The ten views in `perf_distant_visibility.json` retained identical
output, world HDR and scope HDR images with the new check.

A second SwiftShader comparison against the previous sphere test
covered all eight moving particle pools. Across 11 pairs all 2,050,917
pixels matched. Seven normal views and a restored state used 35 draws
instead of 40. The other three pairs placed sprites at the camera
corners and brought them back into view, saving another six draws.
Suppressing visible flames or either smoke pool changed the image in
both cameras. The opening and first turn saved zero draws in this run.
The CPU geometry checks are in `fire_visibility.test.mjs`. The browser
job `perf_distant_visibility.json` now includes a separate 25,600-pixel
corner check. In two runs the restored plume changed all 25,600 scope
pixels when suppressed, with 100 and 109 instances respectively.

Rain had the same winding error. The corrected shader caps alpha at
0.55 when sunlight and lightning combine. Integrating gust velocity
once per update avoids multiplying each new gust by the full match age.
In the 64×64 `particle_winding.json` check, a test streak lit 40 pixels.
Adding horizontal wind drift shifted its centre from 32 to 42 pixels.
Reversing either the rain or the ember triangles lit zero pixels. The
test also checks a streak travelling toward the camera and the distinct
near fades for local and distant effects.

Rain and ground splashes share 17 shelter bounds on Depot. Two angled
roofs use a local footprint within a larger box to leave exposed road
wet. The tower uses the high edge of its sloping roof. Bounds include
the existing 0.35 m margin. These masks leave navigation, indoor light
and dust coverage unchanged. Splashes still occur at ground level only.
The isolated shader test hides a streak at seven covered positions
and shows it at five exposed controls. It also checks a splash on
either side of the angled container and beyond the 9 m fade.

Rejecting fully faded sprites before testing indoor volumes reduces
the number of box comparisons. At 60% rain, sampling 200,000 uniform
positions per view with four vertices per sprite gave these estimates
for all four weather systems. Each check counts one vertex against
one box, excluding the additional rotated footprint calculation. These
estimates do not measure GPU time or account for branch divergence.

| Camera position | Preset | Original checks | With shelters and early exits |
| --- | --- | ---: | ---: |
| (31.5, 1.65, 3.5) | Low | 9,377 | 7,294 |
| (31.5, 1.65, 3.5) | Medium | 36,990 | 31,752 |
| (34.5, 4.5, 0) | Low | 10,627 | 7,526 |
| (34.5, 4.5, 0) | Medium | 42,490 | 32,460 |

#### Static weather quads on software renderers

On paced Chromium SwiftShader the rain, dust motes, embers and ground
splashes submitted thousands of tiny instances twice, once for world
color and once for the transparency mask. Software devices now use one
indexed mesh per system with four copies of the original seed per quad.
Hardware still uses instancing. Each preset selects a prefix in the same
order, including zero splashes on Low. No vertices change during play.

At the maximum 7,740 quads the expanded position, seed and index
buffers use 959,760 bytes versus 124,080 with instancing. The extra
835,680 bytes per copy buy lower software draw costs. These are buffer
sizes, excluding browser and driver overhead.

We measured the sum of eight elapsed graphics queries per update on
manual Medium at 478×269 in the Range. Across six updates, median
weather time was 30.49 ms with instancing and 4.04 ms in the production
expanded path. A same-build diagnostic that swapped geometry at runtime
measured 4.00 ms expanded and 67.81 ms instanced. The instanced repeat
had unusually slow draws in other passes too. Both layouts kept 146
programs, the same triangle counts for the weather and 649 total draws
over the six updates. Per-draw queries can perturb scheduling. In the
two production runs Play through the final fence took 4.27 and 4.78 s.
These runs establish a local cost reduction only.

On the same software renderer, `perf_weather_geometry.json` compared
each of the four effects and the combined image across nine views and
all four presets. The two layouts matched across 5,786,190 HDR pixels
in 45 pairs. The isolated layers covered 27,548 rain, 118 mote, 38 ember
and 54 splash pixels. The test restores splashes after switching to Low.
Use `particle_winding.json` to verify orientation and roof coverage.

#### Floor and step contact during long frames

In `ground_drift_motion.mjs`, a tilted contact on Depot's flat base can
push a grounded player up and sideways. The horizontal retry looks one
normal step ahead for obstructions but moves only the requested distance.
That check preserves the approach to low obstacles. The worst camera
step across 52 wall approaches fell from 38.88 to 7.18 mm. All ordinary
query counts and camera hashes matched over 168,483 movement updates.

On stacks at (12.6, −22) and (29.5, 6), the downward step check could
slide off the lip and apply that lower height at the original horizontal
position. Using the first contact when the raised capsule clears the lip
removed penetrations over 10 mm in three of 153 delayed approaches.
The other 150 and all 153 steady controls were unchanged. The affected
players climbed with at least 19.94 mm clearance. Test with 30 idle
ticks at 60 Hz, then walk forward at 120, 90, 144 and 30 Hz, followed
by 50 and 100 ms ticks. Continue at 60 Hz through the climb.

When that same downward sweep slides along a taller crate, the new
step check rejects contact above the lifted feet, allowing 5 mm of
compression at the step limit. It reuses the existing hit. Across
1,098 approaches to 61 points on 21 faces of eight cuboids at nine
distances with and without a delay, 24 paths changed. The 22 penetrations of the tested lower box
cleared. On those 24 paths the worst camera hop fell from 524 to 65 mm.
All 186 approaches to a 450 mm tread kept their previous pass or block
result, including four climbs where prior contact penetrated the tread.

A separate error let the horizontal sweep step onto a second box.
Discarding its vertical motion placed the player inside the upper box.
The controller now rejects that extra lift when the support ray misses.
Comparing against a separate capsule clearance query on all 1,098 paths
gave the same movements without adding a query. The three affected
camera steps fell from 527, 205 and 516 mm to 7, 2 and 4 mm respectively.
Minimum clearance across the tested lower and upper boxes was 19.85 mm.

On the west stack, the controller could pivot the player onto a corner
464 mm above the floor after already stopping at its vertical face.
On a head-on approach the player now keeps that earlier stop. Starting
at (−27.713849, 0.05, 14.103507) with yaw −1.37079633, the delayed
camera jump fell from 131.7 to 7.9 mm. The first guard changed six
of 1,098 paths. Retaining the stop through consecutive hits on the
same corner changed 11 more, without another contact lookup. The
peak camera jump at (−9.677124, 0.05, 21.432489) fell from 117 to 8 mm.

The manual step check could also treat a brief gap under the feet
as extra reach. For a steep lip without support below the center,
the check now accounts for up to one skin width of settling. This
changed 14 paths. All 549 steady and delayed pairs now agree on
upper and lower crate access. All 186 approaches to a 450 mm step
and 272 oblique controls retained their earlier results. All 833
building traversal checks passed at 30, 60 and 120 Hz.

Ordinary movement kept the same query counts and camera hashes over
168,483 updates. Staying blocked means additional collision work on
subsequent attempts. In 73,566 updates against stacked crates the
manual correction raised sweep counts from 120,285 to 120,509 and
contact reads from 74,398 to 74,611. The largest remaining eye step
over those 1,098 approaches was 100 mm.

Four steady and delayed pairs in a separate 624-run sweep disagreed
on a legal 435 mm pallet. A head-on stop can lift the capsule slightly
or slide it back off the lip. The controller now retries that same
face only when the raised sweep clears it. It checks the approach
floor under the centre, then under the trailing edge if the first ray
misses. Both gap cases are in `tools/qa/ground_drift_motion.mjs`.

With the centre check, successful climbs rose from 27 to 306 of 306
across nine starting distances. The largest vertical camera step rose
from 127 to 130 mm. In 102 fixed-rate checks at 30, 60, 90, 120, 144
and 240 Hz, all climbed where none had before. The peak camera step
at 30 Hz rose from 72 to 151 mm. Over 20,502 updates in the 306 runs,
controller sweeps fell from 27,929 to 22,382 and contact reads from
19,736 to 12,456. These counts exclude the floor rays. The 1,098
taller crate approaches were unchanged.

In a separate synthetic sweep over gaps of 250–375 mm, checking only
the centre left 61 of 624 legal crossings unfinished after about
0.78 s. The trailing ray restored all 624. On 455 and 465 mm obstacles,
that change still allowed 129 of 1,248 approaches to cross above the
450 mm step limit.

A rounded contact at a high box edge can look like a walkable slope.
On head-on stops, the controller now retains the vertical face contact
when the lip on the same box exceeds the limit. The manual probe also
checks a high lift after a floor-only sweep. All 1,248 raised approaches
now stop. The 624 legal crossings and 186 maximum-height controls kept
their previous results. A separate set of 1,152 trials reduced straight
over-height crossings from 48 to zero and angled ones from 146 to 99
at yaw −0.07 or +0.18 radians. No legal crossings regressed in that set.

Across 1,098 stacked-crate runs, peak vertical camera movement fell
from 100.3 to 89.3 mm without changing access. The 73,566 updates used
120,837 sweeps and 76,927 contact reads, up from 120,509 and 74,611.
The 306 legal pallet runs took one additional contact read in total.
Movement, camera results and query counts matched across the separate
168,483 ordinary movement samples.

#### Landing late in a frame

The velocity midway through a long frame can underestimate the speed
at touchdown. The player now uses the swept drop and the average length
of positive airborne ticks to account for when contact occurred.
In `landing_phase_motion.mjs` a 4 m drop after 64 steps at 120 Hz and
one 100 ms step now costs 14 HP, up from six. It matches 76 regular
steps. A later delay after 74 steps still costs 15 HP. The 3 m and
3.05 m controls stay harmless.

Compared with matched steady drops, mean absolute damage differences
fell from 0.92 to 0.40 HP over 683 vertical landings and from 0.44 to
0.22 over 896 ledge exits. The largest remaining gap was four HP.
In 38 and 22 cases respectively, a delayed landing now deals damage
where the matched steady landing already did. No previously harmless
contact became damaging when the steady control was harmless.

#### Repeated CPU work

* In a separate Chromium run of `perf_cpu.json` at 320×180 with 11 bots,
  240 updates without rendering averaged 2.765 ms. The viewmodel took
  0.666 ms, bot updates 0.523 ms and the HUD 0.357 ms. Over 40 rendered
  updates the mean rose to 28.957 ms, including 22.472 ms inside
  `renderer.render`. This is elapsed time and can include driver waits.
  These samples use a different scenario from the opening turn replay.
* In `node tools/perf/actor_matrices.mjs --low --verify`, 900 warm-up
  ticks preceded 1,200 measured ticks at 60 Hz. Three evaluates every
  track with a positive action weight. In this earlier run, bot lower-body and aim fades ended
  below 10⁻²⁰ without stopping or restarting the actions. This reduced
  track evaluations from 902,340 to 773,586 (14.27%). The crouch
  regression checks immediate reactivation. In a separate comparison over 2,100 updates the largest
  per-axis difference in bot node translation was 0.789 µm. All 254,100
  first-person transforms matched exactly. All 541 repeated draws passed the forced matrix check.
  These counts do not establish a proportional frame-time change.

* A fresh pose can also serve the first camera. The root must match
  and carried props still update. Stationary body leaves cache only their
  local transforms. With and without `--low`, `actor_matrices.mjs --verify`
  compared 2,100 first visits and all 541 or 1,313 repeats to a forced
  traversal. It independently recomposed cached local transforms. Over
  1,200 measured ticks the first passes used 2,489,015 compositions before
  reuse, 1,938,072 after reuse and 1,639,752 with static leaves. Main
  pose digest, 773,586 track evaluations and score matched. This is a
  34.1% reduction in that operation count only.
* Between animation samples, moving bots reuse the body's local matrices
  while still moving the root and updating world transforms. This cut
  first-pass compositions again, from 1,639,752 to 796,983 (51.4%).
  The same two verification runs matched forced updates. Nine live
  Chromium Low Control frames also matched on 16,749 transform checks
  and 945 inverse binds, including held and freshly sampled draws.
* A separate Low replay timed first camera traversals with the thread
  CPU clock. Each of 1,200 measured ticks after 900 warm-up ticks used
  four samples per path in a rotating, balanced order. Median cost fell from
  0.330 to 0.289 ms over 4,800 samples per path. The 95th percentile
  fell from 0.836 to 0.819 ms. Elapsed times for full simulation
  updates without WebGL were noisy.
  Across four separate processes per version the median of per-run
  p95 times rose from 3.66 to 4.37 ms. This test does not establish
  an overall FPS improvement.
* A forced debug pose now binds only on request. A 15-bot start creates
  840 animation actions and 19,440 interpolants, down from 870 and 21,420.
  Neither ordinary fall path nor respawning binds additional tracks.
  The optional pose still works in `tools/perf/bot_lod.test.mjs`.
* Visible leg animation now updates the affected joints and leaves the
  last toe update for the full pose refresh. Hidden crouches still use the
  full leg path. During `character_motion.mjs` and `stair_contact_motion.mjs`,
  matrix compositions in the procedural pose step fell from 4,292,044 to
  4,057,076 and from 2,231,312 to 2,109,752. The pose hashes matched.
  A separate check including 173 hidden crouches and six reveals matched
  on all 6,726 sampled snapshots.
* Secondary and main cameras share bot transforms within a single update.
  A reveal between draws refreshes the pose. Outside those draws, movement,
  ray tests and paused cameras can recompute normally. With 15 bots and a
  second camera on every frame, the second hierarchy traversal averaged
  0.014 ms with reuse and 0.371 ms when recomputed over 1,080 timed updates
  after 800 warmup ticks in a Node simulation. A separate Chromium replay
  checked 36,934 world matrices across 293 repeated visits to bot roots.
  Every element matched forced recomputation. That browser run verifies
  transforms only. A single camera has no duplicate traversal to remove.
  [The optional Control replay](../tools/README.md#replaying-actor-transforms)
  includes the live camera schedule. Normal and forced runs averaged 0.007
  and 0.318 ms per tick for extra passes over 1,200 measured ticks. A separate
  verification checked 1,313 extra traversals including warm-up.

* In two 47 s Depot Control simulations at 60 Hz with 15 bots, the first eight seconds were
  excluded from timing. Across 2,340 samples per version, median update plus actor matrix
  traversal fell from 2.71 to 2.04 ms and p95 from 8.40 to 6.13 ms. Only needed limbs refresh
  between pose solves. Spare skeletons are detached and settled bodies stop updating. The
  sampled state and transform digest matched for the 2,820-tick end-to-end check on seed 43358.
  The paired timing fixture also used seed 41515 and excludes WebGL, HUD, sound and the rest
  of the scene.
* In a separate visibility replay with the same seeds, adjacent samples retested the last
  static box before querying the whole world. Exact endpoint hits still use the world query.
  Full queries fell from 217,559 to 62,669 with identical results on 217,570 samples. Eleven
  were too close to need a query. Estimated savings were 0.03–0.05 ms per tick.
* Across 216 spawn waves, skipping lower-ranked candidates and unused surface normals kept
  all 2,556 choices identical. Ray queries fell from 231,492 to 204,385 and median wave time
  from 5.37 to 3.32 ms.

* The next character pass refreshed just the two arm chains during the
  solve, then propagated fingers, legs and props together. In 600 mixed
  updates on the shipped tactical body, local matrix compositions in
  `_afterPose` fell from 171,182 to 126,838. Median Node thread CPU time
  for 600 actor updates fell from 40 to 32 ms across 64 warmed batches
  per version. This excludes behavior and drawing. Transforms matched
  on both bodies and on a separate hidden and stair sequence.
  `tools/qa/character_motion.mjs` checks the pose before scene traversal.
* Compare controller API counts and movement hashes using the commands
  below. Across 168,483 samples from two Depot fixtures and a separate
  wall-clearance scene, detailed contact reads fell from 116,981 to 68,895.
  All 152,982 movement sweeps remained.
  The hashes of position, velocity, height, eye motion, camera position
  and controller traces matched for each fixture. These probes add
  overhead, so use them for counts.
* Visibility writes now apply only changed bits between cells. A walk
  across the 1,351 baked cells in alternating row order made 30,742
  prop visibility writes instead of 392,587. Across all 2,883 cells,
  including gaps, writes fell from 429,663 to 66,810. All 372 target
  states and hidden counts matched in both directions. Enabling the
  table or recovering from an interrupted write forces a full update.

```sh
node --import ./tools/perf/player_counts.mjs tools/qa/building_traversal.mjs 30 60 120 240
node --import ./tools/perf/player_counts.mjs tools/qa/stance_clearance.mjs
node --import ./tools/perf/player_counts.mjs tools/qa/eye_clearance.mjs
```

### Live diagnostics

**Settings → Video → Save report** downloads `ironline-match-timings.json`. The current match report keeps
the peak, the worst frame of at least 50 ms and the last 16 such intervals. It splits update time across
the player and match, bots, navigation, world physics, camera and visibility, hands, effects, and HUD and
settings. The `probeReadPending` flag records a lighting read still in flight at the end of that
frame, even if it finishes before the next callback. These are elapsed main-thread times. The renderer can also wait for GPU work. A stall between
callbacks cannot by itself identify a GPU problem.

Save this report before starting the graphics benchmark, which resets
the match history. `softwareRendererDetected` records whether the renderer
matched a known software signature at startup. A false value cannot verify
hardware acceleration. Null means the classification was unavailable.
The worker records the flag separately in `lastUnresponsiveFrame.counters`
because a previous session can have used a different renderer. Older
records may omit it. The stall report omits the device name.

A worker watches for five seconds without progress during visible play and during
synchronous menu preparation (`loadoutCompile`, `shaderUniforms` and `rosterSetup`).
It stays disarmed in idle menus, during asynchronous waits and while hidden. It can save one
`lastUnresponsiveFrame` in IndexedDB with the frame, phase, observation time and recent graphics counters.
Counters refresh once per second in play and at entry to each preparation block. Heap bytes are optional. Opening the game again reads the most recent
record and discards records older than 24 hours. When the original page responds again, `responseAfterMs`
gives the observed interval. A `progress` response means a new frame or phase marker arrived. A `reset`
can come from a pause, hiding the page, leaving it or exiting a preparation block, including an error. An absent response means the worker never saw or
saved another marker. It cannot prove the browser crashed. A blocked worker, unavailable storage or
a whole-browser failure can leave the report empty. There is
no automatic upload. Repeated exceptions and lost WebGL contexts have separate recovery prompts.

A fresh `waitingForFrame` alarm can request a second callback behind the
pending one. If the original callback runs first, the probe does nothing.
If only the probe runs, the game replaces the lost request and starts
with a zero time step. The worker also monitors the first wait on Play,
Resume, a visible tab return and a live Range reset. Stored reports and
old callbacks cannot initiate recovery. If the browser stops delivering
**all** callbacks or JavaScript stops running, this mechanism cannot
restart the browser.

A transient update error used to clear monitoring for the callback
already scheduled to follow it. After successful input cleanup the
game now rearms the worker for that wait. `visibility.test.mjs` checks
both a lost successor and a slow one that arrives before the probe.

During startup, each parallel shader batch has a separate 60-second
visible-time limit. The loader polls readiness without reading uniforms,
can finish while hidden and releases its timers on cancellation or loss.
A timeout offers a one-session Low retry or a normal reload. This limit
cannot interrupt a synchronous driver call. The software test browser
lacks the parallel extension. Node tests simulate the never-ready driver,
hidden time, successful completion, stale contexts and the recovery UI.

In a Chromium fixture, blocking the page for 8.5 seconds during render left a record readable in another tab
after 5.5 seconds. Loading a fresh page preserved it. Pausing for another 5.8 seconds left that record unchanged.
In a separate synthetic test a 5.85 s forced pause inside menu shader compilation triggered
a `loadoutCompile` report after 5.32 s. The first reset arrived at 5.90 s.
The Chromium fixture `lost_frame_worker.json` drops the request on
a simulated tab resume and then the next live successor. It uses the
real worker, timers and browser callback queue. In one run, the worker
reported the two missing requests after 5,459 and 5,413 ms. A repeat
reported 5,073 and 5,469 ms. Each replacement started with a zero
time step. All four late callbacks were inert. The
fixture suppresses rendering during updates and never generates input.
It isolates scheduling failure from a wedged graphics process.

A real unresponsive match has yet to be captured. Run `node --test tools/perf/{hang_watch,stalls,frame_recovery,visibility}.test.mjs`
for automated coverage of frame phases and interruptions.

### Repeated long frames and lighting reads

The game used to ignore every interval above 250 ms. That protected quality settings during a pause
but left an overloaded renderer at full scale indefinitely. A simulated 30-second replay with steady
251, 400 or 2,500 ms intervals now takes four internal resolution steps down to the same floor reached
at 250 ms. This uses 1920×1080, 1.5 device pixels per CSS pixel and the Quality upscaler.
Other upscaling modes can take a different number of steps. A 300 ms hitch every 120 smooth 16 ms frames causes zero steps. The first long frame
is still ignored. If another starts within 500 ms of the last one ending, the controllers count
up to 700 ms of it. Hiding the document clears that history. Manual quality and automation still
bypass automatic tier changes. See `tools/perf/{resolution,visibility,adaptive}.test.mjs`.

A Chromium SwiftShader replay reproduced severe delays that eventually recovered. The first match
frame took 8.22 s with the menu draw deliberately skipped. In the warmed scene even a completed
WebGL fence could be followed by a long synchronous wait inside `getBufferSubData`. The browser
does this between animation callbacks, so profiling just the game update misses the wait.

For an isolated comparison we froze the warmed scene, used a 320×180 internal surface and counted
two 20-frame segments per variant in opposite orders. Lighting stayed fixed. We forced a capture in
the first six frames of each segment with probes enabled. Ordinary Medium samples at most one face every
four frames. It waits for the read to finish before starting another sweep. The rendering time ends
at frame 20 in each segment. Medium and higher hardware settings can now
render the six 32×32 views into separate rows of one target. Each face has its own viewport and
scissor. The six tiles share a single read and a reusable 48 KiB CPU buffer. Software renderers
use local, hemisphere and rim lighting without the sampled bounce light, including on manual presets.

| Over 40 frames | Six separate reads | One batched read | No probe work |
| --- | ---: | ---: | ---: |
| Draw calls | 12,362 | 12,362 | 11,880 |
| Buffer reads | 12 | 2 | 0 |
| Total synchronous read time | 5.58 s | 2.55 s | 0 s |
| Longest read | 0.70 s | 2.13 s | 0 s |
| Wall time through rendering | 25.68 s | 25.70 s | 21.87 s |
| Including pending transfers | 26.64 s | 25.70 s | 21.87 s |

These are shared-host software measurements. Batching reduced cumulative wait time, while the
longest read grew and wall time was effectively unchanged. Drawing without the probe changes
lighting. GPU timings on real devices and a trace of the permanent freeze remain outstanding. Two consecutive failed
reads for the active view now suspend the probe until the next life or probe rate change. Delayed success does not trip this guard.
It limits attempts and cannot free native handles left by a rejected Three.js call.
Querying every linked program's uniforms before the first menu draw also gave inconsistent timings
in reverse order and added 27 program log requests, 749 uniform lookups and 70 attribute lookups. That experiment is excluded from the game.

When the eye stays within 10 cm of the last sample in the same sun and indoor conditions, the game
now refreshes ambient light every two seconds. The six views face fixed world axes, so turning in
place can reuse the sample. Movement and a change of light zone restore the normal cadence. A brief
light captured on any face also keeps the next refresh on the shorter schedule.

This check ran the lighting update alone in a frozen Depot match at 60 simulation steps per second.
We forced the High sampling rate on SwiftShader at 320×180, waited for each transfer, and counted
WebGL submissions. Software presets normally disable this feature.

| Motion | Steps | Faces before → after | Reads before → after | Lighting draws before → after |
| --- | ---: | ---: | ---: | ---: |
| Turning in place | 600 | 139 → 30 | 23 → 5 | 5,576 → 1,205 |
| 2.5 cm idle bob | 600 | 139 → 30 | 23 → 5 | 5,571 → 1,204 |
| Moving 5 cm per step | 180 | 42 → 42 | 7 → 7 | 1,693 → 1,693 |

The first four spherical harmonic coefficients matched during turning and travel. During bobbing,
their summed absolute difference was 0.80% of the original summed magnitudes. These counts describe
only the lighting pass. The browser still took 4.05 s in a program log query on startup in this run.
Leaving the tab now also interrupts a menu benchmark waiting on asynchronous shader compilation.
This releases the benchmark and restores game settings while the browser may still be compiling.

### Memory and rematches

The initial texture budget caps the longest side, preserving the aspect ratio and source image orientation.
Low caps scenery and ordinary props at 512 px and fine cutouts and character models at 1024 px.
Automatic Medium caps scenery at 1024 px and ordinary props and bot-only images at 512 px. It retains full first-person textures.
Manual Medium and higher start with full sources. Reload after switching between budgets.

The following measurements compare the same build (`070590c`) before and after the texture change alone.
One headless Chromium tab ran 18 matches in sequence with SwiftShader on Low, cycling Control, team deathmatch
and free-for-all. The canvas was 448×252 with 336×189 internal rendering. Each sample included a rendered
frame and readback after 65 extra simulation ticks. Process memory is proportional set size (PSS) on Linux.
The GPU process here includes software rendering. PSS is neither dedicated VRAM usage nor JavaScript heap size.

| Measure | Original | Budgeted |
| --- | ---: | ---: |
| Median Chromium PSS | 3,884.8 MiB | 2,277.2 MiB |
| Peak sampled Chromium PSS | 3,910.8 MiB | 2,301.2 MiB |
| Median GPU process PSS | 2,130.6 MiB | 898.0 MiB |
| Median renderer process PSS | 1,569.9 MiB | 1,208.8 MiB |

Neither run lost its context or reproduced a freeze. In three 648×364 comparison views, the mean absolute
channel difference ranged from 0.40 to 1.32 out of 255. Actual device memory use, long-session behavior
and GPU frame times still need hardware testing. `tools/perf/texture_budget.test.mjs` checks size limits,
shared sources and orientation. `tools/perf/rematch_resources.test.mjs` checks release of retired bot
skeletons, armbands and dropped items without disposing shared materials.

The first-person models also share two external texture sources. A separate Chromium test loaded all ten
models. External image requests for the two maps fell from 20 to 2. Unique skinned-mesh images fell from
30 to 12, saving 72 MiB at four bytes per base pixel. The 40 texture wrappers retain independent sampler
settings. This later change was outside the 18-match comparison above.

With the complete first-person manifest, startup skips two static arm models totalling 1,175,816
bytes. The shared animation model still loads. A missing manifest or failed initial download uses
the static pose for the relevant family. The successful fallback stays for the session. Later
selection failures leave the current pair available for retry. See `tools/perf/arm_loading.test.mjs`.

Changing one slot keeps the other rig and its state. In a CPU replay of 216 changes with repeated
selections, rig builds fell from 432 to 217, geometry allocations from 1,451 to 780 and material
allocations from 658 to 360. Both runs settled at two live rigs. Editing the spare during a reload
keeps the active animation. Respawning still refills the inventory. See `tools/perf/rig_resources.test.mjs`.

Character meshes with the same inverse binds and ordered bones now share one skeleton per actor.
For 15 bots and a player body, the fully visible tactical fixture needs 16 bone textures instead
of 96, or 102,400 instead of 614,400 bytes of pose data. Animation buffers matched the original
per-mesh clones. Separate actors can still animate independently.

Two navigation leaks were reproducible without graphics. Recast's bulk parameter setter allocated
a native block per change. Updating the two live fields directly left zero such blocks behind
instead of 300 over six 20-second simulations covering all three modes. Bot positions, radius,
speed, life state and kill counts matched. A separate 500-rematch stress test with 15 agents
reduced retained parameter wrappers from 7,575 to 30, and query and filter wrappers from 502 to 2
each. These are object counts in the Recast bindings, not estimates of browser RAM. Recheck native
ownership on a dependency upgrade. See `tools/perf/bot_navigation.test.mjs`.

### Live CPU checks

Two fresh Node runs exercised 6v6 team deathmatch at a fixed 60 Hz with one scripted player, 11 bots,
physics, navigation, animation and ambience. Both prepared bot equipment before the match. These historical
timings start after roster creation. The table counts respawns after initial deployment and measures
wall time inside `Game.update`, including the first tick.

| Layout | Simulated time | Updates | Bot respawns | Live LOD jobs | Median | Over 50 ms | Longest update |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before transfer hall | 339.35 s | 20,361 | 93 | 0 | 1.07 ms | 7 | 123.76 ms |
| With transfer hall, before sidings | 346.37 s | 20,782 | 97 | 0 | 1.37 ms | 17 | 303.86 ms |

Neither run reproduced a multi-second update stall. The second run's longest update used 48.48 ms of
main-thread CPU time. The remaining 255.38 ms elapsed off that thread on a busy shared machine. The matches
and host load differed, so the timings cannot isolate the cost of the hall. These runs skipped rendering,
audio output and the HUD. They cannot establish browser frame pacing or hardware GPU performance.
Run `node --test tools/perf/bot_warmup.test.mjs tools/perf/stalls.test.mjs` for the repeatable checks on prepared
geometry, respawn reuse and long-frame accounting.

With a cold cache, the tactical bot’s 13 geometry jobs moved from first spawn to two menu tasks
(six for shadows, seven for distance detail). An early Play request waits for both. In a Node test
of the body alone, retained ArrayBuffer memory rose by 797 KiB during preparation. After one spawn,
the increase over the loaded template was 844 KiB in both versions. These are settled CPU memory
figures. The test did not measure GPU memory or total time to play.

### First-use rendering

First-person shader selection depends on the output color space, active lights and whether the pass
uses a shadow map. Startup prepares the equipped pair on the same linear target used during play. The
detached model uses the lighting of the scene it will join. When first-person shadows are enabled,
both models also compile with shadows off for deep shade. This trades some loading time for fewer
first-use variants. The program-key tests use Three’s own material and light state.

Before sun-ray warmup, a Chromium software capture at 800×450 on Medium recorded 89 programs when the menu opened. The
first east view added 26, including character materials and full-screen effects. The north view
added five, including the blur, copy and god-ray materials. Both views had first-person shadows off.
Alternating the two slots and forcing sun, shade, sun and shade added two, zero, two and zero.
The four additional programs were unnamed. Warming the five conditional sun-ray programs during initialization
removed all five first-use compiles in the same north view and preserved the Medium output byte for byte.
Low skips the warmup. A separate depth reuse test across 24 paired WebGL images removed one depth copy in
eligible configurations, with identical output. The capture included synchronous canvas readback and
cannot measure the cost of compilation. Test the same path on hardware before drawing conclusions
about the reported freeze. See [long animation frames](https://developer.chrome.com/docs/web-platform/long-animation-frames)
and [breaking up browser tasks](https://web.dev/articles/optimize-long-tasks) for trace interpretation.

### Historical High preset render test before the transfer hall and sidings

The reference is `130ac2a`. The two Chromium runs used the same pair of Vite entry files
(`index-DDWuhrby.js` and `index-DAlHXvGr.js`) and reversed their order on the second run.
The candidate includes the depot rebuild, bridge, spatial culling, prop LOD, shadow cache and
single-pass first-person lighting. These captures used navigation `b74c609d` and visibility `bd873bee`.
Later changes to the layout, controls, bots, UI and materials are outside this comparison.

| Mean per rendered frame | Reference | Candidate | Change |
| --- | ---: | ---: | ---: |
| Wall time, reference first | 478.32 ms | 427.85 ms | −10.6% |
| Wall time, candidate first | 539.40 ms | 502.92 ms | −6.8% |
| Pooled wall time | 508.86 ms | 465.39 ms | −8.5% |
| Draw calls | 244.56 | 219.71 | −10.2% |
| Triangles submitted | 457,191 | 347,052 | −24.1% |
| Shadow timer | 124.11 ms | 41.15 ms | −66.8% |
| World timer | 189.64 ms | 201.35 ms | +6.2% |
| Ambient occlusion timer | 65.27 ms | 73.70 ms | +12.9% |
| First-person timer | 71.16 ms | 85.73 ms | +20.5% |

The shadow pass alone ran 3.02× as fast. The pooled frame throughput ratio was **1.09×**.
The world, occlusion and first-person timers regressed in this sample. These are the next
profiling targets. A pass timer excludes some composer operations, including depth blits.

Both runs used SwiftShader, 320×180 native pixels, 11 bots frozen in the same poses and two
fixed cameras looking toward and away from the sun. Each build contributed 48 measured frames,
12 per view in each order. The harness warms shaders, then drains each batch with one pixel read.
Both historical comparison JSON jobs explicitly restore the High probe rate on software in
disposable test frames. Check `presetProbe` and `forceProbe` to distinguish this workload from
the shipped defaults. The reference rendered 12 probe faces per run and the candidate rendered six. Each build kept its
own cooldown and readback behavior. All 18 validity checks passed in each order. These samples measure
rendering in a shared software browser. They cannot establish a sustained frame rate on a hardware GPU,
live simulation cost or a precise speedup over an entire match.

To repeat, build the reference including its own assets in an isolated checkout, copy its
`dist/` contents into `tools/qa/build/baseline-main/`, and run the shared QA runner. Avoid
changing the working tree or starting heavy parallel tasks until both jobs finish.

```sh
# Start one worker in a separate terminal if the shared runner is not already active.
QA_WORKERS=1 QA_BACKEND=swiftshader node tools/qa/runner.mjs

# Submit in sequence from the project root.
node tools/qa/submit.mjs compare tools/qa/suites/perf_compare.json
node tools/qa/submit.mjs compare tools/qa/suites/perf_compare_reverse.json
```

Check `data.script.timingComparable`, both entry names, roster, camera and sample counts before
combining results. The two jobs above were `1797035223570_compare_fixedABRoster` and
`1797035223679_compare_fixedBARoster`. Results are local to the runner.

### Independent checks

- `node tools/qa/prop_lod.mjs` checks the projected simplification error, zoom behavior and indexing.
  For 299 instances at 100 m, 31 batches reduce the total from 323,297 to 137,096 triangles. This is a distance
  fixture. Actual frames contain a mix of detail levels.
- `perf_shadowrect.json` compares the cached shadow map to a full redraw at identical poses.
  Nine cases produced zero differing texels in 119,537,664 comparisons. On an earlier depot layout,
  `perf_shadowrestore.json` separately measured the High preset with 24 draws and 77,708 triangles
  in both paths. The partial restore copied 2,683,792 texels compared with 16,777,216 for the full map.
- `view_pass.json` checks native and output-resolution first-person composition, direct sunlight and
  switching back to Low. The in-game draw counter now includes offscreen work and displays the last
  completed frame.
- Dynamic resolution restarts its measurement on tab visibility changes. On Low, adaptive quality skips
  four ineffective reductions before adjusting bloom and, for automatic upscaling, internal resolution.

### Foreground animation and glass

The two-arm update now visits the shared hierarchy once. It updates the joints leading to the
sampled knuckles and caches the indices of open sleeve edges per geometry. Across 44,055 simulated
frames with rig changes, 47,931,840 world-matrix components matched the unoptimized version of
the same two-arm solver exactly. Median Node time for the solver went from 17–18 µs to 7–8 µs
on this shared host. This measures one CPU step. Use browser traces for gameplay frame time.

On Low and Medium, a 5% difference from the last rendered glass projection forces a refresh.
These counts use 60 Hz simulation with a counted renderer callback and the VSS at 390×844.
The scale error compares the projection of the image most recently drawn to the requested one.
It excludes camera motion across the image, object motion and GPU cost.

| 25-frame sequence | Worst error before | Worst error after | Submissions before → after |
| --- | ---: | ---: | ---: |
| Zoom | 13.17% | 3.63% | 13 → 20 |
| Reversal | 16.12% | 4.88% | 12 → 22 |
| Mid-zoom window rotation | 56.27% | 4.75% | 13 → 20 |

Settled zoom remained at 30 submissions per 60 frames. Keep the transition cost in the next
hardware benchmark. The cadence test lives in `tools/perf/hidden_view.test.mjs`.

On skipped frames the lens now maps the current camera rays back into the last drawn image.
It fades that correction during large turns or translation. The correction cannot reconstruct
newly visible objects, parallax or independent motion. A synthetic WebGL fixture used a moving
camera over a fixed facade at 16° vertical field of view. At 384 px, a 0.48° pan produced mean absolute RGB error of 16.79
before and 2.34 after on a 0–255 scale against a freshly drawn image. The mixed rotation and
scale case went from 23.73 to 2.48. Each variant submitted 70 scene draws. At 1.32° the outer
ring alone got slightly worse, from 9.68 to 9.81. At 1.60° the guard left the frame unchanged.
The Node test checks the projection against an independent world point, invalidation after
simulation-only frames, lens changes, failure recovery and lighting tile order.

### Control match comparisons

A local replay of 24 seeds with both west assignments compared 48 full rounds per build against
`8cc42c2`. Giving the nearest healthy pair a larger incentive to approach a vacant or contested
point solved the 45–0 on seed 41515 but increased margins above 35 from 4 to 11. Contested
time fell from 24.1% to 21.9%. That change was discarded. Reducing crowd spacing globally
increased shutouts from one to five. The shipped stair-only change preserved all 48 recorded
outcomes, including the two previously identified outliers. The match comparison used a temporary
harness. Future experiments should keep an independent set of unseen seeds.

### Opposing stair traffic on Depot

At commit `12e6aec` (nav hash `43905c69`), reducing the crowd radius from 0.40 m to 0.36 m on the two narrow flights and their approaches cut 16-second timeouts from **209/660 to 0/660**. Steel accounted for 100 and wood for 109. Both office routes passed with either setting. The slowest successful pair took 15.40 s in the office and 8.00 s on the narrow flights.

After `npm ci`, run `node tools/qa/crowded_stairs_traversal.mjs`. The 45 pairs cover all four staircases (including the short dock stairs) plus an office gallery turn to (4.8, 3.4, 35), at 30/60/120 Hz. Starts are simultaneous (seed 1) or staggered by 0.5 s either way (seed 777). Both bots must reach within 0.45 m in 9 s, or 14 s for the gallery. Checks cover standing capsule separation, rail and scenery clearance, vertical jumps, and separate radius resets under the stairs and on the wide landing.

When a live player occupies the landing, bots use the open side of the two narrow flights or
wait with their destination intact. A prolonged obstruction can send a patroller back onto its
deck. Run `node tools/qa/occupied_landing_traversal.mjs` for clearance on both sides, the floor
below, the player's camera, resuming after a sidestep and 32-second holds with live decisions.
The first replay on the steel landing put the camera inside the descending bot’s collision volume for 67 ms.
In the corrected replay the animated body stayed clear. A separate sweep across both flights
passed 108 side crossings at offsets from 0.40 to 0.95 m. At 0.39 m small changes in actual
floor position determined whether the bot waited. These checks cover stationary occupants
and stepping aside. A player moving directly into a bot can still overlap it.

Run this extended timing sweep from the repo root. Each setting gets four opposing routes × 11 seeds × five start offsets × three rates. The longer gallery route ends at (3, 3.4, 35) near a desk. This CPU test measures arrival with fixed goals and two bots with perception disabled. Three-way crowds, live decisions and limb clipping need separate checks. A separate skin probe found brief sleeve contact on the steel stairs.

<details>
<summary>Reproduce the 660-pair timing sweep</summary>

```sh
node --input-type=module <<'JS'
import { Vector3 } from 'three';
import { Bot } from './src/game/bots/Bot.js';
import { loadDepot } from './tools/qa/depot_fixture.mjs';
const g = await loadDepot(), { nav, level } = g;
Object.assign(g, { player: { position: new Vector3() }, mode: { teams: true }, audio: { footstep() {} } });
const ends = new Map([[4, [-16.4, 4, -46.1]], [3.4, [8, 3.4, 41.5]], [4.2, [-48, 4.2, -39.8]]]);
const routes = level.stairsAudit.filter(s => ends.has(s.top) && !s.ramp)
  .map(s => [s.start, ends.get(s.top)]);
routes.push([level.stairsAudit.find(s => s.top === 3.4).start, [3, 3.4, 35]]);
const local = nav.agentRadius.bind(nav), random = Math.random;
for (const [label, radius] of [['uniform', () => 0.4], ['local', local]]) {
  nav.agentRadius = radius;
  g.time = 0;
  let pairs = 0, timeouts = 0;
  for (const seed of [1,2,3,4,5,6,7,8,9,100,777]) for (const hz of [30,60,120])
  for (const route of routes) for (const offset of [0,0.45,-0.45,1.2,-1.2]) {
    pairs++;
    let state = seed;
    Math.random = () => ((state = (Math.imul(state,1664525) + 1013904223) >>> 0) / 4294967296);
    const p = route.map(x => nav.closest(new Vector3(...x))), dt = 1 / hz;
    nav.resetCrowd();
    g.bots = g.actors = p.map((a, i) => {
      const b = new Bot(g, 0), to = p[1-i];
      b.agent = nav.addAgent(a);
      b.spawn(a, Math.atan2(a.x - to.x, a.z - to.z));
      b.thinkTimer = b.perceiveTimer = Infinity;
      b.goal = 'investigate';
      return b;
    });
    const done = [false, false];
    for (let f = 0; f < 16 * hz && !done.every(Boolean); f++) {
      g.time += dt;
      g.bots.forEach((b, i) => {
        if (f * dt >= (i ? offset : -offset)) b.moveTarget = p[1-i];
        b.update(dt);
        done[i] ||= b.position.distanceTo(p[1-i]) < 0.45;
      });
      nav.update(dt);
    }
    if (!done.every(Boolean)) timeouts++;
  }
  console.log(label, { pairs, timeouts });
}
Math.random = random;
JS
```

</details>

## Tideway, December 2026: merged detail batches

The sculpted detail of the Tideway map (bolts, sockets, rails, cables, fittings)
goes through `DetailLayer`, which merges it into one mesh per finish. On the
heaviest views these meshes are about two thirds of the frame's triangles, so
they are culled and reduced in two steps.

**Tile runs** (`world/StaticBatch.js`, `render/BatchDraws.js`): each merged
batch orders its indices by 8 m tile and by size bin (pieces under 0.06, 0.15
and 0.4 m, and larger). Each camera then draws only the runs of tiles inside
its frustum, at most 24 per batch, and drops a bin once its largest piece
would cover less than about 3 px at 1080p.

**Far copies:** a detail batch also stores every tile a second time,
simplified by meshopt to 2 cm absolute error with small parts pruned. The
copies are appended after the full indices and share the vertex buffer.
- A tile draws its copy wherever 2 cm covers under one pixel at 1080p: from
  about 16 m at the game's 68° vertical field of view, farther for zoomed
  scopes.
- Full-detail runs come first, then the copies. A run never bridges a visible
  tile drawn in the other form, so nothing in view draws twice.
- A batch uses its copies only when they save at least 4,000 triangles per
  extra draw. Otherwise it draws far tiles in full.

**Cost and results:** the 1.14 M detail triangles of Tideway simplify to
554 k in about 0.9 s at load, counted in `lodStats.ms`. These pairs come from
one Chromium page at quality 1 and 1088×612, toggling the copies off at the
same pose:

| View | Calls (full / copies) | Triangles (full / copies) |
| --- | ---: | ---: |
| lobbyE_90 | 354 / 349 | 1,342 k / 1,015 k |
| foreE_90 | 354 / 352 | 1,267 k / 1,057 k |
| concW_270 | 348 / 350 | 910 k / 857 k |

The lobbyE_90 frames matched pixel for pixel. In concW_270 the only
differences were the random rain beads on the glazing. The far copies are
covered by `batch_runs.test.mjs`, which checks:
- that runs stay ordered and in their region,
- that every visible tile is drawn exactly once,
- that the draw count stays bounded.

**Tram shells:** the two trams' paint and roof shells were not part of the
static shadow cache, so their full 93 k triangles were drawn into the shadow
map every frame. Simplified shadow casters (`addShadowProxy`) cut that to 14 k.

**Screen-space reflections** ([`Ssr.js`](../src/render/Ssr.js)): the pass sits
between ambient occlusion and bloom and adds three fullscreen draws plus a mip
chain of the lit frame, with no extra scene draws. It runs only when a material
has opted in with `ssrSurface`, so other maps keep their old cost. Low turns it
off; Medium and High trace at half resolution, and Ultra at full resolution.
The first adaptive quality step turns it off together with ambient occlusion.
On the software renderer used for QA, an A/B in the same page cost about 3% of
frame time (footway_270 646–663 → 661–682 ms, floor 569–581 → 590–595 ms). The
heaviest round 9 views stayed within budget: 389 calls (foreW_270) and
1,112 k triangles (footway_270).

## Match start, December 2026

Frame drops in the first seconds of a match came from work that the first
frames did lazily. The cause was not the scene cost. Each launch was measured
twice on the same page: a cold launch, then an identical warm one with the same
seed and conditions. The script (`hitch` jobs) ends every frame with a 1-pixel
`readPixels`, because Chrome's `gl.finish()` is only a flush. It counts program
links, texture and buffer uploads, render-target allocations and first draws per
frame. The setup was Medium, 640×360 output, llvmpipe, 11 bots, and the
hardware launch path (no software actor preview). Two QA jobs shared one
browser and GPU process. Per-frame times varied by ±300 ms, so the GL counts
are the reliable signal.

| First frames of a match | Before | After |
| --- | --- | --- |
| Tideway, frame 0 | 1 program linked (395 ms of link queries), 13 bone textures, 3.3 MB of buffers, 63 first draws; 516 ms of JS (warm launch: 23 ms) | no link; 2 texture allocations, 1.8 MB of buffers, 33 first draws; 64 ms of JS (warm: 28 ms) |
| Depot, frame 0 | static shadow re-bake (shadow pass 90 ms of GPU time, median 24 ms), 18 texture allocations, 6.3 MB of buffers, 31 first draws | bake during the launch (41 ms); 1 texture allocation, 1.5 MB of buffers, 8 first draws |
| First sunward view (Tideway frame 41) | 5 god-ray targets allocated | none |
| First UH-60 flyover (Depot, 18–30 s after the menu opens) | 4 programs linked (345 ms of link queries) in one frame of 378 ms of JS | no programs or texture uploads; 28 ms of JS |

**Causes and fixes:**
- Team armbands use a plain physical material outside the character
  template. Only the player's clipped copy was compiled, so the first bot in
  view linked the plain program. `prepareFrame` now compiles both team
  materials with the actor.
- God rays allocate their five targets the first time the sun enters the
  view. `Renderer.warmGodRays` runs the subpasses once after the first
  offscreen frame. Only the effect's own targets are written.
- A new time of day moves the sun, so the first live frame re-baked the static
  shadow cache. A menu launch now submits one world pass from the spawn eye,
  after the roster uploads (`prepareSpawnView`). The pass also binds the new
  actors' buffers and bone textures and uploads geometry that the lobby view
  never drew. It writes only the HDR input target and the shadow maps, which
  the next frame redraws. It does not advance the simulation or the animation.
  QA simulation frames (`__qaSkipRender`) skip it.
- The UH-60 streams in after the world compile. `prepareLateModel` compiles
  it with the world lighting when it arrives, uploads its 31 maps and links
  its programs in slices between frames.
- LOD cache writes (IndexedDB clones on the main thread) now run only from the
  lobby or the results screen (`Game.saveMenuCache`). A batch queued before a
  launch is dropped and resumes in the next menu. The QA browser's cache is
  warm, so this was not measured in a match. It applies to a first boot and
  after content changes.

The spawn view and the menu-only cache writes are adapted from Ling Mo's
fork (MoLing14725/Magdump). The spawn view leaves out the fork's animation
phase changes, to keep the same pixels. The fork's effect pre-draws
(`drawFirstEffects`) were not ported: the first shots linked nothing and
showed no cold-versus-warm excess here. Its scope-target reservation does not
apply to the default loadout.

**Still cold:** the viewmodel's first draws (frames 0 and 6), bots that the
occlusion pass reveals only in the first update, and effect first draws on the
first shots. Their driver cost on hardware is unmeasured.
