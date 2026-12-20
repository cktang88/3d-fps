// The entry courts face one another across the estate. Work from the
// existing wall faces and bolt locations, in metres. All dressing stays
// in the existing detail, decal and foliage batches.
import * as THREE from 'three';
import { geranium } from './OrchardDetail.js';

const sides = [-1, 1];
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const iron = 0x554035, rubbed = 0xab8254;

// Flat-backed details on a single wall share one position and tint buffer.
function patch(d, kind, points, colors, faces) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(faces);
  d.add(g, 0xffffff, kind);
}

// One lamp beside each courtyard window. Ground glass reflects
// the pale court through a darker rim beneath the wrought iron cap.
function lamp(d, x, z, face) {
  const at = (y, depth) => [x, y, z + face * depth];
  d.box(...at(2.316,.532),.122,.194,.126,0xcbbea1,'paint');
  for(const a of sides){
    d.box(...at(2.316+.104*a,.532),.156,.016,.16,0x463835,'metal',.003);
    for(const t of sides)d.box(x+.062*a,2.316,z+face*.532+.064*t,.008,.194,.008,iron,'metal');
    d.box(...at(2.316+.121*a,.414),.02,.021,.294,iron,'metal');
  }
  d.box(...at(2.308,.262),.074,.368,.026,iron,'metal');
  for(const y of [2.153,2.463])d.bolt(...at(y,.275),.008,rubbed,0,0,face);
  // The iron scroll rises from the wall into the underside of the shelf.
  d.pipe([at(2.136,.272),at(2.109,.327),at(2.139,.387),
    at(2.186,.466),at(2.168,.51),at(2.14,.486)],.007,iron,'metal',5,10);
  const center = z + face * .532;
  for (const side of [0, -1, 1]) {
    const panel = new THREE.PlaneGeometry(side ? .124 : .118, .181, 2, 3);
    const color = [], uv = panel.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), h = uv.getY(i);
      const rim = Math.abs(u - .5) * 2;
      const glaze=(.71-.24*rim)*(.91+.25*h);
      color.push(glaze,glaze*.938,glaze*.82);
    }
    panel.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    const yaw = side ? side * Math.PI / 2 : face > 0 ? 0 : Math.PI;
    panel.rotateY(yaw).translate(x + .062 * side, 2.316, center + (side ? 0 : face * .064));
    d.add(panel, 0xffffff, 'paint');
  }
}

// Small areas of exposed ashlar at the projecting corners. A dark mortar
// border and a shallow irregular bevel give the stones depth in raking light.
function masonry(d, s, z, along, rand) {
  const pos = [], tint = [], index = [];
  const x = 26.995;
  const outline = [[-.48,-.29],[-.39,-.49],[.42,-.48],[.51,-.27],
    [.48,.37],[.35,.49],[-.3,.48],[-.49,.26]];
  for (let row = 0; row < 5; row++) {
    const n = [2, 4, 4, 2, 1][row];
    const h = .59 + .174 * row;
    let u = z + along * (.13 + rand() * .19 + [.14,0,.33,.37,.63][row]);
    for (let i = 0; i < n; i++) {
      const width = .23 + rand() * .19;
      const j = pos.length / 3;
      const center = u + along * width / 2;
      const color = new THREE.Color([0xb4936c,0xbca287,0xb38d68,0xb4a28e][Math.floor(rand() * 4)]);
      for (const [du, dy] of outline) {
        // Limewash covers part of the stones on the perimeter. Break the
        // outline there, leaving only a thin seam at internal joints.
        const outer = (du * s * along > 0 ? i === 0 : i === n-1) ||
          (dy < 0 ? row === 0 : row >= 3);
        const erode = outer ? .44 : .075;
        const radius = 1.035 - erode * rand();
        const a = width * du * radius;
        const b = .174 * dy * (radius + (rand() - .5) * .087);
        const fleck = rand();
        const shade = outer ? .58 + .39 * fleck : .38 + .23 * fleck;
        for (const [r, depth, value] of [[1,.002,shade],[.82,.006,.69 + fleck * .34]]) {
          pos.push(s * (x + depth), h + b*r, center - s * a*r);
          tint.push(color.r * value, color.g * value, color.b * value);
        }
      }
      const middle = pos.length / 3;
      pos.push(s * (x + .008), h, center);
      tint.push(color.r*.87, color.g*.87, color.b*.87);
      for (let a = 0; a < 8; a++) {
        const p = j + a*2, q = j + ((a+1)%8)*2;
        index.push(p,q,q+1, p,q+1,p+1, middle,p+1,q+1);
      }
      u += along * width;
    }
  }
  patch(d, 'stone', pos, tint, index);
}

