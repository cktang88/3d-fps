# Orchard at player height

**Independent review — PASS for the playable map**

The two entrances identify their routes, the fruit reads clearly from the path,
and the gallery gives a view across the vineyard. The game still falls short
of the photographic targets. The clearest gaps are the angular olive forks,
repeated props and broad shadows beneath the pergola.

## Compare the targets with the game

The left column shows [generated concept images](ORCHARD_PHOTO.md). The middle and
right columns show the same in-game cameras in clear daylight, with Medium settings
at 1088 × 612. The revised scene includes warmer daylight and more light in shade.
Select any frame for a larger view.

| Target | Before | Revised |
| --- | --- | --- |
| [![Target for the entrance facing the cellar](references/orchard/eastSpawn.webp)](references/orchard/eastSpawn.webp) | [![Earlier east spawn](orchard/review/eastSpawn-before.webp)](orchard/review/eastSpawn-before.webp) | [![Revised east spawn](orchard/review/eastSpawn-after.webp)](orchard/review/eastSpawn-after.webp) |
| [![Target for the western lane](references/orchard/westExit.webp)](references/orchard/westExit.webp) | [![Earlier western lane](orchard/review/westExit-before.webp)](orchard/review/westExit-before.webp) | [![Revised western lane](orchard/review/westExit-after.webp)](orchard/review/westExit-after.webp) |
| [![Target for grape leaves and fruit](references/orchard/grapevine.webp)](references/orchard/grapevine.webp) | [![Earlier trellis](orchard/review/grapevine-before.webp)](orchard/review/grapevine-before.webp) | [![Revised trellis](orchard/review/grapevine-after.webp)](orchard/review/grapevine-after.webp) |
| [![Target for the gallery](references/orchard/loft.webp)](references/orchard/loft.webp) | [![Loft before](orchard/review/loft-before.webp)](orchard/review/loft-before.webp) | [![Revised loft](orchard/review/loft-after.webp)](orchard/review/loft-after.webp) |

**Entrances.** The CELLAR and VINES arrows stay readable at the two spawns. The lanterns now have
metal braces and a warmer centre. Fasteners anchor the plaques, trailing leaves
break up the planters and staining ties the plaster to the cobbles. The gate posts
still have ruler-straight corners. The lamp glass and tower roof lack the subtle
wear in the target.

**Western lane.** The dark, solid crown has given way to a forked trunk and narrow
olive leaves with gaps to the sky. You can see a way around both sides of the
planter. The close view below confirms the branches join the trunk. The right
fork still has an abrupt bend and a visible seam. The finer branches and bark
in the reference would help here.

**Trellis.** Small berries overlap along a taper and hang from stems that reach
the cane. Pale bloom catches the light, while lobed leaves, browning edges and
tendrils change the outline. The [earlier fruit trial](orchard/review/grapevine-trial.webp)
showed angular edges on the nearest bunch. The current berries look round from
both sides. They still pack together very evenly compared with the target, and
some leaves go very thin when seen edge on.

**Loft.** The floorboards, bands on the barrels and worn arch stones are easier
to separate. The sightline between the barrels leads to the valley. The [reverse stair view](orchard/review/eastloft-after.webp) keeps the landing and the opening below it distinct. The paired
barrels and window boxes still look alike. The reference has finer leaf shadows
on the boards and more variation in shutter paint and window reflections.

## Other approaches

| Before | Revised |
| --- | --- |
| [![First view from the west](orchard/review/westSpawn-before.webp)](orchard/review/westSpawn-before.webp) | [![Revised west spawn](orchard/review/westSpawn-after.webp)](orchard/review/westSpawn-after.webp) |
| [![Olive trunk before](orchard/review/olive-before.webp)](orchard/review/olive-before.webp) | [![Revised olive](orchard/review/olive-after.webp)](orchard/review/olive-after.webp) |
| [![Vine arbour before](orchard/review/arbour-before.webp)](orchard/review/arbour-before.webp) | [![Revised vine arbour](orchard/review/arbour-after.webp)](orchard/review/arbour-after.webp) |
| [![Earlier end of the lane](orchard/review/arbourend-before.webp)](orchard/review/arbourend-before.webp) | [![Revised end of the lane](orchard/review/arbourend-after.webp)](orchard/review/arbourend-after.webp) |

