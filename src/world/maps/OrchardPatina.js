// The entry courts face one another across the estate. Work from the
// existing wall faces and bolt locations, in metres. All dressing stays
// in the existing detail, decal and foliage batches.
import * as THREE from 'three';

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

// The original lamp already has glazing and four bars. Colour the exposed
// panes from a bright warm core out to the soot-darkened corners.
function lamp(d, x, z, face) {
  const at = (y, depth) => [x, y, z + face * depth];
  d.box(...at(2.278, .267), .125, .73, .037, iron, 'metal');
  for (const y of [1.95, 2.61]) d.bolt(...at(y, .286), .015, rubbed, 0, 0, face);
  d.box(...at(2.08, .414), .045, .031, .284, iron, 'metal');
  // The iron scroll rises from the wall into the underside of the shelf.
  d.pipe([at(1.972,.28),at(1.964,.32),at(2.013,.387),
    at(2.066,.466),at(2.052,.516),at(2.027,.486)], .014, iron, 'metal', 4, 10);
  const center = z + face * .532;
  for (const side of [0, -1, 1]) {
    const panel = new THREE.PlaneGeometry(side ? .17 : .152, .328, 2, 3);
    const color = [], uv = panel.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), h = uv.getY(i);
      const rim = Math.abs(u - .5) * 2;
      const heat = 1 - Math.abs(h - .44);
      color.push((.45 + heat ** 3 * 4) * (1 - .64 * rim),
        (.24 + heat ** 3 * 2) * (1 - .68 * rim), .06 + heat ** 3 * (.86 - .68 * rim));
    }
    panel.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    const yaw = side ? side * Math.PI / 2 : face > 0 ? 0 : Math.PI;
    panel.rotateY(yaw).translate(x + .078 * side, 2.316, center + (side ? 0 : face * .089));
    d.add(panel, 0xffffff, 'light');
  }
}

function partition(l, d, leaf, s, z, rand) {
  const x = s * 30, k = z > 0 ? 1 : -1;
  lamp(d, x, z, -k);
  const normal = v(0, 0, k);
  l.decalA('leak2', v(x + s * .42, 1.66, z + k * .25), normal, .58, .94, 0, { lift:.006 });
  l.decalA('leak1', v(x, 1.98, z - k * .25), normal.negate(), .49, 1.39, 0, { lift:.006 });
  for (const a of sides) for (const b of sides) {
    // Match the 12-pixel inset of the painted washers on the 512 × 128 plate.
    d.bolt(x + a * .556, 2.02 + b * .19, z + k * .318, .019, 0x927359, 0, 0, k);
  }
  for (const face of sides) {
    const pos = [], tint = [], indices = [];
    function mark(u, h, depth, w, height, color) {
      const j = pos.length / 3, z0 = z + face * depth;
      const c = new THREE.Color(color);
      pos.push(u, h, z0, u + w * face, h, z0,
        u + w * face, h + height, z0, u, h + height - Math.min(.006, height * .42), z0);
      for (const m of [.43, .63, 1, .84]) tint.push(c.r * m, c.g * m, c.b * m);
      indices.push(j,j+1,j+2, j,j+2,j+3);
    }
    // Recess the joints between vertical oak boards and break up the
    // exposed handrail edge where hands and crates rub through the stain.
    for (let i = 0; i < 2; i++) {
      const bay = s * (29.97 + 1.6 * i);
      for (let j = 0; j < 8; j++)
        mark(bay + face * (j - 4) * .172, .018, .268, .165, 1.06, j % 3 ? 0x77533a : 0x674531);
      for (let j = 0; j < 7; j++)
        mark(bay + (rand() - .5) * 1.28, 1.177 + rand() * .009, .298, .017 + rand() ** 2 * .1, .006, 0xc2a380);
    }
    if (face === k) {
      for (let i = 0; i < 11; i++)
        mark(x + (rand() - .5) * 1.1, 1.756 + rand() * .012, .319, .012 + rand() * .042, .008, 0xd6b078);
    }
    patch(d, 'wood', pos, tint, indices);
  }
  // Shoots arch over the sign from the hedge, keeping the legend clear.
  const tip = x + .085 * Math.sin(z);
  d.pipe([[x - .51*s,3.4,z], [x - .58*s,3.04,z + .34*k],
    [tip,2.826,z + .414*k], [x + .47*s,2.745,z + .427*k]], .023, 0x614126, 'wood', 4, 6);
  for (const a of sides) leaf(tip + a * .33, 2.872 + .09 * a, z + .43 * k, 1.1, .92, 0, 0);
  if (Math.abs(z) === 5.6) {
    const end = x - s * .22, depth = z + .45 * k;
    d.rod([tip,2.826,z+.414*k], [end,2.445,depth], .012, 0x735429, 'wood', 4, .007);
    for (let j = 0; j < 8; j++) {
      const r = .068 - j*.007;
      const berry = new THREE.IcosahedronGeometry(.035 - j*.001);
      berry.translate(end + r*Math.cos(j*2.4), 2.552 - .019*j, depth + r*Math.sin(j*2.4));
      d.add(berry, [0x947031,0x657238,0x602e34][j%3], 'leaf');
    }
  }
}

