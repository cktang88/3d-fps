# Orchard planting at player height

Back to the [estate field notes](ORCHARD_FIELD.md). Review the olive on the
walk to the cellar, turn toward the trees above the press court, then walk
both sides of the vines. A player can stand close enough to follow a stalk
down to the soil and look back up through the canopy.

## Review checklist

- [x] Inspect the original 1920 × 1080 daylight `chateau` and `pressCourt`
  frames in run `1797764845140`. The large olive fork pinched the grain,
  cypresses had solid cores with shelves, and broad vine leaves hung across
  the wires. The dark inner crown and pale underside need distinct treatment.
- [x] Check leaf dimensions, trunk bends, roots, planting depth, canopy
  silhouette and the wind response at the wood.
- [x] Compare coverage in both directions at the vines and repeat the
  extended surface overlap check. Inspect the stem at the west olive.
- [ ] Inspect native daylight retakes and a moving approach after rebuilding
  lighting. Watch the far cypress tips for shimmer, the grape clusters in
  backlight and the silver edge of the olive against a bright wall.

## Physical references and measurements

| Reference | Evidence | Decision |
| --- | --- | --- |
| [NSW Flora, olive](https://plantnet.rbgsyd.nsw.gov.au/cgi-bin/NSWfl.pl?page=nswfl&lvl=sp&name=Olea~europaea) and [NC State photographs](https://plants.ces.ncsu.edu/plants/olea-europaea/) | Narrow blades, about 30–70 × 8–10 mm in cultivated olive, pale below. The mature trunk has multiple fluted shoulders. | Six olives keep their main planting points and ten terminal positions apiece. Small shoots branch out from real limbs. Estimated median blade size falls from 151 × 29 to 58 × 12 mm. |
| [NSW Flora, grapevine](https://plantnet.rbgsyd.nsw.gov.au/cgi-bin/NSWfl.pl?page=nswfl&lvl=sp&name=Vitis~vinifera) and [NC State photographs](https://plants.ces.ncsu.edu/plants/vitis-vinifera/) | Round, lobed blades typically measure 50–150 mm long. Tendrils and young shoots continue along the cane beyond the fruit. | Using length as a scale guide, median blade width falls from 244 to 125 mm. The 95th percentile still reaches 159 mm. Shoot origins share the bud and spur coordinates on the bending cane. All 58 hanging fruit clusters retain their positions. |
| [La Gavotte, near Marseille](https://www.conifers.org/cu/cu/s/sempervirens05.jpg), [Gymnosperm Database](https://www.conifers.org/cu/Cupressus_sempervirens.php) and [NC State cypress photographs](https://plants.ces.ncsu.edu/plants/cupressus-sempervirens/) | Two narrow crowns occupy about 210 × 850 and 75 × 585 pixels, giving width to height ratios of 0.25 and 0.13. | The second tree from the left in the press court goes from 0.36 to 0.25 using the 90th percentile of the occupied row widths divided by visible height. A tapered leader carries 132 upward sprays on each potted tree, 72 in open ground. Height varies by up to 3.3% and breadth by about 5%. |

The photographs inform form and scale. Camera exposure, cropping and
cultivar differ. In the original press court, a 37 × 151 px sample of
cypress at (699, 156) gave median sRGB (29, 30, 25). A 112 × 317 px patch
in the La Gavotte tree gave (27, 42, 40). Opening the solid middle allows
more variation within the tree. The photographs stay out of the game.

The game keeps the [generated branch atlas](ORCHARD_PHOTO.md). The blade
estimates transform six olive and four grape lengths from 627 px atlas
quadrants through each triangle's UV mapping. They sample representative
blades. Individual leaves differ and the largest ones still exceed the
botanical ranges. Each folded spray has two triangles. Its painted stem,
offset from the centre of the sheet, meets the modeled wood.

## Check where each plant bears

- The six olive beds have 2.25 m square bodies. The six grape beds are
  1.02 m deep and 4–6 m long with 29 stocks in total. A 136 mm stone lip
  surrounds the soil. Rays at all 48 sides measured 40 mm from the earth
  to the rim. All 12 backing probes hit the existing movement boxes 40 mm
  below the earth. The coping keeps its previous outside dimensions.
- The ground cover starts 7 mm below the surface. Fourteen stalks per group
  now spread over both axes, up to 100 mm to each side of the original line.
  Of 504 stalks under olives and 406 under vines, 66 and 47 pairs respectively
  had centres less than one 10 mm stem diameter apart. The closest centres
  now measure 26.75 and 26.74 mm. The tightest root clears stone by 5.5 mm.
  This resolved a 2.9 px² overlap near (−14.951, 0.879, 14.659) seen from
  `door6:1`. The repeated 198-eye check reported zero visible pairs.
- Eight 776 mm diameter pots carry trunks 52–65 mm across. All eight enter
  the soil by 37 mm. The first shoots start 161–206 mm above the soil.
  Vertical rays along all 46 cypress axes clear the slate roofs. The test
  covers the central stems, leaving the outer foliage free to overhang.
- Above the cellar, two 1.23 × 0.354 m troughs on the 3.865 m ledge feed
  woody runners along the parapet. Hanging shoots turn over the edge.
  At the trellis each screen of leaves follows the rail and cane. Short
  side shoots support the paired sprays. The ground stays clear underneath.
- On the garden screens, `wallVine` starts at grade. Pins project 61 mm
  from the masonry and carry wires 47 mm off its face at 1.34, 2.16 and
  2.98 m. Each fan starts at an actual trained tip. The lower wire has a
  gap on one side, which keeps the trunk and the iron ties visible.
- At flowering windows, seven geranium stems sit 172 mm apart in a
  lift-out trough. Branching green bracts connect the flower centres to the
  stalk. Two 32 × 5 mm bent straps land in the sill and clear the front of
  the trough by 2 mm. Their ends stop 7 mm below the lip.

## Grain, lighting and wind

The existing [Poly Haven Bark Willow 02](https://polyhaven.com/a/bark_willow_02)
scan by Charlotte Baglioni (CC0, [2.15 m square](https://api.polyhaven.com/info/bark_willow_02))
stands in for olive bark. Each main trunk has 34 sides and 41 axial steps.
One wrap follows the measured perimeter. V follows travel relative to local
girth, with compensation on the outside of each bend. Seam normals match.
For triangles centred 0.85–2.50 m above ground on the lower 80% of the six
main stems, the ratio of longest to shortest stretch from UV to world space
fell from 3.44 to 1.30 at the 95th percentile and 8.92 to 1.41 at the 99th.
The number of faces opposing their average vertex normal fell from 36 to 0.

[PROSPECT-D](https://github.com/jgomezdans/prosail/blob/master/prosail/prospect_d.py)
provided a check on how backlighting varies with leaf structure. Three
illustrative broad, waxy and thick leaf settings gave green transmittance
divided by reflectance of 0.885, 0.403 and 0.257 over 505–584 nm. The model
used a 40° angle and zero anthocyanin. Chlorophyll and carotenoids are in
µg/cm², water in cm and dry mass in g/cm². N and brown pigment are unitless.

| Scenario | Structure N | Chlorophyll | Carotenoids | Brown pigment | Water | Dry mass |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Broad | 1.55 | 43 | 8 | 0.03 | 0.012 | 0.007 |
| Waxy | 2.1 | 57 | 10 | 0.04 | 0.017 | 0.017 |
| Thick | 2.4 | 65 | 12 | 0.10 | 0.015 | 0.021 |

The shader uses lower artistic weights for overlapping
sprays and existing atlas shading. For vine, olive and cypress, the RGB
weights are (0.42, 0.56, 0.15), (0.14, 0.26, 0.048) and (0.066, 0.112, 0.026).
The underside receives the directional sun after its shadow lookup.

A 12 s replay of the wind equations at 30 Hz sampled 410 olive, 422 cypress
and 833 vine sprays. The lower edge stays fixed. Linear interpolation at
the painted stem leaves up to 1.9 mm of motion. The 95th percentile at
the tips was 32 mm for olive, 18 mm for cypress and 43 mm for green vine.

## Coverage and sightlines

These comparisons use a one-core geometry projection at 1280 × 720 with
the same architecture in each pair. The nearest surface wins after a
point sample of atlas alpha at rest. Each row counts visible pixels for
one plant type. Depth measures distance along the camera axis. The last
column counts **all** visible leaf surfaces at world Y 1.20–1.85 m as a
share of the full frame. It estimates where foliage can obscure a standing
player. It does not measure projectile collision or actual opponent visibility.

| View | Leaves | Pixels before → after | Median depth in m | Standing band |
| --- | --- | ---: | ---: | ---: |
| `chateau` | Olive | 88,798 → 54,984 | 6.19 → 6.45 | 0.89% → 0.65% |
| `pressCourt` | Cypress | 26,303 → 20,433 | 8.01 → 7.89 | 0% → 0% |
| `crown` | Olive | 314,779 → 271,233 | 3.11 → 3.16 | 0% → 0% |
| `pot` | Cypress | 81,245 → 74,743 | 7.23 → 7.26 | 0% → 0% |
| `grapevine` | Vine | 442,806 → 328,479 | 1.54 → 1.57 | 5.66% → 1.08% |
| `vineReverse` | Vine | 323,470 → 252,488 | 1.81 → 1.83 | 4.78% → 0.69% |

The biggest change to visual cover is under the vine wires. Check both
approaches while moving. These projections omit mip filtering, wind and
camera processing. The fixture retained 46 direct meshes and two canopy
batches. It went from 414,841 to 442,143 triangles and from 21,992,154
to 24,719,058 geometry bytes. Runtime draw counts depend on visibility.

| Inspection pose | Feet XYZ in m | Aim XYZ in m | Horizontal field |
| --- | --- | --- | ---: |
| `elbow` | −3.31, 0, 4.32 | −4.29, 1.88, 2.45 | 58° |
| `crown` | −4.03, 0, 4.27 | −4.35, 3.53, 2.29 | 69° |
| `pot` | −0.70, 0, 3.38 | −3.57, 4.46, 9.26 | 31° |
| `growth` | 1.10, 0, 2.60 | 3.565, 5.11, 9.26 | 62° |

The projection uses a 1.67 m eye and adds 20 mm to aim Y. Recheck the
geometry from the repository root with the following commands.

```sh
node --test tools/qa/orchard_tree.test.mjs
node tools/qa/map_overlap.mjs orchard --visible --extended --check
```
