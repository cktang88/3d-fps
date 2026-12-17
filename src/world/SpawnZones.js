import { Vector3 } from 'three';

// Each team's spawn room as [minX, maxX, minZ, maxZ], west side first. Edges
// follow the room walls and cross each doorway in the wall plane, so an
// opponent stops on the threshold. A single entry is mirrored for the east.
// Check a change with: node --test tools/qa/spawn_zones.test.mjs
const ROOMS = {
  // The west bay and the back aisle behind its starts. In the east, the
  // strip between its two exits.
  depot: [[-58, -50, -2.25, 2.25], [51.5, 58, -5.75, 7]],
  caldera: [-42.5, -35, -8.13, 8.13],
  saffron: [-42.5, -35.4, -8.93, 8.93],
  orchard: [-33.5, -26.66, -8.8, 8.8],
  keel: [-45, -36.6, -12.2, 12.2],
  tideway: [-41, -33.4, -12.5, 12.5],
};
// A floor above or below a room stays open.
const BELOW = 1, ABOVE = 3;

export function spawnRooms(mapId, spawns) {
  const rooms = ROOMS[mapId];
  if (!rooms) return [];
  const sides = Array.isArray(rooms[0]) ? rooms : [rooms, [-rooms[1], -rooms[0], rooms[2], rooms[3]]];
  return sides.map(([x0, x1, z0, z1], side) => {
    const y = spawns?.[side]?.[0]?.pos.y ?? 0;
    return { side, team: side, min: new Vector3(x0, y - BELOW, z0), max: new Vector3(x1, y + ABOVE, z1) };
  });
}

const inside = (zone, p, margin = 0) => p.y >= zone.min.y && p.y <= zone.max.y
  && p.x > zone.min.x - margin && p.x < zone.max.x + margin
  && p.z > zone.min.z - margin && p.z < zone.max.z + margin;

// A room belongs to the team that starts in it. Playtests can exchange the
// starting sides after loading, so assign owners when a round begins.
export function claimSpawnZones(level) {
  for (const zone of level?.spawnZones ?? []) {
    const owner = [0, 1].find(team => level.spawns[team]?.length && level.spawns[team].every(pad => inside(zone, pad.pos)));
    zone.team = owner ?? zone.side;
  }
}

// Rooms only apply between the two sides of a team mode.
export function closedZones(game) {
  return game.mode?.teams ? game.level?.spawnZones ?? [] : [];
}

/** Another team's spawn room containing `p`, widened by `margin`. */
export function enemyZone(zones, team, p, margin = 0) {
  for (const zone of zones) if (zone.team !== team && inside(zone, p, margin)) return zone;
  return null;
}

/**
 * Stop a horizontal move `m` from `p` at the edge of another team's room,
 * keeping a body `radius` outside. Motion along the edge is kept. Returns the
 * outward normal of the edge it stopped at, or null if the move is clear.
 */
export function fenceMove(zones, team, p, m, radius) {
  let normal = null;
  for (const zone of zones) {
    if (zone.team === team || p.y < zone.min.y || p.y > zone.max.y) continue;
    const x0 = zone.min.x - radius, x1 = zone.max.x + radius, z0 = zone.min.z - radius, z1 = zone.max.z + radius;
    const x = p.x + m.x, z = p.z + m.z;
    if (!(x > x0 && x < x1 && z > z0 && z < z1)) continue;
    const edges = [
      [p.x <= x0, p.x - x0, x - x0, -1, 0], [p.x >= x1, x1 - p.x, x1 - x, 1, 0],
      [p.z <= z0, p.z - z0, z - z0, 0, -1], [p.z >= z1, z1 - p.z, z1 - z, 0, 1],
    ];
    const crossed = edges.filter(e => e[0]);
    if (crossed.length) {
      // Stop on the edge crossed least deeply, which is the one entered.
      const [, , depth, nx, nz] = crossed.reduce((a, b) => (b[2] < a[2] ? b : a));
      m.x += nx * depth; m.z += nz * depth;
      normal = { x: nx, z: nz };
    } else {
      // Already inside, which spawning or rounding can leave: allow any
      // move toward the nearest edge, never one deeper in.
      const [, , , nx, nz] = edges.reduce((a, b) => (b[1] < a[1] ? b : a));
      const into = m.x * nx + m.z * nz;
      if (into < 0) { m.x -= nx * into; m.z -= nz * into; }
      normal = { x: nx, z: nz };
    }
  }
  return normal;
}
