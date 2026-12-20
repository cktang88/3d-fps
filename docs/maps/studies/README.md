# Six location studies

Each study starts with an unaltered game frame and real-world photographs of the materials, equipment and buildings. The generated image is an art reference. All revised views are captures from the playable 3D maps.

[Reusable photography brief](PROMPT.md) · [Image template](template.txt) · [Implementation assignment](implementation.txt) · [Independent review brief](judge.txt) · [Walking routes](../LANES.md)

The **source** is the exact frame used for image generation. Main advanced during the study, including a major rebuild of Tideway. The **before** frames come from a separate snapshot of [the updated baseline](https://github.com/cktang88/3d-fps/tree/1ab2fc1) so earlier improvements stay out of the comparison. The generated photo of the ticket office still shows the old terminal in daylight. The playable port now uses rain at night.

Open [compare.html](../compare.html#studies/depot) from a local checkout to slide between versions. Choose **Show AI target** for a comparison against the reference. Double-click a feature to magnify both sides at the same point. On GitHub, follow the individual image links below.

**Left to right** · Earlier game, generated photograph, revised game. From top to bottom the rows show Depot, Caldera, Orchard, Tideway, Keel and Saffron. The camera in the middle column can drift. Only the outer columns share exact player poses.

![Six locations with the photographic target between the two game captures](comparison.webp)

## Locations

| Field notes and real photos | Source | Generated target | Exact instruction | Game before | Game after |
| --- | --- | --- | --- | --- | --- |
| [Depot · East receiving lane](depot/) | [Source](depot/source.png) | [Target](depot/target.webp) | [Prompt](depot/prompt.txt) | [Before](depot/before.png) | [After](depot/after.png) |
| [Caldera · Cooling trench](caldera/) | [Source](caldera/source.png) | [Target](caldera/target.webp) | [Prompt](caldera/prompt.txt) | [Before](caldera/before.png) | [After](caldera/after.png) |
| [Orchard · Press court](orchard/) | [Source](orchard/source.png) | [Target](orchard/target.webp) | [Prompt](orchard/prompt.txt) | [Before](orchard/before.png) | [After](orchard/after.png) |
| [Saffron · Fountain court](saffron/) | [Source](saffron/source.png) | [Target](saffron/target.webp) | [Prompt](saffron/prompt.txt) | [Before](saffron/before.png) | [After](saffron/after.png) |
| [Keel · Crew entrance](keel/) | [Source](keel/source.png) | [Target](keel/target.webp) | [Prompt](keel/prompt.txt) | [Before](keel/before.png) | [After](keel/after.png) |
| [Tideway · Ticket office](tideway/) | [Source](tideway/source.png) | [Target](tideway/target.webp) | [Prompt](tideway/prompt.txt) | [Before](tideway/before.png) | [After](tideway/after.png) |

## What changed after the first review

- **Depot** splits the west approach around the transfer container. The east markings turn before the tyre stack. The lamp, its electrical cutout and its collision body moved from the middle of the loading lane to the B2 jamb. The new route around the tyre stacks matches their collision boxes.
- **Caldera** has a narrower reflection along the drain, a lighter wire guard and pipe shoes that meet their supports. The cable runs now terminate in glands in the skirt of the cabinet. Painted lines follow the walk around the pump block and mark the maintenance bays. Route letters now match the overhead plan.
- **Orchard** brings the sky back into the window panes. The oak gate dries unevenly above its lower strap. A helical screw compresses the basket and the press tray opens into a spill channel.
- **Saffron** replaces a diamond-shaped patch of exposed brick with a chipped edge and smaller patches of clay. Reflections follow the wet paving joints around the fountain. The stall canopies now meet their battens. A shelf of preserves ties the fruit display to the booth. Solid timber shutters close off the pottery workshops.
- **Keel** confines the strongest wet sheen to the entrances and breaks up the edge of the slush. Open louvres, wall mounts and a flanged valve make the utility wall easier to read. The protective screens still close the long sight lines through the doors.
- **Tideway** adds warm, furnished recesses behind the ticket windows and individual split-flap cells across the departures boards. A later review caught two misleading boarding signs. The window numbers now identify Sales and Changes. The tram street has continuous stone mouldings through the corners.

## Independent review

Each reviewer saw the four game views, route plan, generated reference and real-world photographs for one map. **Similarity** measures the primary view against the generated target. **Realism** covers the entire four-view set. These are subjective scores from independent reviewers, with no automated similarity metric. The [rubric](judge.txt) requires 10 in both columns plus clear routes. All six remain open.

| Map | Similarity / 10 | Realism / 10 | What still gives the scene away |
| --- | ---: | ---: | --- |
| Depot | 8 | 6.5 | Even grooves and dull pipe jackets at East Bay. Dispatch and Repair have too little light spill around windows and fixtures. |
| Caldera | 8.5 | 6.5 | Flat darkness behind the cooling grille. The boiler lane still appears to meet a pipe bank before the turn. |
| Orchard | 8 | 6.8 | The lower windows pick up the walls but miss the timber press. The change in wood tone at the centre of the door is too abrupt. |
| Tideway | 7 | 7 | The exterior canopy masks part of the ticket sign. A poster narrows the view of Arrivals. Booth glazing needs a faint reflection of the hall. |
| Keel | 8 | 6 | Smooth snow wedges, a thin valve and broad threshold highlights. Keep the blast screens for spawn protection despite the open vista in the target. |
| Saffron | 8 | 6 | Weak shade under balconies and around the fountain bowl. A vertical plaster seam and regular gaps in the stall boards stand out. |

## Route and render checks

- All 59 route tests passed, including 288 player walks to rotating objectives. The lane and overhead plan checks passed. Depot's new test walks the cleared 30 m strip in both directions, then walks into the relocated base. A change to the navigation mesh exposed a blocked Courtyard approach. Generating navigation geometry for every physical tyre stack fixed that route.
- Depot passed 54 bot runs at 60 Hz. A 1 m sight-line scan of 10,764 floor samples found no exposure beyond 55 m for any of the 16 team pads. These results cover the sampled positions and poses.
- The extended surface check found zero visible overlapping pairs in the sampled views of Depot, Caldera, Orchard, Keel and Saffron. **Tideway still fails.** Across 237 eye positions, an early audit reported 4,370 candidate triangle pairs with 22.92 m² of summed overlap. After repairs, 2,772 pairs with 3.53 m² remained. This sum can count the same patch more than once. It does not measure visible flicker. Start the next check beside the quay approach and tram doors.
- The 24 matched frames totalled 3,306 draw calls before and 3,331 after. Orchard’s entry had the largest increase, from 81 to 92. On software renderers the Tideway reflection atlas now takes 12 MiB instead of 48 MiB. Hardware keeps its original resolution. These numbers describe different costs and say little about sustained frame rate.

## Viewing conditions

The comparisons use 832 × 468 Chromium captures on Mesa llvmpipe at Medium, a 95° horizontal field of view, fixed render resolution and no upscaling. The five daylight studies use clear weather. Tideway enforces its own night lighting. The primary views are PNGs. The other approaches are quality-87 WebP exports. One frame's draw count cannot establish the frame rate or worst-case performance of a match.

All 24 final pairs passed strict camera, resolution, backend and capture checks. Some earlier browser jobs timed out during readback. The trial links record only the first framing and are excluded from the measured comparisons. Depot's final navigation-only correction followed the retake. It changed movement and the overhead plan without moving any visible object.

## Four standing views per map

Each pair links to the original size. **Draws** shows the renderer’s reported calls for that frame before and after. **First pass** records the primary view that informed the revisions.

### Depot

[First pass](depot/trial.webp) · [Comparison](../compare.html#studies/depot) · [Research and prompt](depot/README.md)

| Camera | Before | After | Draws |
| --- | --- | --- | --- |
| eastBay | [![eastBay before](depot/before.png)](depot/before.png) | [![eastBay after](depot/after.png)](depot/after.png) | 150 → 149 |
| westBay | [![westBay before](depot/westBay-before.webp)](depot/westBay-before.webp) | [![westBay after](depot/westBay-after.webp)](depot/westBay-after.webp) | 179 → 179 |
| dispatch | [![dispatch before](depot/dispatch-before.webp)](depot/dispatch-before.webp) | [![dispatch after](depot/dispatch-after.webp)](depot/dispatch-after.webp) | 184 → 187 |
| repair | [![repair before](depot/repair-before.webp)](depot/repair-before.webp) | [![repair after](depot/repair-after.webp)](depot/repair-after.webp) | 170 → 170 |

### Caldera

[First pass](caldera/trial.webp) · [Comparison](../compare.html#studies/caldera) · [Research and prompt](caldera/README.md)

| Camera | Before | After | Draws |
| --- | --- | --- | --- |
| ravine | [![ravine before](caldera/before.png)](caldera/before.png) | [![ravine after](caldera/after.png)](caldera/after.png) | 120 → 121 |
| intake | [![intake before](caldera/intake-before.webp)](caldera/intake-before.webp) | [![intake after](caldera/intake-after.webp)](caldera/intake-after.webp) | 91 → 91 |
| transfer | [![transfer before](caldera/transfer-before.webp)](caldera/transfer-before.webp) | [![transfer after](caldera/transfer-after.webp)](caldera/transfer-after.webp) | 107 → 107 |
| boilerReturn | [![boilerReturn before](caldera/boilerReturn-before.webp)](caldera/boilerReturn-before.webp) | [![boilerReturn after](caldera/boilerReturn-after.webp)](caldera/boilerReturn-after.webp) | 82 → 82 |

### Orchard

[First pass](orchard/trial.webp) · [Comparison](../compare.html#studies/orchard) · [Research and prompt](orchard/README.md)

| Camera | Before | After | Draws |
| --- | --- | --- | --- |
| pressCourt | [![pressCourt before](orchard/before.png)](orchard/before.png) | [![pressCourt after](orchard/after.png)](orchard/after.png) | 85 → 85 |
| vineFront | [![vineFront before](orchard/vineFront-before.webp)](orchard/vineFront-before.webp) | [![vineFront after](orchard/vineFront-after.webp)](orchard/vineFront-after.webp) | 89 → 89 |
| entry | [![entry before](orchard/entry-before.webp)](orchard/entry-before.webp) | [![entry after](orchard/entry-after.webp)](orchard/entry-after.webp) | 81 → 92 |
| eastTurn | [![eastTurn before](orchard/eastTurn-before.webp)](orchard/eastTurn-before.webp) | [![eastTurn after](orchard/eastTurn-after.webp)](orchard/eastTurn-after.webp) | 91 → 92 |

### Tideway

[First pass](tideway/trial.webp) · [Comparison](../compare.html#studies/tideway) · [Research and prompt](tideway/README.md)

| Camera | Before | After | Draws |
| --- | --- | --- | --- |
| ticketoffice | [![ticketoffice before](tideway/before.png)](tideway/before.png) | [![ticketoffice after](tideway/after.png)](tideway/after.png) | 290 → 291 |
| ticketexit | [![ticketexit before](tideway/ticketexit-before.webp)](tideway/ticketexit-before.webp) | [![ticketexit after](tideway/ticketexit-after.webp)](tideway/ticketexit-after.webp) | 242 → 243 |
| uppertransfer | [![uppertransfer before](tideway/uppertransfer-before.webp)](tideway/uppertransfer-before.webp) | [![uppertransfer after](tideway/uppertransfer-after.webp)](tideway/uppertransfer-after.webp) | 241 → 242 |
| westticket | [![westticket before](tideway/westticket-before.webp)](tideway/westticket-before.webp) | [![westticket after](tideway/westticket-after.webp)](tideway/westticket-after.webp) | 317 → 317 |

### Keel

[First pass](keel/trial.webp) · [Comparison](../compare.html#studies/keel) · [Research and prompt](keel/README.md)

| Camera | Before | After | Draws |
| --- | --- | --- | --- |
| crew | [![crew before](keel/before.png)](keel/before.png) | [![crew after](keel/after.png)](keel/after.png) | 99 → 99 |
| deckentry | [![deckentry before](keel/deckentry-before.webp)](keel/deckentry-before.webp) | [![deckentry after](keel/deckentry-after.webp)](keel/deckentry-after.webp) | 89 → 90 |
| annex | [![annex before](keel/annex-before.webp)](keel/annex-before.webp) | [![annex after](keel/annex-after.webp)](keel/annex-after.webp) | 137 → 139 |
| ridge | [![ridge before](keel/ridge-before.webp)](keel/ridge-before.webp) | [![ridge after](keel/ridge-after.webp)](keel/ridge-after.webp) | 75 → 75 |

### Saffron

[First pass](saffron/trial.webp) · [Comparison](../compare.html#studies/saffron) · [Research and prompt](saffron/README.md)

| Camera | Before | After | Draws |
| --- | --- | --- | --- |
| arcTurn | [![arcTurn before](saffron/before.png)](saffron/before.png) | [![arcTurn after](saffron/after.png)](saffron/after.png) | 119 → 118 |
| coveredArcade | [![coveredArcade before](saffron/coveredArcade-before.webp)](saffron/coveredArcade-before.webp) | [![coveredArcade after](saffron/coveredArcade-after.webp)](saffron/coveredArcade-after.webp) | 103 → 105 |
| westBend | [![westBend before](saffron/westBend-before.webp)](saffron/westBend-before.webp) | [![westBend after](saffron/westBend-after.webp)](saffron/westBend-after.webp) | 85 → 86 |
| teamCourt | [![teamCourt before](saffron/teamCourt-before.webp)](saffron/teamCourt-before.webp) | [![teamCourt after](saffron/teamCourt-after.webp)](saffron/teamCourt-after.webp) | 80 → 82 |
