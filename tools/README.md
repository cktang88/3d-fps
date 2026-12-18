# Dev tools

Run the ES modules from the repo root. Playwright uses `QA_CHROMIUM` if set, then checks
`/opt/pw-browsers/chromium`, Chromium packages in `/usr/bin`, and its own bundled browser.

## Local checks and level changes

Run `npm test` on Node 24 to check the actual meshes, physics, animation clips and navigation without WebGL.
The tests also verify the shipped bakes. For a denser scan of the spawn area, run
`node tools/qa/spawn_sightlines.mjs 0.5 4`. This covers 25 offsets per pad on a half-metre grid.

After a geometry change, refresh the navmesh with `node tools/perf/bake_nav.mjs --offline`.
Regenerate the in-game sheet with `node tools/qa/depot_map.mjs`. Bake visibility with
`node tools/perf/bake_pvs.mjs --offline --jobs 2` and verify it with `node --test tools/qa/depot_bakes.mjs`.
Use `node tools/qa/depot_map.mjs --check` to catch a map that has drifted from the playable routes.

After changing the shared foreground models, regenerate `public/assets/models/foreground.bin`
with `node tools/perf/bake_foreground.mjs`. Add `--check` to verify the file without writing.
Use `tools/qa/suites/foreground_detail.json` for the Low image comparison.

## Replaying actor transforms

Run `node tools/perf/actor_matrices.mjs --verify` to compare the cached transforms of
all bot and corpse nodes against full traversal. Run again without `--verify` for timing.
Use `--low` to exercise the half-rate zoom camera without light probes. Add `--smoke`
for a short run. This optional Node 24 diagnostic writes JSON on its last line.

The standard run drives 15 bots and a moving player in Depot Control at 60 Hz.
It warms up for 900 ticks and measures 1,200. It uses game camera callbacks, a fixed
sun and simulated light readback. There are no WebGL draws. On the first and repeated passes it
times the normal traversal, then forces Three.js to refresh every transform. The
second pass can benefit from the first pass having just accessed the same data.

Match Node version, navigation hash, camera settings, counts and score before
comparing runs. The top-level CPU fields report the cost of extra passes
divided by all timed frames. `firstVisit` reports the initial traversal separately.
The elapsed medians cover individual visits. Verification independently recomposes
cached local transforms, compares every world matrix to the full traversal and
hashes the main view including warm-up. Use a separate run for timing.

## Shared QA runner (use this instead of launching your own browser)

One runner serves the whole team: one Chromium, one static server, and a `vite build` snapshot of the shared tree.
Jobs are JSON files queued in `tools/qa/requests/`; results land in `tools/qa/results/<id>/` (all gitignored).

    node tools/qa/runner.mjs                       # coordinator keeps one running (or tools/qa/restart.sh)
    node tools/qa/submit.mjs <owner> tools/qa/suites/core.json
    node tools/qa/submit.mjs <owner> '{"views":[{"name":"hip","pos":[0,0,0],"yaw":0,"frames":20,"read":"window.__game.player.health"}]}'
    node tools/qa/submit.mjs <owner> <job> --nowait   # prints the job id and returns

`submit` blocks until done (env `QA_TIMEOUT`, default 25 min) and prints `result.json`: screenshot paths, console
errors/warnings, `read` / `script` data, draw stats, load time, build errors. Each result dir also holds `job.json`, so
any job can be resubmitted with `node tools/qa/submit.mjs <owner> tools/qa/results/<id>/job.json`.

**Job fields** (see the header of `submit.mjs`): `views` (`name, pos, yaw, pitch, weapon, ads, fire, reload, sprint,
forward, keys, release, frames, sim, eval, read, shot`), `match` (`'tdm'` default, `'ffa'`, or `false` to stay in the
menu), `setup` / `setupFiles` (e.g. `tools/qa/suites/lib.js`, which installs the `window.__qa` helpers), `script` /
`scriptFile` (an async expression; logic only unless `renderScript: true`), `w` / `h` (default 960x540), `lofi`,
`fresh`, `timeoutS`, `noExtend`, `verbose`, `tag`.

To repeat the software first-use checks, start one runner with
`QA_BACKEND=swiftshader QA_PACED=1 QA_WORKERS=1 node tools/qa/runner.mjs`
and submit `node tools/qa/submit.mjs perf tools/qa/suites/perf_first_use.json` from another shell.
This leaves Chromium's standard frame pacing enabled. Check `browser.paced` and `browser.backend`
in the result. The usual runner disables both vsync and the frame rate limit for throughput.
For a controlled Low run use `tools/qa/suites/perf_first_use_low.json` in the same command.
Its `bootSettings` are applied in a new context before the first page load. A profile job
skips automatic rendering until the suite requests a draw, cannot combine with `lofi`
and discards its page on completion.

