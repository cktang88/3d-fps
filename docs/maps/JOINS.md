# Where the routes turn

The [six layouts](LANES.md) use walls to separate routes. This pass revisits the spots where those walls looked out of place. Each comparison uses the same viewpoint, daylight and field of view as the previous version at `a4d3655`. Click a frame for the original size.

## Depot

The west exit used to aim at the blank side of a container. A steel canopy now connects the two concrete returns. Light strips follow the walls and the transfer sign faces the player before the turn. On the other side of the yard, numbered receiving doors break up the long concrete run.

| Before | After |
| --- | --- |
| ![West transfer canopy before](joins/depot-westBay-before.webp) | ![West transfer canopy after](joins/depot-westBay-after.webp) |
| ![East receiving bay before](joins/depot-eastBay-before.webp) | ![East receiving bay after](joins/depot-eastBay-after.webp) |

## Saffron

A lantern and an arched fanlight frame the shutter beside the rug stall. Blue floral tiles line the arcade. Red diamonds mark the west bend, where two rugs hang beneath the timber eaves.

| Before | After |
| --- | --- |
| ![Shutter by the rug stall before](joins/saffron-coveredArcade-before.webp) | ![Shutter by the rug stall after](joins/saffron-coveredArcade-after.webp) |
| ![West market bend before](joins/saffron-westBend-before.webp) | ![West market bend after](joins/saffron-westBend-after.webp) |

## Orchard

Stone piers and shuttered vents break up the bare walls at the east turn. On the vineyard side of the press gate, a timber arbour shelters a wash fountain. A grape crest marks the end of the wall.

| Before | After |
| --- | --- |
| ![East turn before](joins/orchard-eastTurn-before.webp) | ![East turn after](joins/orchard-eastTurn-after.webp) |
| ![Press gate fountain before](joins/orchard-vineFront-before.webp) | ![Press gate fountain after](joins/orchard-vineFront-after.webp) |

## Keel

The Iceway turn used to have flat vertical sides. The new faces split into uneven shelves, with a windblown apron of snow where they meet the path. The same ice continues beneath the freight containers and along the outer cliffs. In the freight annex, roof supports and utility runs now connect to the walls.

The visual references were [Perito Moreno](https://commons.wikimedia.org/wiki/File:PeritoMoreno003.jpg) for the broken skyline, [Jökulsárlón](https://commons.wikimedia.org/wiki/File:JoekullsarlonBlueBlockOfIce.jpg) for the glossy surface and [Tracy Arm](https://commons.wikimedia.org/wiki/File:Blue_ice_in_Tracy_Arm_Fjord_Alaska.jpg) for the blue below the crust. The [NSIDC glacier photographs](https://nsidc.org/learn/parts-cryosphere/glaciers/science-glaciers) show how snow collects at the edges of deep cracks. All frames below are game captures.

Walk sideways past the Iceway sign to see skylight glints move across the patches of meltwater. A wet face reflects a sharper image of the sky than a frosted one. Rain increases the area covered by water. The sun casts a separate highlight that respects shadows. The [ice shader](../../src/world/maps/KeelWeather.js) uses the existing filtered sky, so it cannot reflect nearby moving objects.

On the full setting, the view ray bends into two layers of air inclusions. [Warren and Brandt’s optical constants](https://doi.org/10.1029/2007JD009744) inform the colour loss with depth. The shader approximates subsurface scattering with light from the sky and sun. The wall stays opaque. Low keeps the shifting highlights and skips the two interior samples and two fine detail samples.

| Before | After |
| --- | --- |
| ![Iceway entrance before](joins/keel-icegate-before.webp) | ![Iceway entrance after](joins/keel-icegate-after.webp) |
| ![East ice face before](joins/ice-eastice-before.webp) | ![East ice face after](joins/ice-eastice-after.webp) |
| ![North ridge from the deck before](joins/ice-ridge-before.webp) | ![North ridge from the deck after](joins/ice-ridge-after.webp) |
| ![Ice at arm’s length before](joins/ice-northshore-before.webp) | ![Ice at arm’s length after](joins/ice-northshore-after.webp) |
| ![Freight annex before](joins/keel-annex-before.webp) | ![Freight annex after](joins/keel-annex-after.webp) |

The same entrance under two other conditions shows how the highlights follow the light. The right image also uses the Low preset. These are separate weather checks and do not count towards the matched daylight comparisons.

| Daytime rain | Dusk mist on Low |
| --- | --- |
| ![Iceway in rain](joins/keel-icegate-rain.webp) | ![Iceway at dusk in mist](joins/keel-icegate-mist.webp) |

## Caldera

A folded steel frame, diagonal braces and an overhead light mark the entrance to the turbine hall. At the intake, a pipe now runs from the valve down to the base of the wall.

| Before | After |
| --- | --- |
| ![Turbine hall entrance before](joins/caldera-transfer-before.webp) | ![Turbine hall entrance after](joins/caldera-transfer-after.webp) |
| ![Intake fittings before](joins/caldera-intake-before.webp) | ![Intake fittings after](joins/caldera-intake-after.webp) |

## Tideway

The counter trim used to run across the lettering. The booth now has a separate sign band, framed sides and a canopy. Vertical lights frame the west entrance, with a departures board beside it.

| Before | After |
| --- | --- |
| ![Ticket counter before](joins/tideway-ticketoffice-before.webp) | ![Ticket counter after](joins/tideway-ticketoffice-after.webp) |
| ![West entrance before](joins/tideway-westticket-before.webp) | ![West entrance after](joins/tideway-westticket-after.webp) |

## Verification

An independent reviewer checked each map at player height. The first review caught exposed pipe ends at Depot, a partially covered sign at Tideway and a dark strip around the foot of the ice at Keel. The retakes use the corrected geometry and materials.

The six maps have 42 standing viewpoints here. Of those, 41 have a matching baseline. The south cliff camera was redirected to clear a shutter and is excluded from the comparisons. All 2,504 collider transforms, shapes and collision groups matched the earlier build. The route tests walked 288 paths from team starts to scoring areas.

| Map | Level triangles before | Level triangles after | Matched views |
| --- | ---: | ---: | ---: |
| Depot | 273,485 | 282,059 | 5 |
| Saffron | 363,440 | 360,926 | 5 |
| Orchard | 319,136 | 333,204 | 6 |
| Keel | 226,916 | 245,776 | 12 |
| Caldera | 249,487 | 255,655 | 6 |
| Tideway | 164,001 | 166,451 | 7 |

The extra geometry fits in the existing batches. Draw counts did not increase in the matched views. These counts measure scene complexity. They do not measure GPU time for the new shader.

## Reproduce the review

Use [the shared runner](../../tools/README.md) from the project root. These commands replay the camera set and check the surfaces from standing, crouched and prone eye heights. Replace `orchard` with another map ID to repeat the check there.

```sh
node tools/qa/map_photo.mjs orchard --joins
node tools/qa/map_overlap.mjs orchard --extended --check
node tools/qa/map_detail.mjs --profile orchard
node tools/qa/map_routes.test.mjs --all-starts orchard
node tools/qa/lane_access.mjs --check
```

The [camera list](../../tools/qa/map_inspection.mjs) records the foot position and target of every view. Run the camera job on both revisions with the same version of the QA tools. Pass the two job IDs to `node tools/qa/check_photos.mjs` in chronological order. Check that every intended view matched. Inspect the full-size files in `tools/qa/results` for abrupt silhouettes, interrupted signs, unsupported fixtures and false doorways. The surface scan detects visible coplanar faces. It cannot tell whether a beam actually reaches a wall.
