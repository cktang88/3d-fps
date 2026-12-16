# How the six maps play

In the pre-round [map picker](layouts/picker.webp), choose **Layouts** to compare the walking paths. Use **Explore** to walk a map without a match, or hold **M** during a round for the overhead map.

![Walkable space on all six maps after the changes](layouts/after.png)

<details>
<summary>Compare with the earlier layouts at 7a4f5d1</summary>

![Walkable space on all six maps before the changes](layouts/before.png)

</details>

White shows floors reachable from the opening objective. Each map has a 10 m scale bar. Upper and lower floors share one projection, so a bridge can look like a junction. The linked plans show tested connections, including the stairs between levels.

[See the same turns before and after the architectural repairs](JOINS.md).

## What the shape changes

| Map | Where the routes diverge | Shared start | Farther along |
| --- | --- | --- | --- |
| [Depot](../depot-routes.svg) | The broad yard gives way to railway blocks. Repair and Parcels let you change sides through buildings. | ![West exit](layouts/depot-start.webp) | ![Parcels passage](layouts/depot-turn.webp) |
| [Orchard](orchard.svg) | Two loops wrap the press court. From the east courtyard, reach the arbour by the cooperage road or save about ten metres through the east vault. | ![Team courtyard](layouts/orchard-start.webp) | ![Cooperage](layouts/orchard-turn.webp) |
| [Caldera](caldera.svg) | The west service tunnel opens onto the eastern cliff bend. On the other side, the boiler route bends around a return corridor. | ![West intake](layouts/caldera-start.webp) | ![Boiler return](layouts/caldera-turn.webp) |
| [Tideway](tideway.svg) | The halls cross diagonally under the departures board. The ticket office opens a short west approach to the quay, while the baggage annex pushes the east route out. | ![Departure hall](layouts/tideway-start.webp) | ![Ticket office](layouts/tideway-turn.webp) |
| [Keel](keel.svg) | The long hulls separate parallel paths. The ridge bends around a western ice inlet. The machine hall wraps around an eastern freight annex. | ![Crew entrance](layouts/keel-start.webp) | ![Machine hall annex](layouts/keel-turn.webp) |
| [Saffron](saffron.svg) | A winding market connects the fountain to offset gatehouses. Cross through the covered bends or climb to the cistern walk. | ![Home arcade](layouts/saffron-start.webp) | ![Market turn](layouts/saffron-turn.webp) |

These are Chromium captures from the layout pass. A few trim pieces changed after capture, including a pipe guard in Caldera.

## Who gets there first?

Each pair below is the mean navigation distance in metres to the scoring centre from the **west / east** starts. The controller also walked all eight starts per side to each of three [Rotating Control](rotation.md) sites, for 288 walks. The middle sites tend to be close. At a side site, a shorter route for one team can offset a longer one elsewhere.

| Map | Opening site | North site | South site |
| --- | --- | --- | --- |
| Depot | Courtyard 59.6 / 64.3 | Warehouse 75.2 / 67.9 | Dispatch 74.3 / 77.3 |
| Orchard | Wine court 33.4 / 33.7 | Cellar loft 38.2 / 42.4 | Arbour 44.7 / 40.9 |
| Caldera | Turbine hall 43.3 / 46.5 | Ravine 49.0 / 50.4 | Boiler 53.5 / 52.6 |
| Tideway | Concourse 45.3 / 45.3 | Quay 43.6 / 49.4 | Tram 51.8 / 45.6 |
| Keel | Rib yard 43.1 / 43.1 | Below ridge 61.3 / 54.1 | Machine hall 52.6 / 61.2 |
| Saffron | Fountain 53.4 / 52.7 | Cistern 58.2 / 64.3 | Market 63.2 / 57.3 |

Both teams start in a shared space on their side. The eight spots in each room are within 8 m of one another and have clear views of each other. In Team Deathmatch, bots choose exits by roster position and change their choice after a death. In Control, two head for the site immediately and teammates can approach through a different entrance. A bot leaving from a fallback position skips the trip back to the home room. Only Depot offers Free-for-All. A solo spawn waits if every available spot is within 12 m of another player.

### One circuit with the sides exchanged

These are **west / east** points after three 45-second sites, with regular bots filling all eight slots and seed 39478. The second run exchanges the teams' starting sides. A score includes decisions, encounters and time lost getting back into play. Route lengths alone cannot predict it.

| Map | First run | Teams exchanged |
| --- | ---: | ---: |
| Depot | 33 / 39 | 33 / 18 |
| Orchard | 54 / 40 | 49 / 36 |
| Caldera | 52 / 19 | 40 / 29 |
| Tideway | 46 / 33 | 53 / 32 |
| Keel | 49 / 38 | 13 / 74 |
| Saffron | 88 / 4 | 42 / 49 |

Every site scored in both runs. Four times, one side never entered during the 45 seconds. West missed Dispatch and east missed Boiler and Silk souk on the first run. West missed Fountain court on the swapped run. East took 41.8 seconds to enter Dispatch in that run.

West led in nine of the twelve runs. Results on Keel and Saffron changed sharply after the swap. Bots start the second and third phases wherever they finished the previous phase. On Orchard, the west team had a shorter home route to the loft but arrived later in both runs. One seed cannot establish a fair win rate. The [playtest queue](../QA_REPORT.md#queue-in-priority-order) tracks repeat runs and the time it takes a losing team to return.

## How to check a change

The figures on the floor diagrams count overlapping strips that allow a direct crossing. The test samples at one-metre intervals between the team areas. At each position it searches a strip extending two metres either way for a continuous north-to-south connection. A detour outside that strip counts as a turn. Multiple neighbouring samples can describe the same doorway.

| Samples with a connection | Before | After |
| --- | ---: | ---: |
| Across one gap between adjacent lanes | 558 / 848 | 204 / 848 |
| Across both gaps on one continuous path | 223 / 424 | 65 / 424 |
| Across both gaps within 12 m of the centre line | 68 / 150 | 0 / 150 |

The projection is intentionally permissive where floors overlap. Use the controller walks and the door and stair tests to confirm a path in three dimensions. The two northern routes on Tideway are a good example.

```sh
node tools/qa/lane_access.mjs --check
node tools/qa/map_routes.test.mjs --all-starts
node --test tools/qa/map_spawns.test.mjs tools/qa/rotation.test.mjs
node tools/qa/rotation_matches.mjs --opening
node tools/qa/rotation_matches.mjs
node tools/qa/rotation_matches.mjs --swap
```

After changing collision geometry, rebuild navigation and visibility, run `node tools/qa/map_routes.test.mjs --write` and `node tools/qa/lane_access.mjs --write`, then repeat the checks. The floor tool also accepts `--floors <directory> --json <file>` to export the individual masks and sample counts.

## Design references

- [Battlefield 6 map guide](https://www.ea.com/games/battlefield/battlefield-6/features/maps) informed the use of continuous building fronts to define streets.
- [Dust II overhead](https://totalcsgo.com/callouts/dust2) illustrates how a long street and a tunnel can meet at a small number of recognisable junctions.
- [Terminal guide](https://www.callofduty.com/guides/multiplayer-maps/call-of-duty-modern-warfare-iii-play-maps-core-multiplayer-map-guide-terminal) shows the change in scale between an interior hall and an exposed apron.
- [The birth of Ascent](https://playvalorant.com/en-us/news/dev/the-birth-of-ascent/) informed the practice of testing a layout without its surface art.