For the Low turn replay with seed 11245 and the first camera move at update 7, submit
`node tools/qa/submit.mjs perf tools/qa/suites/perf_first_use_buffers.json`.
It disables GPU timer queries and counts `bufferSubData` calls and bytes for 48 steps.
Compare the whole opening interval (updates 3–13) and its repeat (27–37).
Match the roster and poses. Ambient effects can differ because initialization
precedes the match seed. For per-camera attribution, run
`node tools/qa/submit.mjs perf tools/qa/suites/perf_first_use_particles.json`.
Compare `data.script.frames[i].particlePools` on 0–13 and 24–37. A missing
`pip_scope` means the pass did not run. An empty object means it ran
without submitting ambient particle pools. The extra per-object tracking
adds CPU work. Use the buffer job for timing comparisons.

To compare empty-batch handling in the Low scope view, submit
`node tools/qa/submit.mjs perf tools/qa/suites/perf_scope_batches.json`.
The job checks each initial 160×160 image against both passes after particle
texture preparation. It alternates the measured order across nine views and
checks recovery after an interrupted draw. Look for `data.script.checked` and
compare `bindings.off` with `bindings.on`. Readbacks synchronize the GPU, so use
these results for image parity and GL calls only.
The default expects the production skip and bypasses it for the off pass.
To check a build without the skip, copy the job JSON and set
`window.__qa.expectScopeSkip = false` in its setup string. The on pass then
simulates the skip. An unexpected production setting fails the job.

For distant effects, submit
`node tools/qa/submit.mjs perf tools/qa/suites/perf_distant_visibility.json`.
Check `data.script.checked` and `failures` even when the job completes. The
ten paired views include an elevated camera and one triggered event. The job
tests submitted counts, pixel equality and a separate smoke removal control.
Before the return pair it places one rotated card outside a scope corner,
checks the skipped draw against an unculled image, then restores the full
plume and verifies that removing it changes visible pixels.
Use the within-pair differences because the initial columns vary across runs.

For bot animation uploads, run
`node tools/qa/submit.mjs perf tools/qa/suites/perf_bot_skins.json`.
The fresh Medium page holds 15 animated opponents in the loading bay
and renders six frames, including zoom. It compares every submitted
skin and its most recent texture upload with the current bone matrices.
Check `data.script` for the pass counts. On the optimized path,
`repeated` and `duplicateBytes` should both be zero. To exercise the
texture ring, add `"setup": "window.__qa.ring = true"` to a copy of
the job. The verification copies buffers and is unsuitable for timing.

For the first practice frame, run both
`node tools/qa/submit.mjs perf tools/qa/suites/perf_range_first_draw.json`
and `node tools/qa/submit.mjs perf tools/qa/suites/perf_range_first_draw_medium.json`.
Each fresh page must report `data.script.checked`, one gallery draw and
an empty query list. Medium must draw both rigid parts and the active
arm into the foreground shadow map. Low skips those draws. The checks
verify shader reuse and do not wait for the GPU to finish.

