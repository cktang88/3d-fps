# Motion from the player's point of view

I checked **37 standing positions across six maps**, with two game frames per
position. For each pair I picked a fixed landmark, followed the moving part
and checked its support from another angle. The gallery shows one pair
per map and a second weather condition at Tideway. Times are seconds on
the game's scenery clock.

See also [how the maps sound and move](AMBIENCE.md) and the
[independent listening review](PLACE_AUDIO_REVIEW.md).

## Caldera

| 0.40 s | 0.90 s |
| --- | --- |
| ![Yellow blade tip on the right of the cooler](life/caldera-cooling-a.webp) | ![Yellow tip below and left of the hub](life/caldera-cooling-b.webp) |

In `cooling`, follow the yellow tip behind the three black rings. The silver
crossbars, centre bolt and FLASH UNIT sign hold still. The slant view in
`drum` checks the layers. The [cooler dimensions](../../src/world/maps/CalderaDetail.js)
and [blade profile](../../src/world/FanBank.js) leave 15 mm behind the blades,
25 mm to the front bars and 14 mm to the side posts.

I checked the larger tunnel fans from the corridor in `boiler`, close to
the east unit in `extractor` and across the west bank in `return`. A bright
reflection catches the lower blades on the west side. The spaces between the
blades still change behind the fixed wires.

## Depot

| 0.40 s | 1.45 s |
| --- | --- |
| ![Hook left of its pivot between A3 and B3 with ceiling fan at upper right](life/depot-warehouse-a.webp) | ![Hook right of its pivot and fan tips shifted against the roof](life/depot-warehouse-b.webp) |

