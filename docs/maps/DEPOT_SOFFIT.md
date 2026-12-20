# Depot office ceilings and stair

## Checklist

- [x] Trace the dark cells seen through the high east window and verify them from the office and stairs.
- [x] Measure the ceiling module, floor joints, lamp registration, rise, hand clearance and support positions.
- [x] Compare office and corridor photographs, a two-module light fitting and industrial steelwork.
- [x] Check the new surfaces in isolated views from the window, both landings, the counter and close to a rail bend.
- [x] Run the office geometry, light, masonry and desk tests. Compare collision and navigation input to the previous office.
- [ ] Review fresh gameplay captures after the lighting rebuild. Inspect the high window, both flights of view up and down the stair, and the terminals.
- [ ] Review the unguarded east and north edges separately before altering access to the upper ledge.

## What was visible

Open the [stairwell window](DEPOT_MASONRY.md) from outside and step up to the sill. In the earlier 1920 × 1080 smoke walk (`1797763877464_graphics_smokeWalk`, frames 95 and 174), one lamp overlaps a dark square and throws a white patch onto the ceiling behind its housing. From the steps and upper gallery the pattern repeats every four tiles. The interior comparison used `1797730009098_graphics_stairsWalk` frames 19, 38 and 95, the `stairLamp` and `topLanding` stills in `1797731506071_maps_depotWork` and `officedesk` in `1797747768234_maps_depotPhoto`. These earlier views include older finishes and lettering.

