# Orchard photographic targets

The six full-scene WebPs linked here are **AI-generated art direction references**. Each used a single eye-height game frame as input. The game renders the estate in 3D. Two separate generated assets ship with the game. The transparent botanical sheet covers bent, swaying shoots. An alpha-tested hillside panorama wraps around the outer edge of the world. Both load only on Orchard.

## Compare at player height

The middle column uses the previous [review build](ORCHARD_REVIEW.md). The right column shows the revised game in Chromium. Open the images to see the contact points and texture scale.

| View | Generated target | Previous game | Revised game |
| --- | --- | --- | --- |
| Olive forks | [![Olive forks Target](references/orchard/olive.webp)](references/orchard/olive.webp) | [![Olive forks Before](orchard/review/olive-after.webp)](orchard/review/olive-after.webp) | [![Olive forks Retake](orchard/photo/olive.webp)](orchard/photo/olive.webp) |
| Fruit and stems | [![Fruit and stems Target](references/orchard/grapevine.webp)](references/orchard/grapevine.webp) | [![Fruit and stems Before](orchard/review/grapevine-after.webp)](orchard/review/grapevine-after.webp) | [![Fruit and stems Retake](orchard/photo/grapevine.webp)](orchard/photo/grapevine.webp) |
| Tasting counter | [![Tasting counter Target](references/orchard/harvest.webp)](references/orchard/harvest.webp) | [![Tasting counter Before](orchard/review/harvest-initial.webp)](orchard/review/harvest-initial.webp) | [![Tasting counter Retake](orchard/photo/harvest.webp)](orchard/photo/harvest.webp) |
| Walkway | [![Walkway Target](references/orchard/loft.webp)](references/orchard/loft.webp) | [![Walkway Before](orchard/review/loft-after.webp)](orchard/review/loft-after.webp) | [![Walkway Retake](orchard/photo/loft.webp)](orchard/photo/loft.webp) |
| Vineyard approach | [![Vineyard approach Target](references/orchard/westExit.webp)](references/orchard/westExit.webp) | [![Vineyard approach Before](orchard/review/westExit-after.webp)](orchard/review/westExit-after.webp) | [![Vineyard approach Retake](orchard/photo/westExit.webp)](orchard/photo/westExit.webp) |
| Cellar gate | [![Cellar gate Target](references/orchard/eastSpawn.webp)](references/orchard/eastSpawn.webp) | [![Cellar gate Before](orchard/review/eastSpawn-after.webp)](orchard/review/eastSpawn-after.webp) | [![Cellar gate Retake](orchard/photo/eastSpawn.webp)](orchard/photo/eastSpawn.webp) |

