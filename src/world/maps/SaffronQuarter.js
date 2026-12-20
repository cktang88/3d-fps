import { Vector3 } from 'three';
import { eaves, exposedStone, plank } from './SaffronMarket.js';
import { fanlight, vine, waterShelf } from './SaffronDetail.js';
import { entrance, shadeStays } from './SaffronFronts.js';

const sides = [-1, 1], back = Math.PI;
const trim = { collide: false, nav: false, map: false, cast: false };
const above = { nav: false, map: false };
const sandstone = 0xe6bf8e, ochre = 0xaf7040, walnut = 0x69371f;

// The sign, tiled dado and shutters share a wall plane. Local u runs
// left to right as seen from the alley, positive depth towards the viewer.
function potteryLane(level, d, s, { fabric, lantern, mosaic, print }) {
  const yaw = s * back / 2;
  function frontage(face, left, right) {
    const mid = (left + right) / 2, width = right - left;
    const course = (u, y, w, h, depth, color, kind = 'stone') =>
      d.box(s * (face + depth / 2 - .01), y, -s * u, depth + .02, h, w, color, kind);
    course(mid, .526, width, .51, .063, 0x836448);
    course(mid, .14, width + .026, .28, .097, 0x73543d);
    course(mid, .821, width + .04, .094, .111, sandstone);
    mosaic(s * (face + .072), .53, -s * mid, width - .03, .46, yaw);
    return course;
  }

  // A hanging light picks out the open end of each return. Keep the
  // timber arm and diagonal stay above the head of the adjoining shutter.
  function bracket(face, u, y, covered) {
    const z = -s * u;
    d.box(s * (face + .32), y, z, .82, .133, .123, walnut, 'wood');
    d.rod([s * face, y - .54, z], [s * (face + .48), y - .055, z], .053, walnut, 'wood', 5);
    lantern(s * (face + .59), y - .31, z, .31, covered);
    if (covered) level.interiorLight(s * (face + .75), y - .83, z, 0xffca87, 9, 5.4);
  }

  // On the first bend the low wall from the loggia ends against a
  // taller house. Anchor the market board to a timber frame below the cap.
  const sign = frontage(31.15, -7.04, 1.96);
  // Both central exits turn left as seen from their respective loggias.
  sign(0, 2.25, 2.344, .68, .063, walnut, 'wood');
  print('Mercato', s*31.219, 2.25, 0, 2.144, .536, yaw);
  for (const t of sides) {
    sign(1.151 * t, 2.24, .121, 2.71, .129, walnut, 'wood');
    sign(1.151 * t, 1.02, .198, .29, .167, sandstone);
    sign(0, 2.25 + t * .33, 2.51, .089, .143, ochre, 'wood');
  }
  sign(-2.53, 3.34, 9.03, .166, .157, sandstone);
  sign(-2.53, 3.46, 9.05, .074, .206, 0xad5030);
  for (const u of [-5.58, -3.97]) {
    fabric('rug', u < -5 ? 1 : 2, 31.28 * s, 2.012, -s * u, 1.24, 2.12, yaw);
    sign(u, 3.075, 1.49, .136, .185, walnut, 'wood');
  }
  // The low lane is open to daylight. Keep only the lamp under the
  // cloth roof at the inner display burning during trading hours.
  bracket(31.15, -2.52, 3.17, false);

  // The opposite artisan's window faces the turn under the loft.
  const shop = frontage(26.85, -6.32, .59);
  shop(-3.16, 1.13, 1.8, .094, .265, sandstone);
  shop(-3.16, 3.56, 1.94, .129, .37, walnut, 'wood');
  for (const u of [-2.24, -4.08]) shop(u, 2.31, .16, 2.46, .119, sandstone);

  // A tiled return and a fanlight distinguish the final shutter from
  // the open arches. The lantern is on the corner facing the fountain.
  const pier = frontage(16.49, -.09, s < 0 ? 6.94 : 6.44);
  fanlight(d, s * 16.49, 2.23, -s * 2.77, yaw);
  pier(2.77, 1.1, 1.91, .159, .329, sandstone);
  for (const u of [1.85, 3.69]) {
    pier(u, 2.206, .163, 2.27, .142, sandstone);
    pier(u, 3.282, .224, .21, .201, ochre);
    pier(u, 1.012, .222, .294, .197, ochre);
  }
  fabric('rug', s < 0 ? 2 : 0, s * 16.629, 2.302, -s * 5.123, 1.48, 2.41, yaw);
  pier(5.123, 3.53, 1.87, .152, .197, walnut, 'wood');
  for (let j = 0; j < 9; j++) {
    const width = j % 2 ? .354 : .525;
    pier(width / 2 - .105, 1.091 + j * .451, width, .438, .092, j % 2 ? 0xcb9563 : sandstone);
  }
  bracket(16.49, .92, 3.598, true);
}

