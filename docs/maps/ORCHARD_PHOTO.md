# Orchard photographic targets

The three WebPs linked here are **AI-generated art direction references**. Each used a single eye-height game frame as input. The game renders the estate in 3D. Only the transparent botanical texture sheet ships with it.

## Repeat the comparison

With the shared QA runner active, run `node tools/qa/orchard_compare.mjs`. Use optional shot names to retake a subset. This pins day, clear weather, camera, wind clock, Medium quality, output resolution and field of view. The job returns PNGs, draw counts, conditions and standing clearance in `tools/qa/results/<job>/`. The baseline used the environment from `e08460a`. Review it beside the new render and the target at native size. Evaluate silhouette, occlusion and attachment from a reverse angle before accepting new detail. Use the [map detail skill](../../.agents/skills/ironline-map-detail/SKILL.md) for the route, culling and budget checks.

## Image prompts

### [Cellar gate](references/orchard/eastSpawn.webp)

Input `eastSpawn.png`.

> Photograph of the exact same view as this game screenshot, rebuilt as a real wine estate in southern France in late summer. Keep the 16:9 crop, eye height, camera orientation, paths, openings, scale, perspective and sunlight direction. Preserve the foreground hanging ORCHARD enamel plaque and lantern, CELLAR sign pointing right, the wall-mounted planter overflowing with vines, tower roof, timber panelling and mossy cobbles. Add the small details of authentic historic vernacular construction, ironwork, weathering and years of plant growth. Realistic field photography, bounced sunlight, rich shadow detail, stone and plaster with chipped edges and water stains, tactile detail throughout, deep focus, no HUD or humans or weapons. Aim for the real world counterpart to the screenshot, suitable as a photorealism target for environment artists.

### [Vineyard walk](references/orchard/westExit.webp)

Input `westExit.png`.

> Photograph of the exact same view as this game screenshot, rebuilt as a real wine estate in southern France in late summer. Keep the 16:9 crop, eye height, camera orientation, paths, openings, scale, perspective and sunlight direction. The center tree in the stone planter is a naturally growing olive with a twisted forked trunk and airy silver-green canopy, lit with the sun behind it. Preserve the shuttered window on the left, grapevines, rows of cypress trees, wine barrels and misty distant tower. Incredibly detailed leaves, light shining through them and dappled shadows. Realistic field photography, bounced sunlight, rich shadow detail, stone and plaster with chipped edges and water stains, tactile detail throughout, deep focus, no HUD or humans or weapons. Aim for the real world counterpart to the screenshot, suitable as a photorealism target for environment artists.

### [Trellis](references/orchard/grapevine.webp)

Input `grapevine-a.png` from the map life review.

> Create a new realistic 16:9 location photograph of this exact same vineyard trellis view from a game, retaining the camera, scale of the trellis, background old brick wall, cypress trees, pennants, vines and close up viewpoint. Rebuild every surface as it would look in real life photographed with a sharp full-frame camera on location in southern France. In particular replace the cartoon balls with correctly scaled, small, densely hanging ripe purple wine grapes on branching stems with waxy bloom, subtle translucent red thin edges, color mottling. Replace the flat polygonal leaf cards with the real vine leaves of Vitis vinifera, with thin serrated lobed leaves, subsurface light through veins, varied leaf colors, believable woody canes and tendrils, imperfections, glimpses of sky. Natural material variations, chipped timber, natural shadows and bounce light, not oversaturated. Everything in focus from here to infinity. No humans, no HUD, no text overlays, no weapons. This is the photorealistic art direction reference for this camera.

### [Botanical sheet](../../public/assets/textures/Orchard/branches.webp)

Generated with transparency enabled and no source frame.

> A square production-ready photorealistic botany 2x2 texture atlas of FOUR COMPLETELY SEPARATE isolated cutouts on fully transparent background. Each quadrant has exactly ONE different whole broad botanical branch spray, reaches nearly to the edges within its own quadrant, no overlap, 5 percent padding around each, with natural gaps showing clear alpha between leaves. No border, no gridlines, no words, no shadow on background. Botanical specimen photographs shot front-on under soft overcast natural light, detailed visible veins, serrations, lobes, weathering, leaf-edge curl, individual stems and contact shadows. TOP LEFT: lush but open grapevine branch with a central woody twig forking outward to 12-17 large clearly distinct lobed medium and dark olive green wine grape leaves plus delicate curling tendrils in the air between the deeply veined leaves. TOP RIGHT: irregular older grapevine branch with 13 lobed real wine grape leaves, a mottled mix of sage green, yellowish green and only a few golden brown sun-scorched leaves, pinholes and insect damage, winding fine tendrils, realistic petioles, some leaves turned over, no fruit. LOWER LEFT: a spray of olive tree branches and twigs with many distinct narrow blade-shaped two-sided silvery sage green leaves in irregular tufts. LOWER RIGHT: a natural Italian cypress tree bough, fine, shaggy tapering vertical tufts of dense forest green feathery ramified needle sprays reaching up. All four sprays are photographic studio cutouts suitable to use as transparent game textures, each well centered in its own quarter of the square. No roots or pots, no grass. No illustration.
