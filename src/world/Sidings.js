import * as THREE from 'three';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const trim = { collide: false, nav: false, map: false, cast: false };
const overhead = { nav: false, map: false };

// Perimeter connections between the ruins, warehouse and office. Keep the
// openings staggered so each main street has both a through lane and a back way.
export function buildSidings(level) {
  const box = level.box.bind(level);
  const mark = level.decalA.bind(level);
  function wall(mat, x, z, w, d, h) {
    box(mat, x, h / 2, z, w, h, d, { uv: 2.6 });
    level.blob(x, z, w + 1.5, d + 1.5, 0, level.groundTop(x, z) + 0.009, 0.7);
  }
  function wing(mat, a, b, z, h) {
    wall(mat, (a + b) / 2, z, b - a, 0.44, h);
    box('concrete', (a + b) / 2, h, z, b - a + 0.1, 0.13, 0.53, trim);
  }
  function turn(mat, x, a, b, h) {
    wall(mat, x, (a + b) / 2, 0.44, b - a, h);
    box('concrete', x, h + 0.01, (a + b) / 2, 0.53, 0.13, b - a + 0.1, trim);
  }

  // Continue the two broken houses into the service road. The stepped brick
  // edges are solid. Leave the floor clear around the windows and the turns.
  for (const north of [true, false]) {
    const z = north ? -12.5 : 21.4, side = north ? 1 : -1;
    const start = north ? -37.74 : -37.84, split = north ? -34.7 : -33.6;
    const low = north ? 1.95 : 2.28;
    wall('plaster', (start + split) / 2, z, split - start, 0.36, 3.18);
    wall('brick', (split - 31.2) / 2, z, -31.2 - split, 0.34, low);
    wall('plaster', -30.6, z, 1.2, 0.36, 2.82);
    for (let i = 0; i < 3; i++) {
      const w = 1.38 - i * 0.43;
      box('brick', split + w / 2, low + 0.1 + i * 0.2, z, w, 0.2, 0.32, trim);
    }
    level.beam('woodDark', v(split - 0.4, 3.08, z), v(split + 1.95, low + 0.17, z), 0.16, 0.2);
    mark(north ? 'graf7' : 'graf12', v(split - 1.5, 1.46, z + side * 0.18), v(0, 0, side), 2.32, 2.18);

    const end = north ? -17.8 : -18.4, road = north ? -13.8 : 22.6;
    wing('concreteDirty', -25.6, end, road, 3.2);
    if (north) turn('concreteDirty', -25.6, -18, road, 3.2);
    else turn('concreteDirty', end, road, 27.1, 3.2);
    mark(north ? 'stZone' : 'sign2', v(-21.8, 1.83, road + side * 0.22), v(0, 0, side),
      north ? 3.4 : 0.75, north ? 1.04 : 0.75);
    mark('leak2', v(-23.9, 1.83, road - side * 0.22), v(0, 0, -side), 1.25, 2.65);
    level.groundDecal('tape', -27.9, z, 3.4, 0.18);
  }

  // Cantilevered loading shelters. Roof and backing wall carry collision.
  // Braces sit above the pedestrian opening and share the existing steel batch.
  function shelter(a, b, z, side, h, roof, fascia) {
    const mid = (a + b) / 2, width = b - a, lip = z + side * 3.36;
    const canopy = box(roof, mid, h + 0.12, z + side * 1.5, width + 0.5, 0.22, 3.72, overhead);
    // The open bays keep outdoor light and drifting dust. Only rain stops at the roof.
    const bounds = new THREE.Box3().setFromBufferAttribute(canopy.attributes.position);
    bounds.min.y = 0;
    (level.rainShelters ??= []).push(bounds);
    box(fascia, mid, h, lip, width + 0.58, 0.38, 0.15, trim);
    for (const x of [a + 0.26, mid, b - 0.26]) {
      box('metalDark', x, h / 2, z, 0.21, h, 0.51, trim);
      box('steel', x, h - 0.1, z + side * 1.64, 0.16, 0.2, 3.34, trim);
      level.beam('steel', v(x, h - 1.03, z), v(x, h - 0.16, z + side * 2.45), 0.14, 0.18);
    }
    level.groundDecal('tape', mid, lip, width - 0.6, 0.14);
    for (const x of [a + 0.35, b - 0.35]) level.groundDecal('tape', x, z + side * 1.93, 2.7, 0.14, Math.PI / 2);
  }

  // Warehouse service ducts cross over the two northern passages. The rear
  // loading bays face opposite directions, leaving the large goods doors clear.
  for (const west of [true, false]) {
    const a = west ? -44 : 32, b = a + 11, z = west ? -40.5 : -42.5;
    const side = west ? -1 : 1, h = 3.95;
    wall('corrugated', (a + b) / 2, z, b - a, 0.44, h);
    box('concreteDirty', (a + b) / 2, 0.38, z, b - a + 0.04, 0.76, 0.48, trim);
    shelter(a, b, z, side, h, 'corrugated', 'rackBeam');
    if (west) turn('concreteWall', b, -46, z, h);
    else {
      turn('concreteWall', a, z, -38, h);
      turn('concreteWall', b, -47, z, 3.14);
    }
    mark('stZone', v(a + 3, 2.08, z + side * 0.22), v(0, 0, side), 3.5, 1.09);
    mark(west ? 'graf2' : 'graf9', v(b - 3, 1.92, z - side * 0.22), v(0, 0, -side), 2.06, 2.06);
    const link = west ? -43.5 : -40.5, x = west ? -30.5 : 29.5;
    wing('concreteWall', west ? -28 : 18, west ? -18 : 27, link, h);
    box('metalPainted', x, 3.63, link, 5.04, 0.52, 0.78, overhead);
    for (const dx of [-2.26, 0, 2.26]) box('steel', x + dx, 3.63, link, 0.12, 0.62, 0.9, trim);
    level.groundDecal('tape', x, link, 3.7, 0.16);
  }

  // South: the low brick garden walls meet blank piers of the office. Keep
  // the covered collection bays out at the perimeter, away from upper windows.
  wing('brick', -19, -14, 41, 2.6);
  wing('brick', 10, 20, 38, 2.6);
  turn('brick', 20, 34, 38, 2.6);
  wing('concreteDirty', -33, -23, 41, 3.15);
  turn('concreteDirty', -23, 37.7, 41, 3.15);
  wing('concreteDirty', 24.5, 30, 41, 3.15);
  turn('concreteDirty', 24.5, 41, 45, 3.15);
  mark('graf5', v(-29.4, 1.62, 40.78), v(0, 0, -1), 2.5, 2.5);
  mark('leak0', v(27.8, 1.86, 40.78), v(0, 0, -1), 1.52, 2.45);
  for (const west of [true, false]) {
    const x = west ? -43 : 43, z = west ? 44 : 41, side = west ? 1 : -1;
    wall('brick', x, z, 10, 0.44, 3.55);
    if (west) turn('brick', -38, z, 49, 3.55);
    else turn('brick', 44, z, 46, 2.85);
    shelter(x - 5, x + 5, z, side, 3.55, 'concrete', 'containerBlue');
    mark('sign1', v(x - 2, 1.81, z + side * 0.22), v(0, 0, side), 0.64, 0.64);
    mark('leak3', v(x + 2.7, 2.01, z - side * 0.22), v(0, 0, -side), 1.54, 2.91);
  }
}