To isolate graphics waits, submit `tools/qa/suites/perf_range_queue_medium.json`
and a copy with `window.__qa.gate = true` in its setup string. Compare
`data.script.frames`, `skips` and `timings.playThroughDrainMs` on the same
paced backend. See [timing interpretation](../docs/PERF.md#locating-the-range-delay).

For local model costs on paced software Medium, run
`perf_range_body_medium.json` with its default `live` setting and two
copies setting `window.__qa.rangeBody` to `'full'` and `'tiny'`. These
withhold further updates until the first fence signals. Compare the
first wait and the total through the final drain. The software loader
now primes lower-body materials, so current control timings include that
warmup. Use `perf_range_look_down_medium.json` for a turn on update three.
Run `perf_local_body_cull.json` and `perf_foreground_cull.json` separately
for pixel checks. Readbacks invalidate timing comparisons.

For Control launch, submit `tools/qa/suites/perf_roster_slices.json`.
Set `window.__qaRosterTiming = true` in a copy's setup string to split
texture calls, actor preview, timer delivery and fence polling. Compare
`maxBurstMs`, `rosterFrames`, `totalMs` and the ordered `bots` list. The
signal enables menu-style assembly. For audio recovery use
`tools/qa/suites/perf_audio_suspend.json` on its own fresh page. Both
`suspended` and `resumed` should have zero new starts, followed by three
buffers and two oscillators under `fresh`.

Run `lost_frame.json` to check input and visibility recovery against a
simulated clock. Run `lost_frame_worker.json` separately to drop two
requests in Chromium and verify automatic recovery without input. The
latter requires a visible page and two real five-second worker waits.

For a physical GPU check, stop the software runner before starting
`QA_BACKEND=native node tools/qa/runner.mjs` on a desktop with a display. This launches
one headed worker with normal pacing. It leaves graphics selection to Chromium.
The launch mode does not verify hardware acceleration. Check `device.gpu.name`,
`device.gpu.software`, `device.probe`, `device.internal` and `device.output` in the result.
The requested viewport is in `job.json`. Confirm hardware WebGL2 acceleration on
`chrome://gpu` in the same browser. Treat masked or software devices as unverified
for hardware comparisons. Keep the tab visible.
Use the same Chromium build, profile and pacing when comparing revisions.

For cold launch checks, `data.script.launch` lists the bot selections, actual WebGL image
uploads and their first matching prop material slot. Each upload reports dimensions
and elapsed time inside the WebGL call. The time can include waiting for earlier
commands. `maxTimerGapMs` measures the longest interval without a page timer callback
between starting and finishing match setup, including both endpoints. The `leadIn`
phase covers simulation after launch and before the first measured frame. Discard
launch measurements with `launch.hidden` set, even if every frame was visible.

In `data.script.frames`, compare the waits before frames 4 and 28, just after the two
zoom transitions. `heartbeatTicks` counts opportunities for a 25 ms page timer to run
between callbacks. Discard samples with `hidden` set. Zero ticks can mean a short wait
or timer throttling. The timer cannot measure GPU duration. Keep `gapMs`, `setupMs`
and `updateMs` separate. Unseeded jobs randomize bot choices. Initial ambient particles can vary even with a seeded roster.
See [the replay notes](../docs/PERF.md#cold-start-and-live-stalls).

**How the runner works** (`runner.mjs`):

- **Snapshots**: a new `vite build` only when `src/`, `index.html` or `public/assets/` changed (reused for up to 5 min
  otherwise); the last four snapshots are kept so in-flight jobs stay consistent.
- **Workers**: `QA_WORKERS` (default 2) run jobs in parallel. **Warm pages**: each worker keeps its loaded game and
  resets it between jobs (settings, match, input), skipping the ~60 s boot; a page is recycled after 6 reuses, on any
  error, or when the job sets `fresh: true`.
- **Timing model**: frames advance on a fixed 50 ms step (`window.__qaFixedDt`), and GPU rendering is skipped
  (`window.__qaSkipRender`) except on the final frame before each screenshot. `shot: false` views and `script`s never
  render unless the job sets `renderScript: true` or the script explicitly enables rendering. A view's `sim: <seconds>` fast-forwards game time without rendering.
- **`lofi: true`**: quality Low and 0.5 render scale for cheap functional screenshots.
- The default **rendering backend** uses Mesa llvmpipe on a private Xvfb display when available and falls back to headless SwiftShader.
  `QA_BACKEND=swiftshader` forces headless SwiftShader. `QA_PORT` (default 5300) sets the static server port.
- **Watchdog**: each job gets `timeoutS` (default 900 s). At the deadline the runner checks liveness: a view completed
  in the last 3 min, or game frames / physics steps advanced over 5 s (sampled under CDP `Debugger.pause`). A live
  page gets up to two 300 s extensions (`noExtend: true` disables them). A job that still times out is reported as
  either "page hung" or "still alive, too slow for its timeoutS", with the JS stack, the physics ring buffer
  (`hangTrace.json`) and a physics replay bundle (`physRepro.json`).
- **Browser recycling**: on WebGL context loss (Chrome would otherwise block 3D for the origin), on a boot that never
  reaches the menu (boot timeout 480 s), or when a page never booted before its deadline. A job that loses its browser
  mid-run is re-queued (up to 2 retries).
- **Restart**: `tools/qa/restart.sh` stops the runner cleanly, reaps orphaned Chromium/Xvfb processes and starts a new
  one (log: `$QA_LOG`, default `/tmp/qa_runner.log`). Jobs that were running are re-queued automatically.

**Other QA tools**:

- `node tools/qa/summarize.mjs <id|dir> [...]`: one-screen summary (errors, grouped console messages, perf-budget
  violations at 400 calls / 1.2 M tris / 20 s load, script `fails`).
- `node tools/qa/requeue.mjs <request-id> <suite.json>`: refresh a still-queued job from its suite file (keeps its id
  and queue position).
- `python3 tools/qa/contact.py <result dir> [cols]`: contact sheets of a result's screenshots.
- `python3 tools/qa/arm_coverage.py <result dir>`: first-person arm screen coverage on mask shots.
- `node tools/qa/suites/gen.mjs` / `gen_film.mjs`: regenerate the weapon-visual / key-art and bot filmstrip suites.
- Suites and what they cover: `docs/QA_REPORT.md` ("How to run").

**Physics debugging** (the "Rapier hangs" of 2026-10-09 turned out to be CPU starvation, not hangs; `Physics.step`
now also skips `world.step()` while there are no dynamic bodies):

- `node tools/qa/phys_replay.mjs tools/qa/results/<id>/physRepro.json`: deterministic offline replay of a saved
  physics bundle in a worker; reports the frame and sub-step that stops returning, and checks replay fidelity against
  later checkpoints.
- `nice -n 19 node tools/qa/phys_stress.mjs <world.json> [seeds=8] [frames=200000]`: stress test on the game's real
  collider set (teleports, crouch/stand height changes, the player's step-up probes, dt spikes, multi-step frames).
  `<world.json>` is a `physRepro.json` or `JSON.stringify(__physRepro())` from the page.

### Fast iteration rules

1. **Logic first, pixels second.** Check behaviour with `shot: false` views plus `read` expressions or a `script`
   (no GPU work; hundreds of frames in seconds). Only screenshot what needs eyes.
2. **`lofi: true`** for functional screenshots. Full quality only for art review.
3. **Batch** everything into one job per iteration; warm pages make follow-up jobs skip the boot.
4. **Isolated labs for art** (a tiny scene around the thing under review) render far faster than the full map.
5. **Don't wait idle**: `--nowait`, keep working, then read `tools/qa/results/<id>/result.json`.
6. Give long jobs a realistic `timeoutS` rather than relying on extensions.

## Bakes (re-run when the level changes)

Both run inside the game through the shared QA runner (they need the real level and physics) and write shipped
assets. At runtime each bake is checked against a hash of its input and ignored (with a `console.info`) if stale, so a
stale bake costs performance, not correctness.

- `node tools/perf/bake_pvs.mjs [--jobs 8] [--prio]` → `public/assets/pvs/level.json` (precomputed visibility, see
  `src/render/Pvs.js`). Re-run after any change to level geometry or prop placement. `--prio` sorts the jobs ahead in
  the queue.
- `node tools/perf/bake_nav.mjs` → `public/assets/nav/level.{bin,json}` (Recast navmesh, see
  `src/game/bots/Navigation.js`). Re-run after any change to walkable level geometry.

## Asset pipelines

- **First-person rigs** (Blender 4.2, headless, one Blender at a time): `tools/blender/build_all.sh <blender> <sf>
  <work> <outdir>` builds all ten rigs with `build_rig.py`; `tools/blender/optimize.sh <outdir>
  public/assets/models/fp` atlases (`atlas_fp.mjs`), compresses and meshopt-encodes them and moves the shared arm maps
  out (`share_arms_textures.py` → `fp/arms_*.webp`); then list the ids in `public/assets/models/fp/manifest.json`. Gun prep (`prep_guns.py`, `blank_marks.py`, `measure_sights.py`), optics
  (`prep_optics.py`, `smooth_optics.py`) and the rifle animation set (`extract_template_anims.py` →
  `retarget_template.py` → `public/assets/anims/fp_rifle_anims.json`) are documented step by step in
  `docs/FP_FRAMING.md` §6. Per-gun sources and credits: `tools/blender/guns.py`.
- **Bot mocap** (`tools/bots_mocap/`): `build.mjs` extracts and retargets 100STYLE gait cycles, `addclips.mjs` appends
  them to `soldier.glb` (instructions in the file headers).
- **Textures**: `python3 tools/perf/compress_textures.py [--delete] [--max N] [dirs]` converts PBR JPGs to WebP.
- **Audio**: `python3 tools/cut_foley.py <in> <out>` (first transient of a field recording → OGG),
  `python3 tools/trim_onset.py <dir> [maxlen]` (trim leading silence from gunshots).
  `python3 tools/reload_foley.py "<FFSL Master Tracks>" <RPG Sound Pack inventory dir> [out]` rebuilds the reload foley
  bank (`public/assets/audio/foley/reload/`, transients aligned to the lead-ins in `ReloadCues.js`).

## Other

- Run `node --expose-gc tools/perf/profile_models.mjs` to measure CPU memory retained by the model cache.
  Use a fresh Node process on each revision. Compare mesh and track counts and the raw geometry and animation
  hash before comparing memory. Images are stubs, so this excludes decoded pixels and GPU allocations.

- `node tools/spray_sim.mjs [--json] [--runs N] [--weapons m4,ak] [--old <root>]`: headless spray test on the real
  Weapon / AimRecoil code (group sizes at 10 / 25 / 50 m). In-engine counterpart: `tools/qa/suites/w_spray.json`.
- `node tools/shot.mjs <scenario> [outDir]`: legacy standalone screenshot harness (its own headless Chromium on
  SwiftShader; env `PORT`, `W`/`H`, `VIEWS`). Output in `tools/shots/` (gitignored). Prefer the QA runner.
- `tools/bench/bench.mjs` + `bench.html`: compares Chromium GL backends (SwiftShader, Mesa GL/EGL/Vulkan) on this
  host. `tools/gltest.mjs`: prints the WebGL2 version and renderer string.
