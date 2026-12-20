# Depot practice lane

## Walkthrough checklist

- [x] Check the starting line, zoom, second shot, reload, sidearm switch and reset in the original 160-frame run. Inspect the plate shoulders and rail at both limits.
- [x] Compare outdoor carriers, portable stands, replaceable targets and distance tabs with photographs.
- [x] Keep all eight scoring centres and the two spawn lines. Compare the projected target sizes and game spread at the scripted aim points.
- [x] Replace the broad panels with braced supports, folded clips, a runner, two end stops and a drive cover. Check both sides of the card.
- [x] Verify the score on the first visible surface, a miss at the edge of the paper, the opening left by a passing target and the actual strike after the flash.
- [x] Check walking clearance, inspect a sightline from each new review pose, and scan the isolated gallery for coplanar overlap in three slider positions.
- [x] Inspect the native rear and side captures, active trigger, persistent mark and stationary tray. Compare the playback against the original run.

## What to watch in the recording

In the [Action camera run](../gameplay/range-action.mp4), follow the two top cards. You can see sky between the uprights, and the numbers stay under the rails when the cards change direction. The old blue sheets hid most of this space. The original run used 960×540 and the new one uses 1280×720. Compare the geometry against the sight and the shed, since the pixel counts differ.

The two aimed shots take the score to 100 and 200 on frames 23 and 48. The reload starts on frame 69 with 28 rounds and reaches 31 on frame 118 with a round chambered. The P226 appears on frame 130. Reset restores the M4, 30 rounds and zero points on frame 146. The clip contains all 160 consecutive frames at 24 fps.

A separate 1080p inspection from beside the 5 m card recorded one hit worth 50 points. After the flash faded, the same mark was visible off centre in the dark ring. The rear and oblique views showed the fixed guide and moving shoe meeting underneath the backer.

## What the view showed

The 1280×720 recording at 24 fps showed a pair of moving discs against broad, stationary sheets. At about 2.7 s the left disc reached the outside end of the painted slot. No distinct carriage moved with the disc. The sheets filled most of the sky above the bank. In a separate native 1920×1080 view at 95° horizontal FOV each 81 px disc occupied a 290×101 px panel. At 20 m a 1.36 m printed circle on a 1.58 m backing looked almost as large as the moving target at half the distance. If the old 12 mm rims described solid steel, the 10 m central and 20 m fixed discs would have weighed roughly 100 kg and 137 kg at 7,850 kg/m³.

### Photographic comparisons

