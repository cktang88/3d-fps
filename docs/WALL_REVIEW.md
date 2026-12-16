# Wall clearance in motion

## Player at the Transfer Hall

Both shots use the same camera position and direction. The original pose stayed
raised against the concrete. The tip of the model extended 41 cm into the wall
in world space, even though the foreground camera still showed it in full. In
the revision, the arms lower together and the center of the screen stays clear.

| Original Depot contact | Revised Depot contact |
| --- | --- |
| ![The original raised pose at the edge of the doorway](wall/depot-player-before.webp) | ![The lowered model fits along the bottom of the frame](wall/depot-player-after.webp) |

## Approaches and turns

At the Orchard arch, the longer model starts to fold as the player walks toward
the column. Its outline stays connected and visible even at the closest point.

| Approaching the Orchard column | At the column |
| --- | --- |
| ![Player facing a narrow stone column with the model raised](wall/orchard-clear.webp) | ![The model lowered across the bottom edge at contact](wall/orchard-contact.webp) |

These two Saffron views have the same player position. The player holds the aim input
through a 90° turn. Zoom returns when the passage clears, then drops again on turning
back toward the jamb. A sidestep into the opening also restores the ordinary pose.

| Facing the wall | Looking along it, still holding aim |
| --- | --- |
| ![Player blocked by the pale plaster at the Spice passage](wall/saffron-contact.webp) | ![Centered view of the arcade after turning left](wall/saffron-turn.webp) |

## Enemy

The camera looks across the Transfer Hall doorway. The enemy stands 35 cm from
the wall in both shots. In the original pose, the front of the model disappeared
36 cm into the wall. The revised pose brings both hands down toward the torso.

| Original Depot contact | Revised Depot contact |
| --- | --- |
| ![The enemy's held model disappears into the striped doorway](wall/depot-before.webp) | ![The enemy folds the model down beside the door](wall/depot-after.webp) |

## Measured clearance

Each entry is the smallest gap between the held model and the wall during the
final step and stop (`player-wall`, `enemy-wall`) or the transition into a crouch
(`enemy-crouch`). The captures come from successive Chromium runs during review.

| Location | Player approach | Enemy approach | Enemy crouch |
| --- | ---: | ---: | ---: |
| Depot doorway | 97 mm | 68 mm | 71 mm |
| Orchard column | 99 mm | 92 mm | 95 mm |
| Saffron passage | 95 mm | 48 mm | 48 mm |

Checking the frames between poses mattered most at corners. An early Orchard
run showed a 26 mm overlap during a sidestep even though both endpoints looked
clear. Repeating the same movement after the fix gave a minimum gap of 110 mm
on the way out and 99 mm on the way back.

## Repeating the review

With the [shared runner](../tools/README.md) active, run
`node tools/qa/wall_views.mjs` for the three maps, or append one map ID such as
`depot`. Each printed job ID names a folder in `tools/qa/results/` containing
the PNGs and `result.json`. The images above are full frames from Chromium at
800 × 450, Medium quality, with the HUD hidden.

The script drives the player controller in a match and stages the enemy's path
while its normal character animation runs. It samples the held meshes at 60 Hz
during approaches, turns, crouching, retreat and sideways movement. The last two
enemy views look out from inside the doorway to catch protrusions around the edge.

- `minGap` is the smallest distance in meters from a rigid mesh vertex to the
  front face within the width of the jamb. A negative result flags an intersection.
- `minY` is the lowest vertex above the ground. `palmError` tracks how far the
  animated palm centers stray from their targets.
- `blend` is the final lowering amount. `maxStep` reports the largest change
  between successive samples, useful for locating sudden transitions.

These checks cover the named collision faces. Decorative trim, cloth and fingers
still need a visual check. The enemy's stance and lighting can vary between runs.
Run `node --test tools/qa/fp_wall.test.mjs tools/qa/bot_wall.test.mjs` for the
automated pose and recovery checks.
