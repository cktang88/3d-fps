// A separate visual layer over the cylinders used for collision and the
// visibility bake. All low fittings sit on the existing 5.3 m square plinth.
import * as THREE from 'three';
import { DetailLayer } from '../DetailLayer.js';

const pi = Math.PI;
const iron = 0x394551, zinc = 0xc7cacc, joint = 0x161d25, ivory = 0xe6debd;
const brass = 0xb17843, caution = 0xf2ad30, oxide = 0xd73b22;
const sides = [-1, 1];

export function dressGenerators(level) {
  const d = new DetailLayer(level);
  for (const side of sides) {
    const x = side * 5, z = side * 2;
    const enamel = side < 0 ? 0x509b9b : 0x5088a9;
    const stripe = side < 0 ? 0x8de8e1 : 0xaccded;
    // Local coordinates are tangential distance, height above floor and
    // distance from the centre shaft. Positive depth faces away from it.
    function station(a) {
      const s = Math.sin(a), c = Math.cos(a);
      const point = (u, y, r) => [x + c * u + s * r, y, z - s * u + c * r];
      const box = (u, y, r, w, h, depth, color, radius = 0, kind = 'paint') =>
        d.box(...point(u, y, r), w, h, depth, color, kind, radius, a);
      const disk = (u, y, r, depth, radius, color, kind = 'metal', steps = 16) =>
        d.rod(point(u, y, r), point(u, y, r + depth), radius, color, kind, steps);
      const hoop = (u, y, r, radius, wire, color, kind = 'metal') => {
        const g = new THREE.TorusGeometry(radius, wire, 5, 24);
        d.add(g.rotateY(a).translate(...point(u, y, r)), color, kind);
      };
      const bolt = (u, y, r, radius = 0.028) => d.bolt(...point(u, y, r), radius, zinc, s, 0, c);
      const pipe = (points, radius, color, kind = 'metal') =>
        d.pipe(points.map(p => point(...p)), radius, color, kind, 7, points.length * 2);
      return { point, box, disk, hoop, bolt, pipe };
    }

    // Split steel cooling jacket with rolled bands and pinned radial ribs.
    // Rings are open sleeves so the underlying gaskets stay visible.
    const sleeve = (r, y, h, color, kind = 'metal') => {
      const g = new THREE.CylinderGeometry(r, r, h, 48, 1, true);
      d.add(g.translate(x, y, z), color, kind);
    };
    sleeve(2.317, 2.43, 2.58, enamel, 'paint');
    sleeve(2.217, 4.89, 1.63, iron);
    for (let i = 0; i < 11; i++) {
      const y = 4.13 + i * 0.149;
      const g = new THREE.CylinderGeometry(2.235, 2.337, 0.102, 48, 1, true);
      d.add(g.translate(x, y, z), i % 4 ? enamel : stripe, 'paint');
    }
    for (const y of [1.16, 3.63, 6.04]) sleeve(y > 5 ? 2.48 : 2.394, y, 0.081, zinc);
    for (let i = 0; i < 16; i++) {
      const { point, box } = station(i * pi / 8);
      box(0, 4.91, 2.348, 0.141, 1.69, 0.137, iron);
      box(0, 4.91, 2.422, 0.068, 1.53, 0.026, zinc);
      for (const y of [1.27, 2.47, 3.56]) {
        d.rod(point(0, y - 0.065, 2.4), point(0, y + 0.065, 2.4), 0.137, brass, 'metal', 8);
      }
      // Anchorage ears and fasteners, sized so the corner feet still
      // sit on concrete when the casing curves away from the base.
      box(0, 0.914, 2.464, 0.326, 0.149, 0.307, iron);
      d.bolt(...point(0, 0.99, 2.557), 0.061, zinc, 0, 1, 0);
      d.bolt(...point(0, 6.302, 2.19), 0.076, zinc, 0, 1, 0);
      // Shoulder brackets under the inspection rail.
      d.rod(point(0, 5.62, 2.32), point(0, 6.1, 2.87), 0.07, iron, 'paint', 5);
      d.rod(point(0, 6.16, 2.85), point(0, 7.23, 2.85), 0.037, caution, 'paint', 7);
    }
    // A maintenance balcony below the two steam outlets.
    const lip = new THREE.RingGeometry(1.83, 2.93, 48);
    d.add(lip.rotateX(-pi / 2).translate(x, 6.16, z), iron, 'metal');
    sleeve(2.93, 6.12, 0.155, iron);
    sleeve(2.937, 6.18, 0.047, caution, 'paint');
    for (const y of [6.75, 7.22]) {
      const g = new THREE.TorusGeometry(2.85, 0.04, 6, 48);
      d.add(g.rotateX(pi / 2).translate(x, y, z), caution);
    }
    for (const y of [8.34, 10.61]) {
      sleeve(1.073, y, 0.085, zinc);
      for (let j = 0; j < 12; j++) {
        const { point } = station(j * pi / 6);
        d.bolt(...point(0, y + 0.105, 0.97), 0.048, iron, 0, 1, 0);
      }
    }

    for (const sign of sides) {
      // Enclose the old indicator plate with a gasket, door hinges,
      // overhanging lamp hood and a gland plate for the incoming cables.
      const control = station(sign * pi / 2);
      const { box, bolt, pipe } = control;
      box(0, 2, 2.47, 1.51, 1.9, 0.25, enamel, 0.042);
      box(0, 2.035, 2.598, 1.32, 1.46, 0.017, joint);
      box(0, 2.94, 2.543, 1.53, 0.066, 0.244, zinc, 0.018, 'metal');
      box(0, 2.89, 2.628, 1.14, 0.028, 0.047, 0xffdfa7, 0, 'light');
      for (const u of sides) {
        box(u * 0.688, 2, 2.618, 0.091, 1.81, 0.061, iron);
        for (const y of [1.29, 2.05, 2.71]) bolt(u * 0.688, y, 2.657);
        box(u * 0.48, 1.196, 2.609, 0.296, 0.087, 0.03, caution);
      }
      for (let j = 0; j < 4; j++) {
        const u = j * 0.08 - 0.12;
        pipe([[u, 2.22, 2.59], [u, 2.55, 2.332], [u, 3.14, 2.415],
          [u + 0.06, 3.27, 2.405], [u + 0.21, 3.4, 2.396], [u + 0.21, 3.81, 2.32]],
          0.03, j === 2 ? oxide : joint, 'paint');
      }
      // Brackets behind the broad FLASH UNIT board tie its ends back
      // to the shell. Bolts sit beyond the illuminated lettering.
      const face = station(sign > 0 ? 0 : pi);
      for (const j of sides) {
        face.box(j * 1.46, 2.91, 2.18, 0.113, 0.77, 0.65, iron);
        face.box(j * 1.614, 2.91, 2.49, 0.078, 0.94, 0.17, zinc);
        for (const y of [2.55, 3.27]) face.bolt(j * 1.61, y, 2.584);
      }
      face.box(0, 3.427, 2.49, 3.33, 0.088, 0.265, enamel, 0.018);
      face.box(0, 3.462, 2.625, 3.25, 0.018, 0.012, stripe);
      // Floor-level service grille below the painted unit number.
      face.box(0, 1.776, 2.423, 1.22, 0.823, 0.2, iron, 0.042);
      face.box(0, 1.776, 2.529, 1.08, 0.684, 0.032, joint);
      for (let n = 0; n < 6; n++) face.box(0, 1.53 + 0.1 * n, 2.55, 1.032, 0.043, 0.057, zinc);
      for (const j of sides) {
        face.box(j * 1.92, 0.428, 2.666, 0.147, 0.758, 0.065, iron);
        for (const y of [0.2, 0.635]) face.bolt(j * 1.92, y, 2.714, 0.043);
      }
      coolingFan(d, station(sign * pi / 2 + pi / 4), enamel);
      manifold(d, station(sign * pi / 2 - pi / 4), enamel);
    }
  }
  // Cable ladders beneath the gallery and on the two switching walls.
  // Keep the centre clear beneath the deck for the long work lights.
  for (const s of sides) {
    const z = -10 + 1.08*s;
    for (const a of sides) d.box(0,3.021,z+0.314*a,23.8,0.137,0.043,zinc,'metal');
    for (let i=-19;i<=19;i++) d.box(i*0.6,2.973,z,0.084,0.042,0.646,iron);
    for (let k=-1;k<=1;k++) {
      const u = z+k*0.168;
      d.rod([-11.86,3.067,u],[11.86,3.067,u],0.071,k===s?caution:joint,'paint',7);
    }
    for (const side of sides) {
      const u = -10 + side*1.45;
      d.box(11.776*s,1.31,u,0.093,1.33,0.078,brass,'metal');
      for (const y of [0.79,1.82]) d.bolt(11.72*s,y,u,0.042,zinc,-s,0,0);
    }
    for (const zz of [-19,-7,7,19]) for (const a of sides) {
      const u = zz + a*2.64;
      // Segmented lamp guards replace the door-like strips on closed panels.
      for(let k=0;k<6;k++) d.box(29.247*s,2.48+k*0.28,u,0.062,0.137,0.218,iron);
      for(const offset of [-0.37,0.37]) {
        d.box(29.286*s,2.04,u+offset,0.086,3.74,0.069,zz<0?0x328297:brass);
      }
      for(let k=0;k<3;k++) {
        const t = zz + (0.949+0.084*k)*a;
        d.pipe([[29.398*s,2.646,t],[29.32*s,2.84,t],[29.36*s,2.96,t+0.43*a],
          [29.39*s,3.13,t+0.81*a],[29.46*s,3.72,t+0.81*a]],0.033,k===0?brass:joint,'metal',6,8);
      }
    }
  }
  d.finish();
}

