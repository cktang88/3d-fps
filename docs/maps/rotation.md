# Rotating Control

Hold the marked zone alone to earn one point per second. Scoring pauses while both teams are inside. The **45-second move timer** keeps running. The next site replaces the active one immediately. The first team to 100 points wins, or the higher score wins at six minutes. Equal scores at time are a draw. Standard Control keeps its fixed zone and 45-point target.

| Map | Opening | Second | Third |
| --- | --- | --- | --- |
| Depot | Courtyard | Warehouse | Dispatch ground floor |
| Caldera | Turbine hall | North ravine | Boiler tunnel |
| Saffron | Fountain court | Cistern walk upstairs | Silk souk |
| Tideway | Concourse | Quayside | Tram lane |
| Orchard | Wine court | Cellar loft upstairs | Vine arbour |
| Keel | Rib yard | Below the ridge | Machine hall |

The order repeats. Each team shares one home room. When the site moves, the nearest four of the room’s eight starting spots get priority. If those spots are occupied, visible or too close to opponents, the other four come into play. Depot can use a clear fallback elsewhere if the whole room is unsafe. The spawn checks use the final position after random variation. Cooldowns persist through a move.

The first pair of bots heads straight for the marked area. Other bots can enter from a neighbouring lane. See [route lengths from both sides](LANES.md) for the tradeoffs at each site.

Bots abandon expired zone routes and keep their own contact memory. The scoring ring follows the surface height so the bypass below the loft and the deck above the ridge remain separate. The timer divides a frame that crosses a move between the two sites, preserving fractional progress.

## References

[EA’s Battlefield 6 mode guide](https://www.ea.com/games/battlefield/battlefield-6/features/modes) describes King of the Hill as a team contest over a moving point, and Domination as scoring for holding territory. [EA’s map guide](https://www.ea.com/games/battlefield/battlefield-6/features/maps) illustrates how interior and street routes give infantry different choices as the focus shifts. Ironline uses its own sites, timings and spawn groups. A 100-point target ensures even an uninterrupted lead requires all three locations to activate.

## Checks

- Run `node --test tools/qa/rotation.test.mjs` for the two clocks, scoring, protected starts, transitions and return to static Control.
- Run `node tools/qa/rotation_matches.mjs` for a full circuit on every map. Append a map ID to check one. Use `--swap` to exchange the east and west team starts or `--seed 41515` to vary the lineup and decisions. The fixture fills the player slot with a fourth regular bot, simulates both teams at 20 Hz and leaves rendering and sound off.
- During development all 18 zones saw scoring in 4v4 play. In separate no-contact tests, all 288 trips from the 16 team starts per site reached the scoring volume within 35 seconds. Simultaneous arrivals sometimes queued for about three seconds near Cistern walk, Tram lane and Vine arbour. One side missed Vine arbour entirely in an early combat run. On the revised Orchard both sides entered and scored at all three sites. These short samples measure reachability and scoring. They leave full-match side balance open.

## Paired opening review

The [shared-start results](LANES.md#one-circuit-with-the-sides-exchanged) cover the current layouts. Every objective scored, though one side missed a full rotation at Dispatch, Boiler tunnel, Silk souk and Fountain court.

### Before the shared starts and new routes

With smoke active, regular 4v4 bots played one full 135-second circuit from each side using seed 39478. Both sides entered all 18 zones on both runs. Scores below are **west / east** at the end of the first circuit. Each column uses a different team on the west side.

| Map | Team 0 west | Team 1 west |
| --- | --- | --- |
| Depot | 38 / 18 | 26 / 40 |
| Caldera | 65 / 22 | 43 / 36 |
| Saffron | 53 / 23 | 71 / 13 |
| Tideway | 56 / 28 | 26 / 44 |
| Orchard | 63 / 17 | 34 / 39 |
| Keel | 59 / 33 | 37 / 40 |

These are opening scores from one seed, too few to establish a long-term advantage. Team 0 led after ten of the twelve openings. Caldera and Saffron favored the west start across both assignments, with the largest margin at Saffron.

A follow-up on Saffron with seed 41515 reversed the lead in both assignments. West trailed 18 / 53 with team 0 there and 32 / 43 with team 1 there. Keep checking recovery after the first rotation across more seeds before changing either side's routes.
