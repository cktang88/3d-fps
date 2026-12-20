# Depot · one shipment through the yard

Walk from the open yard into the two-storey office. Check the room from the driver's side of the counter, then look back from the keyboard. Take the staff stair, look for the same order upstairs, and follow it to the parcel shed. On the way out, check the sightline back through the glazing. [Floor plan](../depot-routes.svg) · [Lighting](../../tools/lighting/README.md) · [Review checklist](../FIDELITY.md)

## Evidence to look for

| Stop | Someone needs to | Evidence in the space |
| --- | --- | --- |
| Yard | Find the right door without crossing a loading lane twice | The room plate faces the approach. Rain stops at the canopy. Both braces meet brick beyond the window and jamb. One weatherproof light sits behind the fascia. |
| Check-in | Hand in a waybill and sign in | Blank arrival form, clip and pen within reach of the driver. Scanner faces the clerk. The clerk can read the register without showing it to the queue. Collection next door has pickup binders by surname. |
| Dispatch | Hold an unsafe movement | The register shows lot 024 held for switch 203 on the transfer line. Staff see the same hold on the noticeboard, control display and handover sheet. Follow the position of 203 to the second column of the wall diagram. |
| Control and radio | Read back the order | The desk radio is on yard channel 02. The handset rests in its cradle beside the channel log. The keys and speaker remain matte beside the illuminated display. |
| Records | Separate released paperwork from current work | The stamped copy belongs to 016, steel coils for the west yard. Drawers progress down a column, then to the operator's right. Archive binders separate the periods of the year. |
| Shipping 04 | Pack lot 165 on line 304 | Six of eight cartons of brass fittings have labels. The next label is NY-165-07. The clipboard carries the matching packing list and the thermal printer faces the worker. |
| Parcels 06 | Check the labels and move freight | The screen matches the desk. The documents below it give the route, the count and the hold. The rear lane connects to the other opening. Turn and check the vehicles' path back out. |

These are static records of one shift. The scene tells the story even if the player changes the sky. The displays, filing cabinets and radio are set dressing. Glass, vaults and the range use the game's existing interactions.

## Scale and use

The [desks](../../src/world/DepotOffice.js) have 780 mm seated and 990 mm standing surfaces. Four of ten jobs require a computer. A 531 × 284 mm display fits the desk with room for the keyboard, pointing device and clipboard. A cable goes from the back of the panel to the grommet and down to the computer. Follow the [power and data runs](../../src/world/DepotDispatch.js) from either side. The steel pedestal stands to the side. A geometry test places a 500 mm wide, 410 mm deep and 610 mm high envelope beneath the operator position and checks that the desk structure leaves it clear. The chair can park there.

The [paper atlas](../../src/world/DepotStationery.js) gives 76 drawers and 12 binders an individual index, across eight cabinet banks and three desks. Eleven forms use approximately A4 proportions. Printed labels and sheets receive the same daylight as their supports. The only self-lit images on these desks are displays. The yard panel and office diagrams share their line names, switch identifiers and crossover pattern. The [office tests](../../tools/qa/depot_office.test.mjs) check job assignments, orientation, the release stamp, document cuts and cupboard indexing.

## Real references and pixels

- [Antwerp North signal box](https://commons.wikimedia.org/wiki/File:Antwerpen_Noord_seinhuis.jpg) and [Bohumín dispatch](https://commons.wikimedia.org/wiki/File:Bohumin_US_20080803.jpg) show dark tracks, grouped indications and small stretches of active colour. The empty work surfaces allow a paper handoff. The screens don't all point down the aisle.
- [Operator desk](https://commons.wikimedia.org/wiki/File:PC-Arbeitsplatz_fast_horizontal.JPG), [marine radio](https://commons.wikimedia.org/wiki/File:Maritime_VHF_Sailor_type.jpg) and [bill of lading](https://commons.wikimedia.org/wiki/File:Connaissement_conteneur.JPG) informed the direction of reading, cable exits, cradle, legible field hierarchy and the distinction between a signature and a release stamp.
- [Modern loading dock](https://commons.wikimedia.org/wiki/File:Modern_loading_dock.jpg) and [empty warehouse](https://polyhaven.com/a/empty_warehouse_01) separate the height of a freight gate from a pedestrian door. White-hot daylight is concentrated at openings. Compare the narrow shadow under a lip to the wide falloff across the floor.
- A [typical 24 inch business display](https://www.dell.com/en-us/shop/dell-pro-24-plus-monitor-p2425h/apd/210-bmgh/monitors-monitor-accessories) has a matte IPS panel rated at 250 cd/m², a 0.2745 mm pitch and a wide viewing cone. [EIZO's gamma examples](https://www.eizo.com/library/basics/lcd_display_gamma/) show the change in dark tone separation when transfer functions differ. Here the canvas stores sRGB artwork. Three decodes that texture before lighting and the renderer maps the result for display once.

For one comparison, measure Y′ = 0.2126 R + 0.7152 G + 0.0722 B in 8-bit photo values. Coordinates below use the 2592 × 1944 Antwerp original, top left origin, last pixel excluded. The left and right edges of each rectangle are inside the bezel.

| Patch | Pixels (left, top) to (right, bottom) | p05 | p50 | p95 |
| --- | --- | ---: | ---: | ---: |
| Unlit panel | (2255, 840) to (2442, 1212) | 20 | 26 | 33 |
| Blue terminal | (1103, 676) to (1414, 826) | 45 | 50 | 147 |
| Track display at right | (1497, 763) to (1831, 1068) | 45 | 54 | 148 |
| Track display at left | (434, 567) to (613, 774) | 49 | 63 | 192 |
| Paper on desk | (627, 1388) to (944, 1460) | 196 | 207 | 214 |

A previous game capture at 1088 × 612, 60° horizontal, gave 18 / 59 / 228 at (348,274) to (761,433) in the dispatch terminal. The blacks read nearly as dark as the bezel and white glyphs shone above the rest of the desk. The revised material uses a dark dielectric face, roughness 0.345 and a separate emissive map. Emission rolls off with the viewing angle while room reflections remain visible. Gloss and gain are artistic choices. The reference and game have different illumination and exposure, so the numbers are checks on relative contrast, with no conversion to absolute light units.

## Checks to repeat

- [x] Inspect arrivals, working and reverse angles, the stair, the lower and upper doors and both ends of the parcel lane. Review close-ups of the printer, release copy, monitor, briefing sheets and switch display.
- [x] Check the normal controls through the doorway and up to the landing. Fire through the stair glazing. Compare the count of broken panes before and after the burst.
- [x] Exercise the material hook and the checks for records, paperwork, desk layout and seating.
- [ ] Inspect the updated archive, screen and counter faces at standing and lower eye heights. Compare rain, full daylight and the new camera profile.
- [ ] Recheck the baked lighting, visibility, collision and the final continuous walk.

```sh
node --test tools/qa/depot_office.test.mjs
node tools/qa/workplaces.mjs depot entrances canopy checkin clerk wayOut stairDoor topLanding
node tools/qa/workplaces.mjs depot monitor monitorSeated monitorSide control radio parcelBoard --zoom
node tools/qa/workplaces.mjs depot files logbook handover cup printing driverCopy power --zoom
node tools/qa/traverse.mjs checkin --stride=10
node tools/qa/traverse.mjs stairs --stride=10
node tools/qa/traverse.mjs breach --time=day --stride=8
```
