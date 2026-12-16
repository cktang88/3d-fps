# Independent review at player height

**All six maps improved. None yet looks photographic across the full set of views.** I compared the game with 24 AI-generated photographic targets, independently of the artists. I checked both entrances, a route and a close or reverse angle on each map. After reporting defects I reviewed the retakes at 1088 × 612 on Medium in Chromium with SwiftShader.

**Improvement** requires a visible gain at the same camera position that holds up from another angle. **Photo match** needs rework if lighting, materials or construction still break the illusion at normal viewing size. Some targets use an earlier, wider view. Each map heading links to the captures and instructions for repeating the checks.

## [Orchard](ORCHARD_PHOTO.md)

**Improvement PASS · Photo match REWORK.** Bark follows both forks in `olive`. Vines cast shadows beside CELLAR in [`eastSpawn`](orchard/photo/eastSpawn.webp) and over the counter in `harvest`. The dusty bloom on grapes is visible from the [front](orchard/photo/grapevine.webp) and [back](orchard/photo/vineReverse.webp) of the trellis. Its horizontal rail stays dark across the frame, missing the [target’s](references/orchard/grapevine.webp) patches of sunlight on weathered wood.

## [Caldera](CALDERA_PHOTO.md)

**Improvement PASS · Photo match REWORK.** The two starts have distinct gauges and controls. Fan bolts in `drum` stand out against duller steel. Light catches the yellow rail in [`gallery`](caldera/photo/gallery-after.webp) and breaks up on the concrete in [`turbines`](caldera/photo/turbines-after.webp). The overhead pipes still look almost black. In the [target](references/caldera/gallery.webp) blue reflections run the length of each pipe and pick out the bolts on its clamps.

## [Depot](DEPOT_PHOTO.md)

**Improvement PASS · Photo match REWORK.** Finer rain leaves the container doors clear at `eastcourt`. Light breaks up along the [`warehouse`](depot/photo/warehouse-after.webp) aisle. The pallet slats in [`cartons`](depot/photo/cartons.webp) are now visible, though the load lacks the [target’s](references/depot/warehouse.webp) straps and glossy wrapping. At [`westSpawn`](depot/photo/westSpawn-after.webp) the puddle reflects the distant pylon where the [near wall and sign](references/depot/westSpawn.webp) should appear.

## [Keel](KEEL_PHOTO.md)

**Improvement PASS · Photo match REWORK.** I rejected the first retake because a shader error hid the deck. Later shots restored the ground and showed clear MILL and ICEWAY signs. Deep splits separate glacier slabs in [`ridge`](keel/photo/ridge-after.webp) and the [clay view](keel/photo/ridge-clay.webp). Fine cracks taper in [`northshore`](keel/photo/northshore-after.webp). The [target](references/keel/ridge.webp) has more translucent ice and a reflection of the red container in the meltwater.

## [Saffron](SAFFRON_PHOTO.md)

**Improvement PASS · Photo match REWORK.** Plaster breaks unevenly around exposed brick in `westSpawn`. The bell clears the sill in `tower`. Light now glints on the citrus in [`stalls`](saffron/photo/stalls-after.webp) without a seam across the lemon. The awnings gather unevenly, but the courtyard beyond [`arcade`](saffron/photo/arcade-after.webp) still looks hazy. In the [target](references/saffron/arcade.webp) a bright pool of sunlight catches the wet cobbles.

## [Tideway](TIDEWAY_PHOTO.md)

**Improvement PASS · Photo match REWORK.** The timetable and route map distinguish the entrances. Cabin windows have depth at `ferryStep`. New lamps light the station approach and reflections spread across wet tiles in [`tram`](tideway/photo/tram-after.webp) and [`outertram`](tideway/photo/outertram.webp). A hard horizontal shadow still cuts across the station wall. Rain glints on the tram roof and door handles in the [target](references/tideway/tram.webp). Those surfaces look dry in the game.

## Capture and route checks

The final retakes had clean browser logs. The original Tideway [`ferry`](tideway/photo/ferry-after.webp) camera is too close to a cargo plinth for a standing player. I used it to compare framing and checked the stairs from [`ferryStep`](tideway/photo/ferryStep.webp), 45 cm away, where the player fits.

I checked the controller logs separately. All 57 route tests passed, including 288 walks to rotating objectives across six maps. The five smaller maps recorded 64 doorways crossed both ways. Depot also passed four navigation and visibility checks. These software captures do not measure hardware frame times.
