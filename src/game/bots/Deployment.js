import { Vector3 } from 'three';

// Lane entrances beyond the home rooms, ordered like rotationSites:
// centre, north, south. Each pair is [west, east]. These are waypoints,
// never spawn positions. Detour owns the paths to and from the entrances.
export const entrances = {
  depot:   [[[-38, 0], [43, 9]], [[-53, -30], [55, -30]], [[-53, 29.5], [55, 29.5]]],
  caldera: [[[-18, 0], [18, 0]], [[-23, -21], [23, -21]], [[-25, 20], [21, 20]]],
  orchard: [[[-15.7, 1.73], [15.7, -1.73]], [[-21, -13], [21, -13]], [[-18, 15], [19, 17]]],
  saffron: [[[-21, 2.4], [21, -2.4]], [[-21, -23.6], [22, -21]], [[-19, 21], [19, 21]]],
  keel:    [[[-21, -5.9], [21, 5.9]], [[-27.6, -23], [24, -21]], [[-24, 22], [24, 22]]],
  tideway: [[[-20, 5.9], [20, -5.9]], [[-20, -6.4], [27, -19.4]], [[-23, 21], [23, 18]]],
};

// Called once on deployment. Leave the player free to choose a route.
// In Control the first pair heads straight to the scoring area. The other
// bots can approach from a neighbouring lane, then rejoin the normal AI.
export function deploymentRoute(bot) {
  const { mapId, mode, bots, nav } = bot.game;
  const lanes = entrances[mapId];
  if (!lanes || !mode?.teams || !bots?.includes(bot) || !nav?.closest) return null;
  let slot = 0;
  for (const peer of bots) {
    if (peer === bot) break;
    if (peer.team === bot.team) slot++;
  }
  const site = mode.control?.index ?? 0;
  let lane;
  if (mode.key === 'tdm') {
    lane = (slot + bot.stats.deaths) % 3;
  } else if (mode.control) {
    if (slot < 2 || slot % 2) return null;
    lane = site === 0 ? 1 + ((slot / 2 - 1 + bot.stats.deaths) % 2) : 0;
  } else return null;
  // Use the actual side, including swapped-start playtests. Don't send
  // a replacement who already spawned in the field back to a home door.
  const home = bot.game.level?.spawns?.[bot.team];
  if (!home?.some(pad => bot.position.distanceToSquared(pad.pos) < 4)) return null;
  const side = Number(bot.position.x > 0);
  const [x, z] = lanes[lane][side];
  const point = nav.closest(new Vector3(x, 0, z));
  return point && { point, site, lane };
}