// Diagonal corners have room for a bearing housing, service hatch and
// seven swept vanes behind a welded wire guard.
function coolingFan(d, { point, box, disk, hoop, bolt }, enamel) {
  box(0, 1.86, 2.584, 1.076, 1.971, 0.432, enamel, 0.067);
  box(0, 1.177, 2.64, 1.21, 0.43, 0.535, iron, 0.031);
  box(0, 1.028, 2.739, 1.27, 0.11, 0.493, zinc);
  for (const s of sides) {
    box(s * 0.418, 1.644, 2.838, 0.121, 0.497, 0.122, zinc);
    bolt(s * 0.418, 1.291, 2.917, 0.05);
    box(s * 0.445, 2.91, 2.541, 0.12, 0.311, 0.26, iron);
    bolt(s * 0.445, 3.012, 2.671, 0.041);
  }
  const h = 2.263;
  disk(0, h, 2.58, 0.342, 0.626, zinc, 'metal', 32);
  disk(0, h, 2.923, 0.041, 0.518, joint, 'paint', 32);
  for (let i = 0; i < 12; i++) {
    const a = i * pi / 6;
    bolt(Math.cos(a) * 0.572, h + Math.sin(a) * 0.572, 2.93, 0.033);
  }
  for (let i = 0; i < 7; i++) {
    const a = i * pi * 2 / 7;
    const at = (r, angle, depth) => point(Math.cos(angle) * r, h + Math.sin(angle) * r, depth);
    const positions = [at(0.1,a,2.987), at(0.487,a+0.21,3.036), at(0.448,a+0.78,2.991), at(0.1,a+0.52,2.976)];
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3));
    blade.setIndex([0,1,2,0,2,3]);
    d.add(blade, 0x9ba7a9, 'metal');
  }
  disk(0, h, 2.966, 0.111, 0.135, caution, 'paint');
  bolt(0, h, 3.086, 0.047);
  for (const r of [0.232, 0.36, 0.49]) hoop(0, h, 3.076, r, 0.013, iron);
  for (let k = 0; k < 3; k++) {
    const dx = 0.483 * Math.cos(k * pi / 3), dy = 0.483 * Math.sin(k * pi / 3);
    d.rod(point(dx,h+dy,3.074),point(-dx,h-dy,3.074),0.012,zinc,'metal',5);
  }
  for (const s of sides) {
    d.rod(point(s * 0.49, h, 2.903), point(s * 0.49, h, 3.093), 0.023, zinc);
    d.rod(point(s * 0.23, 1.44, 2.823), point(s * 0.23, 1.635, 2.823), 0.068, brass);
  }
}