The diagonal wall on the **left of the last pair** showed stripes in the first
lighting trials. At 45°, tiny differences in surface normals made the stone
texture switch between two projection axes. A consistent choice at the tie
removed the stripes. I checked the corner and the adjacent arbour. The tasting
counter is easy to spot from the lane. Matching bottle shapes and regular
spacing are conspicuous here and on the shelves under the gallery.

## Reverse side of the trellis

| Looking south-east | Same position with neutral opaque surfaces |
| --- | --- |
| [![Reverse side of the vine](orchard/review/vineReverse-after.webp)](orchard/review/vineReverse-after.webp) | [![Reverse vine in clay](orchard/review/clay-after.webp)](orchard/review/clay-after.webp) |

The [first reverse view](orchard/review/vineReverse-trial.webp) exposed houses
apparently suspended over the far wall at left. The updated scene puts the
buildings on a hillside panorama. The first version bent the roofs and sent
ripples through the hills above the eastern steps. Mapping the scene to a
constant radius fixed both issues in the loft, stair and vine views.

The clay view confirms that the bunches, stems, cross rail and posts have
volume. The cutout leaves retain their textures by design.
The neutral pass keeps the same calculated sphere depths as the colour pass.
Near the centre, a berry covers the upper edge of the wooden rail while the
stem disappears into the cluster. The tightest overlaps leave narrow patches
of visible skin between adjacent berries.

## Verification

* **Cameras.** Run `node tools/qa/orchard_compare.mjs` with the shared runner.
  Baseline job `1797448516703_maps_orchardPhoto` used the Orchard environment from
  `e08460a`. Foliage job `1797448876414` and fruit job `1797448926342` informed the next edits.
  The revised spawn, château, tasting and cellar views came from job
  `1797449446665`. Job `1797449706691` supplied the loft, stair, western lane
  and olive views. The lane end came from job
  `1797449873190`, the arbour from `1797449982443`, and the grape close-up
  from `1797450034792`.
  The logs were clean. All 12 regular camera poses,
  fields of view and conditions matched the originals.
* **Independent cameras.** For the reverse pair, use `cameraPose` with
  `['vineReverse', -10.8, 0, 11.8, -8.4, 1.75, 13.23]` at 78° horizontal field of view,
  then apply [clayView](../../tools/qa/map_inspection.mjs) to that view last.
  The earlier [cross-court check](orchard/review/courtAcross-after.webp) uses
  `['courtAcross', -15, 0, 1, 14, 2, .7]` at 95°. The floor, standing capsule and
  navigation checks covered all 14 distinct camera positions. Job
  `1797449037376` caught the floating houses. The court view (`1797449458237`)
  predates the horizon fix, verified in `1797449732809`. Job `1797450034792`
  supplied the matched colour and clay views of the reverse side.
  The [horizon test](../../tools/qa/orchard_horizon.test.mjs) also passed
  128 sightlines from each end of the loft.
* **Routes.** Run `node tools/qa/map_routes.test.mjs orchard --all-starts`.
  The controller reached all three scoring areas from each of the 16 home pads.
  It also traversed both staircases, three arches and the [three lanes](orchard.svg)
  in both directions. The southern boundary resisted sprint jumps and automatic mantles.
  The first check flagged stale visibility data. Both visibility and navigation
  checks passed after the rebuild.
* **Cost.** Run `node tools/qa/map_detail.mjs --profile orchard`. The detail renderer
  still uses six batches, and all detail normals passed. Across 20 views, the
  test verified all 1,748,389 triangle rejections against the camera frusta. The
  captures used Chromium with SwiftShader, so these are workload measurements.
  Hardware frame times remain unmeasured.

| Measurement | Before | Revised |
| --- | ---: | ---: |
| Static level meshes | 44 | 45 |
| Static triangles before culling | 304,564 | 281,591 |
| Unique static buffer bytes | 13,095,336 | 14,592,828 |
| Detail triangles included above | 138,148 | 162,323 |
| Detail triangles submitted across 20 views | 1,413,142 | 1,498,071 |
| Draw calls across the 12 regular cameras, min–max | 55–74 | 57–76 |

The [fruit shader](../../src/world/maps/OrchardFruit.js) computes a sphere at
each berry position. This removed 102,600 static triangles and 1,586,880 bytes
from the previous trial. It adds work per pixel, so the triangle reduction
alone cannot establish a frame rate gain.

Separate from geometry, the foliage and valley WebPs add 1,734,792 encoded bytes.
The review screenshots and concept images are documentation only.
