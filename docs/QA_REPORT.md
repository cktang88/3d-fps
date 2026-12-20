# QA report — Ironline

Owner: QA lead. Suite lives in `tools/qa/suites/` (see "How to run" below). Results: `tools/qa/results/<id>/`.

## Current release checks and work queue

December 2026 · Branch `main` · [Route sheet](depot-routes.svg) · [Measurement details](PERF.md#depot-revision-december-2026)

Run `npm test` and `npm run build` from the project root. The Node suite checks the shipped models,
Rapier movement, navigation, visibility and rendering invariants. The Chromium suites use the shared
runner in [tools/README.md](../tools/README.md). Run one timing job at a time on an otherwise idle machine.

### Visual review across six maps

The [camera review](maps/PHOTO_REVIEW.md) separates improvements visible in the game from the photographic benchmark. The galleries use 1088 × 612 Chromium captures at Medium quality. The independent reviewer compared both starts and close or reverse angles. Open [the split viewer](maps/compare.html) through the local development server for those 24 locations and [six new studies](maps/studies/README.md) at 832 × 468. The left side switches between the previous game and a labeled AI reference. Use the [map detail skill](../.agents/skills/ironline-map-detail/SKILL.md) for repeat captures and the camera checks below with the local job IDs.

```sh
node tools/qa/map_photo.mjs tideway --default
node tools/qa/check_photos.mjs BASELINE_ID RETAKE_ID
node tools/qa/map_detail.mjs --profile
node tools/qa/map_routes.test.mjs --all-starts
node tools/qa/depot_bakes.mjs
```

These totals cover static geometry before culling. Buffer bytes exclude decoded images and GPU render targets. The profiles run one map at a time. SwiftShader capture time is unsuitable for estimating device FPS.

| Map | Baseline triangles at f91fc3c | Revised triangles | Revised buffer bytes | Static meshes |
| --- | ---: | ---: | ---: | ---: |
| [Caldera](maps/CALDERA_PHOTO.md) | 225,393 | 246,965 | 13,866,762 | 81 |
| [Depot](maps/DEPOT_PHOTO.md) | 242,131 | 260,619 | 14,204,546 | 159 |
| [Keel](maps/KEEL_PHOTO.md) | 191,410 | 222,200 | 10,601,584 | 84 |
| [Orchard](maps/ORCHARD_PHOTO.md) | 281,591 | 312,431 | 15,308,136 | 47 |
| [Saffron](maps/SAFFRON_PHOTO.md) | 294,197 | 318,207 | 16,431,226 | 56 |
| [Tideway](maps/TIDEWAY_PHOTO.md) | 160,205 | 175,923 | 9,914,380 | 73 |

Across 54 matched views with standing clearance, the median increase was 1.5 draw calls. Each comparison uses the earliest usable capture of that view and its latest retake. Some reverse angles were added during review. These counts mix geometry, shadows and visibility changes. They do not measure pixel cost.

| Map | Pairs | Minimum change | Median change | Maximum change |
| --- | ---: | ---: | ---: | ---: |
| Caldera | 8 | +1 | +4.5 | +11 |
| Depot | 9 | 0 | +2 | +4 |
| Keel | 7 | -2 | +1 | +3 |
| Orchard | 12 | -1 | +2 | +3 |
| Saffron | 9 | +1 | +7 | +7 |
| Tideway | 9 | 0 | 0 | 0 |

The largest increase was the close view of Caldera’s intake drum, from 114 to 125 calls. Recheck that view and Saffron’s market on hardware before changing automatic quality thresholds. All 16 team starts passed the [Tideway sightline checks](maps/TIDEWAY_PHOTO.md). Six pre-existing free-for-all starts remain visible from some parts of the field beyond 41 m.

### Replaying map checks

The [earlier Orchard camera review](maps/ORCHARD_REVIEW.md) checks the entry courts, gallery, paths and trellises.
Use [the same camera settings](maps/ORCHARD_PHOTO.md) for new comparisons. The [wall replays](WALL_REVIEW.md)
and [stereo measurements](SPATIAL_REVIEW.md) cover nearby cover, moving speakers and blocked audio.
For in-match voice playback run `node tools/qa/submit.mjs squad tools/qa/suites/squad_calls.json` with the shared runner.

The [sound and movement guide](maps/AMBIENCE.md) links to the [listening stops](maps/PLACE_AUDIO_REVIEW.md)
and [paired motion captures](maps/MOTION_REVIEW.md). The offline stereo check needs Chromium.
Rebuilding the MP3s also needs FFmpeg. Use the shared runner for the last two commands below.

```sh
node --test tools/qa/{fan_bank,garden_motion,harbour_motion,place_audio,place_lifecycle}.test.mjs
node tools/qa/place_tour.mjs --audit
node tools/qa/place_tour.mjs tideway
node tools/qa/map_life.mjs
node tools/qa/submit.mjs sound tools/qa/suites/places.json
```

The [signs and wear gallery](maps/WEAR.md) covers six maps and the pre-round picker.
Read the [zoomed inspection](maps/WEAR_REVIEW.md) for the original defects and retake decisions.
The earlier [surface gallery](maps/SURFACES.md) and
[independent comparison](maps/ART_REVIEW.md) cover the earlier close-ups and remaining issues.
The [earlier six-map review](maps/DETAIL_REVIEW.md) covers routes, close-ups and overhead plans.
See the [modeling checks](maps/MODELING.md) and [rotation trials](maps/rotation.md) for replay details.
The [bot playtest](maps/PLAYTEST.md) tests crowded crossings and Control openings.
Run the commands below from the project root, substituting the map ID when needed.

```sh
node tools/perf/bake_nav.mjs --offline --map caldera
node tools/perf/bake_pvs.mjs --offline --map caldera --jobs 2
node tools/qa/map_routes.test.mjs --write caldera
node tools/qa/spawn_sightlines.mjs 1 2 caldera
node tools/qa/map_routes.test.mjs --all-starts
node tools/qa/rotation_matches.mjs --swap
node tools/qa/map_detail.mjs --profile
node tools/qa/map_views.mjs --review --clay caldera   # requires the shared Chromium runner
node tools/qa/map_conditions.mjs
node tools/qa/map_wear.mjs --clay --only=manifold,flash,apron caldera
node tools/qa/submit.mjs menus tools/qa/suites/round_picker.json
```

### Route and team-start checks

See [the six floor plans, route lengths and swapped-side results](maps/LANES.md). The controller reached each of three sites from all 96 team starts. The paired bot runs logged first entry and possession. Measure repeat entries separately.

### Queue in priority order

| Priority | Next check | Evidence or completion criterion |
| --- | --- | --- |
| 1 | Identify the original match exception | If the panel returns in ordinary play, record the first stage and stack under **Error details**, the mode and whether Retry preserved play. Reproduce that exact path. [Injected failures](PERF.md#match-interruptions) explain possible loops but the original stack is still unknown. |
| 2 | Reproduce the freeze on hardware | Compare [P10 and the slowest tenth](PERF.md#live-frame-pacing) at matched settings before and after zooming.  Save the in-game report and run `perf_first_use_medium.json` and `perf_first_use_gpu_medium.json` on integrated and discrete GPUs. Include first zoom, sprint, sleep and tab return. The [paced software Range checks](PERF.md#locating-the-range-delay) still had gaps of 1.32 and 1.80 s after update four. Separate slow presentation from a dropped callback or blocked main thread. The reported permanent freeze remains unconfirmed. |
| 3 | Check wrist motion at gameplay resolution | The MP5 angled laser pose still creases on ticks 74–75. Verify the faster animation as well as the standard timing in Chromium and check the M24 cuff against the [verified poses](FP_FRAMING.md#wrist-and-cuff-follow-up). |
| 4 | Reduce remaining contact on the bridge and upstairs | At seed 2029, x = 33.875, yaw π + 0.04, delay 1.1 s, sidestep +x for 0.62 m at 1.46 s. At 240 Hz the overlap reaches 56 mm with a one-tick spike to 18.98 m/s. Check short stops for delayed yielding. For seed 4533 upstairs at 60 Hz, forward on frames 0–42 and right on 31–39 still overlap by 6 mm for two ticks. Preserve the 70 [patrol controls](PERF.md#turning-back-in-the-office). |
| 5 | Check angled movement across narrow gaps and drops | [Angled approaches](PERF.md#floor-and-step-contact-during-long-frames) at yaw −0.07 or +0.18 radians still produced 99 over-height crossings. Preserve 624 legal crossings, 186 maximum-height controls and 1,098 stacked-crate results. Reduce the 151 mm peak camera change at 30 Hz on the legal pallet. |
| 6 | Help a team return to the Control point after losing contact | Record each team's first entry and time to return separately, including missed entries at Dispatch, Boiler tunnel, Silk souk and Fountain court. Replay [Keel and Saffron](maps/LANES.md) with both starts on more seeds. At 39478, the largest gaps in points were 61 on Keel and 84 on Saffron. Test whether crowding delays the first returning bot on new mirrored seeds. Compare swapped starts at the fountain court and track long gaps between returns to the turbine hall. Track failure to enter (41515, team 0 west) separately from late returns (43358, team 1 west). An earlier sprint trial reduced contested play from 25.65% to 19.62% across four matches. In a separate trial over 16 held-out seeds with both west assignments, preferring nearby destinations inside the point increased margins over 35 from 3/32 to 5/32 and reduced contested time from 24.45% to 23.64%. |
| 7 | Separate texture, foreground and world costs | Saffron rose from 307,766 to 363,440 static triangles with the new streets. Profile upper-storey shutters and arch trim at matched viewpoints before simplifying either. Repeat [first-use checks](PERF.md#locating-the-range-delay) at the first respawn, after preset changes, rapid edits, immediate Play and returns from shade. Check the active model as it enters view on updates 2–4. Keep the gallery canvas upload. The alternative matched all 11 mip levels but blocked JavaScript for 130 ms on readback. Record p95, p99, menu load and activation separately. |
| 8 | Verify controls and recovery across browsers | Repeat the one-time Low retry in Firefox and Safari with both normal and blocked storage. Verify pointer input, local diagnostic downloads and focus changes. Chromium preserved settings after a forced graphics loss but fell back to ordinary pointer lock. |
| 9 | Check readability and controls in actual mobile browsers | The ten-size HUD regression covers scoreboards and the zoom readout. Verify rotated safe areas and pause/resume with the browser bars open. At very small sizes some secondary stats are intentionally hidden. |
| 10 | Check motion during camera turns on Low and Medium | On a lower-end GPU, compare rapid pans and strafing past moving opponents with the scope refreshed every frame. Record frame times. Turn 180° toward a moving bot at 20–35 m. Check the first two frames at both edges of a 32∶9 view at 120°, including sprint. At 10 m and 60 Hz, compare the first four frames of walking and running to a continuously visible bot. A flat-ground model test found up to 50 mm and 75 mm of first-frame sole-height error respectively. An offscreen leg solve corrected the first four frames but changed a collision in the Control replay. Test visual interpolation separately from simulation, including stairs and ledges. Preserve hand contact and shadow alignment. On tall screens, check the wrist at extreme pitch. |
| 11 | Verify AO costs on physical GPUs | Use the [paired replay](PERF.md#paired-first-use-measurements) for GPU pass costs and repeat enough times for p95 and p99 waits. Discard disjoint and hidden samples. Separately run `perf_ao_output.json` at desktop resolution and exercise the first transparent writer after Low → High. Compare peak and settled allocations at fixed internal dimensions. See the [software checks](PERF.md#ambient-occlusion-buffers). |
| 12 | Investigate a delayed prone exit on test floors | After landing, try going prone and then crouching on 20×1×20 and 7×1×20 half-extent boxes. A temporary floor overlap appeared intermittently with and without lean. A repeat on the 20 m fixture with a half-second pause in prone passed. Check input timing and whether it occurs on Depot before changing the movement controller. |
| 13 | Recheck visual depth during movement | Compare the [signs and wear](maps/WEAR.md) during turns on Low and Medium. Check Caldera panel text, terminal glare and paper edges as mip levels change. Repeat the [reference comparisons](maps/ART_REVIEW.md) as walks, especially the forest edge, dim warehouse racks and the terminal hall. Record first-presentation cost, memory, p95 and p99 on hardware with matching settings. Keep the [34 camera pairs](maps/SURFACES.md) as still-image controls. |
| 14 | Compare every map in motion against its [photographic targets](maps/PHOTO_REVIEW.md) | Check the remaining differences listed by camera from the reverse side. Record a moving Low and Medium comparison and measure timing on hardware with the same weather and shader warmup. |
| 15 | Resolve the [location study](maps/studies/README.md) findings | Start at Tideway’s quay approach and tram entrance. Check projected size and material differences with `node tools/qa/map_overlap.mjs tideway --extended --check`. Inspect the seams while moving at standing and prone height. Repeat the four matched cameras per map with `--study` after addressing the independent reviewers’ observations. Check lane access and cover before accepting layout changes. |

### Zoom comparison

These 1280×720 captures use the same position and camera direction in Depot on Medium.
Compare the striped doorway in the glass with the crane outside it. The first three
views keep the surrounding scene at 1×. The original 3.5× view keeps its 1.3×
peripheral framing. Open each image for the full-resolution frame.

| 1.5× | 2× |
| --- | --- |
| [![Depot at 1.5×](gameplay/lens-15.webp)](gameplay/lens-15.webp) | [![Depot at 2×](gameplay/lens-20.webp)](gameplay/lens-20.webp) |
| **2.5×** | **3.5×** |
| [![Depot at 2.5×](gameplay/lens-25.webp)](gameplay/lens-25.webp) | [![Depot at 3.5×](gameplay/lens-35.webp)](gameplay/lens-35.webp) |

The old mouse gain used only the background projection. At a 1× ADS setting,
switching to 3.5× divides the camera turn by 3.5. This keeps small movements
near the centre consistent in screen pixels. The transition follows the same smooth
curve as the lens image. The turn uses the current mouse sample directly.
[ioquake3's zoom control](https://github.com/ioquake/ioq3/blob/master/code/cgame/cg_view.c#L542-L545)
is an example of scaling turns with camera FOV. Ironline also measures the
separate lens projection, including the parent mesh scale. Browser input requests
[raw movement](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock)
when available.

Run `node tools/qa/lens_aim_motion.mjs` for both axes at 30, 60, 120 and 144 Hz.
`node --test tools/qa/compact_optics.test.mjs` checks the projected lens, centre
visibility, reticle alignment during movement and rig reuse across 27 new
combinations and seven returns to 3.5×. The half-rate tests in
`tools/perf/hidden_view.test.mjs` check that a sideways step still corrects
the turn, and a larger turn refreshes the image. Reusing colour for one frame
cannot reveal new geometry behind a nearby occluder.

### Checked on this revision

**Bot reactions.** [Watch the fixed-camera replay](gameplay/bot-fall.mp4) in Depot. The first
impact triggers a flinch. A second, fatal hit releases the animated pose into a 90 Hz
simulation. The silent capture runs at 15 fps with the game updating at 60 Hz.

The solver samples nearby static geometry once per fall and releases its contacts after
settling. It uses the same sloping collision surface as player movement on stairs. Bodies
can overlap each other and moving props. They don't obstruct navigation or block shots.
The animation stops after 180 ms of quiet motion or 2.8 seconds, whichever comes first.

Run `node --test tools/qa/bot_flinch.test.mjs tools/qa/fall_contacts.test.mjs tools/qa/character_motion.mjs`
to check directional hits, interrupted reactions, pose continuity, limb movement, floor and
wall clearance, and reuse after respawn. The same starting pose is sampled at 30, 60
and 120 Hz. A separate stair replay includes 100 ms frames.

**Standing AK at 3.5×.** In a seeded test with no grip, the first three shots hit a stationary
bot 45.0%, 34.1% and 27.0% of the time at 50 m. At 12 m the same samples hit 100%, 100% and 99.1%.
The angled and vertical grip options yielded 54.6% and 61.0% on the opening shot at 50 m.
Each measurement used 4,096 samples, a fixed chest aim point and the shipped animated character.
These figures isolate dispersion and projectile travel. Live shots also include aim movement.

Run `node --test tools/qa/{dispersion,followup_timing,recoil_recovery,bot_head_bounds}.test.mjs`
to check spread, partial recovery, scheduled shots within a 100 ms frame and the visible head
silhouette at both levels of detail.

**Earlier center-pixel test before the spread retune.** In a seeded replay at 1920×1080 and 100° FOV, the share of aimed first shots
that rounded to the center pixel fell from 49.7% to 12.8% for the M4, 42.4% to 10.2% for the AK
and 41.5% to 3.8% for the SCAR. The M24 and AWM had zero dispersion before the change. Their
center shares fell from 100% to 5.7% and 2.7%. These are projected directions before camera sway
and travel, measured with 16,384 fresh shots per default loadout per view. The M870 hip crosshair
gap now measures 70.5 px for a 70.48 px observed radius. The old gap was 14 px.

`node --test tools/qa/first_shot.test.mjs` checks player and bot directions, independent pellets,
stance transitions, optic choices, laser toggles and spread recovery at 30, 60, 90, 120 and 240 Hz.

One Chromium corner replay on SwiftShader produced no first screenshot in 145 seconds
after starting during the Node suite. In a fresh worker the same job finished in 45 seconds
and the combined nine-view replay finished in 47 seconds. There was no trace from the first attempt
to link the delay to a specific operation. Keep the hardware freeze investigation open.

| Area | Result | Reproduction |
| --- | --- | --- |
| Bot stride | At 3.4 m/s the head moved 17.3 cm forward and back relative to the runner before the change and 4.9 cm afterward. Mean hip-to-neck lean fell from 21.0° to 13.2°. Vertical head travel went from 7.6 to 5.6 cm. | [Matched Chromium runs at half speed](gameplay/bot-stride.mp4). Both runs start at the same gait phase. The camera follows the root and samples 42 frames at 30 Hz. See `plantedFeet` and `botPosture` in `tools/qa/character_motion.mjs`. |
| Gait and posture | Level runs at 1.1, 2, 3.4 and 5.4 m/s averaged about 5°, 10°, 13° and 20° from vertical. At 60 Hz the 1.7 m/s lateral jogs each averaged 2.33 steps/s. The 6.8 m/s sprint averages about 4.8 steps/s and the 3.2 m/s backpedal about 4.2. | `botCadence` checks both sides, a 120° turn and a sustained sprint. See [reference footage](#bot-posture-references) for the comparison method. |
| Turning and jumping | Bots kept their heads upright during strafe reversals and turns at 9 rad/s in both directions. At the east yard ledge the head rose 41 mm on takeoff instead of 308 mm in one frame. The ledge comparison held the original run animation fixed to reproduce the same jump. | `botStrafeTurns` in `tools/qa/character_motion.mjs` and `tools/qa/bot_jump_motion.mjs`. The jump test checks the rendered boot vertices on flat ground and at a drop at 30, 60, 120 and 240 Hz. |
| Q/E lean | Bots see the exposed head on both left and right peeks. Changes of direction keep the sight centered. The shelf check covers the upper head capsule. All 9,072 near-plane corner samples cleared the walls, with a minimum gap of 6.6 mm. | [Frames and references](FP_FRAMING.md#leaning-around-cover), `lean_motion.mjs`, `character_motion.mjs`, `eye_clearance.mjs` |
| Range balance | In the default mode with all body hits, the quickest repeat-fire times at 8, 25 and 50 m were 180 ms for the MP5, 231 ms for the M4 and 290 ms for the SCAR respectively. The UI includes burst pauses. The three distance columns fit at 320 and 1280 px. | `class_balance_motion.mjs` and the Gunsmith performance panel |
| Reload timing | All 11 models take roughly 12% longer to reload. Audio, bot gestures and first-person hand motion use the current step duration. The magazine change still commits at 80%. | `reload_pacing.test.mjs`, `arm_limits_motion.mjs`, `vss_cuff_motion.mjs` |
| Flash alignment | Tested 57 standard combinations, 35 fallback combinations and 15 bot prop cases. In four paired Chromium samples, zero bright flash pixels reached the center marker. | [In-game comparisons](FP_FRAMING.md#flash-placement), `flash_anchor_motion.mjs`, `bot_flash.test.mjs`, `suites/flash_visibility.json` |
| East yard sky | Looking north and up from the right lane showed an overexposed white disc. Hiding the distant flare removed it. Replaying its recorded position after the change left a small amber point. The flare drifts, so a separate stationary object remains unconfirmed. | `yard_sky.json` replays the original light position on High, then hides the flare and the streaks in turn. `sky_resources.test.mjs` checks the size and lifetime. |
| First-person motion | Tested 11 models in both views. In the default zoomed view the first tap moved the model 17 px at 1080p, up from 3.2 px. Full-screen zoom keeps the light pulse when the foreground mesh is hidden. | [Frame comparison](FP_FRAMING.md#shot-feedback-in-motion), `kick_motion.mjs`, `flash_motion.mjs`, `zoom_overlay.test.mjs` |
| Glass visibility | Six model combinations previously blocked part of the inner window. All 14 clear windows now pass 29 visibility samples each. All 18 bases still touch both adjacent meshes at nine samples. | `optic_contact_motion.mjs`, `carry_framing_motion.mjs` |
| Software weather | Median weather draw time fell from 30.49 to 4.04 ms across six updates on SwiftShader. All 45 paired HDR images matched. End-to-end time through the last fence grew from 4.27 to 4.78 s in the two runs. | [Weather measurements](PERF.md#static-weather-quads-on-software-renderers), `perf_weather_geometry.json`, `weather_quality.test.mjs`, `particle_winding.json` |
| Step height | Head-on crossings over the 450 mm limit fell from 129 to zero in 1,248 approaches. All 624 legal crossings still passed. The stacked-crate camera step fell from 100 to 89 mm at the cost of extra collision checks. | [Gap checks](PERF.md#floor-and-step-contact-during-long-frames), `ground_drift_motion.mjs` |
| Long bridge sidesteps | Two direct crossings that caused overlaps now leave 179 mm of clearance at 120 Hz and 204 mm at 240 Hz. In 288 release variants, contacts deeper than 5 mm fell from 74 to 42. Bots sometimes yield up to 1.5 seconds longer. | [Sidestep checks](PERF.md#late-sidesteps-on-the-upper-bridge), `bridge_contact_traversal.mjs` |
| First-use costs | Single-frame controls separated first-use setup from triangle count. Full / one triangle per draw / culled first waits were 2,495 / 2,228 / 946 ms in one build. Across nine poses the local color pass dropped from 81 to 10 draws with exact HDR matches and identical shadow submissions. | [Range measurements](PERF.md#locating-the-range-delay), `perf_range_body_medium.json`, `perf_range_look_down_medium.json`, `perf_local_body_cull.json`, `perf_foreground_cull.json` |
| Graphics recovery | A parallel shader batch that never completes offers Low or a normal reload after 60 visible seconds. The worker checks for missing callbacks after five seconds, including the first update and the wait after a transient failure. Tests covered both a lost successor and a slow one without starting a second loop. | `boot_compile.test.mjs`, `frame_recovery.test.mjs`, `visibility.test.mjs`, `hang_watch.test.mjs`, `lost_frame.json`, `lost_frame_worker.json` |
| Wrist motion | At tick 77 of the MP5 angled laser animation, flagged pixels fell from 136 / 74 / 32 to zero at 40° / 52° / 70°. These are depth-tested CPU projections at 1088×612 and 60 Hz. Peak counts across the motion fell to 158 / 88 / 32 at tick 75. Peak estimated overlap in the timing sweep rose from 3.10 to 3.34 mm within the 4 mm limit. | `vss_cuff_motion.mjs`, `smg_grip_motion.mjs`, `reach_motion.mjs` |
| Frame recovery | Lost callbacks during visibility return, persisted page restore, resume and input left one frame loop. All five late deliveries were ignored. An interrupted CPU capture now restores drawing and preserves stall history. Losing either callback stops the benchmark. After losing both, fresh input can restore the loop once callbacks resume. A 10,016 ms sample still counted. Forced graphics loss cancels stale startup work. | `lost_frame.json`, `visibility.test.mjs`, `frame_recovery.test.mjs`, `benchmark_draws.test.mjs` |
| Opening stalls | The opening seven intervals fell from 10.17 to 7.00 s on software Medium. Setup rose from 0.33 to 4.75 s. This moves cost into loading. Replaying consecutive long frames took one internal resize on each of three configurations, previously two to four. | [Paired measurements](PERF.md#paired-first-use-measurements), `resolution.test.mjs` |
| Bot updates and models | Median allocations in the instrumented Low replay fell from 376.46 to 350.14 MiB. The main camera visited 47% fewer actor nodes with matching draw lists. Four models shed 2,785,076 file bytes. | [Measurements and limitations](PERF.md#bot-allocation-and-draw-collection) |
| Ambient occlusion | Low releases the private AO targets, including after automatic selection. Half-resolution depth and normal outputs matched over 59,146 pixels. Six full-resolution Ultra comparisons matched across 269,595 HDR pixels. | [Buffer checks](PERF.md#ambient-occlusion-buffers) |
| Graphics transfers | 995 → 195 buffer updates in 48 Low submissions. At High, one split sun restore copied 962,629 instead of 2,618,903 texels. All nine shadow checks matched a full redraw. | [Measurements](PERF.md#render-transfers-and-animation-work), `perf_first_use_particles.json`, `perf_shadowrect.json` |
| Foreground detail | All 28 Low and High views passed, including repeated preset switches, shadow checks, inspection, hide and resume, and output heights of 720 and 721. The two tracked parts drew 17,389 triangles on the smaller target and 40,304 at full detail. Subsequent switches reused warm programs. | `view_pass.json`, `foreground_detail.test.mjs` |
| Camera hops | Across 52 wall approaches the worst grounded eye step fell from 38.88 to 7.18 mm and lateral drift from 24.33 to 1.38 mm. In 810 open-floor runs peak lateral drift fell from 12.73 to 6.83 mm. Separate checks fixed 22 lower-crate penetrations and three unsupported climbs into upper crates. All 186 full-height step controls retained their previous pass or block result. The west stack camera jump fell from 132 to 8 mm. | `ground_drift_motion.mjs`, [step checks](PERF.md#floor-and-step-contact-during-long-frames) |
| Inspection | In a 193-frame M24 sweep at 52°, severely stretched pixel counts fell from 22,049 to 15,382, with a peak of 291, down from 399. A crease remained in six matched browser views. A separate 6,566-update comparison preserved hand and model transforms. Seven MP5 captures showed a small dark crease. That animation was unchanged. | [Wrist checks](FP_FRAMING.md#wrist-and-cuff-follow-up), `m24_motion.mjs`, `vss_cuff_motion.mjs`, `sleeve_clearance.mjs` |
| Sidearm reversal | On four captured 70° frames, the brief overlap near the bottom on ticks 2–3 appeared as a dark contact edge. The prop and glove stayed together on ticks 4–5. The request in the fixture starts at 28/81 of the animation. The animation was left unchanged. | `sidearm_motion.mjs`, P226 on the secondary slot at 1088×612 and 60 Hz, reverse after 50 ms |
| Skin uploads | Over the same 750 character draws, palette calculations fell from 213 to 90 and WebGL uploads fell from 123 to 90. Both texture paths submitted zero duplicate bytes within a frame. | `perf_bot_skins.json`, `rematch_resources.test.mjs`, [measurements](PERF.md#bot-skin-uploads) |
| Actor updates | Reusing local bone transforms between samples cut first-camera compositions another 51.4%. Median CPU time for this traversal fell from 0.330 to 0.289 ms. All 2,100 first visits per preset and 541 Low and 1,313 default repeats matched forced updates. | `node tools/perf/actor_matrices.mjs --verify`, then repeat with `--low` |
| HUD | In 124 updates the ammo strip inserted no new nodes. Repeated hit, score and refill feedback made zero explicit layout reads. | [HUD replay](PERF.md#feedback-during-play) |
| Automatic Medium | The same 37 bot images required an estimated 37 MiB of base-level uploads, down from 139 MiB. The selected models and sleeves retained their original dimensions. | [Launch measurements](PERF.md#match-launch-and-texture-uploads) |
| Low foreground | In 60 pairs across four runs, all 12 inspection controls matched in RGB. Active views submitted 11,300–22,915 fewer triangles. Some edges changed slightly. | `foreground_detail.json` and [details](PERF.md#foreground-geometry-on-low) |
| Frame interruptions | A delayed 4 m drop now matches the steady 14 HP loss. False damage in 720 short drops fell from 69 cases to zero. Four airborne events on unobstructed level ground disappeared in 360 variable-step runs. Straight stair drift on the office route fell from 112 mm to under 1 mm. | `landing_phase_motion.mjs`, `drop_motion.mjs`, `ground_drift_motion.mjs` |
| Simulation checks | Across three fixtures 168,483 movement and camera samples matched. Contact detail reads fell 41%. One equipped actor used 26% fewer pose matrix compositions. Across all Depot cells 372 visibility targets matched after switching to incremental updates. | [CPU checks](PERF.md#repeated-cpu-work) |
| Effects | Resting debris stops collision queries and matrix updates. One concrete decal now updates 68 bytes after allocation. Slot compaction and rematch reuse passed. | `node tools/perf/instance_updates.test.mjs` and [measurements](PERF.md#streaming-live-effects) |
| Returning to play | Hiding the tab while sprinting released movement and mouse input. With retained pointer lock and after a denied and retried resume, stopping distance matched ordinary braking within 2 mm. Uses simulated visibility and lock events with real movement and Rapier physics. | `node tools/qa/hidden_resume_motion.mjs` |
| Frame stalls | The first eligible software Low bot launch now prepares one body and each distinct active prop offscreen. Mean time in the opening world pass fell from 1,337 to 604 ms in a paired trial. Launch took 2.16 s longer and callback gaps remain. A stalled optional model no longer consumes every 30 s Play attempt. | [First draw results](PERF.md#first-draw-costs-on-low), `perf_first_use_gpu_low.json`, `prepare_frame.test.mjs`, `arm_loading.test.mjs` |
| Turns and zoom | The same 14 bot body draws now submit 35,976 fewer triangles on each of two first views. In 20 fresh scope draws the count using previous-frame bot visibility fell from 20 to zero. Four stale map cells fell to zero. | [First visible frame](PERF.md#first-visible-frame-after-a-turn), `bot_lod.test.mjs`, `scope_visibility.test.mjs` |
| Empty graphics batches | Nine paired Low views matched in the scope and nine more matched both the main HDR image and final canvas. On matched updates the scope change cut monitored WebGL calls by 15.9% and a separate main-view change cut them by 7.7%. | [Measurements](PERF.md#skipping-empty-draws), `perf_scope_batches.json`, `ao_matrices.test.mjs` |
| Distant effects | Ten warmed image pairs matched across 1,864,470 pixels. Distant particle draws fell from 68 to 22. A separate live replay still took 6.81 s across updates 3–13. | [Visibility measurements](PERF.md#fire-visibility-and-particle-orientation), `fire_visibility.test.mjs`, `perf_distant_visibility.json` |
| Roof cover | Rain and ground splashes use roof geometry, including angled containers. The bridge deck has separate lower and upper masks. | `indoor.test.mjs`, `particle_winding.json` |
| Fire visibility | Corrected the orientation of stretched particles. Turning off the new culling changed zero pixels across nine paired views. Fire pool draws fell from 54 to 34. The rain test also checks wind direction. | [Car spot check and image comparisons](PERF.md#fire-visibility-and-particle-orientation), `fire_visibility.test.mjs`, `particle_winding.json` |
| Effects | In a 48-update Low turn with the first move at 7, buffer transfers dropped from 22,855,680 to 895,616 bytes. The opening wait persisted. | [Upload checks](PERF.md#streaming-live-effects), `instance_updates.test.mjs`, `perf_first_use_buffers.json`. Separate scenarios in `gl_census.json` |
| Bot animation | Over 1,200 measured updates, track evaluations fell 14.27%. All 541 repeated camera draws including warm-up matched forced matrix updates. | [CPU details](PERF.md#repeated-cpu-work), `node tools/perf/actor_matrices.mjs --low --verify` |
| Sky | Across six views the main camera submitted 30.5% fewer sky triangles and the scope 58% fewer. All 539,190 main and 153,600 scope HDR pixels matched. Omitting the sky on the first scope pass still left a pause. | [Render checks](PERF.md#separating-the-measured-stalls), `sky_ranges.test.mjs` |
| Geometry | Merged bot prop buffers shrank 39.7%. Camera culling of transparent pieces saved 18 main and 38 zoom draws in five frozen views. All 13 paired targets, including final canvases, matched byte for byte in that culling test. In a separate replay, distant sedan triangles fell from 71,434 to 5,997 per view. Zoom restored the full model on the first draw. | [Geometry results](PERF.md#geometry-and-visibility), `wall_depth.test.mjs`, `merged_shadow.test.mjs`, `car_lod.test.mjs` |
| Roster preparation | In two 15-bot Control launches the largest group of calls dropped from 87–96 ms to 7.5–11.6 ms across 14–15 groups. Activation took longer. Both scripted cancellations allowed a clean retry. | `perf_roster_slices.json`, `roster_slices.test.mjs`, [launch comparison](PERF.md#slicing-roster-assembly) |
| Delayed menu edits | The active pair stays in place during Resume and Inspect. A late edit retries on the next pause. | `menu_resume_loadout.test.mjs` |
| Web Audio suspension | Four batches scheduled zero new sources while suspended. Fresh playback completed after resume. | `perf_audio_suspend.json`, `audio_suspension.test.mjs`, [scope](PERF.md#interrupted-audio) |
| First Range draw | Shader log queries disappeared for the gallery and foreground shadows. On software Medium first updates fell from 3.21–3.79 s to 52–176 ms. A later gap grew. | `perf_range_first_draw.json`, `perf_range_first_draw_medium.json`, [profile](PERF.md#first-range-draw) |
| Late Range models | With eight late models, seven bot reductions moved out of live play. After two pauses and a resume, all nine programs were ready before the next 15-bot roster spawned. | `bot_warmup.test.mjs`, [Range stress test](PERF.md#late-downloads-in-range) |
| Match launch | During Low setup the same 15 bots needed an estimated 9.25 MiB of new base texture data, down from 139 MiB. This excludes first-frame allocations. A Medium browser replay with simulated pointer lock cancelled during uploads, released all 15 actors and retried with held movement and no stale input. | [Upload measurements](PERF.md#match-launch-and-texture-uploads), `perf_first_use_low.json`, `match_wait.test.mjs`, `bot_texture_budget.test.mjs`, `loadout_shaders.test.mjs` |
| Benchmark | Escape, hiding the tab, context loss and failed updates release pending waits. A late shader rejection cannot restart a tour. | `benchmark_draws.test.mjs`, `match_wait.test.mjs`, `frame_recovery.test.mjs` |
| Shooting range | Eight targets at four depths. Rays to the centers and rims clear both visible Depot geometry and physics colliders from both starting lines. Tests check that each center scores, the moving discs remain in frame, and leaving the range removes all stand colliders. A seeded off-center sample hits the near disc and misses the 50 m disc. | [Live view](screenshots/range.webp), `range_distances.test.mjs`, `practice_gallery.test.mjs`, `range_scoring.test.mjs`, `range_reset_motion.mjs`, `range_feedback_motion.mjs`, `range_framing_motion.mjs` |
| Traversal | 1,357 player checks and 490 bot traversals passed at 30, 60, 120, 144 and 240 Hz. These cover 33 doors, 22 window exits, 12 window entries, four stairs, two ramps, the bridge and the underpasses. The hall has 44 crossing tests, four blocked corners and two diagonal paths. | `node tools/qa/building_traversal.mjs 30 60 120 144 240`, the same rates with `bot_traversal.mjs`, and `node tools/qa/hall_traversal.mjs` |
| Walking straight | On the Depot floor at 144 Hz, lateral drift after a 30-tick wait and one second walking west from (31.5, −34.2) fell from 182.68 to 0.56 mm. A separate wall with the same surface material still blocked movement. The original drift correction matched 1,044 ledge and jump traces. | `ground_drift_motion.mjs`, `ledge_motion.mjs` |
| Paused audio | In a visible Chromium tab with muted Web Audio, three pending animation cues were held for a 3.61 s pause. Each resumed once with the same sample, pitch and remaining delay. The UI click completed during the pause. Switching slots at resume or a tick later discarded the interrupted sounds. | `range_reset_motion.mjs`, `visibility.test.mjs`, `frame_recovery.test.mjs` |
| Dock edge | All 928 supported approach steps achieved at least 80% of requested travel. The only loss over 5% was 0.286 mm during sprint acceleration, 3 m before the edge. All four landings retained full health. | Face west at (13, 1.25, −24.5). After 72 idle ticks, walk slowly or sprint off the dock. Test constant 240 Hz and alternating 4.00 and 4.333 ms updates. |
| Delayed exits | Across 2,592 delayed departures the mean absolute difference from steady damage fell from 0.659 to 0.388 HP. A 3.4 m drop at 240 Hz after a 100 ms delay now costs 3 HP, down from 6, versus 1 HP at steady speed. Delayed 3.1 m health losses fell from 78 to nine. No case in this departure sweep cost more health, though 15 at 30 Hz moved farther below the reference, by up to 4 HP. Landing times were unchanged. | `node tools/qa/drop_motion.mjs`, `ledge_motion.mjs` |
| Ledge exits | In 756 synthetic exits, 69 supported ticks used less than 80% of the expected horizontal distance before the correction and zero did afterwards. Two ticks at 240 Hz still traveled 81% and 91%. Earlier departures changed landing damage by one or two points on eight exits and up to three in four delayed jumps. | `ledge_motion.mjs`, `building_traversal.mjs` |
| Navigation | All 864 routes from 32 pads at nine offsets reached the selected lane. Moving bots completed 270 lane crossings in both directions. No torso penetration over 1 mm in 1,283,174 sampled frames. The generated map uses the 2,171 navigation triangles in bake `6f811b41`. | `node --test tools/qa/depot_bakes.mjs`, `node tools/qa/depot_map.mjs --check`, `node tools/qa/depot_lanes.mjs --full` |
| Spawn visibility | No direct visibility in 11,861,003 sampled floor-to-team-pad pairs beyond 55 m and 205,000 offset combinations for free-for-all and fallback pairs. The grid includes raised floors and three stances. Shorter distances and unsampled angles remain outside the check. | `node tools/qa/spawn_sightlines.mjs 0.5 4` |
| Respawns | 216 seeded waves produced 2,556 clear deployments across all three modes. The nearest other actor was 5.01 m away. | `node tools/qa/spawn_waves.mjs --full` |
| Controls | Mouse sensitivity extends to 24 and the separate zoom multiplier to 4×. Existing profiles keep their values. The checks exercise brief clicks, sprint exits, aim, focus loss, slide reversal and standing clearance. | `sprint_input.mjs`, `stance_clearance.mjs`, `aim_motion.mjs`, `pointer_motion.mjs` |
| Bot awareness | At 30–240 Hz, bots on the way to the point turned toward a nearby sound behind them. A silent player stayed undetected. Loud sounds took priority over footsteps. Bots also turned when damaged. Passing sounds, explosions and ally losses cannot grant visual contact. Tests move actors behind real walls between perception updates. | `awareness_motion.mjs`, `near_miss_motion.mjs`, `movement_noise_motion.mjs`, `witness_motion.mjs` |
| Teammates | The nearest witness can check a recent visual snapshot up to 350 ms old. Other nearby teammates glance toward the loss. They keep their initial glance direction as they move. A bot with another confirmed opponent can switch on the next decision after losing its current contact. | `node tools/qa/bot_decisions.mjs` and the awareness suites above |
| Shoulder and hand poses | In 8,262 individual arm checks across 11 loadouts, peak wrist bend was 23.2°, lateral bend 11.2° and wrist separation 0.007 mm. The M870 had at most 2.73 mm fingertip gap in 33 poses. The seam checks cover 33 left cuff triangles per pose across 94 poses on the VSS, AK, RPK, MP5 and M24. Six additional checks cover the thumb base. A separate check covers both open sleeve ends over 2,477 frames. | `sleeve_clearance.mjs`, [MP5 comparison](screenshots/mp5-wrist.webp), [cropped match frames](screenshots/wrists.webp), `arm_limits_motion.mjs`, `m870_motion.mjs`, `vss_cuff_motion.mjs`, `m24_motion.mjs` |
| Small screens and rapid turns | Portrait checks at 390×844 covered 11 models at 40°, 52° and 70° and both inspection poses. Fast turns moved the rear marker at most 20.3 px in the 800×450 replay. At the narrowest widths the edge of an accessory can still crop. | `portrait_framing_motion.mjs`, `carry_sway_motion.mjs`, `hidden_view.test.mjs` |
| Crowded stairs | Two-way movement passed 45 checks and the longer 660-pair sweep. Another 15 tests include a third occupant on either side, a rightward sidestep, an occupant underneath and a 32-second hold. There were no camera crossings in the reproduced steel landing case. Sleeves can still touch. | `occupied_landing_traversal.mjs`, `crowded_stairs_traversal.mjs`, [extended sweep](PERF.md#opposing-stair-traffic-on-depot) |
| Bridge | Of 648 crossings, 13 had contact deeper than 5 mm, down from 21. None of the 108 seed 2029 or 216 adversarial crossings exceeded that threshold. One early, four wider and eight held-out schedules still overlap. All 45 parked or queued checks passed. The 24 under-deck controls still match ordinary steering with four missed ten-second deadlines in both modes. | `bridge_contact_traversal.mjs`, `bridge_contact.mjs`, `bot_navigation.test.mjs`, [more timings](PERF.md#late-sidesteps-on-the-upper-bridge) |
| Office doors | 431 replays cover 14 openings. Four actors passed 49 targeted replays and eight queue transitions. All 720 fixed routes completed within seven seconds. The slowest took 6.87 s. One upstairs crossing still missed the deadline in 48 additional controls. | `door_contact_traversal.mjs`, `door_queues_traversal.mjs`, `hall_contact_traversal.mjs`, `ledge_motion.mjs` |
| Changing routes | 72 doorway replays passed at 30, 50, 60, 75 and 120 Hz. In 56 keyboard cases, 100 overlapping timing cases and all 714 shifted approaches, four bots arrived without player contact. This clears four overlaps and five timeouts. Across 70 patrols there were no player overlaps and the longest interval with little movement was 4.93 s. | `door_reversal_traversal.mjs`, [route results](PERF.md#turning-back-in-the-office) |
| Ground contact | Descending the bridge at 120 Hz, maximum simultaneous boot clearance fell from 166 mm to 86 mm. A stationary bot on a visible incline used to jump 370 mm when crossing the 25 m camera threshold. Peak movement over the 21–37 m sweep was 8 mm. Distant actors still use simplified poses. | `stair_contact_motion.mjs`, `character_motion.mjs` |
| Sprint camera | At 60 Hz and mid-stride, vertical eye travel on the first frame of stopping or zooming fell from 31.6 to 2.6 mm. World projection checks cover 30–240 Hz. The movement controller now splits acceleration and braking across a long frame while preserving one primary movement sweep. | `ledge_motion.mjs`, `sprint_motion.mjs`, `aim_motion.mjs` |
| Late return at 32∶9 | At 32∶9 and 70°, a 74.5% interruption stretched the RPK upper sleeve 19.8% at tick 218 (60 Hz) and 25.5% at tick 873 (240 Hz). Neither CPU projection showed an exposed glove intersection or open sleeve. The elbow fold remained visible. | [Framing notes](FP_FRAMING.md#wrist-and-cuff-follow-up). Use the original idle phases at 2176×612. Switch after 214 or 858 ticks and reverse 50 ms later. Fresh Range samples reached 19.0% and 21.2%. |
| Wide views | In paired 32∶9 range views, upper sleeve stretch fell from 37.5% to 11% at tick 185 during the earlier interruption and from 91% to 7% at tick 200 during the later one. The glove held its position. | [Framing notes](FP_FRAMING.md), `arm_limits_motion.mjs`, `sleeve_clearance.mjs` |
| First-person motion | 7,986 poses cover both arms across 11 loadouts in two stances. Two sidearms had 1,876 thumb and motion samples. The MP5 and VSS sweep covered 42 rest poses, 1,586 wrist steps and 140 transition samples. The AK and RPK checks sampled 56 poses across 12 variants and another 48 frames during transitions. The M24 support glove cleared the tested meshes in 736 samples. These checks use different regions of each mesh and do not guarantee every finger clears every frame. | `viewmodel_motion.mjs`, `sidearm_motion.mjs`, `long_grip_motion.mjs`, `smg_grip_motion.mjs`, `m24_motion.mjs`, `grip_motion.mjs`, `reach_motion.mjs` |
| Sidearm hands | P226 support thumb distance was at most 1.08 mm across the zoom sweep. While zoomed, a returning finger crossed the 56 cm foreground limit at 56.37 cm. All visible samples now fit at 60 Hz, with a maximum depth of 55.89 cm. | `hand_depth_motion.mjs`, `sidearm_motion.mjs` |
| Inspection | During the two holds and turn, 14,828 arm samples over six rate and screen combinations stayed within 2% of the original upper arm length. The largest projected bend was 27.1°. The input replay peaked at 1.43° per frame on restart. Paused resizes preserve the pose and retry an interrupted draw. | `inspect_arm_motion.mjs`, `inspect_input_motion.mjs`, `inspect_framing_motion.mjs`, `paused_portrait_motion.mjs` |
| Switching | 24 rapid reversals at 30–240 Hz preserved camera input, wrist attachment and the return clock. Two targeted replays checked glove overlap at 60 Hz and peaked at 0.97 mm. The original 61% AK case went from 131.85° to 20.56° palm rotation per frame at 60 Hz. The M24 hand-only clip also fades on interruption. After a reversal at 50 ms, the M24 resets at tick 11 from the original switch at 60 Hz, up from seven. Respawn discards the outgoing pose. | `high_return_motion.mjs`, `m24_motion.mjs`, `slot_motion.mjs` |
| RPK sleeve and switching | From 80% to 92% of an uninterrupted return, wrist axial twist peaked at 52.7° in the default view. Across 15 returns including early reversals the worst measured peak fell from 143° to 69.8°. Frame 214, including the first two ticks after the switch, and the wide frame 197 replay showed no exposed boundary pixels. Hidden intersections remain. The three sleeve rotations return exactly to rest. | [Matched frames](screenshots/hand-contact.webp), [diagnostic commands](FP_FRAMING.md#wrist-and-cuff-follow-up), `rpk_unwind_motion.mjs` |
| Rendering recovery | A single stall or suspended tab has no quality penalty. Repeated slow frames now lower internal resolution. Paused draws stay out of the clock and the benchmark restores the prior scale. Manual render scale is disabled while FSR is on and keeps its saved value. Lighting uses one read per capture and falls back after two consecutive failures. | `resolution.test.mjs`, `hidden_view.test.mjs`, [replay details](PERF.md#repeated-long-frames-and-lighting-reads) |
| Startup and loadout changes | The selected pair gates Play. Only bot matches wait for the roster. A blocked start can be cancelled with Escape and times out after 30 seconds. Hiding the page cancels a pending launch. The mesh cache has one 1.5 s deadline across opening and reading. | `arm_loading.test.mjs`, `rig_resources.test.mjs`, `lod_persistence.test.mjs`, [memory tests](PERF.md#memory-and-rematches) |
| HUD layout | The portable DOM check fits team and free-for-all tables and separates the frame counter from the zoom label at ten sizes, from 320×180 to 1088×612. The checks load four font faces and cover 122 scoreboard layouts including all 24 bot name rotations at 320×180, 421×320, 480×320 and 568×320. It runs separately from the Node suite and needs Chromium. | `node tools/qa/hud_layout.mjs` |
| Camera framing | All 11 resting poses return to centered zoom. Narrow VSS framing covers both directions of strafe. Projected rim width is 1.47 times the image width in the narrow test. A separate sweep of 93 variants at three display settings found no visible near-plane cuts during inspection. | `carry_framing_motion.mjs`, `zoom_overlay.test.mjs`, [comparison notes](FP_FRAMING.md#december-2026-gameplay-check) |
| Overlay | All 18 optional model combinations passed nine mesh connection checks each. No red marker pixels crossed opaque surfaces in 48 isolated WebGL samples at 450p and 1080p. Full-scene inspection, interruption, zoom and switch frames rendered without GL errors. | `optic_contact_motion.mjs`, `overlay_visibility_motion.mjs`, [zoomed view](screenshots/zoom.webp) |
| Awareness and motion | At 30–240 Hz a moving bot turned toward a near miss without acquiring an unseen opponent. Pauses preserve the remaining reaction time. An explosion can draw attention to its local effect without identifying its owner. A player pushing against a wall makes no footsteps when stationary. | `patrol_cues_motion.mjs`, `blast_awareness_motion.mjs`, `ground_noise_motion.mjs`, `pause_motion.mjs` |
| Limited effects | The player has two grenades and each bot has one per life in all three modes. Capture bots now use theirs while keeping the route. At 30, 60, 144 and 240 Hz the flash remained visible with all light slots occupied. Three consecutive mid-effect resets retained the same pooled resources. | `grenade_inventory_motion.mjs`, `explosion_motion.mjs`, `rematch_motion.mjs`, `tools/perf/probe_lighting.test.mjs` |
| Visual timing | The unzoomed pulse delivers the equivalent of 31.73 ms at peak intensity across six rates from 30 to 240 Hz. Reduce Motion keeps the previous 16.67 ms. | `flash_motion.mjs`, `sprint_motion.mjs`, `kick_motion.mjs`, `runner_capture.test.mjs` |
| Flash visibility | In four 640×360 Chromium frames on Medium, the flash added 304–916 bright pixels and none within 1% of screen height from the center. Among the colored pixels attributed to the flash, 34 of 3,392 were red, down from 14,009 of 16,738. | Browser `flash_visibility.json`, [paired frames](FP_FRAMING.md#shot-feedback-in-motion) |
| Bot motion | A 50-second Chromium replay recorded 1,321 pinned contacts, no float events and ten fully sampled falls. Seven contacts exceeded 20 mm and one fall moved 74 cm. In a later controlled turn and crouch test, correcting pose blending and leg rotation reduced maximum planted drift from 34.37 to 18.88 mm. The two tests cover different motion. | Browser `h_bot_jank.json` and deterministic `node tools/qa/jank_contacts.mjs` |
| Stair contact | Across 12 crossings on four staircases and two ramps, the worst 95th percentile of boot penetration into the visible surfaces fell from 384 to 26 mm. The checks also cover 18 idle, turn and shuffle sequences, three paths underneath, an upper landing and office flooring. Navigation and visibility hashes stayed unchanged. | `stair_contact_motion.mjs`, `depot_bakes.mjs`, `bot_traversal.mjs` |
| Settings and match state | The saved volume applies at startup, including mute. A string in the saved team size previously caused 81 bot requests for a free-for-all with a value of “8”. Team size now stays between one and eight. The graphics benchmark runs between matches and keeps its temporary selections separate from the saved profile. | `saved_settings.test.mjs`, `audio_settings.test.mjs`, `benchmark_draws.test.mjs` |
| Camera and graphics | 9,072 near-plane corners remained on the correct side of thin walls. In direct sunlight, native High and High with FSR Balanced rendered one first-person scene with one shadow map. Low skipped the first-person shadow. Hidden views skipped both draws. | `node tools/qa/eye_clearance.mjs`, browser `view_pass.json` |

The `transfer_hall.json` Chromium suite captured all five hall views with the HUD visible.
The shipped navigation and visibility data loaded. The software browser lacks the parallel shader
compilation extension. Its screenshot timings include compositor readback.

### Bot posture references

Measure the hip-to-neck line against vertical in a side view, over several phases of a stride.
The [Ironline recording](gameplay/bot-stride.mp4) pairs the same actor and equipment on the east yard
run at 3.4 m/s. The first view is a crop of the full-body sequence. Each frame advances the
character twice at 60 Hz. The measurements use the skeleton in world space relative to the moving root.

* In the [Battlefield 6 Gameplay MP Trailer](https://store.steampowered.com/app/2807960/),
  the leftward runner at 0:29.63 and 0:29.76 appears to lean about 24°. The low sprint at 1:53.35
  is closer to 37°. The latter is a brief burst.
* In [Insurgency: Sandstorm](https://store.steampowered.com/app/581320/), the oblique walking
  shot in *Boots on the Ground* at 0:12.67–13.67 shows about 5–8°. The middle runner in
  *Overview* at 0:13.67–14.00 appears closer to 24–27°.

Those are screen estimates. Perspective, packs and clothing can shift the landmarks by several
degrees. Ironline uses a more upright combat run and increases the lean as speed approaches a sprint.

The 75-second Chromium replay with 11 bots and full-rate poses counted 45,123 live poses,
including 26,013 in run mode. No head pointed upside down. The largest per-bot 95th-percentile
alignment error while moving was 1.2°. The earlier replay reached 2.3°. These are separate
matches. The fixed sprint recovery test in `character_motion.mjs` checks the same transition
at 30, 60 and 120 Hz. For live counts, use `headPoses` in the `h_bot_jank.json` result.

### Why the courtyard changed

[Compare the in-game views](screenshots/depot-views.webp) with the [measured lane paths](depot-routes.svg).
Two connected industrial wings frame the central road. The crane gives players a landmark above the roofs.
The openings let players see into the next space before crossing. The western ruins and eastern loading shelters
break up the perimeter. The warehouse, central hall and office keep independent approaches.
The table measures path length from the selected spawn pads to each lane marker.

| Lane | From west | From east |
| --- | ---: | ---: |
| Warehouse | 56.4 m | 58.0 m |
| Courtyard | 61.1 m | 58.9 m |
| Office | 58.9 m | 59.3 m |

The two crossovers measure 70.0 m and 76.9 m. The bridge route over both ramps measures 26.6 m.
Run `node tools/qa/depot_space.mjs` on both layouts with the same script. On the quarter-metre grid,
the largest circle that fits on the ground navigation mesh fell from about 12.6 m radius at `23e0741`
to 8.0 m. Walkable ground more than 5 m from a physical obstacle fell from about 1,906 of 11,027 m² to
586 of 10,619 m². The sample includes fences in the 0.75–1.72 m height band. It measures spacing only.
The separate visibility test checks spawn exposure.

### Design references

[Dave Johnston’s Dust 2 layout notes](https://www.johnsto.co.uk/design/making-dust2/) and
[Riot’s account of Ascent](https://playvalorant.com/en-us/news/dev/the-birth-of-ascent/) informed
the connected loops and the tall orientation landmark. Valve’s [Dust II](https://www.counter-strike.net/dust2)
and [Inferno](https://www.counter-strike.net/inferno) studies informed the broken roof, daylight and wider gates.
[Train](https://www.counter-strike.net/reintroducing_train) and [Nuke](https://www.counter-strike.net/reintroducing_nuke)
informed the industrial silhouettes, legible entrances and signs. Depot has its own floor plan and geometry.
[Ryan Juckett’s damped springs](https://www.ryanjuckett.com/damped-springs/) and
[Spring Roll Call](https://theorangeduck.com/page/spring-roll-call) informed the animation timing.

The [Level Design Book on circulation](https://book.leveldesignbook.com/process/layout/flow/circulation)
informed the three connected lanes and the top-down route check. [Saltline's objective](https://www.techpowerup.com/354636/anthropics-fable-5-2-one-shots-a-playable-fps-game-in-just-8-hours)
and [Claude of Duty's procedural asset approach](https://claude-of-duty.com/) provided genre references.
The depot has an original timed courtyard objective, a modeled loading bay and shared procedural signs.
The browser renderer uses projected-error prop simplification informed by
[3d-world-objects](https://github.com/cktang88/3d-world-objects) and separate pass measurements informed by
[fastrender](https://github.com/cktang88/fastrender). The native Metal backend is outside this WebGL build.

Raised sections along the edge help identify the zone on small screens. The
`control_hud.json` browser suite checks both approaches, the four ownership states and the
6.9 m and 7.1 m positions on either side of the 7 m boundary. The blue west deck wall is still
dark in shade. A tan variant lost contrast in the ramp braces. Compare a local trim or lighting
adjustment at fixed weather and exposure before changing the surface again.

### Replaying Control matches

Run `node tools/qa/control_openings.mjs --full --seeds 48 --details` for 96 matches at 30 Hz.
For the table below, the simulation ran the shipped level and collision meshes at `2a50f1c`.
A sixth Regular bot replaced the human on a team of six. Each seed ran once from each starting side.
Rendering, audio output and the HUD were disabled. Each rematch now creates a fresh Detour crowd.
Earlier runs that reused a crowd could give different results depending on which match ran before it.
The 32 games shared with the smaller experiment below matched its new-version records exactly.

| Measure | West | East |
| --- | ---: | ---: |
| Median time to first entry | 19.20 s | 19.32 s |
| First to enter | 49 | 46 |
| Never entered | 0 | 1 |
| First to score | 50 | 46 |
| Match wins | 51 | 45 |
| Mean distinct entrants out of six | 5.88 | 5.81 |
| Mean longest absence after first entry | 18.05 s | 19.26 s |
| Longest single absence | 45.53 s | 59.20 s |

All games reached the score limit. The average lasted 126.48 seconds, including 30.29 seconds
contested. The first entrant won 46 of 95 games with a clear first entry. The other match had
simultaneous entry. Teams 0 and 1 won 55 and 41 times. Eleven matches ended with a margin above
35, including one 45–0 and one 45–1. Entry times are capped at match end. Absence statistics start
at first entry, include the last gap through match end and exclude the team that never entered.
Replay the missed opening with `--full --offset 21 --seeds 1 --details`. Use `--smoke` for two paired
openings, or omit all flags for 48 pairs of 35-second openings.

#### Testing the return sprint

Bots returning after a respawn can sprint over quiet ground while the other team holds the ring.
Both teams must have reached the point. A nearby threat, a contest or the final approach ends the sprint.
The experiment compared this change alone against `2f50b90` on every third seed, both spawns, for
32 matches per version. First entries and the paths before each first eligible sprint matched.
Margins above 35 fell from nine to three. In the 31 games where both teams entered, the losing
team's mean final absence fell from 16.65 to 10.83 seconds. Matches lasted longer on average
(112.86 to 121.85 seconds). West wins increased from 17 to 19 and median margin rose from 21 to 24.
The evidence supports better recovery in these games. Overall balance still needs human playtests.

## Historical October 2026 runs

**Last full run:** 2026-10-09 10:10 UTC: `e_keyart` 1791540168505 (clean, 0 console messages), `core` 1791538990595 (09:43, all PASS). Perf budget: MET.
**Since then:** `h_bot_jank` 1791546261592 (11:44, all 11 bots pass, 0 fails; stance-foot-slide warnings only, an unvalidated metric). Later jobs were first-person rig (pistol viewmodel) iterations. `core` / `e_keyart` / `c_visual_all` have not been
re-run since 10:10, so the bot (813a8b5), viewmodel-probe (c2f2659) and pistol-viewmodel (382c1d8) commits still need a
full pass.

### Pass / fail by area

| Area | Suite | Status | Notes |
| --- | --- | --- | --- |
| Boot + menu, console errors | `core.json` | PASS | 03:07: zero console errors/warnings on fresh boot; load 20.6 s |
| TDM: spawn, bots, kills/score, NaNs | `core.json` | PASS | 120 s sim, kills and score progress, no NaN/stuck/fallen |
| Weapons logic (fire modes, burst, tac +1, empty reload, ADS, sprint lockout, switch, tracers/decals) | `core.json` | PASS | 11/11. Decal check now counts add() calls (pools saturate after long sims) |
| Weapons visual (hip / ADS / fire × 11, reload / sprint × 5, optics and switch) | `c_visual_all.json` | PASS (minor) | 09:08: muzzle-flash freeze frames show flash + gun light; AK irons now show rear notch + front post; M870 ghost-ring ADS and shell reload readable; reloads canted and readable; red dot/holo OK. Minor: M4 red-dot ADS shows a red glow on the rail under the optic; P226 ADS support glove still large on the left |
| Movement (speeds, jump, slide, vault, mantle, stairs, spawn/fall) | `core.json` | PASS | 05:58: all checks incl. dock climb at new x=13 |
| Key art per area + perf | `e_keyart.json` | PASS | 05:19: 14 views 168–287 calls / 0.28–0.58M tris, 0 console messages, visuals OK (new detailed FP M4) |
| Recoil / spray (tuned feature) | `w_spray.json` + `l_pistol_tap.script.js` (in `m_pistol_cov.json`) | PASS | 09:20: relaxed taps fully recover (M4/P226/M1911 MPI < 1 cm at 25 m); sights true; bursts/strings still need pull-down by design |
| FFA | `f_ffa.json` | PASS | 06:48: spawn, 120 s sim, scoreboard, bot close-up; no NaN, no console messages |
| HUD / menus / UI flow | `core.json` | PASS | kills/medals/tally, low ammo, cook + drop on death, death card, respawn 1.6/4.5 s, damage arcs, pause opens on home, bullets hit bot, end screen |
| Bot animation jank metrics | `h_bot_jank.json` | PASS | 11:44: all 11 bots pass. 08:32: toe slip fwd 0.02/0.10, strafe 0.01/0.34 m/s (p50/p90), per-bot p50 ≤0.02; palm 1.3–2.2 cm; aim OK; yaw ≤433°/s; 0 pops; deaths 2/10 > 0.45 m. Minor: rare backpedal residual (0.2% of samples, p90 2.2 m/s) |

### Issues recorded in October

| # | Area | Owner | Issue | Evidence | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Weapons | weapons aaa99af0f174ee393 | Full-auto rpm quantised to frame rate (cooldown discarded remainder) | cd_logic 1791484432104 | VERIFIED fixed 21:08 |
| 2 | Movement | gameplay a9c1ad23de29b1b81 | Slide does not start from sprint + crouch tap (sprint 6.46 m/s > threshold) | cd_logic 1791484432104 `slideStarted:false` | VERIFIED fixed 21:20 |
| 3 | Movement/level | gameplay / level | No vault at low brick wall x=-34, no mantle onto dock (x=9,z=-24.5); player ends beyond both without mantle event | cd_logic 1791484432104 | VERIFIED fixed 21:08 |
| 4 | Movement/level | level a338aa036921e6327 / gameplay | Warehouse stairs: climb to y=3.58 at z≈-41.4 then fall to ground at z≈-43.6 (stairs ended 4 m short of deck) | cd_logic trace | VERIFIED fixed 21:08 |
| 5 | HUD | gameplay a9c1ad23de29b1b81 | HUD/death card bleed through end-of-match screen | 1791477665095_gameplay/end.png | VERIFIED fixed 21:20 |
| 7 | Boot | art lead a03eed672de8192c8 / weapons | Console errors: models/fp/<id>.glb 404 for all FP_IDS (dir missing) | any result logs | VERIFIED fixed 21:11 |
| 8 | Level | level a338aa036921e6327 | Warehouse: large brown blob/hook meshes floating under roof (hangLamp row?) | e_keyart e04, e06 | VERIFIED fixed 01:54 |
| 9 | Level | level (finished) → coordinator | Office ceiling white rays/streaks at top of frame persist after the HDR-pass-order fix | e_keyart 1791509573464 e07 | VERIFIED fixed 03:37 |
| 10 | Level | level | Guard tower parapet flat saturated orange wood | e_keyart e13 | VERIFIED fixed 01:54 |
| 11 | UI | gameplay a9c1ad23de29b1b81 | Menu at 960x540: TDM label wraps, briefing + profile clipped | ab_boot a1_menu | VERIFIED fixed 21:11 |
| 12 | HUD | gameplay | Intro banner overlaps minimap; killfeed over scoreboard panel | ab_boot b1, b4 | VERIFIED fixed 21:20 |
| 13 | Movement | gameplay | 1.1 m brick wall measured as 1.16 ledge -> mantle instead of vault | cd_logic 1791490511815 | VERIFIED fixed 21:08 |
| 14 | Weapons | weapons aaa99af0f174ee393 | AK irons ADS: no front post, receiver/glove block lower half | c_wvis_a ak_2ads | VERIFIED fixed 09:08 (front post visible) |
| 15 | Weapons | weapons / asset scout | Red dot / holo / ACOG housings are 8-sided flat-shaded tubes, dominate ADS view | c_wvis_a m4/mp5/scar ADS | improved: creased normals + new detailed FP rigs/optics (09:08 shots read round); residual minor |
| 16 | Weapons | weapons | ACOG PiP lens washed out; AK tac reload hands cluster + grey unlit polygon; RPK has no drum | c_wvis_a | ACOG lens fixed by weapons; AK reload readable 09:08; RPK drum present (below frame at hip, not a bug). CLOSED |
| 19 | Core loop | coordinator / gameplay | src/main.js dt has no lower bound: first rAF can give dt of -1 to -3 s, so physics and the KCC step backwards (player falls through the world, y=-44, "Fall damage" death after load), game.time goes negative, and HUD.drawMinimap throws "arc radius negative" every frame, skipping render | fallprobe 1791500269172 fp1; ffa_hang 1791500388869 | VERIFIED fixed 00:19 (fall probe: y=0.004 after teleport, no falls at 37 points x 2 dt) |
| 20 | Render | perf / level | 48x WebGL "GL_INVALID_OPERATION: Mismatch between texture format and sampler type" during key-art renders | e_keyart 1791493511219 logs | VERIFIED fixed 01:54 (0 warnings at full quality) |
| 21 | Bots | bots a77d0883019b11e4c | After Match.start runs a second time (rematch), bots 0–2 hold the gun 12–30° off the aim ray and never set lGripWorld | core 1791514719140 L4 | CLOSED 04:16: hidden-LOD bots skip IK by design; with hidden frames excluded all 11 bots pass |
| 22 | Ambience | QA (applied at coordinator's request) | Unbounded per-frame accumulator loops could spin forever on non-finite input (DistantBattle, Fires, Weather bolt, AmbAudio) | code review after worker hangs | FIXED 01:10 (clamped + capped), no hang in 1028 s core run |
| 23 | Runner/game | QA / coordinator | Intermittent page hangs (900 s timeouts: fprig film 23:30, bots film 00:52) | runner log | CLOSED: CPU starvation, not hangs (runner now has liveness check) |
| 24 | Physics hang | coordinator (Player.js) | Page hang inside Rapier world.step() (captured stack), likely NaN player collider translation via Player._syncBody; proposed 8-line finite guard (QA edit blocked by permissions) | runner log 01:50 fprig_cov | guard applied 02:15; investigation found no real Rapier hang (CPU starvation); step-skip when nothing dynamic VERIFIED 09:43. CLOSED |
| 25 | Perf | perf a06576c27e6a80553 | Draw calls regressed (transmission glass + zoning, fixed by owner); PVS 404 (VERIFIED gone 03:07); FPS overlay intentional (user); chunky FP gun = dynamic res at 85% (disabled under QA) | e_keyart 1791509573464 | VERIFIED fixed 03:37 |
| 26 | Runner | coordinator / render | "Renders nothing" 04:48 was a WebGL context loss at ~04:21 that made Chrome block 3D for the origin; not a code bug. Runner now passes --disable-domain-blocking-for-3d-apis and QA added context-loss detection plus browser recycle | c_optics 1791519443222 | RESOLVED 04:58 (smoke clean) |
| 27 | Bots | bots a77d0883019b11e4c | Moonwalk / skating / yaw spikes FIXED 08:32. Residual: rare backpedal slip (0.2% of samples) | h_jank 1791534734653 | VERIFIED fixed 11:44 (h_jank 1791546261592: 0 fails) |
| 28 | FP rig | FP viewmodel r2 ae2dabb5f9b0dd692 | M870 reload at 45%: gun out of frame; P226 ADS: oversized support glove, pistol tiny/low | c_wvis_b 1791523688692 | VERIFIED improved 09:08 (M870 reload readable; P226 glove smaller but still large, minor) |
| 29 | Render | FP viewmodel r2 ae2dabb5f9b0dd692 | 1160-call / 2.3M-tri frame on the first render after a weapon switch (≈ full light-probe refresh); the shot frame itself is a normal 248 calls | k_m24_spike 1791525779216 | VERIFIED fixed 09:02 (259 calls on the swap frame) |
| 30 | Weapons | coordinator | Pistol zero true; relaxed taps used to leave a permanent climb. Coordinator changed settleFrac to 1 for single shots | pistol 1791537366175 | VERIFIED fixed 09:20 (6 relaxed taps: aim drift 0.003°, MPI < 1 cm at 25 m) |
| 31 | FP rig | coordinator | P226 reload centre-box coverage 16–20% is intentional (pistol tilts up for the mag swap). New criterion: gun and right hand ≤ ~25% of the centre box, support forearm never in it (docs/FP_FRAMING.md) | pistol 1791537366175 | PASS under new criterion (≤20.1%, forearm 0/18 frames) |
| 32 | Runner | coordinator | Browser wedged 09:24–09:42 (2 fresh boots never reached menu, Chrome at 250% CPU, no code change); restart fixed it. Runner now recycles the browser after a boot timeout | core 1791537868756, smoke 1791538426589 | RESOLVED 09:43 |
| 33 | Bots | bots (finished) | Death hips displacement > 0.45 m in about 30% of deaths across the last 3 runs (10/33), right at the allowance | core 1791538990595 L4 | watch |
| 6 | Perf | perf a06576c27e6a80553 | ~1600 calls / 3.5M tris, 75 s load vs budget 400 / 1.2M / 20 s | coordinator | VERIFIED: budget met 03:37 |
| 17 | UI | gameplay a9c1ad23de29b1b81 | Pause menu opened on last-visited page (Credits) | g_hud_ui g12b_pause | VERIFIED fixed 01:31 |
| 18 | Weapons/FP art | art lead a03eed672de8192c8 | AK irons still no front post at ADS on fresh build | c_optics o3_ak_irons_ads | VERIFIED fixed 09:08 (front post visible) |

## How to run

    node tools/qa/submit.mjs qa tools/qa/suites/<suite>.json            # blocks, prints result.json
    node tools/qa/submit.mjs qa tools/qa/suites/<suite>.json --nowait   # enqueue only
    node tools/qa/suites/gen.mjs                                        # regenerate weapon-visual / key-art suites

Suites use `setupFiles: ["tools/qa/suites/lib.js"]`, which installs `window.__qa` helpers (fast no-render `sim`,
input `press/down/tap`, `place`, `loadout`, `fx`, `nanScan`, `perf`, `matchSim`, `lookAtBot`, `hudOverlaps`).
Logic tests simulate with rendering disabled, so they cost seconds even on SwiftShader.

Suites: `core.json` (boot, menus, TDM sim, movement, weapons logic, spawn/fall probe, bot jank, HUD flow; lofi),
`e_keyart.json` (14 key-art views + perf budget, full quality), `c_visual_all.json` (hip/ADS/fire for 11, reload/
sprint for five, optics and switch), `h_bot_jank.json` (bot animation metrics, thresholds from docs/REFERENCE_ENEMIES.md),
`f_ffa.json`, `w_spray.json` (recoil), `m_pistol_cov.json` (pistol tap zero + reload arm coverage), `k_m24_spike.json`
(per-pass draw capture), `r_smoke.json` (fast render sanity), `j_fall_probe.json`, `f_ffa_hang.json`,
`perf_profile.json` / `perf_cpu.json` / `perf_visual.json` / `perf_pvs_check.json` / `perf_shadowcache.json` (see
`docs/PERF.md`), `bench_smoke.json` (graphics benchmark), `fsr_compare*.json` (upscaling A/B), `level_audit.json`.
Runner behaviour (warm pages, watchdog, browser recycling, `timeoutS`): `tools/README.md`.
Tools: `summarize.mjs <id>` (errors, grouped logs, perf budget, script fails), `contact.py <dir>` (contact sheets),
`arm_coverage.py <dir>` (FP arm coverage on mask shots), `requeue.mjs <id> <suite>` (refresh a queued job).