function gateTrim(d, s, roof) {
  // Carry the name tiles over both the side arch and the narrow window
  // bay. The slender jamb below lands on the existing impost and base.
  for (const f of sides) {
    const z = 9.2 * f, x = 38.9 * s;
    d.box(x, 4.826, z, 6.18, .178, .798, sandstone, 'stone');
    d.box(x, 4.953, z, 6.19, .079, .876, ochre, 'stone');
    for (const [y, h] of [[1.383, 1.743], [3.709, 2.061]]) {
      d.box(37.831 * s, y, z, .215, h, .722, sandstone, 'stone');
    }
    d.box(40.16 * s, .232, 13 * f, 3.623, .464, .17, 0x8d5a40, 'stone');
    d.box(40.16 * s, .494, 13 * f, 3.642, .089, .222, sandstone, 'stone');
  }

  // The upper flats project over both arches. Land a continuous timber
  // beam on the piers and step the stone string course out over the beam.
  d.box(11.696 * s, 4.893, .25, .69, .251, 13.45, walnut, 'wood');
  d.box(11.631 * s, 5.089, .25, .728, .155, 13.47, sandstone, 'stone');
  d.box(11.59 * s, roof - .276, .25, .512, .226, 13.46, sandstone, 'stone');
  for (const z of [-5.73, -1.47, 1.47, 5.73]) {
    d.box(11.687 * s, 4.626, z, .691, .29, .448, ochre, 'wood');
    d.box(11.815 * s, 4.381, z, .49, .217, .337, walnut, 'wood');
    d.box(11.948 * s, 3.452, z, .557, 1.636, .29, sandstone, 'stone');
  }
  eaves(d, s * 11.6, roof + .017, .25, 13.39, -s * back / 2);
}