function manifold(d, { point, box, disk, hoop, bolt, pipe }, enamel) {
  // Split risers feed the top bearing. The two slim copper tubes return
  // beneath the cut-off wheel, with common supports at the wall.
  for (const s of sides) {
    const u = s * 0.322;
    pipe([[u, 0.852, 2.666],[u, 2.572, 2.666],[u, 3.361, 2.667],
      [u, 3.66, 2.691],[u, 3.967, 2.68],[u, 4.18, 2.544],[u, 4.212, 2.212]],
      0.143, s < 0 ? brass : zinc);
    for (const y of [1.09, 1.169, 2.99, 3.069]) {
      d.rod(point(u, y, 2.666), point(u, y + 0.061, 2.666), 0.21, iron, 'paint');
    }
    for (const y of [1.237, 3.136]) for (let k = 0; k < 6; k++) {
      d.bolt(...point(u + 0.177 * Math.cos(k*pi/3), y, 2.666 + 0.177 * Math.sin(k*pi/3)), 0.025, zinc, 0, 1, 0);
    }
    const x = s * 0.065;
    pipe([[x, 0.88, 2.81],[x, 1.24, 2.81],[x, 1.49, 2.898],
      [x, 1.642, 2.913],[x, 1.775, 2.863]], 0.041, brass);
  }
  for (const y of [1.45, 2.771, 3.564]) {
    box(0, y, 2.578, 1.052, 0.174, 0.499, enamel, 0.033);
    for (const s of sides) bolt(s*0.43, y, 2.835);
  }
  box(0, 1.917, 2.651, 0.914, 0.411, 0.464, iron, 0.08);
  disk(0,1.917,2.846,0.16,0.21,brass);
  disk(0,1.917,2.98,0.24,0.068,zinc);
  hoop(0,1.917,3.141,0.317,0.039,oxide,'paint');
  for (let k = 0; k < 3; k++) {
    const r = 0.305, dx = Math.cos(k*pi/3)*r, dy = Math.sin(k*pi/3)*r;
    d.rod(point(-dx,1.917-dy,3.141), point(dx,1.917+dy,3.141), 0.022, oxide, 'paint', 6);
  }
  disk(0,2.449,2.401,0.435,0.205,iron);
  disk(0,2.449,2.839,0.042,0.183,ivory,'paint');
  hoop(0,2.449,2.883,0.176,0.022,zinc);
  for (let i = 0; i < 13; i++) {
    const a = (i - 6) * pi / 8, dx = Math.sin(a), dy = Math.cos(a);
    d.rod(point(0.118*dx,2.449+0.118*dy,2.892),point(0.148*dx,2.449+0.148*dy,2.892),0.008,iron,'paint',4);
  }
  d.rod(point(-0.033,2.419,2.899),point(0.096,2.537,2.899),0.013,oxide,'paint',5);
  bolt(0,2.449,2.9,0.024);
}
