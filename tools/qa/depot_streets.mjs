import { Vector3 } from 'three';

// The outer routes first follow the protected back streets. Keep the
// warehouse and office gates explicit so shortcuts through the centre
// cannot hide a broken siding in either the route plan or the bot runs.
export const streetLimit = 70; // Gate to centre, including the indoor section.
export const approachLimit = 38; // 30 m along the screen plus staggered turns.
export const depotStreets = [
  { id: 'A', name: 'Warehouse', spawn: 0,
    via: [[-53, -30], [-18, -34], [0, -36], [18, -36], [55, -30]] },
  { id: 'B', name: 'Courtyard', spawn: 3, via: [[0, 0]] },
  { id: 'C', name: 'Office', spawn: 7,
    via: [[-53, 29.5], [-14, 35.5], [0, 40], [10, 42], [55, 29.5]] },
].map(lane => ({
  ...lane,
  via: lane.via.map(([x, z]) => new Vector3(x, 0, z)),
  limit: 2 * (streetLimit + (lane.via.length > 1 ? approachLimit : 0)),
}));
