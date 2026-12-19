# First-person framing & FP rig contract

This is the spec the first-person rigs are built to (`tools/blender/`), and the targets QA checks them against
(in-game screenshots via `node tools/qa/submit.mjs fprig '<job>'`).

## 1. Reference set

34 gameplay screenshots (Steam store `appdetails` screenshots, 1920x1080) of hip-fire and ADS from Call of Duty
MWII/MWIII, Battlefield 4/2042/6, Insurgency + Insurgency: Sandstorm, Ready or Not, Squad, Hell Let Loose,
Counter-Strike 2, Hunt: Showdown 1896, Rainbow Six Siege, Arma Reforger, Gray Zone Warfare and Delta Force.
They were measured on a 10% grid. The images are not redistributed: fetch them again with
`https://store.steampowered.com/api/appdetails?appids=<id>&filters=screenshots`. Measurements are given as % of screen width (x, from the left) and height (y, from the top), with the
crosshair at (50%, 50%).

### Wrist and cuff follow-up

In [six close-ups from a match](screenshots/wrists.webp), the left column shows the
previous poses. The right column shows the new poses. The order is M4, AK, VSS, M24, M24
first inspection hold and M870. The second hold in the table was measured separately.
Each cell uses the same 620×314 region of a 1088×612 Chromium
frame at Medium. The camera, spawn location and look direction are held constant.
Lighting and the match clock can vary between captures. The image uses the game
canvas so that HUD text does not cover the sleeve.

The M4 already had a nearly straight visible support wrist. The strongest changes
are on the M24 and VSS. The pose checks measure both the joint angle and its
projection through the actual view camera. They use the portion of the forearm
nearest the wrist so the projected direction remains valid when the elbow is behind
the camera. The following measurements are from stationary gameplay at 16:9 with
the default 52° vertical foreground angle. They describe the projected turn between
the forearm and the middle knuckle direction, rounded to the nearest degree.

| Pose | Previous | Updated |
| --- | ---: | ---: |
| AK at rest | 33° | 18° |
| VSS at rest | 42° | 20° |
| M24 at rest | 56° | 19° |
| M24 second inspection hold | 60° | 19° |

Both arms follow the glove direction within separate limits for flexion and sideways
bend. High reaches can use a larger range. The default AK, RPK and M24 support thumbs have a
lower arc. The corrected M870 contact check samples movement, both inspection holds,
zoom and switching away and back. A separate check measures the triangles at the
VSS, AK, RPK, MP5 and M24 cuffs, since a straight forearm alone cannot detect twisted skin.
The M24 support glove follows a slightly lower arc on its way back to avoid clipping.

The [angled AK close-ups](screenshots/angled-cuff.webp) show the previous sleeve on the
left and the current one on the right. The rows show idle and the first inspection hold
with the laser variant. Twisting the palm alone pushed its heel into the model.
Distributing that rotation across the three sleeve joints instead left the fingers in
place and reduced the largest change in a cuff triangle's corner from 111° to 74°.
Across six views at 1088×612, 6,083 visible pixels on severely deformed wrist triangles
fell to 4,362. This diagnostic counts triangles within 50 mm of the wrist whose edge
length more than doubles or halves, or whose corner angle changes by over 60°.
The same test on M24 at rest and the two holds went from 191, 152 and 159 pixels
to 157, 132 and 122. Some moving frames still show a compressed crease.

The [MP5 close-ups](screenshots/mp5-wrist.webp) compare `df0362c` on the left
with `0df0d29` on the right. They show idle, the first inspection hold and
the second hold with the laser variant. The support palm rolls around the outer
edge of the hand while the fingertips stay in contact. Across the static views
at 40°, 52° and 70°, the visible pixel counts on severely deformed wrist
triangles went from 4,777, 4,426 and 2,631 to zero. At 52°, a CPU
projection of 61 inspection poses at 1088×612 showed zero severe pixels.
At the milder 1.4× threshold a thin seam reached 47 pixels.

The crease was most visible in the empty reload. The sleeve now follows
the moving palm through three twist joints. Sampling every third tick
in two reload clips gave 61 views with visible wrist pixels at 816×459.
Their total severe pixels fell from 11,541 to 452. The highest count in
that sample fell from 810 to 95. Between samples, tactical tick 79
still showed 118 severe pixels near the base of the thumb at that stage.

A later thumb turn reduced the 61-view total from 452 to 174 and the
sampled peak from 95 to 47. On the default MP5 at 52°, tactical ticks
78–80 went from 95, 118 and 30 severe pixels to zero in all three.
The earlier tick 77 still has 100. Paired 816×459 Chromium captures
showed a softer crease with the same wrist position.

The angled variant keeps its original thumb timing. Its sleeve now
follows the palm during the same close-up. At 40° the projected severe
pixel count on tactical tick 72 fell from 1,353 to 38, and at 70° it
fell from 428 to 6. In [matched in-game frames](../tools/qa/suites/c_angled_cuff.json) at 40° on ticks 71–73 the
outer cuff no longer narrows as sharply. A thin seam remains. The
movement check covers four angled poses with and without the laser,
plus six separate thumb compression measurements on the default grip.

The next pass eased the cuff rotation across the two twist joints
nearest the wrist. Six 816×459 CPU projections per field of view
cover idle and both inspection holds, with and without the laser.
Pixels on severely distorted wrist triangles fell from 2,452 to 258
at 40°, 2,078 to 179 at 52° and 1,087 to 117 at 70°. Across 216 reload
samples at 52° the total fell from 21,717 to 5,947. Some individual
frames worsened. At 40° on the laser variant, tactical tick 84 rose
from 194 to 283. The hand, fingers and moving prop retained their
transforms in 5,712 paired updates. In-game checks at 70° idle and
40° tactical tick 87 showed a modest change at the bottom edge.
The stitched seam is still visible. See `vss_cuff_motion.mjs` for
the joint and triangle checks, including hidden faces.

| Empty reload at 1088×612 | Tick 85 | Tick 86 | Tick 87 |
| --- | ---: | ---: | ---: |
| Severe pixels before | 1,375 | 1,441 | 1,096 |
| Severe pixels after | 20 | 48 | 67 |

These are CPU projections of the shipped rig. At 60 Hz use 85 idle ticks,
a tactical reload and 90 recovery ticks. Count the empty reload request
as tick 0. The automated check in `tools/qa/vss_cuff_motion.mjs` samples
33 faces crossing the seam. Across both clips with and without the laser,
the largest change in a triangle corner fell from 44.6° to 27.1°.
Hand and carried prop transforms matched across 3,468 paired updates.

In a separate capture these in-game frames show the same animation at 57.3% progress,
1088×612 and 52°. The two Chromium runs have different weather and HUD timing.