In `warehouse`, use the window grid to track the yellow block and the light
at upper right to track the fan. At `hook` the ropes and block swing together
below a fixed drum. For a 1.10 m suspension, the
[small-angle pendulum estimate](https://openstax.org/books/university-physics-volume-1/pages/15-4-pendulums)
gives a period of about 2.10 s. The two frames are half a period apart.

The close views `downwash` and `opposite` show both rotors clearing their
supports. From `catwalk` the far blade tips trace a thin line above door 07.
The first close pass showed compressed streaks on the block and narrow blade
tips. The revised metal texture follows each part at a consistent scale.
At `rearac`, the office condenser blades turn behind the grille.

## Keel

| 0.40 s | 1.15 s |
| --- | --- |
| ![Winch winding with the gold spoke near the top of the right flange](life/keel-winch-a.webp) | ![Gold spoke farther left while the bearing bolts stay put](life/keel-winch-b.webp) |

In `winch`, compare the gold spoke and cable winding against the red bearing
housing. The first drum extended through a solid deck. The
[revised tray](../../src/world/maps/keel.js) leaves 96 mm below the rim and
28 mm beside the outermost [spokes](../../src/world/maps/KeelDetail.js).
I checked the spoke path at the bearing in `winchend` and on the second drum
in `millside`.

The west hook appears to cross another cable in `westhook`. Moving to
`broadside` reveals the separation. At `easthook` the opposite block swings
with its own ropes. The ridge used to hide the distant lower block in
`gantry`. With a shorter drop the trolley, both ropes and the whole block
travel together above the ice.

## Orchard

| 0.40 s | 1.05 s |
| --- | --- |
| ![Two estate flags with pronounced crests at different points](life/orchard-estateflag-a.webp) | ![Near flag curling up at the tip while the far flag curls down](life/orchard-estateflag-b.webp) |

The 44° inspection view `estateflag` shows the print following each fold
and the leading edge held to the pole. The two free corners take different
shapes in the same breeze. In the 95° `chateau` view, the flag still changes
silhouette above the arches. The `olive` close-up shows leaf tips moving
against the sky while the trunk holds its position. In `arbour` and
`grapevine`, the changing gaps between leaves are easiest to see against the
brick. The posts, stems and grape bunches remain steady.

## Tideway

| Rain at dusk · 0.40 s | Rain at dusk · 0.90 s |
| --- | --- |
| ![Tram blades splayed outward over the two panes](life/tideway-wipers-a.webp) | ![Blades approach the centre divider with both pivots fixed](life/tideway-wipers-b.webp) |

| Clear at dusk · 0.40 s | Clear at dusk · 0.90 s |
| --- | --- |
| ![Tram blades parked at the outer corners on dry glass](life/tideway-wipers-clear-a.webp) | ![Blades still parked half a second later](life/tideway-wipers-clear-b.webp) |

In `wipers` on tram 2741 and `platform` on 2716, the lower pivots hold still
while the tips approach opposite edges of their panes. Originally the same
drops were visible through each sweep. In the rain pair, look just to the
left of the central divider. Drops disappear as the blade crosses and
[the glass shader](../../src/world/maps/TidewayDetail.js) fades them back
according to the time since the last pass. Both dry views show clear
glass and parked blades. The [weather test](../../tools/qa/harbour_motion.test.mjs)
also checks the parked position in mist.

As a check on the dry result, I compared the original PNGs in a 530 × 308
pixel rectangle starting at (215, 132) over the windscreen of tram 2741.
In rain, 19,177 pixels changed by more than 24 levels in at least one
8-bit RGB channel. In clear weather, none exceeded that threshold.

The blue-black rings in `extractors` originally lacked supports. The
oblique `duct` retake shows posts and crossbars securing them above the
rotors. In `clock`, the red second hand advances one tick past twelve.
Through the glass in `harbour`, a yellow marker dips and leans as the
reflected porthole lights break up around it. The hull stays in place.

## Saffron

| 0.40 s | 1.05 s |
| --- | --- |
| ![Low central fold of the striped awning above its wooden frame](life/saffron-valance-a.webp) | ![Central fold and tassels lifted by the breeze](life/saffron-valance-b.webp) |

In `valance`, watch the centre tassels relative to the wooden crosspiece.
The first pass left a gap between a tassel and the moving hem. I checked
the repaired joins here and on the shaded side in `backhem`. The hanging
textile in `rug` now clears the beam that cut through it.

From `tower` the fountain, palm and awning all move within the square.
At `jets`, a new stone lip surrounds the raised water surface. The streams
land inside it with spray and rings at their impact points. In `festival`
some pennants turn edge-on as others open out along the wire. In `palm`
the frond tips travel farther than their bases. At `ac` the wall-mounted
fan turns behind the vertical wires.

## Real-world comparisons

I inspected these references for the way parts fit and move. The links
open the creators' pages on Wikimedia Commons. Only game captures appear
in the gallery.

| Reference | What to compare |
| --- | --- |
| [Guarded fan](https://commons.wikimedia.org/wiki/File:Hatari_18_inch_fan.jpg) by Peachyo · [Shop ceiling fan](https://commons.wikimedia.org/wiki/File:Big_Ass_Fan_at_a_shop_in_Sydney_April_2018.jpg) by Nick-D | The first has a stationary wire face in front of the swept blades. The second hangs below the truss with room for the entire sweep. |
| [Bridge crane](https://commons.wikimedia.org/wiki/File:Bridge_Crane_with_Wire_Rope_Hoist.jpg) by Rvancopp · [Trawler winch](https://commons.wikimedia.org/wiki/File:Treuil_de_traction_et_timonerie_d%27un_chalutier.jpg) by Jean-Pierre Bazard | Follow the ropes from the carriage to the smaller lower block. On the winch, trace the wound cable between the end plates above its support frame. |
| [Tram](https://commons.wikimedia.org/wiki/File:V3A_039_on_line_21_on_Calea_Mo%C8%99ilor.jpg) by TrainSimFan · [Wiper linkage](https://commons.wikimedia.org/wiki/File:Windscreen_Wiper.gif) by Kemmi | Locate the lower pivots, then compare the long arcs traced by the blade tips. |
| [Channel marker](https://commons.wikimedia.org/wiki/File:Canbuoy11.jpg) by Melongrower · [Aix fountain](https://commons.wikimedia.org/wiki/File:Fish_fountain_in_Hotel_Du_Caumont_Aix.jpg) by FrogsLegs71 | The float sits partly below the surface. The fountain catches a stream in a basin with a raised lip. |
| [Flags](https://commons.wikimedia.org/wiki/File:United_Nations_Flags_-_cropped.jpg) by Tom Page · [Eridge bunting](https://commons.wikimedia.org/wiki/File:NSE_Eridge-Edenbridge_celebrations_%281988%29_14.JPG) by Lamberhurst | One wind produces different folds on neighbouring flags. The line sags between supports, with each pennant held along its upper edge. |

## Replay

Start [the shared Chromium runner](../../tools/README.md) once. From the
project root, choose the full set or a selection.

```sh
node tools/qa/map_life.mjs
node tools/qa/map_life.mjs --only=winch,winchend,millside keel
node tools/qa/map_life.mjs --weather=rain --only=wipers,platform tideway
node tools/qa/map_life.mjs --weather=clear --only=wipers,platform tideway
```

Omitting `--weather` keeps the map's preview conditions. Selecting `rain`,
`clear` or `mist` applies the game's match conditions at dusk on Tideway
and in daylight elsewhere.

The [camera list](../../tools/qa/map_life.mjs) records feet, aim, horizontal
field of view and the interval in 50 ms simulation ticks. Each job saves
pairs of PNGs and `result.json` in `tools/qa/results/<id>/`. The script
checks standing clearance and floor height, then rejects mismatched camera
poses or clock times. I also checked nearby navigation polygons for all 37
poses. The `submitted` field records which moving groups reached the main
camera draw. A draw can be hidden behind another object. Shader-only motion
such as Orchard's needs visual inspection.

I used Chromium with SwiftShader at native 960 × 540, Medium, upscaling
off. The game rendered the level before the match, without bots, HUD or
view model. The gallery uses full-frame WebP copies. The clock starts each
pair at 0.40 s. Rain streaks and airborne particles can vary between runs.
The pairs show changes at those instants. They cannot establish continuous
motion, frame rate or the direction of a fast repeating rotor.
