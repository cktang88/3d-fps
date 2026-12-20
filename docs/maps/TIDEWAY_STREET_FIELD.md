# Tideway street and shop windows

Start at the west ticket window, walk to the tram, follow the boarding kerb
past the shops and look back across the rails. At 20:12 a passenger should
be able to find a ticket machine, choose the right platform and tell which
shops still trade. The street has to make sense at pavement height and at
a shallow angle through wet glass.

See the [terminal](TIDEWAY_FIELD.md), [harbour](TIDEWAY_HARBOUR_FIELD.md),
[plan](tideway.svg), [earlier generated targets](TIDEWAY_PHOTO.md) and
[graphics source review](../GRAPHICS_COLLECTION.md).

## Checklist

- [x] Compare real facades, street-running trams, ticket windows and night lighting.
- [x] Trace visible surface conflicts to the builders in [TidewayStreet.js](../../src/world/maps/TidewayStreet.js).
- [x] Check where water runs, which parts carry weight and where customers and staff could stand.
- [x] Read the exterior timetable, route strip, machine, booth and shop notices together.
- [x] Compare the energy thrown by lit signs and pendants with the actual luminous areas.
- [x] Check six candidate standing positions against collision and floor heights.
- [x] Inspect all six rendered views at 1088 × 612, including the street, checkout and ticket information.
- [ ] Retake the shop checkout and the booth after the close review.

The arriving tram shows 3 Junction and car 2741. Its destination strip is
distinct against the cab, with median display luma 44.7 and 95th percentile
232.9 across the strip. The cab glass is much darker at 30.0 and 57.5.
The roof lamps, tactile kerb, wet rail and the drain each have a distinct
highlight width. The platform case and booth agree on stops and fares.
Looking through the glass at the counter still revealed a plain red cylinder
and repeating coloured blocks where the eye expects a label, slots and
recognisable packets. In the closed booth the same shelf pattern looked
like a domestic bookcase. Check these from a customer and clerk position.

## Photographic checks