- The [InVeris outdoor carrier](https://www.inveristraining.com/wp-content/uploads/2024/05/DP29_4.jpg) and [Action Target outdoor carrier](https://actiontarget.com/wp-content/uploads/2025/02/DRM-Pro.jpg) put the drive below replaceable stock. The latter shows a sliding shoe and two uprights. Its visible guide is about one seventh of the height of the nearby card in the image. Perspective makes that ratio approximate.
- The [SIUS running target](https://www.sius.com/product-page/laufende-scheibe-10m) uses diagonal bracing between slim posts and the beam. The case in the product view spans about 6.8 times its height. The previous game panel ratio was 2.9.
- [Fixed outdoor stations](https://actiontarget.com/wp-content/uploads/2024/11/Fixed-Turning-Targets.webp) leave the bank visible around each target. Their numbers stay on the fixed structure. A [portable plate](https://upload.wikimedia.org/wikipedia/commons/6/63/A_single_steel_target_for_shooting.jpg) shows the exposed support, while a [paper target](https://upload.wikimedia.org/wikipedia/commons/0/0b/Paper_Target.jpg) shows restrained ink and irregular punctures.

The Depot game combines these cues on the existing raised course. It keeps the exposed street, elevated 50 m sightline, easier near faces, exaggerated coloured centres and brief hit flash. The dimensions and materials below describe choices for this game.

## Scale and challenge

All distances are measured down the lane. The alternate narrow-screen start adds 3 m to the tab on every stand. The same 10 m field width stays in frame at the ordinary start. The tabs are 21, 28, 34 and 50 cm wide in order of increasing distance. The original target centres, right and left clocks, 1.06 m travel each way and 29% bullseye diameter are unchanged. The scoring boundary follows the visible print. Contact with the unprinted corners does not score.

| Station | Face diameter before → current | Width at 1080p | Centred hip contacts | Aimed contacts | Aimed bullseyes |
| --- | --- | --- | --- | --- | --- |
| 5 m | 54 → 48 cm | 95 → 84 px | 100 → 98% | 100 → 100% | 68 → 57% |
| 10 m centre | 116 → 88 cm | 102 → 77 px | 100 → 100% | 100 → 100% | 88 → 57% |
| 10 m moving | 92 → 72 cm | 81 → 63 px | 88 → 60% | 100 → 100% | 50 → 34% |
| 20 m | 136 → 88 cm | 60 → 39 px | 66 → 34% | 100 → 100% | 38 → 19% |
| 50 m | 76 cm | 13 px | 7% | 25% | 4% |

These percentages estimate spread in the game. Each row uses 8,192 stratified samples per stance through the default M4 spread function at rest. The simulation uses the starting eye height of 1.67 m, an immediate 1/60 s step and subsequent 1/24 s steps with gravity. The 20 m direction uses the recorded 7.27° yaw and 4.4° pitch. Other directions point at the centre. The moving sample measures the window at its home position and omits tracking error. The first trial with a 70 cm face at 20 m lost 9.3% of the aimed shots. The 88 cm version kept all those contacts. Smaller targets do make bullseyes and unaimed shots harder. Scoring still awards 50 points per hit, 100 per bullseye and twice those amounts on moving targets.

## Attachment and performance

The moving cards sit on 34 cm wide shoes riding 2.58 m guides. The shoes overlap the guide by 110 mm and leave 16 mm before either stop at full travel. The printable face sits 2 mm ahead of a 14 mm fluted plastic backer. A folded 2 mm return secures each upper clip to its rear upright. A lower crosspiece connects the two uprights to the shoe. Numbers hang on the fixed steelwork below. At ground level the 42–84 mm tubes have a sleeve, fasteners and a flanged foot. The far support also has crossed straps on separate planes.

The fixed-world optimization in [Physics](../../src/core/Physics.js) can skip simulation steps. A simple translation of a fixed collider lost a moving rim ray after 20 cm and a centre ray after 55 cm. [PracticeGallery](../../src/game/PracticeGallery.js) registers only the four moving pieces while active. Ray queries check their current poses alongside regular scene hits, including each segment through a glass opening. All posts and braces have fixed boxes aligned to their axes. The unprinted backing and shoe use the existing soft impact treatment so a near miss leaves no static decal in open air. A scoring hit creates a small irregular tear tied to the card.

The gallery remains one indexed mesh, one material and one 1536×1024 atlas. Geometry increased from 4,998 to 6,486 triangles and from 48 to 69 active solids. In steady motion the two contiguous update ranges cover 23,112 bytes of positions instead of the previous full 95,760 bytes. A strike or reset also updates the affected cards. The isolated gallery scan used the standard 81 eyes plus six inspection positions. Initially the rear strap joints and number clips shared visible planes. The revised stand had zero visible pairs at rest and at both ends of the left runner.

## Repeatable checks

Run the gallery, distance, scoring and moving carrier tests in [tools/qa](../../tools/qa). [range_rig.mjs](../../tools/qa/range_rig.mjs) provides standing rear views named `cardBack` and `trackBack`, plus oblique views named `side` and `shoe`. Its optional `--strike` uses an actual trigger input at the near station. Compare `flash` with `tear` after the feedback expires and inspect the reported strikes and points.

```sh
node --test --test-concurrency=1 tools/qa/practice_gallery.test.mjs tools/qa/range_carriers.test.mjs tools/qa/range_distances.test.mjs tools/qa/range_scoring.test.mjs
node tools/qa/range_rig.mjs --strike --native=1080 --camera=mirrorless
node tools/qa/traverse.mjs range --width=1280 --quality=2 --camera=action
node tools/qa/traverse.mjs range --width=1920 --height=1080 --camera=mirrorless --frames=8,45,115,160
```