[OfficeCeiling006](https://ambientcg.com/a/OfficeCeiling006) has a 16 × 16 grid. Its colour and roughness images already contain 16 dark, smooth cells. At the previous ten-metre repeat there were 40 dark cell centres on the lower ceiling and 50 upstairs before accounting for walls or fixtures. The nine real opal lamps occupied unrelated coordinates. The old 912 × 645 mm scanned housing met the ceiling, but the bright sheet crossed several grid joints. Its point source sat 180 to 230 mm below the ceiling, so the downward-facing tiles received intense direct light, especially on the open flight. The few pixels of bright edge relief exaggerated this.

The ground floor uses [Tiles139](https://ambientcg.com/a/Tiles139). Its six ceramic units across 1.5 m give 250 mm pitches. The colour trough is about two of 1024 texels wide, approximately 3 mm. That is plausible grout. The broader bands overhead belong to the exposed metal grid. The floor was left intact.

## References and dimensions

- [Corridor viewed down the grid](https://commons.wikimedia.org/wiki/File:300_Corridor,_Inside.jpg) and [T-bar lights over stairs](https://commons.wikimedia.org/wiki/File:3000K_LED_T-Bar_Ceiling_Light.JPG) show broad luminous faces within grid lines. Reflected light on neighbouring panels is soft.
- [Suspended-ceiling photograph](https://commons.wikimedia.org/wiki/File:Suspended-ceiling-0a.jpg) shows a real air return, lamps and speckled fibre. The dark return has depth and a specific air path. The office has no duct arrangement that explains a regular bank of black squares.
- [Rockfon Tropic](https://www.rockfon.co.uk/products/rockfon-tropic/) catalogues 600 × 600 and 1200 × 600 mm units in 15 and 24 mm grid options. The [LED Panel Store replacement for a four-tube fitting](https://www.ledpanelstore.co.uk/1200mm-x-600mm-led-panel-4000k/) gives an actual case size of 1195 × 595 × 10 mm. These constrain scale and fit. The in-game light colour and output are artistic settings.
- [Industrial rail installations](https://www.simplifiedbuilding.com/railing/guardrail), [a pipe connection](https://commons.wikimedia.org/wiki/File:Basic_kee_klamp.jpg) and [OSHA 1910.29](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.29) inform tube proportions, grip height over a nosing, clearance and the need to follow a rail to an actual bearing. This is an existing industrial stair in a game, with no claim of regulatory compliance.

## Installed in the game

[DepotSoffit.js](../../src/world/DepotSoffit.js) uses the original colour, roughness and tangent normal images. Each 600 mm strip selects a clean source row with a full tile between its edges and the nearest printed insert. Integer horizontal shifts preserve the grid across strip boundaries. The 35 mm finish depth and metal return under the slab are a shallow direct fixing. The lining follows all four faces of the 2.2 × 7.1 m stair opening. The scan has about 9 mm per texel at this scale, so the normal amplitude is reduced to keep the apparent relief fine in grazing light. No extra texture, shader or global exposure adjustment is used.

There are five cool panels downstairs and four upstairs. Each frame has a 24 mm border around a 1147 × 547 mm opal face. The emitter is centred inside the case, 4 mm below the tiles. The pendant above the briefing table and the shipping light's flicker stay in place. The light pool sees the same number of logical lights. The source at the stair has a slightly longer reach to accommodate its higher position.

The old stair handrails missed the concrete by 50 mm at each centreline. Four intermediate uprights ended in air, and both sloping rails intersected the upper floor. The new 42.4 mm grips run over the actual steps. A pair of 76 mm radius bends turns each grip into its two end posts. Three intermediate uprights per side complete the run. Each foot sits on a 120 × 140 × 12 mm plate, 90 mm inside the edge, fully on one tread. The tops of the grips are about 954 mm above intermediate nosings. There is approximately 1.98 m clear between grips. The horizontal guard beside the gallery, ramp, footstep pitch and original opening remain in place. The stair rails remain visual, as before.

## Measurements and checks

The isolated study used matched camera pairs and a simplified point-light shader. It omitted the game's exposure, bloom, contact field, asset dressing and light pooling. Using the direct-light falloff at a flat ceiling sample 550 mm from the stair lamp, the estimated incident linear luminance went from 17.79 to 0.40 in scene units. At the ten office desk centres the equivalent estimate changed by −3.3% to +4.9% after retuning throw. These numbers describe direct light alone. The full scene can differ.

The isolated office replay matched 122 static collision inputs, 122 navigation geometries and the foot-surface data before and after. The rendered triangle estimate dropped by 11,874 including the nine previous 1,406-triangle scanned housings. The new ceiling strips, trim, panel and swept tubes use the existing material batches. The shared housing and general-purpose stair tool remain available to other sites.

Run the targeted checks with the following command.

```sh
node --test --test-concurrency=1 tools/qa/depot_soffit.test.mjs tools/qa/depot_office.test.mjs tools/qa/depot_masonry.test.mjs
```

All 19 tests passed locally. The four specific [soffit checks](../../tools/qa/depot_soffit.test.mjs) inspect coverage and UVs, housing and source alignment, estimated task light and the inward-facing tread supports. They cast across the ten feet and down onto both grips.

For the final in-game review use `stairLamp`, `topLanding`, the `stairs` walk and the `smoke` walk. A close eye position of (8.09, 4.92, 40.61) looking at (7.01, 4.25, 39.68) checks the upper bend beside the gallery. Looking from (8, 2.02, 33.72) to (7.92, 6.33, 36.92) shows the brightest fixture edge. Turn from the upper landing toward (9.24, 4.11, 36.48) to inspect the narrowing ledge.

## Remaining edge

The older opening was narrowed to the stair footprint in `0ba3619`. The fixed gallery guard only covers the west side. The opposite ledge is 750 mm wide and the strip at the lower end of the opening is 950 mm deep. The player capsule and two nominal skins need 740 mm. A typical floor-mounted upright would reduce access. A 1.07 m folding section would overhang either strip when lowered. The high window and blind landing give little reason to assume regular hoisting here.

A [vertical base plate](https://www.simplifiedbuilding.com/pipe-fittings/kee-klamp/64-standard-vertical-railing-base) can carry a guard on the slab face. It would require new physical collision, hand clearance from the east grip and a decision about the open drop. The present pass leaves this approach unchanged.
