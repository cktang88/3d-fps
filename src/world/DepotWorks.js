import { forms } from './DepotStationery.js';
import * as THREE from 'three';
import { shutter } from './DepotShutters.js';

const at = (x, y, z) => new THREE.Vector3(x, y, z);
const trim = { nav: false, map: false, collide: false };
const overhead = { nav: false, map: false };
const zinc = 0x89918e, graphite = 0x293238, rust = 0x995037, yellow = 0xe4af48;

// The west repair shed shares a wall with the warehouse siding. On the
// opposite diagonal, a parcels shed opens onto the office and rear fire lane.
export function buildDepotWorks(level, layer, light, plate, inset) {
  const box = level.box.bind(level);
  const mark = level.decalA.bind(level);
  const steel = (x, y, z, w, h, d, tint) => layer.box(x, y, z, w, h, d, tint);
  // Downward faces within standing height remove solid footprints from
  // the ground mesh without making isolated, unreachable rooftop islands.
  function footprint(x, z, w, d) {
    level.navGeos.push(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2).translate(x, 1, z));
  }
  function workshop(repair) {
    const [a, b, n, s, h] = repair ? [-44, -35, -40.28, -27.8, 6.2] : [24.8, 38, 30.9, 40.78, 5.5];
    const gates = repair ? [-33.2, -36.5] : [37.9, 34.15];
    const name = repair ? 'Repair shed' : 'Parcel shed';
    const accent = repair ? yellow : 0x50a8a2;
    const x = (a + b) / 2, z = (n + s) / 2, w = b - a, d = s - n;
    const front = repair ? s : n, dir = repair ? 1 : -1;
    const wall = repair ? 'concreteWall' : 'brick';
    const gate = { doorFrame: 'metalDark', name };
    // The cross aisle turns behind an interior return between offset gates.
    for (const [i, side] of [-1, 1].entries()) {
      const end = side < 0 ? a : b, mid = gates[i];
      level.wall(wall, end, n, end, s, 0, h, 0.34, [
        { at: mid - n, w: 3.4, y0: 0, y1: 3.5 },
      ], gate);
      for (const face of [-1, 1]) {
        const u = end + face * 0.24;
        steel(u, 3.78, mid, 0.2, 0.36, 4.05, accent);
        for (const sign of [-1, 1]) {
          const post = mid + sign * 1.87;
          steel(u, 1.79, post, 0.18, 3.58, 0.2, graphite);
          mark('tape', at(u + face * 0.09, 1.02, post), at(face, 0, 0), 1.72, 0.16, Math.PI / 2);
        }
        const inside = face !== side;
        level.groundDecal('tape', end + face * 0.55, mid, 3.65, 0.15, Math.PI / 2, { y: inside ? 0.036 : 0 });
        if (inside) {
          for (let j = 0; j < 6; j++) {
            const u = end + face * (0.9 + j * 0.25);
            steel(u, 0.042, mid + dir * 1.42, 0.14, 0.014, 0.47, yellow);
          }
        }
      }
      plate(repair ? 7 : 5, end + side * 0.22, 4.49, mid, 2.12, side * Math.PI / 2);
      // A folded drip edge and a protected strip lamp hang from the
      // shutter head. Both end brackets return to the original jambs.
      const edge = end + side * 0.367;
      steel(edge, 3.95, mid, 0.494, 0.067, 4.23, zinc);
      steel(edge + side * 0.236, 3.874, mid, 0.056, 0.122, 4.176, graphite);
      steel(edge + side * 0.096, 3.648, mid, 0.256, 0.147, 1.734, graphite);
      light(0xffdfb4, edge + side * 0.107, 3.562, mid, 0.184, 0.034, 1.585, 0, true);
      for (const k of [-1, 1]) {
        const post = mid + k * 1.87;
        steel(edge, 3.712, post, 0.366, 0.446, 0.229, graphite);
        steel(edge, 0.214, post, 0.103, 0.346, 0.245, zinc);
        for (const y of [0.11, 0.319]) layer.bolt(edge + side * 0.05, y, post, 0.028, graphite, side, 0, 0);
      }
      // The local control stays outside the striped opening. Conduit
      // follows the wall up to the motor at the end of the shutter box.
      const u = end + side * 0.259, control = mid - 2.181;
      steel(u, 1.419, control, 0.199, 0.521, 0.344, repair ? rust : 0x477573);
      inset(u + side * 0.105, 1.44, control, 0.278, 0.355, 894, 808, 124, 157, side * Math.PI / 2);
      for (const [j,tone] of [0x5db46a, yellow, 0xd44333].entries()) {
        const y = 1.499 - 0.079 * j;
        layer.rod([u + side * 0.101,y,control + side * 0.079],
          [u + side * 0.134,y,control + side * 0.079],0.028,tone,'paint',7);
      }
      layer.pipe([[u,1.674,control],[u,3.531,control],[u,3.719,control + 0.076],
        [u,3.745,control + 0.254]],0.031,zinc,'metal',7,7);
      for (const y of [1.855,3.21]) steel(u, y, control, 0.187, 0.044, 0.108, graphite);
      for (const k of [-1, 1]) {
        const track = mid + k * 0.594;
        level.groundDecal('tyre', end + side * 1.443, track, 2.334, 0.325, 0.055 * dir);
        mark('tyre', at(end - side * 1.383,0.036,track), at(0,1,0), 2.269, 0.323, -0.067 * side);
      }
      level.groundDecal('crack',end + side * 0.965,mid - 1.51,1.18,0.681,side * 0.376);
      mark('leak1', at(end + side * 0.17, 2.12, mid + (mid > z ? -3 : 3)), at(side, 0, 0), 1.7, 3.94);
    }
    const daylight = [{ at: (w - 0.34) / 2, w: w - 1.94, y0: h - 1.78, y1: h - 0.47 }];
    level.wall(wall, a + 0.17, front, b - 0.17, front, 0, h, 0.34, daylight, { glass: 'full' });
    if (repair) {
      // Complete the old siding's north elevation above its cantilever.
      box('corrugated', x, (h + 3.95) / 2, n - 0.12, w + 0.32, h - 3.95, 0.24, overhead);
    } else {
      // Continue the garden wall around the end of the loading dock.
      level.wall(wall, a + 0.17, s, b - 0.17, s, 0, h, 0.31,
        [{ at: 35 - a - 0.17, w: 2.6, y0: 0, y1: 2.85 }], gate);
      level.groundDecal('tape', 35, s - 0.49, 2.68, 0.14, 0, { y: 0.036 });
    }
    const depth = repair ? 8.55 : 6.63;
    const divider = front - dir * (depth / 2 + 0.17);
    box('concreteDirty', x, 1.68, divider, 0.53, 3.36, depth);
    steel(x, 3.38, divider, 0.64, 0.13, depth + 0.1, accent);
    // The shuttered tool store occupies the blind corner inside Repair.
    // Parcels uses the corresponding bay as a longer dispatch counter.
    const left = repair ? x + 0.265 : a + 0.17;
    const right = repair ? b - 0.17 : x - 0.265;
    const work = (left + right) / 2, span = right - left, size = repair ? 5.82 : 4.23;
    const stop = front - dir * (size + 0.17);
    box(repair ? 'corrugated' : 'plasterGreen', work, 1.62, stop + dir * size / 2, span, 3.24, size, { nav: false });
    footprint(work, stop + dir * size / 2, span, size);
    steel(work, 3.24, stop + dir * size / 2, span, 0.14, size + 0.1, graphite);
    const face = stop - dir * 0.06;
    steel(work, 1.83, face, span - 0.62, 1.94, 0.14, graphite);
    shutter(layer, work, 0.88, face - dir * 0.075, span - 0.77, 1.87, dir > 0 ? Math.PI : 0, accent);
    steel(work, 0.82, face, span - 0.32, 0.12, 0.38, accent);
    mark(repair ? 'st07' : 'leak2', at(x - dir * 0.265, 1.92, divider), at(-dir, 0, 0), 2.8, 1.225);
    if (!repair) plate(5, x + 0.325, 1.92, divider, 1.59, Math.PI / 2);
    // Both doors face the divider. Paint chevrons towards the clear end
    // so the turn is visible before stepping through either entrance.
    for (const side of [-1, 1]) {
      for (const step of [0, 0.54]) {
        const offset = side === -dir ? 1.56 + step : depth / 2 - 1.58 + step;
        const g = new THREE.PlaneGeometry(0.21, 0.92, 1, 2);
        const p = g.attributes.position;
        for (let i = 2; i <= 3; i++) p.setX(i, p.getX(i) + 0.32 * side * dir);
        g.rotateY(side * Math.PI / 2).translate(x + side * 0.28, 1.92, divider - dir * offset);
        layer.add(g, yellow);
      }
    }
    for (const side of [-1, 1])
      mark('tape', at(x + side * 0.265, 1.63, divider - dir * (depth / 2 - 0.32)),
        at(side, 0, 0), 2.86, 0.23, Math.PI / 2);
    // Use the existing roof trusses as the uprights for an open service
    // frame. The high gaps stay open above the cast partition and tool room.
    const edge = x-dir*0.265;
    const place = (u,y,out) => [edge-dir*out,y,divider+dir*u];
    const panel = (u,y,out,w,height,thick,color) =>
      steel(...place(u,y,out),thick,height,w,color);
    const top = h-0.218;
    for(const cross of [z,z+dir*d*0.33]) {
      steel(x,(top+3.37)/2,cross,0.222,top-3.37,0.192,graphite);
      steel(x,3.518,cross,0.432,0.163,0.393,zinc);
      steel(x,top-0.352,cross,0.308,0.372,0.255,accent);
    }
    // Drop both overhead conduits into riser boxes at the partition ends.
    // Keep the feeds clear of the shed glazing and the striped reveal.
    const run = depth/2-0.127;
    for(const y of [3.576,3.783])
      layer.rod(place(-run,y,-0.265),place(run,y,-0.265),0.079,y>3.6?zinc:accent,'paint',8);
    for(const k of [-1,1]) {
      panel(k*run,3.651,-0.265,0.213,0.523,0.562,graphite);
      panel(k*run,3.894,-0.265,0.236,0.067,0.596,zinc);
      panel(k*run,3.161,0.053,0.142,0.658,0.187,graphite);
      const u=k*(depth/2-0.773);
      panel(u,1.722,0.018,0.13,3.364,0.128,graphite);
      panel(u,0.357,0.067,0.194,0.624,0.152,zinc);
      panel(u,2.917,0.047,0.297,0.244,0.141,zinc);
      for(const y of [0.46,2.944]) layer.bolt(...place(u,y,y>1?0.117:0.14),0.045,graphite,-dir,0,0);
    }
    // A low rub rail with a folded bumper, brackets and the two raceways
    // feeding the backlit wayfinding panel. Leave the original stencil clear.
    panel(0,0.226,0.026,depth-0.012,0.381,0.162,graphite);
    panel(0,0.794,0.013,depth-0.041,0.606,0.037,accent);
    panel(0,1.137,0.045,depth-0.073,0.105,0.154,graphite);
    panel(0,1.162,0.125,depth-0.082,0.069,0.026,zinc);
    for(const y of [2.913,3.028])
      layer.rod(place(-run,y,0.069),place(run,y,0.069),0.033,zinc,'metal',6);
    panel(-0.597,2.844,0.165,4.183,0.165,0.347,graphite);
    light(0xffe3aa,...place(-0.613,2.733,0.235),0.121,0.066,3.327,0,true);
    for (const u of [-2.417,1.223]) panel(u,2.977,0.08,0.123,0.375,0.198,zinc);
    const board = repair ? 2.32 : 1.987;
    panel(board,1.941,0.071,1.012,0.964,0.164,graphite);
    if(repair) {
      // Vented starter cabinet with the drop conduit and reset button.
      panel(board,1.949,0.168,0.926,0.876,0.056,0x617874);
      for(let i=0;i<5;i++) panel(board,2.038+0.058*i,0.206,0.684,0.031,0.069,graphite);
      inset(...place(board,1.722,0.205),0.312,0.299,562,808,104,101,-Math.PI/2);
      for(const k of [-1,1]) {
        layer.rod(place(board+k*0.327,1.726,0.189),place(board+k*0.327,1.726,0.226),
          0.062,k<0?rust:yellow,'paint',10);
        layer.rod(place(board+k*0.204,2.389,0.098),place(board+k*0.204,2.91,0.098),0.036,zinc,'metal',7);
      }
    } else {
      inset(...place(board,2.08,0.159),0.871,0.467,0,1478,396,212,Math.PI/2,0,false);
      for(const k of [-1,0,1])
        inset(...place(board+k*0.242,1.651,0.162),0.208,0.29,...forms[[7,5,2][k+1]],154,212,Math.PI/2);
    }

    const roof = box('corrugated', x, h + 0.12, z, w + 1.36, 0.24, d + 0.96, overhead);
    level.rainShelter(roof);
    box('concreteFloor', x, 0.018, z, w - 0.34, 0.036, d, trim);
    for (let i = -1; i <= 1; i++) {
      const u = z + i * d * 0.33;
      box('steel', x, h - 0.22, u, w, 0.44, 0.21, trim);
      for (const side of [-1, 1]) {
        const px = x + side * w * 0.27;
        steel(px, h - 0.56, u, 1.86, 0.24, 0.34, graphite);
        light(0xffe4aa, px, h - 0.72, u, 1.72, 0.08, 0.26, 0, true);
        level.beam('steel', at(x + side * (w / 2 - 0.14), h - 1.86, u),
          at(x + side * (w / 2 - 1.85), h - 0.32, u), 0.16, 0.18);
      }
    }
    for (const side of [-1, 1]) {
      steel(x + side * (w / 2 + 0.68), h + 0.08, z, 0.16, 0.46, d + 1, graphite);
      const drain = x + side * (w / 2 - 0.36), face = front + dir * 0.3;
      layer.rod([drain, 0.08, face], [drain, h, face], 0.105, zinc);
      for (const y of [0.36, 2.25, h - 0.35]) steel(drain, y, face, 0.31, 0.08, 0.35, rust);
    }
    plate(repair ? 3 : 1, x, 2.52, front + dir * 0.22, 2.38, repair ? 0 : Math.PI);
    level.patrolPoints.push(at(x, 0, repair ? -38.1 : 39));
  }
  workshop(true);
  workshop(false);

  // Long roof lanterns over the coolers, paired flues on the brick boiler
  // houses. The parapet hides the feet from street level.
  function plant(x, y, z, w, brick) {
    const span = Math.min(6.15, w * 0.56);
    box('metalPainted', x, y + 0.61, z, span, 1.12, 1.82, trim);
    steel(x, y + 1.2, z, span + 0.26, 0.17, 2.18, graphite);
    for (let j = 0; j < 4; j++) {
      for (const side of [-1, 1]) steel(x, y + 0.36 + j * 0.2, z + side * 0.94, span - 0.4, 0.12, 0.21, zinc);
    }
    if (!brick) return;
    for (const side of [-1, 1]) {
      const px = x + side * span * 0.25, top = y + 3.34 + side * 0.42;
      layer.rod([px, y + 1.24, z], [px, top, z], 0.38, zinc);
      layer.rod([px, top - 0.58, z], [px, top - 0.32, z], 0.395, rust, 'paint');
      layer.rod([px, top, z], [px, top + 0.27, z], 0.69, graphite, 'metal', 12, 0.27);
    }
  }

  // The closed works form the street fronts.
  function works(a, b, n, s, h, mat, front, sign) {
    const x = (a + b) / 2, z = (n + s) / 2, w = b - a, d = s - n;
    box(mat, x, h / 2, z, w, h, d, { nav: false, uv: 2.65 });
    footprint(x, z, w, d);
    box('concreteDirty', x, 0.31, z, w + 0.08, 0.62, d + 0.08, trim);
    box('metalDark', x, h + 0.03, z, w + 0.29, 0.22, d + 0.29, trim);
    if (h > 5.5 && d > 3.6) plant(x, h, z, w, mat === 'brick');
    const face = front > 0 ? s : n, normal = at(0, 0, front);
    const accent = mat === 'brick' ? 0x548787 : mat === 'corrugated' ? rust : 0xd28d3e;
    // Cast corner posts, expansion bays and weather under the parapet.
    const count = Math.ceil(w / 5);
    for (let i = 0; i <= count; i++) {
      const u = a + 0.14 + (w - 0.28) * i / count;
      steel(u, h / 2, face, 0.21, h, 0.28, graphite);
      if (i === count) continue;
      const mid = a + (i + 0.5) * w / count;
      if (h > 4.5) {
        const len = w / count - 0.85;
        steel(mid, h - 1.14, face + front * 0.04, len, 1.08, 0.15, graphite);
        for (let j = 0; j < 3; j++) {
          steel(mid + (j - 1) * len / 3, h - 1.14, face + front * 0.126,
            len / 3 - 0.065, 0.9, 0.032, j === 1 ? 0x64797c : 0x829093);
        }
        steel(mid, h - 1.72, face + front * 0.08, len + 0.16, 0.1, 0.35, accent);
      }
      // Slatted service shutters interrupt the long frontage. Keep their
      // rails off the sill flashings and the entrances visually separate.
      if (i === count - 1 && count > 1 && h > 4.7) {
        const length = w / count - 0.8;
        steel(mid, 1.68, face + front * 0.046, length, 2.3, 0.14, graphite);
        shutter(layer, mid, 0.63, face + front * 0.121, length - 0.18, 2.18, front > 0 ? 0 : Math.PI, accent);
        steel(mid, 0.59, face + front * 0.12, length - 0.14, 0.084, 0.07, graphite);
        steel(mid, 2.86, face + front * 0.14, length + 0.13, 0.13, 0.32, accent);
      }
      mark('leak' + (i + count) % 4, at(u + 0.94, h - 1.86, face), normal, 1.28, 3.28);
    }
    for (const side of [-1, 1]) {
      const u = x + side * w / 2;
      steel(u, h - 0.35, z, 0.17, 0.27, d - 0.08, accent);
      if (d > 2.3) mark(side > 0 ? 'leak3' : 'leak0', at(u, 2, z), at(side, 0, 0), 1.65, 3.5);
    }
    if (sign !== undefined) {
      const width = Math.min(1.86, w / count - 0.8);
      plate(sign, a + w / (2 * count), 2, face + front * 0.05, width, front > 0 ? 0 : Math.PI);
    }
  }

  // North siding. The workshop steps back at the west shelter, then the
  // alley jogs behind the warehouse to its rear door and the radio mast.
  works(-48.8, -32.8, -57.8, -52.35, 7.6, 'brick', 1, 3);
  works(-37.8, -33.1, -52.35, -49.45, 4.5, 'corrugated', 1);
  // The short corrugated annex butts into the brick receiving shed.
  // A folded corner closes the joint. The condenser draws air through
  // the west end and exhausts up the back wall behind the roof flashing.
  const annex = -37.8, centre = -50.9;
  steel(annex,2.244,-52.218,0.214,4.468,0.293,graphite);
  steel(annex,2.272,-49.466,0.182,4.54,0.162,zinc);
  steel(annex-0.053,2.073,centre,0.153,2.332,2.139,graphite);
  for (let i=0;i<11;i++) {
    layer.box(annex-0.145,1.182+i*0.174,centre,0.107,0.121,1.944,
      i===1?rust:i%3===2?0x768483:zinc,'paint',0,0,0,-0.397);
  }
  steel(annex-0.113,3.253,centre,0.298,0.128,2.236,rust);
  plate(7,annex-0.064,3.682,centre,1.705,-Math.PI/2);
  for(const z of [-51.531,-50.272]) {
    steel(annex-0.024,0.778,z,0.143,0.462,0.135,zinc);
    steel(annex-0.052,0.579,z,0.201,0.182,0.341,graphite);
  }

  works(-21.8, -3.8, -57.8, -53.2, 5.7, 'corrugated', 1, 8);
  works(4.4, 21.25, -57.8, -52.9, 6.9, 'concreteWall', 1);
  works(32.4, 43.25, -57.8, -48.4, 8.4, 'corrugated', 1, 9);
  works(46.7, 57.8, -43.8, -42.15, 4.1, 'concreteWall', 1);
  works(33.7, 49.7, -31.65, -26.93, 5.9, 'brick', -1, 6);
  // Western ruins. The paired returns concentrate lateral movement at
  // the service road, leaving the range's firing lane at x = -23 clear.
  works(-35.22, -30.46, -27.8, -24.2, 4.23, 'corrugated', 1);
  works(-35.4, -30.35, -21.8, -12.68, 5.25, 'brick', -1, 7);
  works(-43.9, -34.2, -7.1, -5.12, 4.6, 'plasterGreen', 1);
  works(-44.1, -32.7, 9.92, 12.38, 4.35, 'brick', -1, 3);
  works(-35.5, -30.4, 12.38, 21.22, 5.7, 'corrugated', 1);
  works(-32.95, -24.5, 23.35, 28.5, 4.96, 'concreteWall', 1);
  // Infill opposite the two crane galleries. Protect the dock landing
  // and the sill approaches on the pump house and dispatch office.
  works(-18, -15.62, -26.8, -14.02, 4.3, 'corrugated', 1);
  works(-15.62, -11.36, -17.71, -14.5, 3.8, 'concreteWall', 1);
  works(-8.9, -2.7, -18.95, -13.7, 5.8, 'brick', -1, 0);
  works(6.14, 9.61, -20.27, -16.65, 4.48, 'corrugated', 1);
  works(-18.18, -13.14, 22.57, 24.92, 3.58, 'brick', -1);
  works(1.3, 7.05, 24.62, 27.92, 4.7, 'plasterGreen', -1, 5);
  // The yard gate closes off the walk along the chain link. From the
  // bridge, turn round the end of a stack to reach either outer lane.
  function returnWall(x0, x1, z, height) {
    const u = (x0 + x1) / 2, width = x1 - x0;
    box('concreteDirty', u, height / 2, z, width, height, 0.46);
    box('metalDark', u, height, z, width + 0.12, 0.15, 0.57, trim);
    steel(u,0.29,z,width-0.036,0.574,0.594,graphite);
    steel(u,0.637,z,width-0.041,0.108,0.547,rust);
    for(const k of [-1,1]) {
      const x=u+k*(width/2-0.728);
      steel(x,height/2,z,0.16,height-0.023,0.612,zinc);
      steel(x,0.459,z,0.269,0.851,0.699,graphite);
    }
    for (const side of [-1, 1]) {
      steel(x1 - 0.2, height / 2, z + side * 0.23, 0.26, height - 0.05, 0.077, yellow);
      steel(u,height-0.432,z+side*0.294,width-1.081,0.143,0.151,graphite);
      light(0xffde9a,u,height-0.528,z+side*0.335,1.862,0.051,0.09,0,true);
      mark('stZone', at(u, 1.56, z + side * 0.23), at(0, 0, side), 2.37, 0.739);
    }
  }
  returnWall(22.5, 29.6, -21.57, 2.95);
  returnWall(22.5, 28.8, 21.47, 3.39);
  works(38, 51.38, 29.24, 31.43, 4.86, 'corrugated', 1, 2);
  // The south alley runs via the original covered collection points.
  // Keep the wreck and rear dispatch hatch on its walkable side.
  works(-49, -38.15, 49, 57.8, 6.96, 'concreteWall', -1, 8);
  works(-35.52, -32.29, 37.32, 40.78, 3.83, 'brick', 1);
  works(-36.2, -30.4, 43.5, 50.8, 4.42, 'brick', -1);
  works(-21.68, -14.8, 48.8, 57.8, 6.25, 'brick', -1, 5);
  works(16.6, 28.45, 53.18, 57.8, 4.55, 'corrugated', -1);
  works(35.8, 49.7, 49.2, 57.8, 7.8, 'brick', -1, 2);
}
