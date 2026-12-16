import * as THREE from 'three';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const trim = { collide: false, nav: false, map: false, cast: false };
const overhead = { nav: false, map: false };
const steel = { ...trim, cast: true };

// Two sheltered transfer galleries around a sunlit road. The wide factory
// doors face the yard, the narrower personnel passages open into the flanks.
export function buildTransferHall(level) {
  const box = level.box.bind(level);
  const mark = level.decalA.bind(level);
  const beam = level.beam.bind(level);
  const concrete = (x, z, w, d, h, pier = false) => {
    box('concreteWall', x, h / 2, z, w, h, d, { uv: 3.2 });
    // The pier caps and plinths project past the adjoining wall courses.
    const base = pier ? 0.74 : 0.72;
    box('concreteDirty', x, base / 2, z, w + 0.05, base, d + 0.05, trim);
    box('concrete', x, h, z, w + 0.1, pier ? 0.16 : 0.13, d + 0.1, trim);
    level.blob(x, z, w + 1.5, d + 1.5, 0, 0.013, 0.7);
  };
  for (const end of [-1, 1]) {
    const north = end < 0;
    const z = north ? -9.8 : 19.8, inner = north ? -4 : 11.5;
    const roof = north ? -5.35 : 15.25, depth = north ? 8.9 : 9.1;
    const slots = north ? [[-13, -8.8], [0, 6.6]] : [[-6.6, 0], [10.7, 14]];
    const face = v(0, 0, end);
    let left = -15;
    for (const [a, b] of [...slots, [15, 15]]) {
      concrete((a + left) / 2, z, a - left, 0.48, 5.45);
      left = b;
    }
    for (const [a, b] of slots) {
      const mid = (a + b) / 2, w = b - a, h = w > 5 ? 4.65 : 3.3;
      level.doors.push({ name: 'Transfer hall', x: mid, z, nx: 0, nz: end, y0: 0, top: h - 0.11, w });
      box('concrete', mid, (5.5 + h) / 2, z, w, 5.5 - h, 0.48, overhead);
      box('metalDark', mid, h, z, w + 0.3, 0.22, 0.73, trim);
      box('rackBeam', mid, h + 0.24, z, w + 0.36, 0.28, 0.67, trim);
      for (const x of [a - 0.12, b + 0.12]) {
        box('metalDark', x, h / 2, z, 0.27, h, 0.62, trim);
        for (const s of [-1, 1]) mark('tape', v(x, 1.14, z + s * 0.31), v(0, 0, s), 1.85, 0.205, Math.PI / 2);
      }
      level.groundDecal('tape', mid, z + end * 0.46, w, 0.16);
    }
    // Clerestory. Keep real openings between the transoms for daylight.
    box('corrugated', 0, 6.06, z, 30, 1.12, 0.28, overhead);
    box('metalDark', 0, 6.59, z, 30.15, 0.16, 0.48, trim);
    box('corrugated', 0, 8.66, z, 30, 0.68, 0.28, overhead);
    box('metalDark', 0, 8.28, z, 30.15, 0.12, 0.42, trim);
    for (let i = -5; i <= 5; i++) {
      box('steel', i * 3, 7.25, z, 0.14, 3.55, 0.34, steel);
    }
    box('corrugated', 0, 9.05, roof, 31.3, 0.24, depth + 0.6, overhead);
    for (const s of [-1, 1]) {
      const zz = roof + s * depth / 2;
      box('metalDark', 0, 8.95, zz, 31.4, 0.56, 0.38, steel);
      box('rackBeam', 0, 9.26, zz, 31.6, 0.13, 0.46, trim);
    }
    for (const x of [-12, -6, 0, 6, 12]) {
      box('steel', x, 8.71, roof, 0.18, 0.48, depth, steel);
      beam('steel', v(x, 6.45, z), v(x, 8.7, z - 2.6 * end), 0.16, 0.22);
    }
    // A short return at the inside edge limits views diagonally across the
    // hall. Leave passing space on both sides and stagger it between galleries.
    const postX = end * 5.9;
    concrete(postX, inner, 3.25, 0.76, 3.2);
    box('steel', postX, 5.9, inner, 0.48, 5.4, 0.48, steel);
    box('rackBeam', postX, 3.34, inner, 3.4, 0.15, 0.89, trim);
    mark('sign1', v(postX, 1.8, inner - end * 0.38), v(0, 0, -end), 0.85, 0.85);
    mark('st07', v(end * 3.85, 3.45, z + end * 0.24), face, 4.7, 2.1);

    for (const side of [-1, 1]) {
      const x = side * 15, n = v(side, 0, 0);
      const mid = (z + inner) / 2;
      concrete(x, mid, 0.42, Math.abs(z - inner), 4.85);
      box('corrugated', x, 6.9, mid, 0.24, 4.1, Math.abs(z - inner), overhead);
      for (const zz of [inner, z]) {
        concrete(x, zz, 0.9, 0.9, 5.45, true);
        box('metalDark', x, 7.2, zz, 0.58, 3.6, 0.58, steel);
        box('rackBeam', x, 5.59, zz, 0.97, 0.24, 0.97, trim);
        mark('tape', v(x + 0.45 * side, 1.65, zz), n, 2.75, 0.32, Math.PI / 2);
      }
      mark('leak1', v(x + side * 0.21, 3, mid), n, 2.6, 3.7);
      // Chamfer the top of each road portal without narrowing the pavement.
      beam('steel', v(x, 4.7, inner), v(x, 7.65, inner - end * 3.3), 0.46, 0.54);
      box('rackBeam', x, 7.66, mid, 0.53, 0.34, Math.abs(z - inner), steel);
      box('metalDark', x, 8.86, roof, 0.42, 0.56, depth, steel);
    }
  }
  // Bridge crane and runway. Only the heavy spans carry overhead collision.
  // The truss web, rail, cables and suspended cab share static material batches.
  for (const side of [-1, 1]) {
    const x = 15 * side;
    level.doors.push({ name: 'Crane portal', x, z: 3.75, nx: side, nz: 0, y0: 0, top: 4.7, w: 14.6 });
    box('metalDark', x, 7.86, 3.75, 0.66, 0.62, 15.5, overhead);
    box('rackBeam', x, 8.2, 3.75, 0.72, 0.15, 15.6, trim);
    for (const base of [-4, 11.5]) {
      box('metalPainted', x, 10.83, base, 0.87, 3.85, 0.87, steel);
      beam('steel', v(x, 11.6, base), v(x, 9.15, base < 0 ? -8.1 : 15.6), 0.24, 0.29);
    }
    box('metalDark', x, 12.88, 4.8, 0.88, 0.58, 29.2, overhead);
    box('rackBeam', x, 13.22, 4.8, 0.98, 0.12, 29.3, trim);
    const z = 4.8 + side * 1.22;
    for (const y of [13.7, 15.65]) {
      box('rackBeam', 0, y, z, 31.9, 0.43, 0.46, overhead);
      box('metalDark', 0, y - 0.26, z, 32, 0.09, 0.6, trim);
    }
    for (let i = 0; i < 12; i++) {
      const xx = -15 + i * 2.5, dy = i % 2 ? 1.95 : 0;
      beam('rackBeam', v(xx, 13.7 + dy, z), v(xx + 2.5, 15.65 - dy, z), 0.27, 0.28);
    }
    box('rackBeam', x, 14.7, 4.8, 1.3, 2.57, 3.2, overhead);
    mark('st07', v(x + side * 0.65, 14.66, 4.8), v(side, 0, 0), 2.8, 1.35);
    level.wire(v(x, 12.8, -9.8), v(x, 13.5, 4.8), 1.73, 0.039);
  }
  box('metalDark', -7, 13.5, 4.8, 4.1, 0.48, 3.55, overhead);
  box('rackBeam', -7.5, 12.2, 4.8, 2.35, 2.5, 2.2, overhead);
  box('black', -7.5, 12.47, 4.8, 2.39, 1.29, 2.24, trim);
  for (const x of [-8.57, -7.5, -6.43]) box('metalDark', x, 12.47, 4.8, 0.1, 1.35, 2.29, trim);
  for (const side of [-1, 1]) {
    level.cyl('cable', v(-5.35, 13.4, 4.8 + side * 0.52), v(-5.35, 8.32, 4.8 + side * 0.12), 0.054, 6);
  }
  box('rackBeam', -5.35, 8.23, 4.8, 0.48, 0.53, 1.2, steel);
  for (const side of [-1, 1]) mark('tape', v(-5.35 + 0.24 * side, 8.23, 4.8), v(side, 0, 0), 1.1, 0.42);
}