// Small areas of exposed ashlar at the projecting corners. A dark mortar
// border and a shallow irregular bevel give the stones depth in raking light.
function masonry(d, s, z, along, rand) {
  const pos = [], tint = [], index = [];
  const x = 26.995;
  for (let row = 0; row < 5; row++) {
    const n = [2, 4, 4, 2, 1][row];
    const h = .59 + .174 * row;
    let u = z + along * (.16 + rand() * .14 + row * .13);
    for (let i = 0; i < n; i++) {
      const width = .23 + rand() * .19;
      const j = pos.length / 3;
      const center = u + along * width / 2;
      const color = new THREE.Color([0xc99b64,0xc7a579,0xaa855f,0xbda583][Math.floor(rand() * 4)]);
      const outline = [[-.48,-.29],[-.39,-.49],[.42,-.48],[.51,-.27],
        [.48,.37],[.35,.49],[-.3,.48],[-.49,.26]];
      for (const [du, dy] of outline) {
        const a = width * (du + (rand() - .5) * .065);
        const b = .174 * (dy + (rand() - .5) * .09);
        for (const [r, depth, shade] of [[1,.004,.25],[.87,.013,.77 + rand() * .3]]) {
          pos.push(s * (x + depth), h + b*r, center - s * a*r);
          tint.push(color.r * shade, color.g * shade, color.b * shade);
        }
      }
      for (let a = 0; a < 8; a++) {
        const p = j + a*2, q = j + ((a+1)%8)*2;
        index.push(p,q,q+1, p,q+1,p+1);
        if (a > 0 && a < 7) index.push(j+1,p+1,q+1);
      }
      u += along * (width + .008);
    }
  }
  patch(d, 'stone', pos, tint, index);
}

function hitch(l, d, s, t) {
  // The outer returns start at |z| = 7.65, just off the entry sightline.
  const z = t * 8.04;
  d.box(s * 27.007, 1.507, z, .036, .218, .14, iron, 'metal');
  for (const a of sides) d.bolt(s * 27.025, 1.51 + .071*a, z, .017, rubbed, s, 0, 0);
  const loop = new THREE.TorusGeometry(.124, .014, 5, 16);
  d.add(loop.rotateY(Math.PI / 2).translate(s * 27.061, 1.374, z), iron, 'metal');
  d.rod([s * 27.02,1.493,z], [s * 27.085,1.493,z], .032, iron, 'metal', 8);
  l.decalA('leak3', v(s * 26.995, 1.073, z), v(s,0,0), .225, .87, 0, { lift:.005 });
}

function planter(d, leaf, s, z, rand) {
  const side = s * Math.PI / 2;
  const x = 23.91 * s;
  // The painted box sits between the existing sill and the low stone curb.
  for (let j = 0; j < 18; j++) {
    const panel = new THREE.PlaneGeometry(.197, .68);
    panel.rotateY(side).translate(x + s*.005, .761, z + (j - 8.5) * .204);
    d.add(panel, j % 3 ? 0x30644e : 0x365542, 'paint');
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
    for (let i = 0; i < 4; i++) {
      const bloom = new THREE.OctahedronGeometry(.046 + rand()*.029);
      bloom.scale(1,.8,1).rotateY(i).translate(s*24.018, 1.355 + rand()*.113, u + i*.072 - .103);
      d.add(bloom, cream ? (i%2 ? 0xffefca : 0xe1d6a7) : (i%2 ? 0xdc5253 : 0xfba287), 'leaf');
    }
  }
  for (const a of sides)
    leaf(s*23.89, 3.56, z + a * 1.27, .8, 1.28, 0, side);
}

export function patina(l, detail, leaf) {
  // Independent generator so changing a plank cannot move a tree or bottle.
  let seed = 6721;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const s of sides) {
    for (const z of [-8.4,-5.6,-2.8,0,2.8,5.6,8.4])
      partition(l, detail, leaf, s, z, rand);
    for (const t of sides) {
      hitch(l, detail, s, t);
      masonry(detail, s, t * 1.29, t, rand);
      masonry(detail, s, t * 8.03, t, rand);
      planter(detail, leaf, s, t * 6.6, rand);
    }
  }
}