function hitch(l, d, s, t) {
  // Hitching rings at the outer turns of the carriage entrance.
  const z = t * 8.04;
  d.box(s * 27.004, 1.482, z, .018, .144, .077, iron, 'metal');
  for (const a of sides) d.bolt(s * 27.013, 1.482 + .049*a, z, .009, rubbed, s, 0, 0);
  const loop = new THREE.TorusGeometry(.058, .007, 6, 20);
  d.add(loop.rotateY(Math.PI / 2).translate(s * 27.044, 1.424, z), iron, 'metal');
  d.rod([s * 27.011,1.482,z], [s * 27.059,1.482,z], .016, iron, 'metal', 8);
  l.decalA('leak3', v(s * 26.995, 1.073, z), v(s,0,0), .225, .87, 0, { lift:.005 });
}

function planter(d, leaf, s, z, rand) {
  const side = s * Math.PI / 2;
  const x = 23.91 * s;
  // The painted box sits between the existing sill and the low stone curb.
  for (let j = 0; j < 18; j++) {
    const panel = new THREE.PlaneGeometry(.197, .68);
    panel.rotateY(side).translate(x + s*.005, .761, z + (j - 8.5) * .204);
    d.add(panel, j % 3 ? 0x485d4d : 0x465345, 'paint');
  }
  for (const a of sides) {
    d.box(x + s*.012, .76 + .334*a, z, .049, .066, 3.67, 0x435943, 'wood');
    for (const p of [.49, 1.52]) {
      d.box(x + s*.043, .751, z + p*a, .044, .789, .064, iron, 'metal');
      d.bolt(x + s*.065, .46, z + p*a, .018, rubbed, s, 0, 0);
    }
  }
  const cream = z < 0;
  for (let j = -2; j <= 2; j++) {
    const u = z + .717*j + (rand() - .5) * .24;
    const fall = .3 + .51 * rand();
    const end = u + .15 * Math.sin(u * 9);
    d.pipe([[s*23.938,1.275,u], [s*24.07,1.197,u], [s*24.055,1.185-fall,end]], .01, 0x586226, 'leaf', 3, 4);
    leaf(s*24.055,1.18 - fall*.39, (u+end)*.5, .45, fall + .32, 0, side);
    geranium(d,[s*23.938,1.275,u],[s*24.116,1.395+rand()*.094,u+.09*Math.cos(u)],
      cream ? 0xffefca:0xdc5253,side);
  }
  for (const a of sides)
    leaf(s*23.89, 3.56, z + a * 1.27, .8, 1.28, 0, side);
}

export function patina(l, detail, leaf) {
  // Independent generator so changing a plank cannot move a tree or bottle.
  let seed = 6721;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const s of sides) {
    for (const t of sides) {
      lamp(detail, s*31.96, t*9.05, -t);
      hitch(l, detail, s, t);
      // The inner return catches the corner of a loaded cart. The
      // opposite half of the screen is still limewashed to the plinth.
      if(t===s)masonry(detail, s, t * 1.23, t, rand);
      masonry(detail, s, t * 8.03, t, rand);
      planter(detail, leaf, s, t * 6.6, rand);
      // A shallow shoe at the foot of the canopy brace bears on the
      // screen. The fixing bolts sit either side of its angled heel.
      const z=t*2.01;
      detail.box(s*27.005,3.31,z,.023,.246,.224,iron,'metal');
      detail.box(s*27.053,3.235,z,.096,.018,.166,iron,'metal');
      for(const k of sides)
        detail.bolt(s*27.016,3.354,z+k*.085,.011,rubbed,s,0,0);
    }
  }
}