The [west start](orchard/photo/westSpawn.webp), [trellis from behind](orchard/photo/vineReverse.webp), [arbour](orchard/photo/arbour.webp), cellar ([before](orchard/photo/cellar-before.webp) and [after](orchard/photo/cellar.webp)) and [eastern stairs](orchard/photo/eastloft.webp) check the changes from other directions. See the [independent verdict](PHOTO_REVIEW.md#orchard).

### What the first retake exposed

* [Branch forks](orchard/photo/olive-first.webp) lost their flat cut ends but the left elbow had a sharp corner. The second model bends over more cross sections. A test follows every branch back to its parent and checks both normals at each wrap seam.
* [Hanging fruit](orchard/photo/grapevine-first.webp) had an opening down the center. The second pass fills it with inner berries, varies the drop between clusters and shades the underside of the olive foliage.
* [Bottles and casks](orchard/photo/harvest-first.webp) sat on an evenly lit slab. The bottles now pick up the sky and surrounding hills, the top is beveled with contact shading at the foot of each bottle, and each plaque follows the curve of its cask.

The [second counter pass](orchard/photo/harvest-second.webp) left the same blue stripe on every bottle, including those in the cellar. The revised glass distinguishes the shelf opening from sky seen through an overhead vine frame. Sprays over the bar cast into the existing sun shadow. Compare the shade at [the end of the arbour](orchard/photo/arbourend.webp). The [second trellis pass](orchard/photo/grapevine-second.webp) also exposed repeated diagonal rows. The final placement varies shoulder count, spacing and bunch length.

The [third fruit pass](orchard/photo/grapevine-third.webp) lacked the soft sheen on dark grape skins. The close-up now shows a broad sky reflection and variation in wax coverage. The [third gate pass](orchard/photo/eastSpawn-third.webp) left the cellar sign in open light. Vines on the new overhead rail break that light across the wall.

The [fourth pass](orchard/photo/eastSpawn-fourth.webp) still had very little contrast on the sunlit plaster. A [rejected attempt](orchard/photo/eastSpawn-rejected.webp) turned fine runoff into vertical black streaks. The revised finish draws from the grain of the stone and concentrates moss near damp paving. Clear midday sunlight is stronger and passes through the leaves. Changing the weather restores the regular sky and stone bounce. All twelve views above were captured again for this correction.

The [sixth fruit pass](orchard/photo/grapevine-sixth.webp) still showed an even finish on each berry. The two final trellis views use the spare alpha channel of the skin atlas to vary the dusty bloom and reveal glossier rubbed patches. The front and reverse views recorded 75 and 72 draw calls. The shaded horizontal beam still lacks the bright patches visible on the target.

The bark uses [Willow 02](https://polyhaven.com/a/bark_willow_02) by Charlotte Baglioni. The timber uses [Rough Wood](https://polyhaven.com/a/rough_wood) by Rob Tuytel. Both are CC0 from Poly Haven. The renderer loads sRGB color, linear OpenGL normals and linear roughness maps in parallel with the estate props. Automatic Medium uses 512² normals and roughness where bitmap resizing is available, saving about 16 MiB including mipmaps compared with the four 1024² textures on manual Medium.

## Repeat the comparison

With the shared QA runner active, run the following commands. The first prints a job ID. The second takes two or more completed IDs. The camera uses clear daylight, Medium quality and 1088 × 612. The grove and vine cameras have their own fields of view.

```sh
node tools/qa/orchard_compare.mjs olive westExit eastSpawn vineReverse grapevine loft harvest eastloft cellar arbour westSpawn arbourend
node tools/qa/check_photos.mjs 1797451699328_maps_orchardPhoto 1797452350959_maps_orchardPhoto 1797452857594_maps_orchardPhoto 1797453420933_maps_orchardPhoto 1797453854031_maps_orchardPhoto 1797454115239_maps_orchardPhoto
node tools/qa/map_detail.mjs --profile orchard
node tools/qa/map_routes.test.mjs --all-starts orchard
```

Use fresh IDs outside the original QA workspace. See the [map detail skill](../../.agents/skills/ironline-map-detail/SKILL.md) for matching and review criteria.

The previous estate had 45 static meshes, 281,591 triangles and 14,592,828 bytes of geometry. The first build of the second revision reached 338,537 triangles. Cutting buried surfaces, reducing hidden stems and simplifying rivets brought it to 47 meshes, 312,431 triangles and 15,308,136 bytes with the canopy. The 20-view culling test submitted 1,445,910 of 3,094,436 detail triangles. These are geometry counts. Hardware frame time needs a separate test.

## Image prompts

### [Under the olive](references/orchard/olive.webp)

Input [olive.png](orchard/review/olive-after.webp) from the preceding review.

> Turn this exact frame into a credible full colour photograph captured in the late afternoon on a working Mediterranean vineyard, standing underneath an ancient cultivated olive. Preserve the camera projection, placement of branches, natural sky, stone arch, window proportions, roof and all lines of sight. Show a genuine old olive with sculptural, gnarled twisting fluted corky grey-brown bark, weathered branch crotches, irregular organic growth, sunlit silver olive leaves with dark green interiors, and natural dappled shade on imperfect limestone. Make the glass believable. Real lens exposure and natural shadows, no people or text, no added props, no beauty filter. Landscape same aspect ratio.

### [Tasting counter](references/orchard/harvest.webp)

Input [harvest.png](orchard/review/harvest-initial.webp).

> Use this input game frame to create a completely lifelike location photograph of the same tasting counter at a family vineyard in Provence. Retain exact camera and composition, 16:9, left oak barrel, hanging vines and grapes, wine bottles, DÉGUSTATION sign, table and background. Real workaday materials seen up close, worn edges in limestone and rough wood, iron hoops, bottle glass reflecting high sky and trees, readable distinct paper labels, little flecks and fallen leaves, natural contact shadows, realistic variation in foliage, light through the canopy. Late summer afternoon. No new people, no studio lights, no watermark, deep focus documentary landscape photo.

### [Cellar gate](references/orchard/eastSpawn.webp)

Input `eastSpawn.png`.

> Photograph of the exact same view as this game screenshot, rebuilt as a real wine estate in southern France in late summer. Keep the 16:9 crop, eye height, camera orientation, paths, openings, scale, perspective and sunlight direction. Preserve the foreground hanging ORCHARD enamel plaque and lantern, CELLAR sign pointing right, the wall-mounted planter overflowing with vines, tower roof, timber panelling and mossy cobbles. Add the small details of authentic historic vernacular construction, ironwork, weathering and years of plant growth. Realistic field photography, bounced sunlight, rich shadow detail, stone and plaster with chipped edges and water stains, tactile detail throughout, deep focus, no HUD or humans or weapons. Aim for the real world counterpart to the screenshot, suitable as a photorealism target for environment artists.

### [Vineyard walk](references/orchard/westExit.webp)

Input `westExit.png`.

> Photograph of the exact same view as this game screenshot, rebuilt as a real wine estate in southern France in late summer. Keep the 16:9 crop, eye height, camera orientation, paths, openings, scale, perspective and sunlight direction. The center tree in the stone planter is a naturally growing olive with a twisted forked trunk and airy silver-green canopy, lit with the sun behind it. Preserve the shuttered window on the left, grapevines, rows of cypress trees, wine barrels and misty distant tower. Incredibly detailed leaves, light shining through them and dappled shadows. Realistic field photography, bounced sunlight, rich shadow detail, stone and plaster with chipped edges and water stains, tactile detail throughout, deep focus, no HUD or humans or weapons. Aim for the real world counterpart to the screenshot, suitable as a photorealism target for environment artists.

### [Trellis](references/orchard/grapevine.webp)

Input `grapevine-a.png` from the map life review.

> Create a new realistic 16:9 location photograph of this exact same vineyard trellis view from a game, retaining the camera, scale of the trellis, background old brick wall, cypress trees, pennants, vines and close up viewpoint. Rebuild every surface as it would look in real life photographed with a sharp full-frame camera on location in southern France. In particular replace the cartoon balls with correctly scaled, small, densely hanging ripe purple wine grapes on branching stems with waxy bloom, subtle translucent red thin edges, color mottling. Replace the flat polygonal leaf cards with the real vine leaves of Vitis vinifera, with thin serrated lobed leaves, subsurface light through veins, varied leaf colors, believable woody canes and tendrils, imperfections, glimpses of sky. Natural material variations, chipped timber, natural shadows and bounce light, not oversaturated. Everything in focus from here to infinity. No humans, no HUD, no text overlays, no weapons. This is the photorealistic art direction reference for this camera.

### [Loft](references/orchard/loft.webp)

Input `loft.png`.

> Photograph of the exact same view as this game screenshot, rebuilt as a real wine estate in southern France in late summer. Keep the 16:9 crop, eye height, camera orientation, paths, openings, scale, perspective and sunlight direction. Upper gallery with weathered wooden floorboards, old slatted painted shutters and flower boxes on the left, stone arches covered in long trailing vines to the right, four wine barrels, and a distant village nestled into terraced hills full of cypress and olive trees. Keep the number of barrels and a completely open path. Realistic field photography, bounced sunlight, rich shadow detail, stone and plaster with chipped edges and water stains, tactile detail throughout, deep focus, no HUD or humans or weapons. Aim for the real world counterpart to the screenshot, suitable as a photorealism target for environment artists.

### [Hillside panorama](../../public/assets/textures/Orchard/valley.webp)

Generated with transparency enabled using the loft target as input.

> Create a wide, seamless 3:1 panoramic cutout environment texture of a DISTANT hillside in the south of France on an absolutely transparent background. It is to match the far background beyond the end of the wood floor of this reference image. ONLY distant terrain, trees, rooftops. No sky, no clouds, no foreground, no arches, no walkway, no barrels. Everything above the irregular serrated silhouette of distant hills is transparent. Realistic wide-angle photograph from the opposite hillside, background mountain ridges layered with forests and rocky outcrops along the top with 10 percent padding. A few tiny scattered clusters of golden ochre historic stone houses with terracotta roofs, one small campanile in the very center, amid sunlit terraced vineyards, cypress groves, fields and olive orchards extending all the way to the bottom edge and across the entire frame. Keep all terrain at least 500 meters away. Soft late summer midday light, natural tonal range, vivid green foliage, sharp realistic detail everywhere. Completely opaque across the lower 60 percent of the entire image. Mountain silhouettes must reach the left and right edges at equal heights. No foreground objects, people, or vehicles. Ultra wide horizontal format.

### [Botanical sheet](../../public/assets/textures/Orchard/branches.webp)

Generated with transparency enabled and no source frame.

> A square production-ready photorealistic botany 2x2 texture atlas of FOUR COMPLETELY SEPARATE isolated cutouts on fully transparent background. Each quadrant has exactly ONE different whole broad botanical branch spray, reaches nearly to the edges within its own quadrant, no overlap, 5 percent padding around each, with natural gaps showing clear alpha between leaves. No border, no gridlines, no words, no shadow on background. Botanical specimen photographs shot front-on under soft overcast natural light, detailed visible veins, serrations, lobes, weathering, leaf-edge curl, individual stems and contact shadows. TOP LEFT: lush but open grapevine branch with a central woody twig forking outward to 12-17 large clearly distinct lobed medium and dark olive green wine grape leaves plus delicate curling tendrils in the air between the deeply veined leaves. TOP RIGHT: irregular older grapevine branch with 13 lobed real wine grape leaves, a mottled mix of sage green, yellowish green and only a few golden brown sun-scorched leaves, pinholes and insect damage, winding fine tendrils, realistic petioles, some leaves turned over, no fruit. LOWER LEFT: a spray of olive tree branches and twigs with many distinct narrow blade-shaped two-sided silvery sage green leaves in irregular tufts. LOWER RIGHT: a natural Italian cypress tree bough, fine, shaggy tapering vertical tufts of dense forest green feathery ramified needle sprays reaching up. All four sprays are photographic studio cutouts suitable to use as transparent game textures, each well centered in its own quarter of the square. No roots or pots, no grass. No illustration.