// The streets follow the outside faces of these adjoining plots. The lower
// storey is divided separately wherever a lane runs under an occupied loft.
export function oldTown(level, ornaments, { arch, box, fabric, lantern, mosaic, print, window }) {
  function block(wall, left, right, north, south, top, base = 0) {
    return box(wall, (left + right) / 2, (base + top) / 2, (north + south) / 2,
      Math.abs(right - left), top - base, south - north, base ? above : { uv: 3.2 });
  }

  // One finished frontage per lot. Keep the roof returns and trim short of
  // the party lines so neighbouring plaster colours meet along a single edge.
  function row(wall, left, right, north, south, top, face, base = 0, windowY = top - 2.12) {
    const x = (left + right) / 2, w = Math.abs(right - left);
    const z = face > 0 ? south : north, yaw = face > 0 ? 0 : back;
    const floor = block(wall, left, right, north, south, top, base);
    if (base) level.rainShelter(floor);
    box('terracotta', x, top + .08, (north + south) / 2, w, .16, south - north + .34, { ...trim, cast: true });
    box('limestone', x, top - .28, z, w - .06, .22, .31, trim);
    const bays = Math.max(1, Math.floor(w / 3.1));
    const centers = Array.from({ length: bays }, (_, i) => x + w * ((i + .5) / bays - .5));
    const seed = Math.round(top * 10);
    for (let i = 0; i < bays; i++) {
      window(centers[i], windowY, z, yaw, i === 1 && top > 8.9, seed + i);
    }
    if (w > 6) eaves(ornaments, x, top, z, w - .18, yaw);
    return centers;
  }

  function shop(x, z, width, face, n, number, style = 'home', last = false) {
    const yaw = face > 0 ? 0 : back;
    box('concreteDirty', x, .41, z, width, .82, .09, trim);
    mosaic(x, .56, z + face * .052, width - .12, .43, yaw);
    const bays = Math.max(1, Math.floor(width / 2.6));
    for (let i = 0; i < bays; i++) {
      const u = x + width * ((i + .5) / bays - .5);
      if (i === (last ? bays-1 : 0)) {
        entrance(ornaments,print,u,z,face,number,style);
      } else if (i === 1) {
        plank(level, u, 3.19, z + .105 * face, 1.65, .13, .18);
        fabric('rug', n, u, 2.1, z + .19 * face, 1.22, 2.14, yaw);
      } else window(u, style === 'home' ? 2.01 : 2.21, z, yaw, false, n + i);
    }
    if (width > 5 && Math.abs(x) < 25) {
      fabric('shade', n, x, 3.78, z + .61 * face, width - .18, 1.32, yaw, -back / 2 + .31);
      plank(level, x, 3.95, z + .058 * face, width - .14, .108, .131);
      plank(level, x, 3.56, z + 1.23 * face, width - .1, .11, .13);
      shadeStays(ornaments,x,z,face,width-.1,3.56,1.23);
    }
  }

  // Cistern. A high row backs directly onto the parapet. The stair is
  // flanked by two houses, with just one turn into a tiled, vaulted entry.
  const west = row('plasterGreen', -17, -6.1, -31, -24.5, 9.8, 1);
  row('plasterWhite', -6.1, 4.5, -31, -24.5, 10.7, 1);
  const east = row('rose', 4.5, 17, -31, -24.5, 9.2, 1, 0, 7.52);
  for (const side of sides) {
    // Seat the lower sills above the parapet. Skip bay 1 on both lots
    // to keep the upper landing and its inclined braces off the lintels.
    const centers = side < 0 ? west : east;
    window(centers[0], 4.98, -24.5, 0, false, side < 0 ? 0 : 1);
    window(centers[2], 4.98, -24.5, 0, false, side < 0 ? 1 : 0);
    if (side < 0) window(-17, 2.16, -27.6, -back / 2, false, 1);
    // Low stone returns run alongside the rising treads.
    block('brick', 13.5 * side, 16.68 * side, -19.5, -17.5, 3.72);
    box('limestone', 15.09 * side, 3.81, -18.5, 3.18, .18, 2.15, trim);
    mosaic(side * 13.5, 3.22, -19.515, 6.93, .44, back);
  }
  row('rose', -13.5, -8.4, -19.5, -8.08, 7.2, 1);
  row('plasterWhite', -8.4, -2.6, -19.5, -8.08, 8.65, 1);
  block('plasterWhite', -2.6, -1.96, -19.5, -12.2, 7.1);
  // Only the first 11.71 m on either side are exposed at street level.
  // Keep the inner doorway east of the textile rack and its overhang.
  shop(-10.055, -8.08, 3.14, 1, 2, 0);
  shop(-5.5, -8.08, 5.28, 1, 0, 2, 'shop', true);
  row('ochre', 1.96, 8.75, -19.5, -14.48, 7.75, 1);
  row('plasterGreen', 8.75, 13.5, -19.5, -8.08, 8.55, 1);
  shop(10.23, -8.08, 2.79, 1, 1, 4);
  block('plaster', 2.6, 4.43, -10.94, -8.08, 4.8);
  arch(6.59, -8.36, 3, false, 'Bell porch', 'plasterWhite');
  row('plaster', 2.6, 8.75, -10.94, -8.08, 9.43, 1, 4.8);
  level.rainShelter(block('woodDark', 2.6, 8.75, -14.48, -10.94, 4.9, 4.6));
  for (const x of [2.8, 5.63, 8.55]) plank(level, x, 4.49, -12.71, .21, .24, 3.62);
  lantern(5.63, 3.68, -12.68, .75);
  level.interiorLight(5.62, 3.1, -12.68, 0xffc998, 18, 7);
  mosaic(5.35, .77, -14.465, 6.6, .65, 0);
  window(3.82, 2.4, -14.48, 0, false, 2);
  waterShelf(ornaments, 6.6, 1.35, -14.48);
  print('Cisterna', 6.6, 2.31, -14.39, 1.64, .41);
  plank(level, 6.6, 2.31, -14.44, 1.72, .49, .088);
  mosaic(6.59, .013, -11.07, 2.64, 5.96, null, .68);
  mosaic(3.18, .013, -13.12, 4.12, 1.86, null, .68);
  for (const s of sides) {
    window(1.96 * s, 4.5, -16.86, -s * back / 2, false, 3);
    const x = 5.74 * s;
    window(x, 5.9, -19.5, back, false, 1);
    fabric('rug', s + 1, 8.52 * s, 5.64, -19.61, 1.08, 2.12, back);
    plank(level, 8.52 * s, 6.74, -19.61, 1.5, .14, .16);
  }

  // Dye house. The northern door opens west of the fountain, the southern
  // one under the central market lantern. A diagonal glimpse of the court
  // vanishes as soon as the player starts across the weaving room.
  row('ochre', -13.5, -6.02, 8, 16, 8.38, -1);
  row('plasterWhite', 2.36, 13.5, 8, 16, 9.85, -1);
  shop(-8.86, 8, 5.44, -1, 3, 1, 'shop');
  shop(7.04, 8, 9.08, -1, 1, 3);
  block('rose', -1.6, 2.36, 8, 10.52, 4.8);
  block('ochre', -6.02, -2.36, 13.74, 16, 4.8);
  arch(-3.81, 8.28, 3.1, false, 'Dye house', 'rose');
  arch(0, 15.72, 3.4, false, 'Loom room', 'ochre');
  row('rose', -6.02, 2.36, 8, 16, 8.93, -1, 4.8);
  window(.4, 2.16, 8, back, false, 1);
  exposedStone(ornaments, .48, 7.994, back, 2.81, .22, 1.35);
  for (const s of sides) {
    window(s * 3.15, 2.45, 16, 0, false, 3);
    box('woodDark', 8.7 * s, 5.66, 7.85, .18, .29, .48, trim);
    window(1.95 * s - 1.9, 6.85, 16, 0, false, 2);
  }
  mosaic(-3.81, .017, 9.48, 2.86, 2.96, null, .74);
  mosaic(-1.84, .017, 12.08, 6.8, 2.24, null, .74);
  mosaic(0, .017, 14.6, 2.91, 2.8, null, .72);
  for (const [x, z] of [[-3.81, 10.18], [0, 13.86]]) {
    plank(level, x, 4.62, z, 4.41, .38, .26);
    lantern(x, 3.73, z, .78);
    level.interiorLight(x, 3.14, z, 0xffbf85, 12, 6.4);
  }
  for (const s of sides) {
    const z = 12.13, x = s < 0 ? -6.02 : 2.36, yaw = -s * back / 2;
    mosaic(x - .022 * s, .69, z, 3.05, .61, yaw);
    fabric('rug', s + 2, x - .14 * s, 2.52, z, 1.51, 2.54, yaw);
    box('woodDark', x - .12 * s, 3.84, z, .22, .16, 1.83, trim);
    const u = s < 0 ? -4.25 : .42, t = s < 0 ? 13.74 : 10.52;
    window(u, 2.46, t, yaw < 0 ? 0 : back, false, 0);
  }

  // Projections at alternate ends of each street give three opposite
  // S bends. The west stair starts behind a bath house, the east stair
  // around the corner of the former reservoir keeper's flat.
  row('plaster', -24.5, -17.3, -21.42, -17.5, 7.8, -1);
  window(-22.56, 2.39, -21.42, back, false, 0);
  window(-17.3, 2.17, -19.96, back / 2, false, 1);
  row('ochre', 17, 20.73, -31, -22.72, 8.23, 1);
  shop(18.865, -22.72, 3.66, 1, 0, 5);
  window(20.73, 2.26, -25.2, back / 2, false, 2);

  // A stepped back wall follows the offset between the weaving halls.
  // The projecting west workshop turns the street towards the palms.
  row('plasterGreen', -11.58, -4.3, 16, 19, 7.54, 1);
  block('rose', -13.5, -11.58, 16, 17, 6.57);
  const workshop = row('rose', -16.48, -11.58, 17, 21.42, 6.57, 1, 0, 4.91);
  window(workshop[0], 2.08, 21.42, 0, false, 0);
  row('ochre', -16.64, -11.58, 28.43, 31, 8.53, -1);
  row('plaster', -23, -16.64, 24.86, 31, 7.51, -1);
  shop(-19.82, 24.86, 5.92, -1, 1, 9, 'goods');
  row('rose', 8.14, 13.85, 26, 31, 7.24, -1);
  row('plaster', 13.85, 21.91, 23.13, 31, 8.81, -1);
  shop(17.88, 23.13, 7.8, -1, 3, 11, 'shop');
  block('ochre', -11.58, -4.02, 29, 31, 4.71);
  block('ochre', 4.3, 8.14, 26, 26.53, 4.71);
  window(8.14, 2.17, 28.94, -back / 2, false, 1);
  // Beyond the weavers' arch the court ends at two separate plots.
  // Keep the roller shutter and its delivery notice on the same lot.
  entrance(ornaments,print,-1.91,31,-1,5,'goods');
  plank(level,-1.91,2.985,30.93,1.376,.392,.16);
  print('Consegne',-1.91,2.985,30.842,1.286,.3215,back);
  entrance(ornaments,print,1.76,31,-1,7);
  for (const s of sides) {
    // The old pottery alleys meet the end of a full-depth house. The
    // household on the other side faces the outer stair or the silk souk.
    for (const f of sides) {
      if (f !== s) {
        const [north, south] = f > 0 ? [7.1, 11.98] : [-11.98, -7.1];
        row('plasterGreen', s * 24.5, s * 34.2, north, south, 7.71, -f);
        const [start, end] = f > 0 ? [2, 7.1] : [-7.1, -2];
        block('plasterGreen', s * 31.15, s * 34.2, start, end, 7.71);
        shop(s * 27.3, -s * 7.1, 4.45, s, 1, 4, 'goods');
        window(s * 32.6, 2.25, -s * 2, s > 0 ? 0 : back, false, 2);
        window(s * 28.1, 2.3, f * 11.98, f > 0 ? 0 : back, false, 0);
        continue;
      }
      const [z0,z1] = f < 0 ? [-11.98, -9.92] : [9.92, 11.98];
      // The west house has less headroom. Its upper windows sit closer
      // to the eaves to leave a full course over the ground-floor trim.
      row('ochre', s * 24.5, s * 34.2, z0, z1, 6.72 + .52 * f, -f, 0, f < 0 ? 4.54 : 5.12);
      shop(s * 29.35, f > 0 ? z0 : z1, 7.65, -f, f + 1, 0, 'home', s<0);
      window(s * 28.1, 2.3, f * 11.98, f > 0 ? 0 : back, false, 0);
      // Carry the houses over the bends. The ground-storey opening is
      // framed by a tiled shop on one side and the pottery lane on the other.
      const lo = f < 0 ? -9.92 : 5.07, hi = f < 0 ? -5.07 : 9.92;
      row('plasterWhite', s * 24.5, s * 29.85, lo, hi, 8.34, -f, 4.41);
      plank(level, s * 27.18, 4.28, f * 6.8, 5.35, .29, .25);
      lantern(s * 27.18, 3.6, f * 6.8, .61);
      level.interiorLight(s * 27.18, 2.89, f * 6.8, 0xffd6aa, 11, 6.2);
    }
    // Stay on the shaded side until the corner, cross to the sunlit
    // wall, then turn back under the colonnade into the fountain court.
    const [north, south] = s < 0 ? [-6.5, .62] : [-.62, 7];
    row('ochre', s * 22.62, s * 26.85, north, south, 7.64, -s);
    shop(s * 24.735, -.62 * s, 4.04, -s, 1, 2, 'shop');
    window(26.85 * s, 2.32, 3.16 * s, s * back / 2, false, 0);
    const [start, end] = s < 0 ? [-.12, 7] : [-6.5, .12];
    row('plasterWhite', 13.5 * s, 16.49 * s, start, end, 7.22, s);
    window(16.49 * s, 2.23, -s * 2.77, s * back / 2, false, 2);
    window(14.99 * s, 2.23, .12 * s, s > 0 ? 0 : back, false, 1);
    // A pair of upper flats over the existing two-arch colonnade.
    block('plasterWhite', s * 11.71, s * 13.5, -8.08, -6.06, 4.8);
    block('plasterWhite', s * 11.71, s * 13.5, 6.06, 8, 4.8);
    const roof = s < 0 ? 8.73 : 9.41;
    gateTrim(ornaments, s, roof);
    potteryLane(level, ornaments, s, { fabric, lantern, mosaic, print });
    level.rainShelter(block(s < 0 ? 'plasterGreen' : 'rose', 11.6 * s, 13.5 * s, -6.5, 7, roof, 4.9));
    box('terracotta', s * 12.55, roof + .09, .25, 2.26, .18, 13.5, trim);
    for (const z of [-4.85, -.5, 4.33]) {
      window(11.6 * s, 7.03, z, -s * back / 2, false, s + 1);
      window(13.5 * s, 6.95, z, s * back / 2, false, s + 2);
    }
    vine(ornaments, s * 11.47, 7.94, 1.82, -s * back / 2, 1.53, 2.04, s);
  }
  for (const [x, z] of [[-3.81, 9.35], [-3.7, 12.16], [0, 12.2], [6.58, -9.14], [6.56, -12.6], [2.4, -13.36]]) {
    level.patrolPoints.push(new Vector3(x, 0, z));
  }
}