| Evidence | What to look for on the walk |
| --- | --- |
| [Leadenhall Market](https://polyhaven.com/a/leadenhall_market) | The door pull fastens to the stile. Small gold lettering, a warm lantern reflected above the door and the darker room beyond all occupy different depths. Look along the shop glass to see if the handle, sticker and reflection slide past one another correctly. |
| [Modern Evening Street](https://polyhaven.com/a/modern_evening_street) | Mortar, slab faces, kerb joints and dirt at the edge have different scales. The wall gets darker beside the foot of a post. Follow a gutter through a change of slope. |
| [Dresden Station Night](https://polyhaven.com/a/dresden_station_night) and [Metro Vijzelgracht](https://polyhaven.com/a/metro_vijzelgracht) | Pools below lamps have an identifiable source. A polished floor can carry long highlights across several slabs while the platform centre stays quiet. Check for a bright patch above an opaque shade and for an entire wall glowing from a small display. |
| [Lyon tram](https://commons.wikimedia.org/wiki/File:Tram_lyon_04.jpg), [Hong Kong stop](https://commons.wikimedia.org/wiki/File:HK_SW_Tram_Station_60421.jpg) and [Etihad Campus arrivals](https://commons.wikimedia.org/wiki/File:Etihad_Campus_Metrolink_station_train_arrival_time_2023.jpg) | Destination and route number occupy a small part of the car. Check the same destination behind the windscreen, on the platform and inside the saloon. |
| [Nuoro](https://commons.wikimedia.org/wiki/File:Biglietterie_autostazione_ARST_Nuoro.jpg) and [Plymouth](https://commons.wikimedia.org/wiki/File:2016_at_Plymouth_Coach_Station_-_ticket_office.JPG) | At a closed window the grille, opening hours and nearby machine explain where to go next. The passenger should read the notice without looking through the transaction grille. |

The panorama comparisons use perspective views projected from the 8192 × 4096
tonemapped photographs at 1088 × 612. For a detail check, take display luma
Y′ = 0.2126 R + 0.7152 G + 0.0722 B on the 8-bit image. Blur the whole
image by a Gaussian of σ = 1.1 pixels. Measure the median absolute difference
from the original inside a crop. A paving slab in Modern Evening Street gave
6.16 code values, a patch of stone in the Leadenhall gutter 3.61 and a worn
platform surface at Dresden 0.97. This range argues for leaving
polished and worn areas quieter than textured slabs. Distance, illumination,
exposure, rain and camera processing differ between the photographs.

## Walking the frontage

**At the kerb.** The raised boarding area falls to the 120 mm pavement at
1 in 12. Its sandwich board has a common hinge, two 860 mm leaves and
retaining chains. Each side solves its angle against the local pavement
height. At the current placement the two angles differ by about 9.5° in
magnitude. Equal angles left one foot in the air. In the channel, each
leaf now rests on a specific stone top. Of 90 seeded candidates, 43 land
on the 536 setts. This keeps the grates and joints clear and avoids a
second layer of leaves in the same place.

**At a doorway.** Each recess is 1.04 × 0.75 m. The field tiles now stop
at the jambs and leave the mosaic visible. The 0.90 × 2.32 m leaf has a
lining above it and the pull fastens to the frame. Stickers stand 1 mm off
the pane. Steel uprights run through, with the horizontal bars cut to
their clear span. Meeting shopfronts share a party line. End caps are
reserved for exposed edges and the coping flashing turns the corner.

**At no. 47, the laundry.** The bench ends before the door. Its seat is
476 mm above the tiles. The washers sit on rubber pads with a 45 mm
stacking kit below each dryer. A coin price list has a matching change
machine with display, note slot and return tray.

**At no. 45, Harbour Mart.** A 24-hour shop now posts the same hours on
its door. Extending this interior 240 mm to 2.84 m gives the cashier
840 mm behind the worktop and roughly 820 mm past the end of the island.
The worktop is 896 mm above the tile. Keys face the operator, the welcome
screen faces the queue and the card reader sits within reach. Trays
support the sweets. Newspapers have their own rack. The chiller pulls
return to their door stiles at both ends.

**At no. 43, the noodle counter.** Six 750 mm stools face a 1.056 m
counter. The centre spacing is about 917 mm, with 760 mm from the seat
edge to the glass. The curtain rail hangs inside the doorway. Three
pendants each serve a pair of places. The menu ends at the counter and
leaves the entrance free.

**At no. 37, the grill.** The food pans sit on a cabinet, with uprights
on the dry edge supporting the upper shelf and glass. The extractor is
over the hot spit and connects to a duct. The window shelf has brackets
on the mullions. The drinks display uses a second, narrower version of the
mart chiller.

These are sightline and construction checks on scenery behind glass. The
shops remain outside the playable route. The clearances are measurements
of the model and carry no building-code claim.

## Route and time

The [service data](../../src/world/maps/TidewayService.js) supplies the
booth hours, prices, stops, calling points and next tram. At 20:12 sales
have closed. A passenger can look for a machine, then platform A for
Junction via Palace and Victoria at 20:14. Platform B leads to Old Port
via East Bank at 20:21. Pier 06 is the interchange. The six-stop line
fits the inclined strip above the windows in the tram, with the network
map by the cab. A separate Harbour Junction on the wider map made the
old destination ambiguous.

A CPU canvas check of the 2048² street atlas found 64 disjoint cells.
Eighteen cells changed, including checkout and laundry screens, fares
and both menus. The new pictures reuse space from a shelf image that
the modelled shop shelves had superseded. The fridge stock and the room
windows retain their original pixels.

## Light and surface checks

The noodle shop had a single fill above the pendants and 740 mm off
their centre line. It cast light upward through the shades. Each shade
now has a downward source at 2.18 m, 25 mm below its luminous disk, with
intensity 1.4 and range 4.6 m. A local cosine and distance estimate at
the worktop centre gave 2.68 scene units for the old light and disks,
0.87 for the revised disks alone, 2.78 with the three fills and 4.56
when trying 2.7 per fill. These are estimates of incident light from
those fixtures before tone mapping.

The [emitter pass](../../src/world/Emitters.js) can sample the UV area of
each lit face and use the same vertex tint as its shader. The first
instrumented layout had 91 lit cards covering 77.32 m². Full-crop means
in linear light ranged from 0.014 for the noodle fascia and 0.020 for the
amber destination to 0.542 for the map and 0.672 for fares. The fixed
0.35 white estimate overstated dark signs and missed the colour of the
spill. Tests decode sRGB before averaging, apply the card tint and weight
by surface area. These values precede the material's 1.15 emission gain.
The first version of the sampler, with a regular 16 × 16 pattern, averaged
0.19755 against 0.20019 from the full crops. The dot matrix aliased with
the regular grid and measured only 0.012.

[GLSL Studies applies R₂ to subpixel offsets](https://github.com/gokayfem/glsl-studies/blob/fbd8580b87b6b29578f3a4a0f9249128a7de64c9/showcases/volume/fn-252-distanceFog.glsl#L241-L244).
Here, fold a two-dimensional R₂ sequence into a triangle by reflecting
samples across the diagonal. The same sequence visits the dark background
and the narrow bright dots without repeatedly landing between rows. A
comparison of regular, Halton, R₂ and golden-ratio sample patterns led to
576 samples per face at emitter extraction time. Rendering a frame adds
no sampling work for this measurement.

The final CPU canvas test includes the two separate chiller doors in
the grill, giving 92 lit cards, 184 sampled triangles and 77.24 m². The
sampled mean is 0.20012 versus a full-crop 0.20001. The amber display
rounds to 0.0202 with either method. The area-weighted mean of the
absolute error per card falls from 0.21057 with fixed white to 0.00132.
The largest contributions to the remaining error come from the grill
menu (+0.0044) and noodle menu (−0.0039). These are artwork measurements
from one CPU font rasteriser. Browser text rendering can change the
numbers. The screen appearance and local reflections need a separate
visual check.

A traced 30-eye scan originally found 199 visible triangle pairs directly
in Street and 10 more from its calls into the finish layer. Repairing
the joints revealed further clashes in a ceiling, a side lining and a
poster rail. The latest scan found zero visible pairs with a Street
caller. A construction check also found 22 inverted box dimensions in
the original linings, skirting and trim. All are now positive.

Run these from the repository root.

```sh
node --check src/world/maps/TidewayStreet.js
node tools/qa/map_overlap.mjs --visible tideway
```

The scan tests projected intersection area of at least 0.0001 m² and
plane separation within 0.05 mm. It reports unoccluded front-facing
pairs projecting to at least half a square pixel at a 1000 px focal
length. The result depends on the eyes sampled.

## Repeating the street inspection

These are player positions at foot level in metres with yaw and pitch in radians. Set rain,
1088 × 612, fixed native resolution, no upscaling, and the listed
horizontal field of view. Let each shot settle for eight frames.

| View | Feet (x, y, z) | Yaw | Pitch | Field |
| --- | --- | --- | --- | --- |
| Approach | 0, 0.02, 20.80 | −1.7521 | 0.0123 | 95° |
| Frontages | −7.62, 0.27, 23.52 | −2.2188 | 0.1506 | 91° |
| Checkout | −22.42, 0.14, 24.07 | 2.9860 | −0.3239 | 62° |
| Gully | −1.20, 0.02, 20.93 | −3.0327 | −0.7277 | 62° |
| West booth | −29.95, 0.02, 16.48 | 1.1850 | −0.0426 | 80° |
| Platform case | −0.90, 0.27, 16.30 | 1.0906 | −0.2197 | 94° |
