# Weapon sway and footfall timing

## Turning

The hands follow the turn the player made. In [Game.update](../src/game/Game.js) we measure the yaw and pitch changes across [Player.look](../src/game/Player.js), after sensitivity, zoom, Y inversion and the ±89° pitch stop. Measuring here keeps later scope drift, kick and recoil recovery out of turn sway. Movement, breathing and recoil each have their own animation.

The [weapon springs](../src/game/weapons/ViewModel.js) were tuned at 3.2 sensitivity. We express an accepted turn in equivalent counts at that reference, using `−ΔangleDegrees / (3.2 × 0.022)` per axis. The rig still converts to a 60 Hz rate, limits each axis to 40 counts, and lowers the weight for sights, aiming and reduced motion. These limits affect only the animation. The mouse, aim and shot direction keep their original timing.

With the M4A1 at hip level, a 45° horizontal turn over 0.5 s moved the projected sight anchor by 15.47, 8.26 and 2.07 pixels at sensitivities 0.8, 3.2 and 12.8. It now moves 8.26 pixels in all three cases. The P226 measures 8.33 pixels at each setting. These are 60 Hz rig projections at 1280 × 720, 52° viewmodel FOV, relative to a stationary replay at the same animation time.

Run `node tools/qa/aim_motion.mjs` for equivalent turns, inverted pitch, blocked motion, zoom, shot recoil and input up to 8 kHz. Run `node tools/qa/carry_sway_motion.mjs` for projected movement and settling across the loadout. Feed the input fixture mouse events when testing sway. Assigning a scripted camera angle skips the turn measurement.

## Footfalls

[FPCamera](../src/game/FPCamera.js) uses the player's distance along the ground to time the eye, hands and step sound. The old vertical motion, `|sin(phase)|`, reversed velocity instantly at each planted foot. Keeping its mean and first two harmonics rounds the bottom of each step while preserving the main vertical swing, side travel and roll. The peak-to-trough height of the bob alone falls by 15%. Aiming and reduced motion still scale the same movement.

Run `node tools/qa/footfall_motion.mjs` for the contact shape and a sprint onto a 1.6 m ledge. At 3.2 steps/s, the isolated vertical acceleration at foot contact used to rise from 29 to 297 m/s² as sampling increased from 24 to 240 Hz. It now ranges from 16.6 to 19.0 m/s². These values measure the second difference of the animation. The live replay checks that the eye and sight drop together, footsteps pause during the climb, and aim settles on the ledge.

## A missed step on flat ground

Losing one frame of travel freezes the step phase even while the player holds sprint. A downward sweep on a large, flat floor could stop the player, then the horizontal retry could report a false climb. [Player](../src/game/Player.js) now checks for a clear path one body width beyond the endpoint when the tagged base floor is the only contact. It keeps the vertical contact and moves at most the requested distance. Nearby walls and steps still use the ordinary collision checks.

In 28,440 steady sprint ticks on isolated floors sized like Depot, Caldera, Tideway and Saffron, seven advances fell below 80% of requested travel. The replay with this check had none. Another 21,216 ticks at different rates and starting points exposed a case at 75 Hz where the same floor registered twice. The check accepts the pair only if both contacts identify that floor. Four near-stops disappeared. One strongly tilted contact on the Depot-sized floor still allowed only 73.8% of requested travel and stays outside this correction.

These are selected reproductions, so they do not estimate the rate of stalls in play. Run `node tools/qa/base_progress_motion.mjs` to exercise the four floors, the 74–76 Hz transition, a wall, an incline and steps at 45 and 46 cm.
