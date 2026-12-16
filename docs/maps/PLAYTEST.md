# Bot traversal playtest

I reviewed the three new maps independently of their builders. I compared the plans with six player views per map, ran the [player route suite](../../tools/qa/map_routes.test.mjs) and tested bot traffic in both directions. The [visual review](REVIEW.md) covers art and orientation.

## Movement verdicts

| Map | Navigation hash | Arrivals at Control with no contact | Last arrival from team starts | Opposing crossings |
| --- | --- | --- | --- | --- |
| [Caldera](caldera.svg) | `51dd9645` | 210 / 210 | 17.3 s | 10 / 10 |
| [Saffron](saffron.svg) | `6d3fed23` | 222 / 222 | 19.5 s | 8 / 8 |
| [Tideway](tideway.svg) | `78522cb1` | 150 / 150 | 17.4 s | 10 / 10 |

- **Caldera passes.** Both bots crossed the upper gallery in opposite directions. The rail separates the walkway from the turbine floor on the approach. A stronger spawn check caught a sightline from each northern team start to a fallback pad near the turbine hall. The builder moved the fallback pads. All 30 route checks then passed across the three maps, including the expanded spawn tests.
- **Saffron passes.** The tower interrupts the direct line from the raised cistern walk to the fountain. Bots still made the whole north–south connection. Fountain court was the slowest lane to cross at 32.6 s, consistent with its 97.2 m route.
- **Tideway passes.** The promenade and quayside act as separate routes. When both bots targeted the same point near the center of the promenade, one sometimes yielded around `z = −18 m`. Across five trials the longest pause was 1.47 s. All ten bots cleared the deck and reached the opposite start.

## Control openings with combat

Each row covers 55 seconds with regular bots filling both teams. Pairs give team 0 and team 1 in that order. Entrants count distinct bots.

| Map | Teams | First entry (s) | Entrants | Points |
| --- | --- | --- | --- | --- |
| Caldera | 6v6 | 14.0 / 13.4 | 3 / 5 | 6 / 31 |
| Caldera | 8v8 | 13.6 / 15.6 | 7 / 6 | 16 / 11 |
| Saffron | 6v6 | 13.6 / 29.3 | 4 / 6 | 8 / 23 |
| Saffron | 8v8 | 13.1 / 22.6 | 7 / 3 | 25 / 2 |
| Tideway | 6v6 | 12.9 / 12.6 | 6 / 6 | 20 / 10 |
| Tideway | 8v8 | 12.9 / 14.0 | 6 / 6 | 9 / 26 |

Both teams scored in all six openings. Saffron showed large first-entry gaps in both openings. Caldera’s 6v6 opening had a 33.4 s stretch after first entry with no one from team 0 inside the objective. With contacts disabled the first arrivals for the two sides were within about a second of each other from the team starts. These samples establish reachability. Side balance and recovery after falling behind still need longer trials with swapped starts.

## Method and limits

- Run `node --test tools/qa/map_routes.test.mjs` for the player controller, doors, stairs, spawn checks and asset freshness.
- The bot numbers come from temporary 30 Hz simulations using [the map fixture](../../tools/qa/depot_fixture.mjs). For neutral Control I sent crowds from all 16 team pads, all 16 free-for-all pads and every patrol point in separate batches with seeds 253, 10454 and 27011. A bot counted on entering the scoring volume. For each marked lane and cross-map connector, I also sent a pair of patrol bots through the same waypoints in opposite directions.
- The combat runs adapted [the Control simulator](../../tools/qa/control_openings.mjs) with seeds 39478 and 41515. I checked for a bot spending over three seconds within 0.55 m of one spot while heading to Control, more than 1.25 m from its target, with no hold or raised aim. None triggered. This check can miss circling, repeated decisions to abandon a route, or a bot distracted by contact.
- The simulations ran without graphics, audio or HUD. Browser frame times and human play balance require separate testing.