| Before | After |
| --- | --- |
| [![Original sleeve](screenshots/mp5-sleeve-before.webp)](screenshots/mp5-sleeve-before.webp) | [![Revised sleeve](screenshots/mp5-sleeve-after.webp)](screenshots/mp5-sleeve-after.webp) |

The M24 right cuff now tilts over the heel of the hand while the hand and elbow
stay in place. Across 193 frames at 52°, the first seam correction reduced visible
pixels on severely distorted triangles from 65,951 to 57,188. The tilt reduced
the count further to 22,049. The peak fell from 960 to 399 and the first hold
from 693 to 337. The second hold stayed at zero. A crease remains visible.
At 40° and 70° the severe distortion also shrank, but the area exceeding the
milder 1.4× threshold grew by 10.5% and 15.1% in a 65-frame sample.

A further cuff adjustment brought the 193-frame total down to 15,382
and the peak to 291 at 52°. In 65 walking samples at 40° and 70°, the
milder counts fell from 115,142 to 107,613 and 97,743 to 89,384. Some
individual ticks worsened. In six paired 1088×612 captures at those
fields of view, the change at the seam was subtle and a dark fold remained.
The comparison used 85 idle updates followed by inspection ticks 54, 66
and 75, starting the count at zero. Idle variation shifted reference
points up to 1.92 px between browser captures. In a separate Node replay,
the hand, finger and model transforms matched across all 6,566 paired
updates including interrupted animations.

On wide screens, the RPK support elbow now moves toward the nearest frame
edge while the glove stays on its authored path. The upper sleeve takes
some of the twist between the shoulder and the forearm cloth. At 21∶9 and
70° foreground FOV, the peak axial twist in the return window fell from
51.4° to 8.2° at 60 Hz. Six 1428×612 shooting range comparisons included
the fold at frame 231. It is softer, though a small highlight remains
inside the elbow in frames 181 and 229.

The paired 32∶9 range captures used a 70° foreground FOV and reversed
a slot change 50 ms after it began. With the first interruption at 62.5%,
upper sleeve stretch at tick 185 fell from 37.5% to 11.0%. In the separate
68.5% case it fell from 91.4% to 6.9% at tick 200, just before reversing.
The glove kept its screen position. A fold remains at the elbow. The final
adjustment preserves the later return arc. Its 175 sampled poses for the
62.5% case matched the earlier capture build.

Across 12 fixed 60 Hz replays covering both widths, two attachment choices
and three paths, the largest length error was 11.05%. The largest one-tick
change in wrist bend was 15.1°. Other timings still stretch the sleeve.
A 74.5% interruption reached 20–24% at tick 218 at 60 Hz and 25.5% at
tick 873 at 240 Hz. The 68.5% case reached 23% at tick 482 at 144 Hz.

In the shooting range, a limit based on the foreground model's bounds keeps the
right moving disc visible. It fades with the carry pose and leaves full zoom and
the world camera unchanged. At 612 pixels tall the default M4 covered up to 9%
of the moving disc on a 4∶3 display and 21% on a square display. Across nine 352-frame
sweeps at 60 Hz with the M4, MP5, SCAR and RPK, the rigid foreground cleared
the moving disc by at least 10 vertical pixels in all 3,168 sampled frames.
The sweep excludes skinned sleeves. The default 16∶9 M4 moves down five pixels in the range.
For the world view, the range records the horizontal angle needed at the
starting pad. On a narrow screen the unzoomed camera widens to cover
that angle, up to 110° vertical. This can still crop the track on exceptionally
narrow displays. Turning or walking cannot change the reference angle.
Rotation preserves zoom and position. A reset can choose the farther pad.
At 390×844 with a 70° setting, both discs stayed at least 4.53 px from the
edge across two 352-tick sweeps in Chromium. The runner switched the game
from 960×540 to a native portrait viewport. This tests the rendered canvas
without the DOM overlay. Leaving the range restores the regular menu FOV
on its first frame, even when the player was zoomed on exit.

On interrupted P226 and M1911 returns the fingers now follow the same fade
as the palm. At 60 Hz, interrupt at tick 29 or 31 respectively and reverse
after 50 ms. In the 1088×612 sweep, visible crossing pixels summed over
frames 3–8 after switching
fell from 230 and 180 to zero. Earlier interruptions and faster update rates
can still produce some crossings.

The [RPK return sequence](screenshots/return.webp) shows the same three match frames
before the change on top and after it below. These are 513×316 crops from frames
235, 238 and 240, counting the first tick as frame zero at 60 Hz. The glove was
rolling almost 180° against the sleeve. The animation now turns the palm along
the other arc, taking the wrist around the outside even when a slot change
interrupts the return.

The [earlier switch and sidearm comparison](screenshots/hand-contact.webp) uses the
same match camera and 1088×612 canvas. The left column is `cfa10b2`. The right
column includes the sleeve and finger corrections. The first two rows show the
first two frames after a slot switch at tick 214 of 288 at 60 Hz. The sleeve now
follows the raised palm as the glove clears the foreground mesh. The final two rows
show the P226 inspection holds. The support thumb's minimum distance to the model
fell from 9.31 to 0.90 mm at rest. The largest gap during zoom was 1.08 mm.
The original zoom gap was largely hidden behind the other glove.

The RPK diagnostic compares opaque triangles after posing the hand and projecting
them into the game camera. It reports visible boundary pixels separately from
intersections hidden by other geometry. It excludes transparent surfaces, tangencies
and coplanar triangles. The wide view can still show a crease farther up the sleeve
as the glove rotates back. This check does not cover finger-to-finger compression.

Run these checks from the repository root in Bash.

```sh
node --test --test-concurrency=2 tools/qa/{arm_limits,inspect_arm,high_return,long_grip,m24,m870,vss_cuff,rpk_unwind,paused_portrait}_motion.mjs
node tools/qa/sidearm_motion.mjs
node tools/qa/rpk_glove_visibility.mjs --frame 214 --check
node tools/qa/rpk_glove_visibility.mjs --frame 197 --wide --optic reddot --check
```

### December 2026 gameplay check

[Gameplay comparison](screenshots/carry.webp) shows the previous poses on the left and the revised poses
on the right. The rows show M4, AK, VSS, M24 and M24 inspection. Both builds used the same position,
look direction, 1088×612 viewport, Medium preset and default camera settings. These are rendered match
frames in Chromium with SwiftShader. QA advanced the simulation manually between captures. The debug
counters include readbacks and skipped draws and cannot be used to compare gameplay frame rates.
The [earlier sheet](screenshots/framing.webp) records the preceding inspection and zoom changes.

