# Ironline graphics prompts and skills

Open the checkout in Codex and paste a prompt below. The two skills are tracked with the game.

For a reference-driven map pass, start with the [location photography prompt](studies/PROMPT.md) and [independent judge instructions](studies/judge.txt).

| Task | Skill | Evidence |
| --- | --- | --- |
| Shape a prop, dress a room, check contact and walking routes | [`$ironline-map-detail`](../../.agents/skills/ironline-map-detail/SKILL.md) | [Models and clay frames](MODELING.md) |
| Finish surfaces, signs and gauges, or tune camera color | [`$ironline-surface-finish`](../../.agents/skills/ironline-surface-finish/SKILL.md) | [26 before-and-after pairs](WEAR.md) · [Independent verdicts](WEAR_REVIEW.md) |

**Provenance.** The [original review messages](#original-review-messages) below survive verbatim. The initial builder messages were unavailable. The [builder examples](#builder-examples) are reconstructions. The [audit and planning prompts](#verbatim-audit-and-planning-prompts) are the exact text sent to reviewers while preparing this guide. Those checks used the shipped artwork. The surface skill was extracted from the finished work.

## Photographic comparisons

The six galleries preserve the image prompts with their game frames and generated targets. The [review](PHOTO_REVIEW.md) records which details still look synthetic. To check a revision locally, open [the comparison viewer](compare.html) at `/docs/maps/compare.html` on the development server. The slider starts on two game frames. **Show AI target** switches the left frame to the generated reference. Match the earlier and revised game cameras with the [capture workflow](../../.agents/skills/ironline-map-detail/SKILL.md).

| Gallery and prompts | What to inspect |
| --- | --- |
| [Orchard](ORCHARD_PHOTO.md#image-prompts) | Compare the vineyard approach and cellar gate. Inspect the fruit from behind the trellis, including where the stalk meets the stem. |
| [Caldera](CALDERA_PHOTO.md#reference-prompts) | Trace the high windows into the reflections on the hall floor. Inspect the pipe connections from the other side. |
| [Depot](DEPOT_PHOTO.md#reference-prompts) | Check carton corners and the slats under each load. Follow the shine on the floor across the open door. |
| [Keel](KEEL_PHOTO.md#exact-image-prompts) | Check the cliff silhouette in clay. Look for repeating horizontal bands under the crane in the shaded view. |
| [Saffron](SAFFRON_PHOTO.md#image-prompts-and-sources) | Look for seams around the nearest citrus fruit, then compare the distant fringe and hems against the neighboring stalls. |
| [Tideway](TIDEWAY_PHOTO.md#reference-prompts) | Check the light inside the ferry from a walkable step, then follow the station posters into the wet tiles from both ends of the tram. |

### Selected revision prompts

These are verbatim excerpts from the late art and review assignments. The gallery links above hold the separate prompts used to generate the images.

**Orchard review**

> Orchard fifth lighting pass 1797453771596, 8 angles. Please evaluate changes to daylight on masonry and foliage once available, especially whether it brings us closer to the targets.

**Caldera**

> Please tackle high window reflections falling on floors and highlight wear on yellow rails per critic, using an efficient static method.

**Depot**

> Please tackle the strongest differences against warehouse target, in particular improve bright high window light fall over the overly flat brown floor and pallet slats in a performant way. Also address outsize bright rain if doable, respecting shared effect on other maps.

**Keel**

> Please target the airbrushed ice and mountain surface with more realistic striations, bright small fractures and cyan ice scattering depth. Avoid extra geometry.

**Saffron**

> Please diagnose and fix visible lemon line, any UV seam/normal issues and matte rind using existing texture samples.

**Tideway**

> On tram shot, window light on creased platform under the ads is very broken vs amber reflections in target and station feels underlit, especially right side under neon and windows. Please make a last pass to match that mood and improve the overly uniform flat shadow on right. No outdoor sky change.

## Builder examples

These new examples turn the implementation into requests for another pass. For an existing map, give the builder a known weak spot. Start from the [independent review](WEAR_REVIEW.md#retakes) and keep the before image.

### Rebuild a working area

```text
Use $ironline-map-detail and $ironline-surface-finish on Caldera's turbine bay.
Capture manifold, switchpanel, worklog, apron, drum and gallery before editing.
Compare a real power station photograph with the corresponding player view.
Start where a pipe meets the plinth. Derive the collar, bolts and gasket
from the pipe's radius. Make the joints read in clay from the side and below.

Choose one cabinet. Draw its schematic, labels and switches on the shared
sheet. Derive the projecting controls from those same rectangles. Put a
small worn area by the latch, a downward stain under one fastener and a
service tag that agrees with the shift log. Keep the neighboring door
different. Retain clear lettering from the walkway.

Retake the original views and one oblique view. Check UVs, material batches,
static geometry, canvas size, clearance and routes. Have a separate reviewer
inspect the full-size images, fix each visible blocker and rerun its view.
Return the images, measured changes and outstanding limitations.
```

The [C-04 panel](wear/caldera-switchpanel-after.webp) is a worked example. See [CalderaPrint.js](../../src/world/maps/CalderaPrint.js), [the atlas placement](../../src/world/maps/caldera.js) and [Signage.js](../../src/world/maps/Signage.js). In the shipped layout, the EXCITER cell starts at pixel (1024, 672) and measures 512 × 672 pixels. Each logical unit covers two pixels. The four-pixel inset on each side leaves 252 × 332 logical units. A rectangle at `(u, v)` with dimensions `(w, h)` maps to `[(u-2)/252, (v-2)/332, w/252, h/332]`. A rocker projects 8 or 13 mm above the face. Check the [neutral material example](wear/caldera-clay.webp) for the manifold. To see the **panel** in clay, run the separate switchpanel command below.

### Fix a surface without repainting the whole scene

```text
Use $ironline-surface-finish on the painted valve rim in Caldera. Trace the
scan through DetailLayer and Materials before editing. Compare it against
the metal fittings under the same light. Keep the normal and roughness
maps aligned with the color scan over the bevels. Break repeated scratches
on neighboring pieces. Keep the broad paint color visible between marks.

Isolate the material change in a matched pair. Check Low and Medium. Only
change the shared camera grade if the same cast appears on unrelated
surfaces. In that case capture a second pair with just the camera change.
Compare native and FSR output, keep the HUD clear and measure any extra
samplers, passes and texture memory. Record which paths you actually ran.
```

For modeling techniques on the other maps, see the [six-map builder briefs](DETAIL_PROMPTS.md#choose-a-modeling-technique). The [technique references](SURFACES.md#technique-references) explain how Super Shot, Tokyo Platform, Living Trees, Shader Skills and GLSL Studies informed the work.

### Location sound and moving scenery

These are reusable reconstructions of the location pass. See [the implementation notes](AMBIENCE.md) for geometry counts, listening examples and the source links used by the builders.

```text
Use $ironline-map-detail. Walk the map at standing eye height. Identify what
makes a sound here, where it is mounted and what should still be heard at
the next doorway. Start with a real recording or a reference of a working
mechanism. Save the source URL and check the license before importing media.
Put each emitter on an exposed face. Leave quiet routes between landmarks.

Keep the mount fixed. Spin a rotor around its shaft, pin a flag along its
edge, or tilt a buoy to match the surface at its anchor. Use the shared
ambient clock and wind. Test clear weather and rain. Keep moving parts out
of static visibility and navigation bakes. Measure the cost in draws and
bytes, then replay the original camera and the objective walks.
```

```text
Independently check all six maps against physical references. Visit each
landmark and its approaches, including cover and upper floors. Check floor
support and standing clearance. Turn 180 degrees. Check that channels swap,
the level stays stable and a wall actually softens the direct path.
Listen for an unexpected dominant sound or an unreachable emitter.

Compare two in-game frames from each identical pose. Inspect pivots,
clearances, shadow, cable tension and attachment points. Look at the back
of the mechanism too. Record a specific failing location and how to repeat
it. Verify each fix in a fresh build. State what the captures cannot prove.
```

## Verbatim audit and planning prompts

The first three prompts were used for read-only checks. The next four produced implementation plans. To assign a build, replace the read-only or planning instruction with the intended edit, allowed files and the [verification steps](#replay-the-checks).

### Caldera

```text
Use $ironline-map-detail for a read-only audit of Caldera in this checkout. Inspect the shipped switchpanel, manifold and galleryplate images in docs/maps/wear at full size. Trace the controls, their printed artwork and the service details back to source. Give a builder a reproducible recipe for one panel, including physical placement, UV alignment, localized wear and one check that would catch misalignment. Include file paths and exact commands. Flag any limits of the evidence. Do not change files or start a browser.
```

### Surface and camera pipeline

```text
Use $ironline-map-detail for a read-only audit of Ironline's surface and camera pass. Trace one painted metal finish from its source scan and UVs to roughness, metalness, normals and wear in the shader. Trace the camera grade in both native and FSR paths. Name the source files, quality gates, fallback behavior and verification commands a builder should use. Flag claims the code or captures cannot support. Do not change files or start a browser.
```

### Tideway

```text
Use $ironline-map-detail for an independent visual review of Tideway's published images in docs/maps/wear. Open boarding, oblique, timetable, beanbar and platformseat at full resolution. Check sign mounting, legibility, repetition and physical contact. Cross-check the departure time and prices. Give a verdict scoped to these frames, the weakest remaining detail, the exact capture command for a retake and a measurable acceptance check. Distinguish what you saw from what you inferred. Do not change files or start a browser.
```

### Keel

```text
Use $ironline-surface-finish on Keel. Inspect the FUEL sign and the HAUL plate from the player’s side. Preserve four visible fasteners and a clear wordmark between the uprights. Explain how to build a recessed mount, vary salt damage below the screws and keep the lettering legible on the approach. Identify the exact source locations, closest published frames, retake command and one performance constraint. This is a planning pass only. Return a short implementation plan without changing files or launching a browser.
```

### Orchard

```text
Use $ironline-surface-finish on Orchard. Inspect the press bands, timber and projecting estate sign in the published crush frames. Determine how to keep wood from piercing the hoops without widening the whole prop. Preserve the tap clearance and let the wood grain follow the board. Give the exact source locations, matched retake command, a geometry check and a visible acceptance criterion. This is a planning pass only. Return a short implementation plan without changing files or launching a browser.
```

### Saffron

```text
Use $ironline-surface-finish on Saffron. Compare the shaded citrus stall with the arcade approach and the MERCATO sign. Keep market directions readable in shadow, give mounted boards physical depth and let hanging cloth wear differently from timber. Identify the source locations, capture commands, one artifact a reviewer could miss and the cost to measure. This is a planning pass only. Return a short implementation plan without changing files or launching a browser.
```

### Depot

```text
Use $ironline-surface-finish on Depot. Trace the shutter switch from the faceplate through the mounting bracket and cable into the fixed post. Check the switchbox, motor and yardplan frames. Explain how to keep labels clear of screws, vary damage on repeating slats and match the dispatch note to the track diagram. Include source paths, one retake command and a specific rejection condition. This is a planning pass only. Return a short implementation plan without changing files or launching a browser.
```

## Original review messages

These are verbatim follow-ups from the graphics pass. The numbers are local job IDs. The [inspection record](WEAR_REVIEW.md#inspection-record) maps them to camera names and build snapshots. `reviewreal` was the independent reviewer. PVS is the baked potentially visible set used for culling.

**Tideway and visibility verification**

```text
PVS ready, please verify. Tideway 1797437208122_maps_weartideway final queued. Clay so far only Caldera. Please complete the independent review after retakes, including stating outstanding imperfections and exact sources.
```

**Second visual opinion**

```text
Final Tideway retake 1797437208122_maps_weartideway queued. Please judge retakes at full resolution including original references, share verdict with reviewreal.
```

**Retake handoff**

```text
Final Tideway queued 1797437208122_maps_weartideway. Please verify against retakes and let me know if further changes needed.
```

**Caldera final capture**

```text
Added 1797437342501_maps_wearcaldera for 4 extra cameras as requested including switchpanel, galleryplate, gallery and worklog. Please stay stable with changes during final captures unless concrete regressions.
```

## Replay the checks

From the repo root use Node 24 and the [shared Chromium runner](../../tools/README.md#shared-qa-runner-use-this-instead-of-launching-your-own-browser). Start `node tools/qa/runner.mjs` in a separate terminal if needed. These are capture recipes. Run the ones for your change on both builds.

```sh
node tools/qa/map_wear.mjs --clay --only=switchpanel,drum caldera
node tools/qa/map_wear.mjs --clay --only=manifold,worklog,apron,galleryplate,gallery caldera
node tools/qa/map_wear.mjs --clay --only=beanbar,cafemenu,platformseat,timetable,oblique,boarding,hall tideway
node tools/qa/map_wear.mjs --clay --only=fuel,haul,millend keel
node tools/qa/map_wear.mjs --clay --only=crush,harvest orchard
node tools/qa/map_views.mjs --full --only=press,pressfront orchard
node tools/qa/map_wear.mjs --clay --only=citrus,mercato,arcade saffron
node tools/qa/map_wear.mjs --clay --only=switchbox,motor,yardplan,rear depot
```

Check `tools/qa/results/<id>/result.json` and the full-size PNGs. In `map_wear.mjs` the first selected camera in **source order** gets the additional clay pass. To choose another one, submit it alone with `--clay`. Transparent labels and decals can survive the material replacement. The saved gallery combines new artwork and camera color. Use a one-variable comparison to isolate either change.

| Location | Check for the next pass |
| --- | --- |
| [Caldera](WEAR.md#caldera) | All 18 controls have labels. Work order 0472 and the 18:00 check agree between the valve and shift log. |
| [Tideway](WEAR.md#tideway) | The timetable and platform agree on Lumen Island, pier 06, 19:50. The register totals 13.50. Check all three cup bases for light leaking underneath. |
| [Keel](WEAR.md#keel) | The 1.74 m FUEL board leaves about 29 mm at each upright. Both borders and the four screw heads should remain visible. |
| [Orchard](WEAR.md#orchard) | The 48-sided press hoop has an inner face distance of `0.843 × cos(π/48)` m from the axis. This clears the stave corner at `hypot(0.832, 0.072)` m by about 6 mm. Check for orange slivers between rivets. |
| [Saffron](WEAR.md#saffron) | AGRUMI reads in deep shade. The sunlit arcade shows a different stall. Verify the MERCATO lip in profile because the screws are painted. |
| [Depot](WEAR.md#depot) | The cable enters the fixed post through two clips. ROLL-UP clears the screws. Keep junction 203 visible beside the dispatch note. |

Run the [surface tests and profiles](../../.agents/skills/ironline-surface-finish/SKILL.md#prove-the-improvement) without a browser. The FSR comparison in that section requires the runner. A new review should distinguish a visible issue from an inferred cause and report any untested views.

## Version history

Use these snapshots to recover the exact skill text and the corresponding implementation.

| Pass | Skill at that revision | Original code or evidence |
| --- | --- | --- |
| Procedural modeling | [First version](https://github.com/cktang88/3d-fps/blob/06ce86ed1235a337e82fe72b12ff04269b14506c/.agents/skills/ironline-map-detail/SKILL.md) | [Geometry and review](MODELING.md) |
| PBR surfaces and atmosphere | [Surface revision](https://github.com/cktang88/3d-fps/blob/b5f75ff1af7113ba9f3d1920d9e0223bd00388f1/.agents/skills/ironline-map-detail/SKILL.md) | [UVs and scan response](https://github.com/cktang88/3d-fps/commit/3d8666d627f06a145a10f270b770337fb66e0dc5) · [Buffer packing](https://github.com/cktang88/3d-fps/commit/35d6c0b28d863a64e4d4854585bdf611f3ccfb10) · [Weathering](https://github.com/cktang88/3d-fps/commit/7aa07b0d2ba785b50da62cb75352c158b9f3a3f0) |
| Signs, wear and camera | [Wear revision](https://github.com/cktang88/3d-fps/blob/0a6055a6cc1a6785cdd5bf32745abe500f2aa23f/.agents/skills/ironline-map-detail/SKILL.md) | [Camera](https://github.com/cktang88/3d-fps/commit/72c79e0142dec537055c7b91497dbd517d948027) · [Wear mask](https://github.com/cktang88/3d-fps/commit/98b87047f3dcb94ea879bca6a9eb396f9756c95e) · [Sign panels](https://github.com/cktang88/3d-fps/commit/1f5f6a857aabd5f8d1a16ef4f941472a5b59dc82) |
| Reusable surface workflow | [Dedicated surface skill](https://github.com/cktang88/3d-fps/blob/fba9a70598c1f4777c5a26d89b17f75a6bc0944b/.agents/skills/ironline-surface-finish/SKILL.md) | [Caldera](https://github.com/cktang88/3d-fps/commit/d3744da2e7f4d4467327e67893ec5986b5856757) · [Tideway](https://github.com/cktang88/3d-fps/commit/bd2ec3ed5ec39de2e3d80fcc237a322e6abda1ad) · [Depot](https://github.com/cktang88/3d-fps/commit/5f281f3dd5a862cb645c7feff448f07e186884b6) · [Orchard and Saffron](https://github.com/cktang88/3d-fps/commit/d8880c618a6d4d6384ab414643632c16db71edf1) · [Keel](https://github.com/cktang88/3d-fps/commit/1f5f6a857aabd5f8d1a16ef4f941472a5b59dc82) |

For future passes, save each builder and reviewer prompt verbatim when assigning the work. Pair it with the skill revision, camera names, result links, code commit and any material differences between attempts. Store only the task text intended for publication.
