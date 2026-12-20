# Smoke under the same light as the street

[Return to the field checklist](FIDELITY.md) · [Cloud and sight test](../src/game/Smoke.js) · [Moving field](../src/render/SmokeFlow.js) · [Hand and airborne models](../src/render/ThrownProps.js)

At the Depot stair, line up the sill with the muzzle. The height of the throw determines whether the can travels inside or bounces back into the yard. Watch it change attitude, follow it to the ground and walk into the plume. A bright white patch under a dark ceiling, a sudden increase in diameter after release or a visible gap below a resting can all give away the effect.

## Size and support

The [round casting](https://commons.wikimedia.org/wiki/File:M67b.jpg), [rolled can](https://commons.wikimedia.org/wiki/File:Andrews_bomb_squad_trains_ANG_neighbors_140417-F-CX842-034_(M18_smoke_grenade_crop).jpg) and [finish in hand](https://commons.wikimedia.org/wiki/File:SmokeGrenade2.JPG) show the relative scale of the body, thin lever, seams and metalwork. The art uses original profiles, stippled paint and generic lot marks.

* Formerly the casting grew from 72 mm in the hand to 100 mm in flight. The same 66.8 mm profile now appears in both. Only the hand view carries the folded tab.
* The former ten-sided smoke tin was 90 mm in diameter and 156 mm high. The rolled lips are now 63.4 mm across, with a 110 mm body and 128.5 mm overall height. The head, pressings and rim share a mesh with the body. Painted areas and exposed metal use distinct roughness and metalness values.
* Each released object takes one draw and 1,232 triangles. The hand version uses 1,308. Each shape reuses its mesh data. The material sheets are shared. Pole triangles of zero area are omitted.
* Leave simulation, damage, timing and glass tests at the original moving centre. Follow the contact plane with a visible child whose reach depends on its attitude. At rest the rolled edge can touch down with the body on its side. If the tin has settled by ignition, it stays below the rising cloud and leaves with it. An airborne can is consumed at ignition.

## Light and opacity are separate

The previous effect produced the same 0.484 mean linear luminance in sun, inside a room and in a night test. The current material takes the light estimate from the scene, including the overhead fill and local lighting, at ignition. A single ray tests the path to the sun in the open. The five camera-facing sections sample the same 32³ two-channel texture (64 KiB) in world-oriented coordinates. Broad rolls move more at the crown. Finer detail fades with pixel footprint. These sections draw together, without another scene render. This approximates scattering. It cannot reproduce moving shadows inside the volume or smoke moving freely between rooms.

A measurement at age 2 s uses the same 512 × 320 camera in all three conditions. Subtracting a black-background render from a white-background render gives transmission. For reporting brightness the opaque region has at least 99.5% opacity. These are linear colours before the game's automatic exposure.

| Scenario | Mean linear luminance | Standard deviation | Opaque pixels | Sum of opacity |
| --- | ---: | ---: | ---: | ---: |
| Before, all three | 0.48365 | 0.03775 | 15,814 | 25,831.93 |
| Direct sun | 0.22141 | 0.09615 | 14,072 | 25,752.48 |
| Enclosed room | 0.04821 | 0.01928 | 14,072 | 25,752.48 |
| Night | 0.00332 | 0.00133 | 14,072 | 25,752.48 |

The sum fell by 0.31% despite quite different edges. Turning inside in four directions gave 98.76% to 99.97% centre opacity.

The [green plume](https://commons.wikimedia.org/wiki/File:US_Marines_100520-M-9232S-012_M18_green_smoke_grenade_crop.jpg) and [violet plume](https://commons.wikimedia.org/wiki/File:M18_Violet_Smoke_Grenade.jpg) show bright tips and shadowed troughs at several sizes. The dyes, illumination and camera responses differ from the white smoke in the game. Use those pictures only to check the scale and range of visible folds. For each displayed sRGB image take the standard deviation of luma divided by mean luma in a 76 px square. Weight RGB by 0.2126, 0.7152 and 0.0722. The last two columns below give the RMS difference between Gaussian filters at two radii, divided by the same patch mean.

| Image | Width and patch origin | Relative contrast | 1 to 2 px | 8 to 16 px |
| --- | --- | ---: | ---: | ---: |
| Green | 520 px, 342 × 119 | 22.07% | 3.01% | 5.83% |
| Violet | 520 px, 144 × 122 | 28.27% | 2.95% | 6.77% |
| Original daylight | 512 px, 221 × 94 | 2.24% | 0.07% | 0.60% |
| Revised daylight | 512 px, 221 × 94 | 17.05% | 1.66% | 5.29% |

The low frequencies are closer. Both photos still have more fine detail. One selected patch in each image cannot establish a universal target.

## Two-way visibility

An early version retained opacity from the old flat particle atlas. At the edge, 34 of 1,024 lines blocked an AI target with under 28% rendered opacity. The revised material and the bot now sample the same two moving fields. The CPU lookup includes wrapping and the half-texel offset. The central body skips this lookup where its contribution is zero.

* The [WebGL2 stage](../tools/qa/smoke_stage.js) draws 2,048 central pixels, both directions at 1,024 pairs of eyes and four cloud ages, to one float target. Of 249 lines over 60% opacity, none were missed. No line under 28% opacity hid its target. The highest opacity left visible measured 49.83%. The nominal cutoff is 50%.
* The [sight suite](../tools/qa/smoke.test.mjs) generates 13,500 additional pairs before excluding touching distances, compares both directions and checks the inside, outside and fade. The camera-ray implementation includes the same floor and wall attenuation. The [bot tests](../tools/qa/bot_smoke.test.mjs) cover tracking, reacquisition, cached sightings and audible events.
* The [object tests](../tools/qa/thrown_props.test.mjs) check the wall and floor, 24 to 240 updates per second, area and normals, sub-millimetre rest gap, disposal at round end and reuse. The WebGL tests check appearance separately from the inventory and damage rules.

```sh
node --test tools/qa/{smoke,bot_smoke,glass_break,thrown_props}.test.mjs
node tools/qa/smoke_gl.mjs
node tools/qa/traverse.mjs smoke --width=1920 --frames=50,53,102,125,145,154,190
node tools/qa/traverse.mjs stairwell --width=1280 --stride=12
```

The first two commands run independently. Use the shared runner for the last two. A sampled walk confirms individual views. Continuous playback is still needed to judge temporal stability.