We compared first-person views from [CS2](https://store.steampowered.com/app/730/),
[Call of Duty](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/42680/ss_2a821fdedb4103bc768c8c9d6d4e2e83c0e355f6.600x338.jpg?t=1788479870)
and [Battlefield 6](https://store.steampowered.com/app/2807960/). For the latest pass, the primary
references were two supplied gameplay screenshots, 1080×607 and 640×360. Their camera settings
are unknown. The center of the circular glass was roughly 64–66% across and 54–57% down. The
foreground extended to the bottom near 70–76% of the width. Future pose reviews should use actual
gameplay with the HUD at rest, in motion and during a turn. Check the hand from the side as well.

On the M4, the near end of the projected centerline at the bottom edge moved from about 90% to
76% of screen width in the first pass. After clearing the glass it sits at 72%, with the center
of the glass at (65%, 56%) and the forward marker at (55%, 62%). Moving the model inward as
a unit kept its forward direction, roll and camera controls intact. The camera-space offsets in
`ViewModel.js` supersede the older class targets below. The horizontal world FOV stays at 100°
by default on 16:9. The resting foreground uses 52° vertical. Portrait uses a wider effective
foreground angle, capped at 90°, and smoothly restores the original projection during zoom.

This earlier version of the pose solver measures wrist flexion and lateral bend separately from the knuckle positions.
It solves both arms while the hands keep their authored contacts. The M24 also has a new right-hand
rest transform and local thumb and index corrections. Skinning can still stretch at the sleeve
opening on an extreme reach. Check the rendered silhouette as well as bone-to-bone distances.

Run `node --test tools/qa/{carry_framing,carry_sway,portrait_framing,arm_limits,inspect_arm,m24}_motion.mjs`
in Bash to verify the framing, quick turns, both inspection holds and sampled contact.

We also reviewed the turn and pause in two VALORANT cosmetics clips
([first](https://valorant.dyn.riotcdn.net/x/videos/release-13.11/86cde36e-4ab1-7a46-9b90-23a2c3690d53_default_universal.mp4),
[second](https://valorant.dyn.riotcdn.net/x/videos/release-13.11/d9fe3b9b-6d9e-451f-84bd-b85d7f91a106_default_universal.mp4)).
Ironline uses its own animation curves, geometry and materials. No reference frames are shipped.

### Shot feedback in motion

In the [Battlefield 6 multiplayer gameplay trailer](https://store.steampowered.com/app/2807960/)
(Steam video 257208621) at 0:31.70, the light extends past the left edge of a dark rim. At
1:56.18, an unzoomed flash shows a bright core with uneven orange edges for two frames at
29.97 fps. At 1:57.1–1:57.8, the rim moves against the scene and the lower glass catches
light. Camera tracking also contributes to that movement.

In the [Insurgency: Sandstorm overview trailer](https://store.steampowered.com/app/581320/)
at 0:44.17, two uneven plumes catch the lower rim of the glass. Around 2:59.17 the bright
core lasts about two frames at 60 fps, with light still visible around the dark foreground.
The timing of the light and the movement of the foreground differ from shot to shot.

The [range replay](gameplay/range.mp4) shows a compact white core with a yellow edge
that fades through amber. The previous effect expanded into red streaks as it dimmed.
The two brightest parts of the flash now contract together. The flash holds its peak
for about 14 ms and fades over the next 54 ms. Each frame shows the average for its interval.
The lower glass catches a softer reflection while the center marker stays visible.
Full-screen zoom keeps that reflection even though it hides the foreground model.
Reduce Motion keeps the original short pulse and disables the extra light, lift and
rim motion. These visual effects leave aim and damage unchanged.

![First frame in five views with the earlier flash on the left and the revised flash on the right](gameplay/zoom-comparison.webp)

*Left is `e58237e` and right is `fb1335d`. The first two rows show the unzoomed view
and clear glass at 30 Hz. The last three show iron sights, a magnified lens and full-screen
zoom at 60 Hz. Each pair uses the same camera angle, texture and rotation in Chromium on
Medium. Individual particles vary between runs.*

Run `node tools/qa/submit.mjs qa tools/qa/suites/flash_visibility.json`
with the [QA runner](../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser).
The test renders each pose twice, hiding the two flash surfaces for the second render.
This excludes fixed background lights and the glass reflection from the measurement.
The brightness check counts the white core. A separate check looks for red in the
colored fringe, so a large white core can't hide a red halo.

| Default model, one tap at 60 Hz | Original | Previous pass | Current |
| --- | ---: | ---: | ---: |
| Peak vertical travel of the zoomed model reference point at 1920×1080 | 1.4 px | 3.2 px | 17.0 px |
| Rotation remaining 150 ms after the tap, as a share of peak rotation | 22% | 37% | 37% |

These are Ironline simulation measurements. The first row includes idle motion. The second
tracks the rotation curve directly. During sustained fire, vertical travel between the
highest and lowest positions measured 10–14 px at the sampled 30–240 Hz refresh rates. Run
`node --test tools/qa/{kick,flash,optic_contact,carry_framing}_motion.mjs tools/qa/zoom_overlay.test.mjs`
in Bash to check the motion limits, glass visibility, mesh contact and resting silhouette.

### Flash placement

![Single-frame range captures of six different loadouts](gameplay/flash-profiles.webp)

Read each row from left to right. The top row compares the plain M4 and its flash hider.
The middle row shows the compensator and suppressor. The bottom row shows the brake on the AK
and the extended RPK model. The captures use the same texture variant and the first 60 Hz
frame of the effect in Chromium. The flash hider gives a smaller pulse, the compensator
raises the upper edge, and the brake splits the flash to either side. Suppressed variants
omit the burst and its light. Reduce Motion keeps the shorter, simpler effect.

The visible end of the assembled model anchors both layers of the effect. A corrected
child marker keeps the original model framing intact. Long and short barrel options
share the same artwork. The RPK has a separate extension. `flash_anchor_motion.mjs`
checks 57 first-person setups and 35 fallback setups against the actual vertices.
`bot_flash.test.mjs` checks the simplified models, including a temporary model used during loading.

## 2. Camera

The world slider is horizontal at 16:9. Wider screens keep the same vertical field and reveal more at
the sides. From 16:9 to 4:3 the horizontal angle stays fixed. Taller windows use the vertical angle at
4:3. The separate foreground slider always measures vertical degrees. A collapsed window keeps the
previous usable projection. The renderer limits each output dimension to the maximum texture size.

| | Value | Notes |
|---|---|---|
| Viewmodel camera | **vertical FOV 52°** (82° horizontal at 16:9), near 0.01 m | Separate pass. Independent of the world FOV (default 100° horizontal). The menu "Viewmodel FOV" slider moves it from 40° to 70°. |
| ADS | viewmodel vFOV drops 10° (`Weapon.vmAdsFovDrop`) | The world camera zooms by the optic magnification |
| Scale | guns drawn at **1.2 x real size** (`FP_TUNE.default.gunScale`), arms at real size (rig GLBs are authored at K = 2 x real; WeaponRoot scale = gunScale/K, the arms are scaled back by 1/gunScale about the firing grip) | The hands are 0.18 m from wrist to index tip. Every reference shooter draws the gun larger than the hands (see "Gun scale and rifle hip framing" below); `GripFitData.js` refits each hold to the larger gun |

Framing is purely angular: scaling the whole viewmodel about the eye changes nothing on screen. Only the pose
relative to the eye matters, so all targets below are given as camera-space positions (metres, x right, y
forward, z up) plus the screen positions they produce at vFOV 52°.

### Gun scale and rifle hip framing (2026-12-19)

Measured on 16:9 frames at the default FOV against gameplay captures from Escape from Tarkov, Insurgency: Sandstorm,
Delta Force, Gray Zone Warfare and Call of Duty: Modern Warfare III (one hip frame each). With guns and gloves both at
true size, our rifles read small next to the arms: the receiver met the bottom edge across 18-24% of the width and the
support glove covered 12-15%. In the references the receiver covers 25-40% and the support hand 6.5-10%.

* `gunScale` 1.2 draws every gun 1.2 x real size about the eye. The arms are scaled back to true size about the
  firing grip, so they stay where they are and the gun is what grows. Per hold, `GripFit.js` / `GripFitData.js`
  move each palm (mm in the drawn gun frame, no rotation) and re-curl the fingers. The offsets were fitted offline
  against the glove-surface measure (`tools/qa/glove_surface.mjs`), so contact gaps and overlaps match the true-size
  holds. Reload, inspect and transfer offsets that are authored in gun millimetres scale with the gun. Scope, reflex
  and pistol eye relief scale by gunScale, so sights subtend the same angle at ADS; rifle irons keep their relief.
* `gunBack` (default 1.1; M4 1.05, AK 1.05, M24 1.05, MP5 1.25, AWM 0.9) keeps the hip sight on its authored view ray, this
  much further out. `hipAim` re-aims that ray as a % of the 16:9 frame (AWM [66, 48]). `inspectBack` (AK 1.18,
  MP5 1.15, VSS 1.02) eases the long receiver to a different depth over the first and last third of the inspection,
  so it stays in frame side-on without stepping.
* `CarryPose` keys carry a `grow` refit (wrist in gun mm, thumb and per-finger curl in degrees, at 1.2 x and scaled
  with gunScale) for the larger magazine, fitted against grip_motion and long_grip_motion. The M24 bolt cycle has a
  `donorAdjust` (gun mm) so the true-size glove still reaches the drawn bolt mid-clip and clears it late.
* Forward support hold (M4, SCAR): the support palm sits further along the handguard, toward the muzzle, as the
  reference rifles are held. On the M4 it moves 90 mm forward on the drawn gun, and the vertical grip moves with it
  (`vgripShift` -0.15 gun units). On the SCAR it moves 60 mm. The hand is not scaled. Each hold is refitted in
  `GripFitData.js` to the same glove-surface contact as the true-size hold. The M4 then sits at `gunBack` 1.05 so the
  receiver still meets the bottom edge at 25% without the vertical grip under it.
* Result at the default FOV (receiver width at the bottom edge / support glove width, % of 16:9 width): M4 25 / 10,
  AK 25 / 11, SCAR 35 / 10, MP5 30 / 9, AWM 24 / 8, VSS and M24 glove 9 (their scoped silhouettes make the
  bottom-edge receiver measure unstable: 12-31% across small depth changes). The M4 glass sits at (65%, 57%),
  and every rifle's projected centreline meets the bottom edge at 66-80% of the width (carry_framing_motion).
* Remaining gaps:
  * AK / RPK glove (11%): a forward hold (33-78 mm) breaks the AK sleeve seam (vss_cuff), the long-grip transfer
    and the RPK reload wrist and sleeve limits (arm_limits), and 33 mm does not shrink the glove.
  * RPK receiver (23%): framed higher (hipAim y 42-45) it reaches 25-28%, but the reload wrist step and the
    interrupted-return sleeve stretch exceed arm_limits at 21:9 and 32:9.
  * M870 (receiver 12.5%, glove 12.7%): the bottom edge cuts the thin stock. No hip turn, aim or depth reaches 25%
    while the centreline stays inside 66-80%, and nearer framing grows the pump glove with the receiver.

### Leaning around cover

Tap **Q** for left or **E** for right. By default the lean stays (Toggle, as in
Rainbow Six Siege and Escape from Tarkov): the same key returns to center and the
other key switches sides. Settings › Mouse › Lean › Hold restores hold-to-lean, as in the
[Arma 2 PC manual](https://store.steampowered.com/manual/33900), pages 3 and 32,
where releasing the key or holding both returns the player to center. Lean works while
standing or crouched, moving, firing, with or without zoom. Sprint, slide, jump and prone ease it out,
and in Toggle mode they also end it, as do death, respawn and the pause menu. A wall
only limits how far the lean goes. Vaults and climbs reset it as soon as traversal starts.

In the [Rainbow Six Siege Y11S4 trailer](https://store.steampowered.com/app/359550/)
at 01:00.900–01:01.383 the pillar rotates left as the foreground rolls right.
The center dot stays steady. The opposite pose appears at 00:15.200–00:15.550.
The roughly 8° roll is an estimate from the footage. Ironline uses a quicker
transition, reaching over 90% of the pose in 0.2 seconds from rest.
The HUD stays level. Reduce Motion cuts the tilt to one quarter and preserves the reach.

![Q, neutral and E at the range from the same standing position, then with zoom](gameplay/lean.webp)

The columns show left, neutral and right. The bottom row repeats the zoom check
at the edge of the range divider. The camera and hit tests use the same
collision-limited head position, with a smaller offset at the shoulders. The player
can see around a corner only by exposing part of the body. The feet stay planted. The shadow rig bends at the waist and moves the head about
30 cm standing and 24 cm crouched. The maximum camera shifts are 38 and 31 cm respectively.
Use `tools/qa/suites/lean.json` for the nine views and `node tools/qa/lean_motion.mjs`
to check transitions, thin walls, low shelves and bot visibility.

## 3. Measured targets per class (hip)

| Class | Rear sight / optic | Front sight / muzzle | Gun silhouette | Firing hand | Support hand / forearm | Bore line |
|---|---|---|---|---|---|---|
| **Rifle** (Sandstorm, Insurgency, BF4, R6, Arma, Gray Zone) | x 60–68%, y 52–62% | x 55–63%, y 50–55% | right ~40% of the screen, cut by the bottom-right corner | partly visible at the bottom-right (x 70–100%, y 80–100%) or just off-screen | glove and wrist visible under the handguard at x 45–65%, y 62–85%; forearm enters from the bottom edge | converges on the crosshair (the muzzle points within ~5% of centre) |
| **SMG** | x 60–66%, y 52–60% | x 56–60%, y 50–54% | shorter, so more of the support hand shows | as rifle | x 48–62%, y 62–80% | as rifle |
| **Sniper / marksman** | scope body x 62–85%, y 35–55% (Gray Zone, Sandstorm) | barrel x 52–60%, y 48–53% | long barrel reaches close to the crosshair | as rifle | further forward and smaller, x 50–60%, y 60–75% | as rifle |
| **Shotgun** | rib or bead x 60–66%, y 55–60% | x 55–60%, y 50–54% | as rifle | as rifle | on the pump, x 50–60%, y 62–78% | as rifle |
| **Pistol** (Hunt, Delta Force, CS2) | slide rear x 62–70%, y 55–65% | muzzle x 60–66%, y 52–57% | small, right of centre, both hands wrapped | both hands visible, wrists rising from the bottom (x 58–80%, y 70–100%) | thumbs-forward two-hand grip | slight inward cant |

**ADS:** the sight axis is the screen centre (exact, computed per optic). A red dot or holo housing spans 10–20%
of the screen width (R6: 17%). A magnified scope ring spans 28–40% of the width (Squad: 28%). Irons put the rear
aperture or notch 0.26–0.34 m from the eye.

**Sprint:** the gun is lowered and canted 30–45°, muzzle down-left, and stays partly in frame in the lower right (CoD/BF tactical carry; round 2 user feedback: it must not leave the frame entirely).
Pistols tip up and in toward the chest.

**Reload:** the gun rolls 25–35° toward the support hand (pistols about 45°) and rises slightly, so the magazine well comes into frame
(x 50–65%, y 60–85%). The support hand has to be visible for the whole magazine swap.

### Professional reference: Free FPS Template (Fab) rifle set

These numbers were measured in headless Blender from `Animations/Animations_Assault_Rifle.blend`
(`tools/blender/extract_template_anims.py`). In the template the camera is CHILD_OF the `head` bone, the weapon follows
`ik_hand_gun`, it runs at 30 fps, and the gun is a 0.75 m AAC Honey Badger. The listing assumes UE's 90° horizontal
FOV, which is close to our viewmodel vFOV 52° (82° horizontal at 16:9).

| Pose | Grip (`ik_hand_gun`) relative to the eye: right / forward / down (cm) | Gun orientation | Screen (vFOV 52°) |
|---|---|---|---|
| Idle (hip) | 5.8 / 14.4 / 9.8 | parallel to the view axis, about 5° cant (top to the left) | rear sight about (72%, 50%), front sight about (57%, 52%) |
| Aim (ADS) | 0.0 / 9.6 / 9.9 | exactly on axis | sight on the crosshair |
| Support hand (idle, gun space) | 4.6 left / 14.5 ahead of the grip / 0.2 below | | forearm enters diagonally from the bottom-left |
| Support elbow (camera space) | 15 left / 8 forward / 17 down | | |

| Clip | Length | Shape (measured on the gun) |
|---|---|---|
| Idle loop | 3.73 s | breathing 0.32 cm / 0.5° |
| Walk loop (2 steps) | 1.10 s | 0.44 cm / 0.5° (aimed 0.25 cm / 0°) |
| Run loop (2 steps) | 1.00 s | sprint carry: 43° rotation, 7.3 cm |
| Fire (hip / aimed) | 0.80 s | peak at frame 1 (33 ms): 1.8 cm / 2.7° hip, 2.2 cm / 0.7° aimed, then a slow settle |
| Reload (tactical) | 3.17 s (95 f) | hand reaches the magazine f0–8; magazine out f8; pouch at f24 (39 cm away); back in by f57 (seated); hand on the handguard by f75; gun rolls up to 64° |
| Equip | 1.07 s | from 68° / 15.8 cm below, ease-out |
| Holster | 0.73 s | to 68° / 15.8 cm below |

How these numbers are used in the game:
* **Hip framing** (`rigs.py` FRAMING) is matched to the template idle. The bore point above the grip is at
  (6.8, 14.4, -5.2) cm with 5° cant. That is 1.4 cm higher than the template after the side-by-side QA, because our
  models carry their sights lower above the grip. The left shoulder and elbow pole come from the template, giving the
  diagonal support forearm.
* **Animation:** all clips are retargeted at effector level (`tools/blender/retarget_template.py` →
  `public/assets/anims/fp_rifle_anims.json`, 43 KB) and drive every rifle-family FP rig (`src/game/weapons/FPAnims.js`,
  `ViewModel._applyTemplate` / `_tplReload`):
  - the gun gets camera-space deltas from the template's base pose;
  - the support hand follows the template's gun-space path, re-anchored from its handguard grip and magazine well
    onto each gun's GripL and magazine well, and solved by our arm IK;
  - the magazine follows the template magazine track.
  Pistols and the pump shotgun's shell loading keep their own animation.
* **Reload art direction (user feedback, round 2).** Round 1 dropped the reload below the frame, so it read as
  nothing. The rifle reload now keeps the template's support-hand and magazine tracks (grab f8, pouch f24, seated f57,
  hand back f75), but the gun pose is hand-authored in `src/game/weapons/ReloadChoreo.js` (`RIFLE_TAC`, eased keys
  pivoting about the firing grip):
  - the rifle cants about 35° (top to the right, so the magazine well turns toward the eye and the support hand),
    comes about 3 cm inboard and 3 cm up, and tips the muzzle about 10° up, so the magazine and the hand stay in the
    lower-centre frame for the whole swap;
  - it is tugged down as the old magazine is stripped (f14), dips as the new one is pushed in, and jolts up on the
    seat (f57, the "slap").
  - Empty reloads compress the template into the first 56% and then work the bolt (`BOLT_PHASE`): `release` (M4: the
    palm runs up the magazine well and slaps the bolt catch; the carrier is locked back until then) or `rack` (AK,
    SCAR, MP5: the hand takes the charging handle, runs it back with the gun canted toward it, `rackRoll`, and lets
    it slam). Per-gun `FP_TUNE.emptyAction / rackRoll / boltTravel / boltHand`.
  - Pistols (`PISTOL_TAC / PISTOL_EMPTY`, fully procedural): the pistol cants about 45° with the butt swung toward
    the support hand, tips up about 10° and lifts into frame (kept right of the centre box), the magazine drops free along the grip axis, the support hand fetches a new
    one from the belt (palm turned up), inserts it along the grip and palm-slaps it; on an empty reload the slide stays
    locked back until the slide release at 71%.
  - Round 1's "dark blob" at the left edge in mid-reload was the support hand and sleeve on the pouch run. The
    template's pouch offset is in gun space, so cant on the gun swings it into the left of the frame. Far from the gun
    (more than about 12 cm from the magazine well), the hand now blends to a body-fixed belt point (`POUCH`, view space,
    below the bottom-left of the frame), and the magazine moves with it. The support elbow follows a pole below and
    outside the arm (`ELBOW_POLE_L`) once the hand leaves its grip.
  - Fingers: the trigger finger indexes along the frame while sprinting, reloading, inspecting and switching. The
    support hand closes around a carried magazine or charging handle and opens flat for the palm slap
    (`FPArms.setFingers`).
  Target: arm and hand pixels under 25% of the screen at peak, and the arm mostly out of the central 20% box
  (`tools/qa/arm_coverage.py` on mask shots). Pistol reloads are an exception, agreed with the user: the pistol tilts
  up into view so the magazine swap reads, so the gun and right hand may cover up to about 25% of the centre box during
  the swap. The hard rule there is the support forearm and sleeve: they must stay out of the centre box. QA checks this
  with `__qa.forearmCentre()`, which projects Forearm_L→Hand_L through the view camera (`tools/qa/suites/m_pistol_cov.json`). `window.__vmProcAnims = true` restores the old procedural set for A/B.
* **Sprint carry.** Only the bounce of the template Run loop is kept (its pose relative to frame 0). The carry pose is
  ours: `FP_TUNE.sprintPose`, rotating about the sight/receiver point so the stock never swings into the face. The
  rifle sits low in the lower right, canted, muzzle down-left, and stays partly in frame.
* **Inspect (I).** The 3.2-second clip turns inward, rolls through the light and settles. The maximum
  yaw is 27° on long models and 35° on sidearms. Each wrist stays with its glove. The two-bone solver
  in `FPSleeves.js` reconstructs each shoulder from the camera pose and limits the wrist angle.
  The cloth at the open end takes up the remaining slack. Cancelling or restarting blends the
  model and both arms from the pose on screen. The pause menu also offers **Inspect weapon**.
* **Sidearm animation.** The model pivots about the grip and settles with the same critically damped
  curves as the longer models. Shot feel lives in `SidearmKick.js` (visual only; aim recoil is unchanged): the slide
  slams back 3 cm within the first 60 Hz frame and runs home in 55 ms, and locks 2.7 cm back on the last round until
  the empty reload releases it. The muzzle flips 7.4° at the hip (4.6° aimed) about the wrist, peaking at 33 ms and back
  under 10% by ~165 ms. The camera takes a 0.6° punch, aimed too. The flash is a 46 ms pop with a hotter core and
  2.4x the hand fill, and every shot leaves a muzzle puff and an ejection-port wisp (`tools/qa/sidearm_kick_motion.mjs`).
  Aimed, the hands keep 60% of the kick's ride up and back (`KICK.aimedTravel`; rifles 35%), roll 0.2° per degree of
  flip, and keep 30% of the camera-space aimed lift (`KICK.aimedLift`), so the snap is the front sight jumping clear
  of the notch (P226 +50 px, M1911 +62 px at 1080p, 4.6-5.7% of the frame height, vs +29 / +34 px before, when the
  whole gun lifted almost without turning) while the rear sight rises only 19 / 26 px (kick_motion limit 29). The
  sight picture is back under 10% by 167 ms and on the same point after that. Aimed pistols also scale the turn sway
  by 0.64 at full zoom, so the closer sights drift on screen as they did at 0.5 m (carry_sway_motion).
* **ADS polish (QA round 2).** The red-dot/holo accent light only spills while raising (range 8 cm, zero when fully
  aimed). Pistols use 0.32 m eye relief with irons (0.4 m with a red dot; it was 0.5 m), and the support hand tucks about 1.5 cm lower and inboard at ADS
  (`FP_TUNE.adsSupport`). The red dot and holo housings were smoothed: one crease-preserving Catmull-Clark level
  (`tools/blender/smooth_optics.py`), then meshopt, so optics.glb went from 2.2 to 1.6 MB. The ACOG and riflescope were
  left as they were, because subdividing them flattened the rolled rubber eyecup.
* **Pistols (coordinator pass, round 2).** At the hip the pose is pushed out (`hipPush` 1.3; since the shot-feel pass
  1.15 for the P226 and 1.25 for the M1911, because the pistol read thin and small), so the glove reads in
  scale with the pistol. At ADS both hands drop under the frame (`adsHandsDrop`), which keeps the slide, rear sight
  and front sight clear above the hands. The firing thumb tucks (`thumbR`; thumb bones bend about local x), and the
  support fingers curl (`supportFingers`). The sprint pose is a low ready in the lower right (`sprintPose` [8, -4, 3,
  20, -5, -15]). The support hand stays mostly hidden behind the firing hand at ADS; this is the authored ccransh
  pistol hold.
* **Pistol ADS framing (2026-12-18).** Measured on 16:9 frames at the default FOV (100° horizontal, viewmodel 52°
  minus 10° aimed) against full-frame pistol ADS captures from the BF6 wiki (P18, M45A1, GGH-22, ES 5.7), BF2042 (G57)
  and Insurgency (M1911). Slide width at the rear sight: references 4.0-5.0% of the screen width (median 4.6%), ours
  3.0-3.1% at 0.5 m relief. Hand cluster: references 18-26% (median ~20%), ours ~16%. All put the front sight on the
  crosshair (50% of the height) and fill the lower half; the slide shows 5-14% of the height above the hands (ours 10-11%).
  At 0.32 m the slide reads 4.6% (P226) / 5.3% (M1911), the hands about 24%, and 13-16% of the height shows above the
  hands. Gun and glove are both at true scale (P226 19.6 x 14.1 cm, M1911 21.6 cm; palm 8.3-9.4 cm across the
  knuckles, proximal finger width 1.8-2.8 cm), so how big the hands read is not a pistol scale error. The forearms still rise as one
  column: `FPSleeves` keeps each forearm on its palm axis, so splaying them as in the references needs a re-authored
  support grip (the support palm faces the camera), not a pose offset.
* **Sight picture.** A grounded player carries a -2 m/s ground-stick vertical velocity. The sway layer used to turn it
  into a constant 4 mm lift, which put every sight 2–5% of the screen height above the crosshair. Vertical velocity
  sway now only applies in the air. Collimated reticles and the PiP scope camera follow the sight line (`rig.sightQ`),
  not the bore. Measured after the fix: every optic and iron sight is within 0.6% of the screen centre (QA
  `__qa.adsProbe`).

### Rig framing (implemented, `tools/blender/rigs.py` FRAMING)

Placement is anchored at the bore point above the web of the grip marker. Rotations are pitch / yaw / roll in degrees.

| Class | Bore point at web (m) | Rotation (deg) |
|---|---|---|
| rifle | (0.068, 0.144, -0.052) | (0, 0, 5) |
| smg | (0.072, 0.180, -0.056) | (0, 0, 5) (SMG sights sit right over the grip, so the gun goes further out) |
| sniper | (0.070, 0.150, -0.058) | (0, 0, 4) |
| shotgun | (0.068, 0.144, -0.054) | (0, 0, 5) |
| pistol | (0.050, 0.220, -0.035) | (1, 1, 2) (matched to Hunt: Showdown / Delta Force pistol references) |

Shoulders are camera-relative (R (0.19, -0.04, -0.21), L (-0.29, -0.15, -0.12) from the template). When a hand is out of reach, the
shoulder slides toward it along the arm line, which keeps the open sleeve ends beyond the bottom or side of the frame. Elbow pole targets
are below and outside the arms (R (0.45, 0.05, -0.75), L (-0.32, 0.12, -0.32)), which tucks the elbows.

**Runtime hip review (round 2, 1600x900 shots against the reference set).** `FP_TUNE.hipPush` scales the hip pose
about the eye. The gun stays in place on screen but sits further out, so it reads smaller. Values: M4 1.12, SCAR 1.15,
MP5 1.12, VSS 1.2, AK/RPK 1.05; the others are unchanged. Measured with `__qa.geo()` after the push (M4 with red dot):
optic (66%, 53%), front sight (62%, 52%), muzzle (56%, 59%).
The AK irons are at (60%, 57%) / (55%, 54%), pistols at (62%, 56%) / (57%, 53%), and the M870 bead at (54%, 54%).
The new M4 support station (`rigs.py` `sup` 0.26, vertical grip 0.30) brings the support forearm in steeply from
the bottom edge instead of reaching straight in from the bottom-left corner. `FP_TUNE.m4a1.gunTint` darkens the
Firewarden albedo, which was authored light grey, to anodised black.

## 4. Quality gates

* **Intersection.** For each rig, the automatic BVH check in `build_rig.py` reports the maximum penetration of hand,
  finger and forearm vertices into the gun. It uses nearest-face normals confirmed by an 8-ray exit vote, so
  single-sided decals do not count. The per-weapon JSON report is written to `<work>/rig_<id>.json`. Target:
  < 2 mm. The authored ccransh templates themselves penetrate their own guns by 9–12 mm (self-test
  `build_rig.py tpl_rifle`), so the solver is required, not optional.

  Solver stages: (1) the template hand is transferred by grip markers; (2) a rigid 6-DOF least-squares palm fit plus a
  snug slide-back; (3) arm IK with forearm twist distributed over three twist bones; (4) per-finger
  de-penetration and wrap-to-contact; (5) a corrective contact pass baked into the rest pose. That last pass
  projects residual vertices onto the surface plus 0.3 mm, with a 12 mm cosine falloff to neighbours.

  | Weapon | Hands after pose solve (mm) | Forearms after pose solve (mm) | **Final (exported), mm** | Vertical-grip variant, mm |
  |---|---|---|---|---|
  | M4A1 (Firewarden model, round 2) | 5.10 | 0.00 | **0.18** | 0.95 (with morph) |
  | AK-47 / RPK | 3.60 | 0.00 | **0.10** | 4.64 |
  | SCAR-L | 7.89 | 0.00 | **0.15** | 3.30 |
  | MP5A5 | 9.98 | 0.00 | **0.09** | 3.48 |
  | VSS | 10.93 | 0.00 | **0.19** | 4.05 |
  | M24 | 8.63 | 0.00 | **0.15** | – |
  | AWM | 16.13 | 2.41 | **0.19** | – |
  | M870 (Remington) | 13.91 | 14.89 | **0.22** | – |
  | P226 | 10.97 | 0.00 | **1.85** | – |
  | M1911 | 4.15 | 0.00 | **0.65** | – |

  The vertical-grip variant (`grip_vgrip` pose clip) is bone-only, so the corrective vertex pass does not apply
  to it yet. That is why those numbers are 3–5 mm.
* **In game.** Hip, ADS, sprint and reload-midpoint screenshots for every weapon must show zero visible clipping
  between the arms and the gun or its attachments.

## 5. FP rig GLB node contract (`public/assets/models/fp/<id>.glb`)

glTF frame: +Y up, muzzle toward **-Z**, units = K x real metres (K = 2, `FP_K`).

```
FP_<id>                      root (identity). extras.fp = JSON {K, cls, hip:{pos,rot,boreRef}, boreZ, web, trig, maxPenetrationMm}
├─ Gun_<id>                  the gun (GunModels.src[<id>] uses this subtree)
│  ├─ Body…                  static meshes
│  ├─ Magazine               detachable magazine (pivot = top centre of the mag)
│  │  └─ MagazineGripSocket  where the support hand holds it during reloads
│  ├─ ChargingHandle         part that cycles when firing (slide / bolt carrier / bolt)
│  ├─ Pump                   (shotgun) fore-end that racks
│  ├─ Glass…                 scope lens meshes (material name contains "glass"; hidden in game)
│  ├─ MuzzleSocket           authored reference for the assembled effect marker
│  └─ EjectionPort           brass exit
│  (m4a1 / ak47 keep the steel-tide node set: RearIronSight, FrontIronSight, OpticRailSocket, Suppressor, Foregrip…)
├─ GripR                     firing-hand marker (web of the hand, rotated to the grip rake)
├─ GripL                     support-hand marker (palm centre under the handguard / pump)
└─ FPRig                     armature; rest pose = authored hold
   ├─ _rootJoint/Root/UpArm_*/Forearm_*/BoneTwist_0{1,2,3}.*   arm chain (twist distributed)
   ├─ IK_Hand_Cntrl_{L,R} → Hand_{L,R} → Bone_{L,R}.004–.022  hands + fingers (thumb = .020–.022)
   └─ FPArms                 skinned glove + sleeve mesh (DJMaesen arms, ccransh rig)
```

Runtime (`src/game/weapons/FPRig.js`): the right hand rides the gun rigidly. The left arm is re-solved with an
analytic two-bone IK (`UpArm_L` → `Forearm_L` → wrist, keeping the authored elbow plane) when the support hand
leaves its grip: pump strokes, magazine swaps (the hidden reload clip drives the hand target) and shell loading.

## 6. Pipeline (re-run any step headless; one Blender at a time)

```
blender -b --python tools/blender/extract_templates.py -- <sf> <work>        # grip templates from the ccransh packs
blender -b --python tools/blender/prep_guns.py -- <sf> <work> [ids]          # normalise guns (canonical frame, K x real)
blender -b --python tools/blender/blank_marks.py -- <work>/gun_<id>.glb <id>  # erase maker roll-marks (trademarks)
blender -b --python tools/blender/measure_sights.py -- <work>                # iron sight line + rail -> FP_TUNE
blender -b --python tools/blender/prep_optics.py -- <sf> <out optics.glb>     # optics in the steel-tide contract
blender -b --python tools/blender/review_fp.py -- <fp.glb> <prefix>          # re-measure + render an exported rig
blender -b --python tools/blender/zoom.py -- <glb> <png> y0 y1 z0 z1 step    # gridded views for reading markers
python3 tools/blender/gridify.py <png>…                                      # draw the metric grid (system python + PIL)
blender -b --python tools/blender/build_rig.py -- <id> <sf> <work> <out.glb> # pose, solve, report, render, export
tools/blender/build_all.sh <blender> <sf> <work> <outdir>                    # all ten rigs
tools/blender/optimize.sh <outdir> public/assets/models/fp                  # atlas (VSS/P226), dedup, prune, 1K, weld, quantize, webp, meshopt
# then list the ids in public/assets/models/fp/manifest.json (GunModels only requests listed rigs)
```

The export step also bakes **ambient occlusion** with Cycles: one 1K atlas per rig on a dedicated UV set, covering
gun and arms together so the grip-in-hand contact and magazine wells darken. It is wired as glTF `occlusionTexture`
and loaded by three.js as `aoMap`.

Note on rig sizes (round 2): 1.1–2.0 MB each, 15.7 MB for all ten. Every rig is meshopt-compressed
(`EXT_meshopt_compression`; `src/core/Assets.js` registers `MeshoptDecoder`). The many-material guns are atlased by
`tools/blender/atlas_fp.mjs` (`ATLAS` in `optimize.sh`), which merges every opaque gun material whose UVs fit (or can be
shifted by whole tiles to fit) into one 2048 px atlas sized by world area:
- VSS: 27 materials become 7, 3.6 MB → 2.0 MB. Four materials keep tiling UVs that span texture seams.
- P226: 5 materials become 2, 3.1 MB → 1.35 MB.
The remaining large texture in every rig is the arms metal-rough map, with the rig's own AO bake packed into its R
channel (about 350 KB). It cannot be shared between rigs.

## 7. Credits (CC-BY 4.0 unless noted; modifications: re-posed, re-rigged, rescaled, re-textured to webp)

Sources of the FP rigs and `optics.glb`. The README credits section is the complete list of shipped assets.

| Asset | Author | Source | Licence |
|---|---|---|---|
| Fps arms (glove/sleeve mesh) | bumstrum (DJMaesen) | sketchfab.com/3d-models/fps-arms-9452ce4cddde4110a4fd73e555a8e412 | CC-BY 4.0 |
| FPS AK-74m animations (arm rig + rifle grip template) | ccransh | sketchfab.com/3d-models/fps-ak-74m-animations-94be8385c402474cacd39bc096c6ca14 | CC-BY 4.0 |
| FPS pistol animations (pistol grip template) | ccransh | sketchfab.com/3d-models/fps-pistol-animations-0d7a343dcb6f401197a73c91aee93f6d | CC-BY 4.0 |
| FPS animations sniper rifle (bolt grip template) | ccransh | sketchfab.com/3d-models/fps-animations-sniper-rifle-c15ae8393d824f5b929e3f69691cdd31 | CC-BY 4.0 |
| FPS Arms remington (Remington 870 pump + grip template) | ccransh (870 by tris09) | sketchfab.com/3d-models/fps-arms-remington-shotgun-e68ef617fe8a48cca8610d016ffd5881 | CC-BY 4.0 |
| M4A1 | Firewarden | sketchfab.com/3d-models/m4a1-40d8ef818c7549a896371cbb1f64fec6 | CC-BY 4.0 |
| FN Scar-L Assault Rifle | Hitansh_3DArtist | sketchfab.com/3d-models/fn-scar-l-assault-rifle-ea1823de59684fd596d9f6726382f948 | CC-BY 4.0 |
| MP5 Submachine Gun | Rotuma | sketchfab.com/3d-models/mp5-submachine-gun-a73b61932a0e4eecb5db5c63c158aa24 | CC-BY 4.0 |
| Special Sniper Rifle VSS Vintorez | ArmsMuseum | sketchfab.com/3d-models/special-sniper-rifle-vss-vintorez-4d5d8c1b7b79429abfa4816f18330089 | CC0 |
| M24 Bounty Hunter Sniper Rifle | Naudaff3D | sketchfab.com/3d-models/m24-bounty-hunter-sniper-rifle-d40e74e2259549f5b025807163f1028c | CC-BY 4.0 |
| AWM | erhanmatur | sketchfab.com/3d-models/awm-bacc05ad5c074c9daa3aa7ca02766a6c | CC-BY 4.0 |
| Sig Sauer P226 | Alexcanot | sketchfab.com/3d-models/sig-sauer-p226-e3d4f1ab22f342f4a0891743353c114c | CC-BY 4.0 |
| M1911 pistol | egorbelous | sketchfab.com/3d-models/m1911-pistol-80a0b8a6c4314da4a7b3a7cfe6cec1d4 | CC-BY 4.0 |
| First-person rifle animations (idle, walk, run, fire, reload, equip, holster), effector-retargeted | Free FPS Template (Fab) Blender source files; controller shapes by Helindu | Fab listing | used under its licence |
| AK-47 (unchanged mesh, re-rigged) | Operation Steel Tide (AetherRadar) | github.com/AetherRadar/operation-steel-tide | MIT |
| Generic Red Dot Scope (red dot) | valterjherson1 | sketchfab.com/3d-models/generic-red-dot-scope-rifle-attachment-lowpoly-8bf2794c30d04fa0aed1e3df92cd8a9e | CC-BY 4.0 |
| EoTech EXPS3-0 Holographic Weapon Sight (holo; logos removed) | valterjherson1 | sketchfab.com/3d-models/eotech-exps3-0-holographic-weapon-sight-lowpoly-45e4fcdfb1b34756ab9e866564a12f66 | CC-BY 4.0 |
| Advanced Combat Optical Gunsight (4x scope) | Argentavisss | sketchfab.com/3d-models/advanced-combat-optical-gunsight-game-ready-4675fc83ccc54c018d4d03ee1709e8f5 | CC-BY 4.0 |
| Nightforce ATACR 4-20x50 F1 Riflescope (sniper; markings removed) | ense7en | sketchfab.com/3d-models/nightforce-atacr-4-20x50-f1-riflescope-2ae2ddbc7ee049e3afcc3117f4ce6aa5 | CC-BY 4.0 |
