# IRONLINE — realistic browser FPS

Play a tactical first-person shooter in the browser. Fight alongside bots, practice on the 5–50 m range or walk any of six maps in **Explore**.

[![Entering the crane hall during Depot Control](docs/screenshots/warehouse.jpg)](docs/screenshots/warehouse.jpg)

[Six maps in pictures](docs/screenshots/README.md) · [Before and after](docs/screenshots/CHANGES.md) · [Controls](#controls) · [Graphics settings](#settings) · [Performance](#requirements--performance)

## Run locally

Use Node.js 24 and a WebGL2 browser with hardware acceleration.

```bash
npm ci
npm run dev      # http://localhost:5173
npm test         # movement, routing, visibility, animation and asset checks on Node 24
npm run build    # static build in dist/
```

## Gameplay

| Shooting Range | Depot Control |
| --- | --- |
| [![Eight targets at four distances on the west road](docs/screenshots/range.webp)](docs/screenshots/range.webp) | [![Looking across Depot from the yard bridge](docs/screenshots/sun.jpg)](docs/screenshots/sun.jpg) |
| Press **F** to return to the firing line with a fresh loadout and score. | Hold the central yard with your squad. Hold **M** for the route map. |

[Score twice and reload on the range](docs/gameplay/range-action.mp4) · [Walk through Orchard](docs/gameplay/orchard-walk.mp4) · [Aim down sights on Keel’s ice path](docs/gameplay/keel-iceway.mp4)

These silent clips use scripted player input and the in-game Action camera. For earlier recordings with stereo sound, see the [sight demonstration](docs/gameplay/range.mp4) and the [bridge sprint](docs/gameplay/depot.mp4).
Compare [Q/E leaning around cover](docs/FP_FRAMING.md#leaning-around-cover),
[flash placement by attachment](docs/FP_FRAMING.md#flash-placement) and
[shot feedback across five views](docs/FP_FRAMING.md#shot-feedback-in-motion).

## Maps

Choose **Explore**, pick any of the six maps and click **Explore** to walk around solo.
If you're switching locations, click **Load map** first. The new page keeps Explore selected.
The [live minimap and compass](docs/screenshots/explore.webp) track your movement.
Hold **M** for the full route map, press **F** to return to the entrance, or press **Esc**
to [switch maps or resume](docs/screenshots/explore-pause.webp).
You can sprint, jump, crouch, go prone, lean and vault without taking fall damage.
There are no weapons, bots, objectives or time limits, and your career stats stay unchanged.

Choose **Team Deathmatch**, **Control** or **[Rotating Control](docs/maps/rotation.md)** on any of the six maps.
Teams start together and bots take different routes out of the room.
**Free-for-All** is exclusive to Ironline Depot, where solo starts keep at least 12 metres from live players.
Select **Layouts** in the [map picker](docs/maps/layouts/picker.webp) to
[compare the paths on all six maps](docs/maps/LANES.md) before a round or rematch.
For the current location, click **Start round**. For another location, click **Load map**.
The page reloads with your mode selected. Click **Start round** to capture the mouse.
Hold **M** during a match to see your position, heading, raised routes and objective.
The shooting range is on Ironline Depot.

| [Caldera](docs/maps/caldera.md) | [Saffron](docs/maps/saffron.md) | [Tideway](docs/maps/tideway.md) |
| --- | --- | --- |
| [![Looking into the turbine hall from the gallery](docs/screenshots/caldera/gallery.webp)](docs/screenshots/caldera/gallery.webp) | [![Fountain court framed by a market arch](docs/screenshots/saffron/arcTurn.webp)](docs/screenshots/saffron/arcTurn.webp) | [![The ferry seen from the wet boarding stairs](docs/screenshots/tideway/ferry.webp)](docs/screenshots/tideway/ferry.webp) |
| Cross above the turbines or wind through the boiler tunnel. | Follow the bell tower to the fountain or cut through the market. | Climb to the promenade or slip below it into the terminal. |
| [Power station plan](docs/maps/caldera.svg) | [Old town plan](docs/maps/saffron.svg) | [Ferry terminal plan](docs/maps/tideway.svg) |

| [Orchard](docs/maps/orchard.md) | [Keel](docs/maps/keel.md) | [Ironline Depot](docs/maps/DEPOT_FIELD.md) |
| --- | --- | --- |
| [![Orchard’s timber press and arched loading doors](docs/screenshots/orchard/pressCourt.webp)](docs/screenshots/orchard/pressCourt.webp) | [![The open shipway at Keel](docs/screenshots/keel/ribs.webp)](docs/screenshots/keel/ribs.webp) | [![Looking along the receiving yard in daylight](docs/screenshots/depot/eastBay.webp)](docs/screenshots/depot/eastBay.webp) |
| Climb to the cellar loft or cut through the trellises beneath the château. | Cross the salvage yard through a stripped ship or loop beneath the ice ridge. | Take the yard bridge, enter the crane hall or cross behind Dispatch. |
| [Vineyard plan](docs/maps/orchard.svg) | [Shipyard plan](docs/maps/keel.svg) | [Depot plan](docs/depot-routes.svg) |

## Light, color and scale

[Open the full-resolution gallery](docs/screenshots/README.md) for four player viewpoints on each map. The screenshots use **High**, the **Action** camera and native **1920 × 1080** rendering. Select a frame to inspect it at full size.

- **In Orchard**, use the loading doors to judge the paving. The scanned stones now cover 1.25 m across each repeat. The earlier surface stretched them across 3 m. [Measured surfaces and shader checks](docs/STREET_SURFACES.md)
- **In Depot**, step from the yard into Repair. The ceiling strips light the floor, and the divider shades the return. Sign plates identify entrances and controls. [Depot field notes](docs/maps/DEPOT_FIELD.md)
- **In Keel**, follow the lamp through the [ice passages](docs/screenshots/README.md#inside-the-ice-passages) and look back from the machinery deck. The level beds under the freight units meet a fractured ridge. [Shipyard construction and movement checks](docs/maps/KEEL_FIELD.md)
- **Under Settings → Video**, try the same walk with Action, Mirrorless and Phone. They handle exposure, color and motion differently. [Camera measurements and LUT export](docs/CAMERA_COLOR.md)

[Realism checklist](docs/FIDELITY.md) · [Graphics source survey](docs/GRAPHICS_COLLECTION.md) · [Rendering references](docs/REALTIME_REFERENCES.md)

<details>
<summary>Earlier visual studies, comparison tools and playtests</summary>

Inspect [26 before-and-after pairs and their rendering costs](docs/maps/WEAR.md) across the six maps.
The [close-up review](docs/maps/WEAR_REVIEW.md) compares the results with real locations and Escape from Tarkov.

The earlier surface pass includes [34 before-and-after views](docs/maps/SURFACES.md) and [measured rendering costs](docs/maps/SURFACES.md#rendering-cost).
The [independent art review](docs/maps/ART_REVIEW.md) compares the results with
[23 publisher images](docs/maps/references/README.md) from Counter-Strike, Valorant and Modern Warfare III.

The [independent review](docs/maps/PHOTO_REVIEW.md) compares views from the player’s perspective with 24 AI-generated photographic targets and records remaining differences. Each gallery includes the source views, retakes and exact image prompts. The [surface audit](docs/maps/OVERLAP.md) covers depth conflicts, texture flicker and lighting changes across all six maps.

The [six location studies](docs/maps/studies/README.md) show 24 matched views, real construction references, generated photographs and independent scores. The [photography brief](docs/maps/studies/PROMPT.md) explains how to repeat the process.

With the dev server running, open [the comparison viewer](docs/maps/compare.html) at `/docs/maps/compare.html`. Drag across a frame to compare the earlier and revised game. Select **Show AI target** to compare the same location against its reference. Double-click a detail to zoom in on both images.

[Caldera](docs/maps/CALDERA_PHOTO.md) · [Saffron](docs/maps/SAFFRON_PHOTO.md) · [Tideway](docs/maps/TIDEWAY_PHOTO.md) · [Orchard](docs/maps/ORCHARD_PHOTO.md) · [Keel](docs/maps/KEEL_PHOTO.md) · [Depot](docs/maps/DEPOT_PHOTO.md)

The [earlier six-map review](docs/maps/DETAIL_REVIEW.md) covers layout, close-ups and player movement.
Compare [the first builds, new renders and clay views](docs/maps/MODELING.md#before-and-after), [early bot playtests](docs/maps/PLAYTEST.md)
and [paired matches with swapped sides](docs/maps/rotation.md#paired-opening-review).

See [graphics prompts and versioned skills](docs/maps/GRAPHICS_PROMPTS.md) for copyable examples and the original review messages.
Use [`$ironline-map-detail`](.agents/skills/ironline-map-detail/SKILL.md) for geometry and routes,
[`$ironline-surface-finish`](.agents/skills/ironline-surface-finish/SKILL.md) for materials, signage and camera color,
and the [builder and reviewer briefs](docs/maps/DETAIL_PROMPTS.md) for new environments.

</details>

## Sound and movement

[Watch the wall-clearance comparisons](docs/WALL_REVIEW.md) for the player and bots.
At a close wall the model lowers. Turning clear restores held aim.

[Listen to all six maps in stereo](docs/maps/PLACE_AUDIO_REVIEW.md#stereo-tours).
Each clip changes location every four seconds. On [Tideway](docs/maps/life/tideway.mp3),
listen for the change in the ferry engine as you go under the pier.
In a match, turn your back to the ferry, then walk toward the trams.
The sound follows the berth and fades behind you as the platform comes into earshot.

[Compare moving parts from the same camera](docs/maps/MOTION_REVIEW.md)
and [see how each map reacts to the weather](docs/maps/AMBIENCE.md).

## Match conditions

**Settings → Conditions** lets you set time and weather independently on five maps.
Tideway stays rainy at night. Random changes the selected conditions at the next
competitive match. Pause to check the current combination.

| Clear dawn | Misty day | Rain at dusk |
| --- | --- | --- |
| ![Saffron at dawn](docs/maps/conditions/dawn.webp) | ![Saffron with mist](docs/maps/conditions/day.webp) | ![Saffron at dusk](docs/maps/conditions/dusk.webp) |

The same player camera faces Saffron’s fountain in each capture. The sun direction,
shadows, sky, reflected light, precipitation and distance haze change together.
Saffron and Orchard use a clear skyline. The industrial locations use a sunset panorama.
Each map loads one HDR and reuses its filtered texture for reflections.

## Depot Control

[![Four approaches to Depot’s loading bays and repair shop](docs/screenshots/depot-views.webp)](docs/screenshots/depot-views.webp)

The upper row follows the west service lane and east receiving yard. Below, the parcel entrance and repair shop show how light falls across the threshold. [View the route map](docs/depot-routes.svg) · [Playtest results and work queue](docs/QA_REPORT.md)

| Weapon inspection | Aiming down sights |
| --- | --- |
| [![Inspecting the rifle](docs/screenshots/inspect.webp)](docs/screenshots/inspect.webp) | [![Aiming at the firing lane](docs/screenshots/zoom.webp)](docs/screenshots/zoom.webp) |
| Press **I** to inspect the current weapon. | Hold the right mouse button to aim. |
| [![Incoming fire in the central yard](docs/screenshots/courtyard.jpg)](docs/screenshots/courtyard.jpg) | [![Looking down from the warehouse catwalk](docs/screenshots/catwalk.jpg)](docs/screenshots/catwalk.jpg) |
| Cross the marked control zone under fire. | Watch the warehouse floor from the catwalk. |

## Requirements & performance

**FastRender** starts on. It combines draws, and in Tideway it also skips groups of
triangles outside the camera view. **Triangle filtering** starts off because it adds
CPU work every time you move. See [FastRender measurements and comparison settings](docs/PERF.md#fastrender-in-webgl).

- A WebGL2 browser with hardware acceleration on. **Chrome** (or another Chromium browser) is recommended and
  is what the game is tested on.
- First boot picks graphics settings from the GPU (`Renderer.autoQuality`): discrete GPUs get **High + FSR Quality**,
  Apple Silicon and integrated GPUs (Intel Iris/UHD, Radeon APUs) get **Medium + FSR Balanced**, software renderers and
  phones get **Low + FSR Performance**. On Apple GPUs the automatic setting also turns off the viewmodel light probe
  (a GPU→CPU readback) and the viewmodel shadow pass, which stall Metal's tile-based GPUs. Choosing a quality preset
  resets adaptation. Choose **Auto** under **Settings → Video → Quality** to return to the detected preset.
  Your explicit choice of upscaling mode is preserved. On software rendering, Auto Low caps FSR
  output at 1× on high-density displays. Choose a manual quality preset to restore sharper output.
- Low and automatically selected Medium limit texture sizes during loading. Equipment carried only
  by bots uses images up to 256 px on Low and 512 px on automatic Medium. Selecting a model restores
  its original detail for the rest of the session. When Settings shows the texture resolution notice,
  reload after the match to apply the new texture sizes. Reloading ends the current match.
- **Low and Medium** use about 200 triangles for each bot shadow and
  up to 200 for its weapon. [Buildings cast into a cached map](docs/PERF.md#shadow-visibility).
  An opponent behind a corner can still cast a shadow into the lane. The game skips moving
  shadows that cannot reach the view, fall beyond the preset range or are fully blocked from
  sunlight. Tideway has no sun pass.
- The game [adjusts bot detail](docs/PERF.md#visible-characters-in-the-distance) using screen size
  and zoom. Moving closer restores the original geometry. First-person equipment keeps its detail.
- **Settings → Video** shows P10 FPS for the last 600 live frames. **Save report** includes
  the average time spent in each game stage during the slowest 10% of those frames.
- If **Game interrupted** appears, expand **Error details** to see the first failed frame,
  stage and stack trace. **Retry** attempts to preserve the match. Reloading ends it.
- If the game stops responding, open **Settings → Video → Save report** after recovery or reload.
  The download contains local frame timings. A separate worker tries to save one snapshot of a 5-second
  interruption in the browser, including the last active phase. A browser-wide stall can prevent recording.
  No diagnostics are sent automatically.
- If the graphics connection is lost, **Reload on Low** restarts the game with Low graphics and
  Performance upscaling for one session. Reloading ends the match. The next normal reload
  uses your saved graphics settings. Controls and career progress are preserved.
- **Adaptive quality** lowers one active feature at a time when automatic quality averages under
  30 fps. A notice names the change. It skips inactive features such as sun shafts at night.
  [Bloom resizes over several frames](docs/PERF.md#automatic-reductions-during-play).
  These reductions persist until you reset the preset. Dynamic resolution can still recover.
- Between matches, choose **Settings → Video → Run graphics benchmark**. It replays a fixed five-view tour once per
  step to compare individual features and preset combinations. It reports mean, median, p95, p99 and maximum frame
  times, main-thread time, GPU time per pass (where
  `EXT_disjoint_timer_query_webgl2` exists), draw calls and shader programs. *Copy results* gives a plain-text table
  for bug reports. Press **Esc** to cancel a running benchmark.
  You can also [compare FastRender modes on the same five views](docs/PERF.md#compare-on-a-graphics-card).
- Budgets and measurements: [`docs/PERF.md`](docs/PERF.md).

## Features

- **[Ironline Depot](docs/depot-routes.svg)** has three main routes through the warehouse, the crane hall
  and the two-storey office. Six entrances connect the two hall wings to the courtyard and side lanes.
  Cross between routes via the western ruins or the eastern yard. Take the ramps over
  the open container or pass underneath. Hold **M** for the route map, current heading and upper floors.
  Rain, smoke columns and low evening sunlight carry through the compound.
- **Movement** (Source-style accel/friction): walk, sprint, **tactical sprint** (double-tap Shift, limited stamina),
  crouch, prone, **slide** (crouch while sprinting), jump, **vault** over low cover, **mantle** onto ledges (also from the
  air), lean Q/E, slow walk (Alt), fall damage. **Full-body awareness**: your own legs and shadow
  (`PlayerBody.js`).
- **Camera feel**: eased recoil kick, trauma-based shake, head bob from mocap-derived curves (`CamCurves.js`), landing
  dip, lean/slide roll, sprint FOV, ADS zoom with zoom-relative sensitivity. *Reduce camera motion* scales it down.
- **Camera** in graphics settings offers Action, Mirrorless and Phone. Action adds contrast and a short
  exposure blur when you turn or move past nearby objects. Switch off Motion blur or use Reduce camera motion
  to keep the image steady. See the
  [camera comparisons and LUT exporter](docs/CAMERA_COLOR.md#three-camera-settings).
- **Weapons (11)**: M4A1 and AK-47 (assault rifles), SCAR-L (battle rifle), MP5A5 (SMG), VSS Vintorez (marksman SMG),
  RPK-74 (LMG, drum), M870 MCS (pump shotgun), M24 SWS and AWM .338 (bolt-action), P226 and M1911A1 (pistols).
  Fire modes auto / burst / semi / pump / bolt (per weapon), sprint-to-fire delay, **tactical vs empty reloads**
  (+1 in the chamber, reload cancel before the commit point), shell-by-shell shotgun loading, bolt cycling, inspect,
  melee (backstabs kill), cookable frag grenades.
- **[Recoil and spread](docs/RECOIL_RESEARCH.md)** affect where shots land. Even a single tap leaves some
  aim displacement. Follow-ups inherit the previous kick and the pattern widens from the second shot.
  Grips tighten aimed groups. Changing magnification alone leaves the spread unchanged.
  Bots use the same recoil and control it according to difficulty.
- **Gunsmith** is available from the menu or with T while dead. All nine primaries support
  [1.5×, 2× and 2.5× lens views](docs/QA_REPORT.md#zoom-comparison) with 1× peripheral vision.
  The existing 3.5× and variable 4×/8× options remain available on compatible loadouts.
  Other slots include iron sights, red dots, holographic sights, muzzle and barrel options,
  grips, bipods and a laser. The variable scope supports hold-breath and glint.
  Extended magazines add 20% to both reload times. Fast magazines reduce them by 25%.
  The performance panel compares partial and empty reloads, aimed spread,
  ideal body hits and time to kill at 8, 25 and 50 m in the default fire mode. It includes burst pauses and
  assumes every shot lands. The range gives you a place to try the same setup against moving targets.
- **First-person presentation**: per-weapon rigs (gloved arms skinned to each gun, built offline in Blender, see
  [`docs/FP_FRAMING.md`](docs/FP_FRAMING.md)) use authored clips for idle, walk, equip, holster and reload. A sprint
  tucks the gun against the chest. It dips and sways with each footfall. Short impulses drive the firing animation.
  Timed hand poses and inverse kinematics keep the support hand aligned with moving props during reloads.
- **Ballistics**: projectile bullets with drop and travel time, damage falloff, headshot/limb multipliers, wall
  penetration through wood / plaster / thin metal, tracers, near-miss whiz and suppression.
- **Effects**: muzzle flashes with dynamic light, surface-specific impacts (sparks, dust, chips, blood), bullet-hole
  decals with normal maps, physical brass, explosions and smoke (Unity Labs flipbooks).
- **Squad voices** follow nearby speakers in team modes. Hits, sightings, objective changes and encouragement share one 19–30 second cooldown. Toggle them in Settings → Audio. [Hear the stereo comparison](docs/spatial.mp3) or [review the measurements](docs/SPATIAL_REVIEW.md).
- **Bots** see clearly in a 100° cone ahead. Out to 75° either side they notice only fast movement or gunfire
  within 25 m. Behind them, a crouched or slow-walking player goes unseen and unheard until within arm's reach.
  Bots turn toward nearby shots, close passes, footsteps and downed teammates. Walls muffle sound.
  Bots read a change in your movement late, so their aim trails a strafe. Their aim also loosens with range.
  A bot can check the last area a teammate saw, but needs its own visual contact to track a player.
  In team modes, bots can [split an investigation, take a side route or check behind a teammate](docs/maps/teamwork.md).
  Bots follow the navigation mesh, avoid crowds and can glance away while moving to an objective.
  Foot locking and arm IK layer over motion-captured movement. Soldiers flinch in the direction
  of impact. On a fatal hit, the ragdoll takes over from the
  current pose and carries the bot's momentum into the fall. [Watch a hit and fall in Depot](docs/gameplay/bot-fall.mp4).
  Four difficulties and team sizes from 1v1 to 8v8 are available.
- **Grenades** reset on respawn. The player gets two frags and one smoke. Each bot gets one of each.
  [Smoke](docs/maps/conditions/cover.webp) blocks sight in both directions, bots included, and
  [clears](docs/maps/conditions/clear.webp) after ten seconds. Bots can still hear nearby activity.
  Squadmates stagger their smoke use.
- **[Shooting Range](docs/screenshots/range.webp)** is an untimed solo session on the west road.
  Eight targets share one view at **5, 10, 20 and 50 m**. The signs show depth from the starting
  line. On narrow screens the line can move back 3 m and the signs update to match.
  The six amber discs score 50 points for a hit or 100 for the center. The two moving cyan discs
  double those scores. Each shot scores once, even with multiple pellets. Reload from an unlimited
  reserve. Hold **Tab** for accuracy and streaks. Press **F** to restart at the firing line
  with a fresh loadout and a cleared score. On tall screens, the unzoomed range camera widens
  to fit both tracks without changing your field-of-view setting. Choose **Esc → Leave Match** to exit.
- Competitive modes include Team Deathmatch (first to 50), Free-for-All (Depot only, first to 25), and Control (first team to hold the
  marked zone for 45 uncontested seconds). In team modes, neither players nor bots can enter the other team's spawn
  room. For three seconds after spawning, other players can't hurt you, but you can fire back at once.
  Line-of-sight-aware spawns, kill feed, score tally, medals, UAV killstreak at 4, scoreboard, XP and levels, and an
  end-of-match summary.
- **[Rotating Control](docs/maps/rotation.md)** moves the zone every 45 seconds.
  Earn 100 uncontested seconds to win, or lead after six minutes. Hold **M** to
  [see the next site and countdown](docs/maps/conditions/chart.webp).
- **HUD**: ammo / fire mode, health bar with streak pips, stamina, compass with pings, rotating minimap (UAV reveals
  enemies), dynamic crosshair (colour selectable), hitmarkers, damage direction arcs, grenade cook timer, scope overlay
  with breath bar, death card with killer health and killer cam, optional FPS counter (shows internal render scale).
- **Graphics**: four quality presets (Low / Medium / High / Ultra), **FSR 1 upscaling** (EASU + RCAS; Quality /
  Balanced / Performance / Dynamic), **CAS sharpening** when upscaling is off, **dynamic resolution**, adaptive quality,
  built-in benchmark, N8AO, god rays, bloom, lens dirt, [day and night camera response](docs/CAMERA_COLOR.md), SMAA, height fog, wet-surface puddles.
  Performance work: precomputed visibility (**PVS**, `Pvs.js`), cached static sun shadows (`ShadowCache.js`), point-light
  pool (`LightPool.js`), bot occlusion culling (`Occlusion.js`), runtime mesh LODs with an IndexedDB cache (`Lod.js`),
  baked navmesh, per-pass GPU timers (`GpuTimer.js`).

## Controls

Defaults (`src/core/Input.js`; also listed in the in-game *Controls* page).

| Key | Action |
| --- | --- |
| W A S D / Mouse | Move / look |
| LMB / RMB | Fire / aim down sights (hold; *Toggle ADS* in Settings) |
| Middle mouse | Switch 4x / 8x on the sniper scope |
| Shift | Sprint · double-tap: tactical sprint · hold while scoped: hold breath |
| Space | Jump · vault · mantle |
| C / Ctrl | Crouch (toggle; *Hold to crouch* in Settings) · while sprinting: slide |
| Z | Toggle prone · C rises to a crouch, Space or forward sprint gets up when clear |
| W + Space near an open window | Vault over the sill in either direction |
| Alt | Slow walk (grounded steps are silent to bots) |
| Q / E | Lean left / right while standing or crouched. Works while aiming, moving and firing. Default *Toggle*: tap again (or the other key) to center or switch; sprinting, sliding, prone, jumping, vaulting, death and the menu end it. *Settings › Mouse › Lean* switches to *Hold*. |
| R | Reload |
| B | Cycle fire mode |
| 1 / 2 / mouse wheel | Primary / secondary |
| V | Melee |
| G | Frag grenade (hold to cook, release to throw) |
| H | Throw smoke |
| I | Inspect the current model or end inspection. You can also choose **Inspect weapon** from the pause menu to resume and inspect. |
| L | Toggle laser (with the Tac Laser fitted) |
| M | Current map and objective status (hold) |
| F | Return to the entrance in Explore or reset the shooting range |
| Tab | Scoreboard or range stats (hold) |
| Esc | Pause menu |
| T | Gunsmith (while dead) |

## Settings

- **Mouse** sensitivity ranges from 0.2 to 24, with a separate 0.3–4× zoom multiplier.
  At a 1× multiplier, a small mouse movement covers the same distance near the centre
  of the screen at every lens magnification. New profiles start at 3.2. Existing profiles
  keep their settings. Invert Y, toggle ADS and hold to crouch are optional.
- **Video**: field of view (70–120, default 100), viewmodel FOV, quality (Auto / Low / Medium / High / Ultra), upscaling
  (Off / FSR Quality / Balanced / Performance / Dynamic), sharpness (RCAS with FSR, CAS without), render-resolution
  readout, render scale (upscaling off), show FPS, dynamic resolution, adaptive quality, reduce camera motion,
  graphics benchmark, crosshair colour, camera profile and motion blur.
- **Audio**: master volume.
- **Match**: bot difficulty (Recruit / Regular / Hardened / Veteran), team size (1–8 including the player), and a separate
  invulnerability option for practice. Fall damage still applies.

Settings, loadout and career XP are stored in `localStorage` (`ironline.settings`).

## Code map

The game uses three.js r186, Rapier physics, Recast/Detour navigation, pmndrs/postprocessing, N8AO and AMD FSR 1.

```
src/main.js             boot, main loop, pointer lock
src/core/               Input, Physics (Rapier wrapper, hang forensics, step-skip), Audio (WebAudio + synth),
                        Assets (GLTF/meshopt/HDR loading), MathUtil (springs, damping)
src/render/             Renderer (presets, post stack, dynamic res), Fsr (FSR 1 EASU + RCAS), Effects (particles,
                        tracers, decals, brass), ProcTex (procedural textures), Perf (window.__perf instrumentation),
                        Benchmark, Adaptive (adaptive quality), GpuTimer, UploadRing (opt-in Apple/Metal mitigation),
                        Pvs, ShadowCache, Lod, LightPool, Occlusion (bot occlusion culling)
src/world/              Level, maps/ (location builders), LevelEnv (HDRI, IBL, height fog, light shafts, dust),
                        Materials (PBR library + shared "unify" pass), Geo (world-UV boxes), Ambience +
                        ambience/ (DistantBattle, Fires, Weather, Flyover, AmbAudio, PlaceAudio, AmbParticles, flame, glsl)
src/game/               Game (loop, firing, grenades), Player (movement controller), PlayerBody (full-body
                        awareness), FPCamera, CamCurves (baked camera motion), Ballistics, Match (modes, spawns, medals)
src/game/weapons/       WeaponDefs (weapons + attachments + stats), Weapon (state machine), Recoil (aim recoil),
                        GunModels (model loading), ViewModel (first-person presentation), FPRig (rig + arm IK),
                        FPAnims (authored rifle animation set), ReloadChoreo (reload choreography)
src/game/bots/          Bot (AI), Character (third-person animation, IK, LOD), Navigation (Recast + Detour crowd)
src/ui/                 HUD, Menu (pages, settings, gunsmith, end screen), hud.css
public/assets/          models, textures, audio, HDRI, anims, baked nav/ and pvs/
tools/                  QA runner, bakes, Blender rig pipeline, audio/mocap prep (see tools/README.md)
docs/                   design specs, research and reports (see below)
```

Docs: [`QUALITY_BAR`](docs/QUALITY_BAR.md) (principles and art direction), [`ART_PIPELINE`](docs/ART_PIPELINE.md)
(how assets are made to match), [`PERF`](docs/PERF.md), [`FP_FRAMING`](docs/FP_FRAMING.md) (first-person rig
contract), [`QA_REPORT`](docs/QA_REPORT.md), [`RECOIL_RESEARCH`](docs/RECOIL_RESEARCH.md),
[`REFERENCE_ENEMIES`](docs/REFERENCE_ENEMIES.md) (bot pose spec), [`ANIMATION_RESEARCH`](docs/ANIMATION_RESEARCH.md)
and [`ASSET_SOURCES`](docs/ASSET_SOURCES.md) (historical research).

## Credits & licences

[Squad recordings and edits](docs/VOICE_SOURCES.md) include [Radio Soldier](https://freesound.org/people/SoundBiterSFX/sounds/730464/) by VoiceBosch (SoundBiter) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and CC0 recordings from Kenney, Jeffrey M. Smith and Engie201. Lines are excerpted and levelled.

Code is original except where noted:

- **AMD FidelityFX Super Resolution 1.0** (EASU upscaling + RCAS sharpening): GLSL port of `ffx_fsr1.h` from
  [GPUOpen-Effects/FidelityFX-FSR](https://github.com/GPUOpen-Effects/FidelityFX-FSR), Copyright (c) 2021 Advanced
  Micro Devices, Inc. — MIT licence (`src/render/Fsr.js`). The CAS sharpen used with upscaling off follows AMD
  FidelityFX CAS (MIT).
- Libraries (npm, their own licences): three.js, Rapier, recast-navigation-js, postprocessing, N8AO, meshoptimizer
  (decoder via Three.js, encoder for offline baking), Fontsource fonts.
- Design references: Mugen87/dive & Yuka (bot architecture), Quake/Source movement, CS/Valorant/Insurgency/Tarkov
  recoil design, F.E.A.R. & Killzone bot AI talks.

Third-party assets shipped in `public/assets/`. CC BY items are credited here as the licence requires;
"modified" means re-posed, re-rigged, rescaled, simplified, maker markings removed and/or textures re-encoded (WebP).

**First-person weapons** (`models/fp/*.glb`, built by `tools/blender/`; CC BY 4.0 unless noted; modified, AO baked):

- Gloved arms: "Fps arms" by bumstrum (DJMaesen) — https://sketchfab.com/3d-models/fps-arms-9452ce4cddde4110a4fd73e555a8e412
- Arm rig and grip templates by ccransh: "FPS AK-74m animations"
  (https://sketchfab.com/3d-models/fps-ak-74m-animations-94be8385c402474cacd39bc096c6ca14), "FPS pistol animations"
  (https://sketchfab.com/3d-models/fps-pistol-animations-0d7a343dcb6f401197a73c91aee93f6d), "FPS animations sniper
  rifle" (https://sketchfab.com/3d-models/fps-animations-sniper-rifle-c15ae8393d824f5b929e3f69691cdd31).
- Remington 870: "FPS Arms remington (shotgun)" by ccransh, 870 by tris09 —
  https://sketchfab.com/3d-models/fps-arms-remington-shotgun-e68ef617fe8a48cca8610d016ffd5881
- M4A1: "M4A1" by Firewarden — https://sketchfab.com/3d-models/m4a1-40d8ef818c7549a896371cbb1f64fec6
- SCAR-L: "FN Scar-L Assault Rifle" by Hitansh_3DArtist — https://sketchfab.com/3d-models/fn-scar-l-assault-rifle-ea1823de59684fd596d9f6726382f948
- MP5A5: "MP5 Submachine Gun" by Rotuma — https://sketchfab.com/3d-models/mp5-submachine-gun-a73b61932a0e4eecb5db5c63c158aa24
- VSS: "Special Sniper Rifle VSS Vintorez" by ArmsMuseum — **CC0** — https://sketchfab.com/3d-models/special-sniper-rifle-vss-vintorez-4d5d8c1b7b79429abfa4816f18330089
- M24: "M24 Bounty Hunter Sniper Rifle" by Naudaff3D — https://sketchfab.com/3d-models/m24-bounty-hunter-sniper-rifle-d40e74e2259549f5b025807163f1028c
- AWM: "AWM" by erhanmatur — https://sketchfab.com/3d-models/awm-bacc05ad5c074c9daa3aa7ca02766a6c
- P226: "Sig Sauer P226" by Alexcanot — https://sketchfab.com/3d-models/sig-sauer-p226-e3d4f1ab22f342f4a0891743353c114c
- M1911: "M1911 pistol" by egorbelous — https://sketchfab.com/3d-models/m1911-pistol-80a0b8a6c4314da4a7b3a7cfe6cec1d4
- AK-47 / RPK-74: the Operation Steel Tide AK mesh (below), re-rigged.
- Rifle animation set (`anims/fp_rifle_anims.json`): motion retargeted from the **Free FPS Template** Blender source
  files (Fab), used under the Fab licence (controller shapes by Helindu). Only effector motion is shipped; no template
  mesh is.

**Optics** (`models/weapons/optics.glb`; CC BY 4.0; logos and markings removed, housings smoothed):

- Red dot: "Generic Red Dot Scope / Rifle Attachment Lowpoly" by valterjherson1 — https://sketchfab.com/3d-models/generic-red-dot-scope-rifle-attachment-lowpoly-8bf2794c30d04fa0aed1e3df92cd8a9e
- Holographic: "EoTech EXPS3-0 Holographic Weapon Sight Lowpoly" by valterjherson1 — https://sketchfab.com/3d-models/eotech-exps3-0-holographic-weapon-sight-lowpoly-45e4fcdfb1b34756ab9e866564a12f66
- 3.5x scope: "Advanced Combat Optical Gunsight | Game Ready" by Argentavisss — https://sketchfab.com/3d-models/advanced-combat-optical-gunsight-game-ready-4675fc83ccc54c018d4d03ee1709e8f5
- Sniper scope: "Nightforce ATACR 4-20x50 F1 Riflescope" by ense7en — https://sketchfab.com/3d-models/nightforce-atacr-4-20x50-f1-riflescope-2ae2ddbc7ee049e3afcc3117f4ce6aa5

The Low preset uses simplified triangle indices from valterjherson1’s red-dot and holographic
models in `models/foreground.bin`. The original credits and CC BY 4.0 licence above apply.

**Fallback weapon set** (`models/weapons/*.glb` other than `optics.glb`; the guns load only for weapons without an FP
rig, the legacy arms still load at boot):

- Weapon meshes, arm-pose / reload-timing data and the AK used by the AK/RPK rigs:
  [AetherRadar/operation-steel-tide](https://github.com/AetherRadar/operation-steel-tide) — MIT for project work;
  underlying meshes CC0 (nisu, taradavies, Quaternius "Ultimate Guns").
- SCAR-L: "ScarL" by AdamKokrito — CC BY 3.0 (https://poly.pizza/m/ab1V8RlPDc), adapted by Operation Steel Tide.
- Legacy arms & reload animations (`smg45_*_arms.glb`, `animated_reload_arms.glb`): "fps animated smg" by DJMaesen —
  CC BY 4.0 (https://sketchfab.com/3d-models/fps-animated-smg-ea3dad7478624495a5a46f40127b0579), adapted by Operation
  Steel Tide. The animation donor shares identical UV channels to reduce its file size.
- Shotgun: by Harry_L — CC BY (https://sketchfab.com/models/53b158b0d5a54b4491b09d1fb3058e29), via Mugen87/dive.

**Characters** (`models/characters/`):

- Bot body (`soldier_tac.glb`): "Military tactical suit (LowPolyGameReady)" by DanlyVostok (1799danly) — CC BY 4.0
  (https://sketchfab.com/3d-models/military-tactical-suit-lowpolygameready-ef698ce36b1545a78ce592dd3db4c7ed); meshes
  merged, textures WebP, unused animation data removed.
- Rig, clips and fallback body (`soldier.glb`): "FREE [Military Soldier] RIGGED" by BAMEN — CC BY 4.0
  (https://sketchfab.com/3d-models/free-military-soldier-rigged-e9c56308a67d4a3db62e914fafa4d198).
- Animation clips: Quaternius **Universal Animation Library** 1 & 2 (Standard) — CC0 (https://quaternius.com),
  retargeted. UAL2 head motion is also baked into the camera curves (`CamCurves.js`).
- Bot locomotion mocap: walk/jog/crouch cycles (Swat and Crouched styles) from the **100STYLE** dataset by Ian Mason,
  Sebastian Starke and Taku Komura — CC BY 4.0 (https://zenodo.org/records/8127870); cycles extracted, loop-closed and
  retargeted (`mocap_*` clips in `soldier.glb`, built by `tools/bots_mocap/`). At load each cycle is averaged with its
  mirror image half a stride later (sidesteps with the opposite sidestep), as gait labs do with single trials, so the
  bots' legs share one symmetric gait; `tools/qa/gait_symmetry.test.mjs` fails on any left/right limp.

**World**:

- [Bark Willow 02](https://polyhaven.com/a/bark_willow_02) by Charlotte Baglioni for Poly Haven, CC0. Orchard uses the 1K diffuse, OpenGL normal and roughness maps, converted to WebP.
- [Rough Wood](https://polyhaven.com/a/rough_wood) by Rob Tuytel for Poly Haven, CC0. The gallery, casks and trellises use the 1K colour, OpenGL normal and roughness maps, converted to WebP.
- [Oak Veneer 05](https://polyhaven.com/a/oak_veneer_05) by Jenelle van Heerden for Poly Haven, CC0. Depot loads the 1K colour, OpenGL normal and roughness maps on its desks and chair panels. See [texture conversion](tools/lighting/veneer.mjs).
- [Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate) by Rob Tuytel for Poly Haven, CC0.
  Tideway uses the [Super Shot packed texture](https://github.com/cktang88/super-shot/blob/f311312f3ef49bd9c01f3293ad11dccc538d7304/docs/textures.md)
  in `textures/BlueMetalPlate/packed.webp`.
- Tideway's advert photographs (`textures/TidewayAds/photos.webp`): 16 crops of Poly Haven backplates, CC0, from
  the_sky_is_on_fire, umhlanga_sunrise, secluded_beach, christmas_photo_studio_05, tucker_wreck, venice_sunrise,
  kiara_8_sunset, simons_town_harbour, sunflowers, comfy_cafe, blue_lagoon_night, railway_bridges and white_cliff_top
  (https://polyhaven.com/a/<asset>). The slot list is in `docs/ASSET_SOURCES.md` §10.
- [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest, Poly Haven, CC0 (`hdr/kloofendal_48d_partly_cloudy_puresky_2k.hdr`).
- The [packed skies](tools/lighting/README.md#photographic-skies) include the above and
  [Aristea Wreck](https://polyhaven.com/a/aristea_wreck_puresky),
  [Table Mountain 1](https://polyhaven.com/a/table_mountain_1_puresky) by Greg Zaal and Jarod Guest,
  and [Kloofendal Overcast](https://polyhaven.com/a/kloofendal_overcast_puresky) by Greg Zaal.
  All four pure skies are from Poly Haven, CC0.
- HDRI: Poly Haven "Bambanani Sunset" (Dimitrios Savva, Jarod Guest) — CC0 (`hdr/bambanani_sunset_2k.hdr`).
- Props (`models/props/`): Poly Haven — CC0: old_military_crate, concrete_road_barrier(_02), Barrel_01/02, barrel_03,
  ammo_box, cardboard_box_01, old_tyre, exterior_aircon_unit, street_lamp_01, security_light, utility_box_01/02,
  metal_trash_can, water_manhole_cover, covered_car, trashbag, metal_jerrycan_green, propane_tank, portable_generator,
  hanging_industrial_lamp, mounted_fluorescent_lights, modular_industrial_pipes_01, wooden_crate_02, cement_bag,
  rusted_wheel_rim_01, WetFloorSign_01, barrel_stove (simplified, WebP via gltf-transform). The two air conditioner
  finishes share geometry data. Also shipped but not currently placed: rollershutter_door, street_lamp_02.
- The warehouse roll-up shutter (`models/props/bay_shutter/bay_shutter.glb`) uses original geometry and procedural
  enamel, zinc, rust and rubber maps. Rebuild it with `blender -b --factory-startup -P tools/blender/build_bay_shutter.py`
  followed by `node tools/perf/clean_prop_faces.mjs --write bay_shutter`.
- Surface textures (`textures/`), all CC0, re-encoded to WebP (AO baked into colour where present):
  ambientCG (https://ambientcg.com) Asphalt031, Bricks097, Concrete034, Concrete047A, Concrete048, Fabric083,
  Facade018A, Facade020A, Fence006, Ground110, Leaking003, Metal046B, Metal055A, Metal063, MetalWalkway013,
  OfficeCeiling006, PaintedPlaster015, PavingStones138, Plaster003, Tiles139, Wood051, Wood092; Poly Haven
  (https://polyhaven.com) concrete_floor, corrugated_iron, rusty_painted_metal, weathered_planks (`WeatheredPlanks`),
  rusty_corrugated_iron (`RustyCorrugated`). Some sets came via Tiddybub/3d-assets and operation-steel-tide.
- Decal atlas (`textures/DecalAtlas`): ambientCG GraffitiSet001, Leaking012A, Leaking014A, Leaking016A, Leaking019B,
  Sign004, Sign009, Sign021, Tape001, TireTracks001, AsphaltDamage001 (CC0; cropped, alpha derived/aged), plus
  procedurally generated oil-stain, scorch, crack and stencil cells made for this project.
- Ambience (`ambience/`): "Destroyed Ford Crown Vic" by alexdelker
  (https://sketchfab.com/3d-models/destroyed-ford-crown-vic-1506140c97654d759cc4c60c20d1d2a8) and "Sikorsky UH-60 Black
  Hawk" by helijah (https://sketchfab.com/3d-models/sikorsky-uh-60-black-hawk-ee81eb66006b4d8980d0cf9ff6304b69) —
  CC BY 4.0, simplified/re-lit (see `public/assets/ambience/models/*/SOURCE.md`); Unity Labs VFX flipbooks Explosion01,
  WispySmoke02, Flame03 — CC0; Poly Haven rusty_metal_04 — CC0.

**Audio** (`audio/`):

- [Ten location recordings](docs/maps/PLACE_AUDIO_SOURCES.md) from Freesound, edited for continuous looping and stereo positioning. CC0.

- Gunshots & firearm foley: The Free Firearm Sound Library — CC0
  (https://github.com/buddingmonkey/FreeFirearmsSFXLibrary), plus edits from operation-steel-tide.
  The reload foley bank (`audio/foley/reload/`, built by `tools/reload_foley.py`) is cut from its AR-15, AK-47, Carl
  Gustav, SKS, Tikka, Savage, Walther PPQ, 1911 and Nova takes ([docs/ASSET_SOURCES.md §5c](docs/ASSET_SOURCES.md)).
- Magazine pouch cloth: [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack) by artisticdude — CC0 (OpenGameArt).
- Footsteps, impacts, UI, explosions: Kenney Impact Sounds, Interface Sounds and Sci-Fi Sounds — CC0 (https://kenney.nl).
- Bullet impacts on metal and wood: rubberduck "100 CC0 metal and wood SFX" and BMacZero "Metal Impact Sounds" — CC0 (OpenGameArt).
- Breaking glass: [Glass Break](https://opengameart.org/content/glass-break) by Till Behrend and [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) by rubberduck — CC0 (OpenGameArt). Folded to mono and levelled.

**Fonts**: Rajdhani, Barlow Condensed — SIL OFL, via Fontsource.

**Source archives in the repo root** (inputs to the offline pipelines, not loaded by the game):

- `Universal Animation Library[Standard].zip`, `Universal Animation Library 2[Standard].zip` — Quaternius, CC0.
- `Blender_Source_Files_FreeFpsTemplate 2.zip` — Free FPS Template (Fab), used under its Fab licence; source of the
  rifle animation set. It also contains the UE5 "Manny" mannequin and the "Low-Poly AAC Honey Badger" by TastyTony
  (CC BY 4.0); neither mesh is shipped in the game.
