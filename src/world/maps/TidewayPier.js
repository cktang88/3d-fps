// Stainless hardware at the promenade and passenger deck. World space,
// metres. The stair ramp and handrail centre lines belong to Level.stairs.
import * as THREE from 'three';
import { platformPosts, quayAds, stopFloor, tramAds } from './TidewayFinish.js';

const zinc = 0xb2c3c6, dark = 0x152431, steel = 0x728897, ivory = 0xebecdf;
const sides = [-1, 1];
const face = s => s > 0 ? 0 : Math.PI;

function stairs(d, put, s, t) {
  const side = -20 + t * 2.1, rail = side + t * 0.05;
  const xAt = i => s * (18 - 8 * i / 15);
  // Three folded sheets span the four existing posts. The diagonal seam
  // stays just below the sawtooth so it never hides the edge markers.
  for (let i = 0; i < 3; i++) {
    const a = 5*i, start = xAt(a), end = xAt(a+5), z = side + 0.009*t;
    const g = new THREE.PlaneGeometry(1, 1);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const u = p.getX(j) * t * s > 0 ? 0 : 1;
      p.setXYZ(j, u ? end : start, p.getY(j) > 0 ? i + u + 0.01 : 0.009, z);
    }
    g.computeVertexNormals();
    d.add(g, i === 1 ? 0x445a66 : 0x384e5e);
    d.box((start+end)/2, i+0.53, z+0.017*t, Math.hypot(end-start,1), 0.077, 0.042, steel, 'metal', 0, 0, 0, -s*Math.atan(3/8));
    if (i) {
      d.box(start, i/2, z + 0.016*t, 0.063, i, 0.034, steel, 'metal');
      put('spray', (start+end)/2, i/2, z+0.007*t, 2.64, i, face(t),
        {mirror:i === 1, crop:[i === 1 ? 0.06 : 0.61, 0.03, 0.31, 0.89]});
    }
    put('spray', (start+end)/2, 0.077, z+0.01*t, 2.65, 0.13, face(t), {mirror:s===t, crop:[0, 0.66, 0.88, 0.34]});
  }
  // Separate tubular sleeves and end ferrules leave the original rail
  // centre lines and anchor points intact. Offset the pads onto the stringer.
  d.rod([xAt(0), 1, rail], [xAt(15), 4, rail], 0.046, zinc, 'metal', 10);
  d.rod([xAt(0), 0.52, rail], [xAt(15), 3.52, rail], 0.028, zinc, 'metal', 8);
  // The handrail runs on level for 0.25 m past each end, then bends down
  // on a 0.1 m radius so no open tube end faces a passer-by.
  for (const [x, y, out] of [[xAt(0), 1, s], [xAt(15), 4, -s]]) {
    const pts = [[x - out * 0.12, y + out * s * 0.045, rail], [x, y, rail], [x + out * 0.12, y - 0.005, rail], [x + out * 0.25, y - 0.01, rail]];
    for (let k = 1; k <= 4; k++) {
      const a = k / 4 * Math.PI / 2;
      pts.push([x + out * (0.25 + 0.1 * Math.sin(a)), y - 0.11 + 0.1 * Math.cos(a), rail]);
    }
    pts.push([x + out * 0.35, y - 0.2, rail]);
    d.pipe(pts, 0.046, zinc, 'metal', 8, 14);
  }
  for (let i=0; i<=3; i++) {
    const x = xAt(5*i);
    d.rod([x, i+0.012, rail], [x, i+1.01, rail], 0.042, zinc, 'metal', 9);
    // Fillet weld where the post meets the underside of the handrail.
    d.add(new THREE.TorusGeometry(0.044, 0.005, 3, 12).rotateX(Math.PI/2).translate(x, i+0.955, rail), zinc, 'metal');
    d.box(x, i+0.024, side, 0.19, 0.044, 0.31, steel, 'metal');
    d.rod([x, i+0.037, rail], [x, i+0.108, rail], 0.078, zinc, 'metal', 8);
    for (const k of sides) d.bolt(x+0.066*k, i+0.045, rail-0.135*t, 0.022, zinc, 0, 1, 0);
  }
  // Edge strips and recessed lamp backs. Cover the entire run with a
  // separate tread skin and dirty only the exposed nosing and riser.
  for (let i=0; i<15; i++) {
    const x = xAt(i), y = 0.2*(i+1);
    const tone = (i+3*s+t)%4 === 0 ? 0x738493 : 0x657480;
    d.add(new THREE.PlaneGeometry(0.424, 2.075).rotateX(-Math.PI/2)
      .translate(x-s*0.293, y+0.004, -20+t*1.044), tone, 'metal');
    d.box(x+0.003*s, y-0.052, -20+t*1.52, 0.021, 0.099, 1.03, dark);
    if (i%3) put('spray', x+0.019*s, y-0.035, -20+t*1.52, 0.95, 0.05, s*Math.PI/2, {mirror:!!(i%2)});
    d.add(new THREE.CircleGeometry(0.024, 6).rotateY(face(t))
      .translate(xAt(i+0.55), y-0.164, side+t*0.013), zinc, 'metal');
  }
}

export function pierFittings(d, put) {
  for (const s of sides) for (const t of sides) stairs(d, put, s, t);
  // Socket plates bite into the concrete coping. Drizzle sits between the
  // stiles. Crop the drip map differently on each pane.
  d.box(0, 1.025, -25.769, 80, 0.07, 0.196, zinc, 'metal');
  for (let i=-13; i<=13; i++) {
    const x=i*2;
    for (const y of [1.156, 3.7, 8.169]) {
      d.box(x, y, -25.764, 0.305, 0.101, 0.07, steel, 'metal');
      for (const k of sides) d.add(new THREE.CircleGeometry(0.023, 6).translate(x+k*0.11, y, -25.726), zinc, 'metal');
    }
    if (i === 13) continue;
    const crop = [0, 0.035*(i+15)% 0.27, 0.97, 0.66];
    put('drizzle', x+1, 2.38, -25.814, 1.906, 2.57, 0, {crop, mirror:i%2===0});
    put('drizzle', x+1, 6, -25.814, 1.906, 4.48, 0, {mirror:i%3===0});
  }
}

// A cast channel with slotted covers. Keep the upper flange flush with
// the platform markers. Covers share a narrow cell on the paperwork sheet.
// y lifts it onto the raised tram platform.
function drain(d, put, x, z, count, y = 0) {
  const width=count*0.52;
  d.box(x, y + 0.012, z, width, 0.013, 0.17, steel, 'metal');
  for (let i=0; i<count; i++) put.flat('drain', x-width/2+0.26+i*0.52, y + 0.019, z, 0.14, 0.518, Math.PI/2);
}

export function platformFittings(d, put) {
  // Narrow aluminium canopies shade each bank of tram lights. The end
  // caps interrupt the pink diffuser at the replaceable tube joints.
  d.box(0,4.883,10.528,41,.036,.108,steel,'metal');
  d.box(0,4.814,10.525,41,.019,.078,dark,'metal');
  for (let j=-8; j<=8; j++) {
    d.box(j*2.4,4.85,10,.102,.134,1.135,steel,'metal');
  }
  // Hooded fluorescent cases light the wall maps and advertising bays.
  for (const s of sides) {
    for (const bay of [7.9,12.98]) {
      const x = s*bay;
      d.box(x,3.694,10.367,3.04,.128,.378,dark);
      d.box(x,3.629,10.486,2.874,.064,.096,steel,'metal');
      d.box(x,3.61,10.447,2.796,.058,.187,new THREE.Color(0xffe0ae).multiplyScalar(2.8),'light');
    }
    d.level.interiorLight(11.55*s,3.15,11.62,0xffce97,9.8,6.4);
    d.level.interiorLight(17.46*s,3.17,11.27,0xffdfb8,7.3,5.9);
  }
  // The platform drain runs along the raised stop's level stretch.
  drain(d, put, 0, 13.84, 81, stopFloor(0, 13.84));
  for (const s of sides) {
    drain(d, put, 14*s, -17.386, 16);
    for (const k of sides) {
      // Platform-facing steel splash guards. Rust runs from the returns,
      // while the middle catches lighter abrasion from passengers' bags.
      const x = k*7.9, z = 10.21*s;
      put('spray', x, 0.446, z, 3.88, 0.876, face(s), {mirror:k===s});
      put('spray', x, 4.219, z, 3.88, 1.18, face(s), {mirror:k!==s, crop:[0, 0, 0.94, 0.62]});
      for (const dx of [-1.25, 0, 1.25]) d.box(x+dx, 0.452, z, 0.019, 0.883, 0.013, steel);
      d.box(x, 0.873, z, 3.95, 0.046, 0.129, zinc, 'metal');
      d.box(x, 0.086, z, 3.91, 0.142, 0.061, steel, 'metal');
      // Stainless splash guards either side of the gate hall entrances. The
      // lobby side stays clean; the rust spray and hazard chevrons belong on
      // the platform face, outside the lobby.
      {
        const centre=9*k, w=4, wall=33.25*s, outside=32.75*s;
        d.box(33*s, 0.007, centre, 0.93, 0.014, w, dark, 'metal');
        for (let j=-3; j<=3; j++) d.box(33*s+j*0.116, 0.015, centre, 0.014, 0.007, w-0.03, steel);
        for (const t of sides) {
          const u=centre+t*(w/2+0.35);
          d.box(wall+s*0.021, 0.388, u, 0.066, 0.752, 0.636, steel, 'metal');
          d.box(outside-s*0.015, 0.388, u, 0.03, 0.752, 0.636, steel, 'metal');
          put('spray', outside-s*0.032, 0.388, u, 0.631, 0.741, -s*Math.PI/2, {mirror:k!==t,
            crop: t===k ? [0.05, 0.22, 0.37, 0.78] : [0.66, 0.02, 0.34, 0.96]});
          d.box(wall+s*0.012, 2.163, u+t*0.021, 0.031, 2.689, 0.028, steel, 'metal');
          const corner=centre+t*(w/2+0.05);
          put('edge', outside-s*0.006, 0.946, corner, 0.284, 0.076, -s*Math.PI/2, {roll:Math.PI/2});
          for (const h of [0.794, 2.996]) d.add(new THREE.CircleGeometry(0.023, 6)
            .rotateY(s*Math.PI/2).translate(wall+s*0.038, h, corner), zinc, 'metal');
        }
        // A shared lip, light diffuser and the contactless ticket pictogram.
        d.box(wall+s*0.068, 3.751, centre, 0.198, 0.069, w+0.204, dark);
        d.box(wall+s*0.096, 3.713, centre, 0.124, 0.024, w-0.04, ivory, 'light');
        const reader=33.25*s, u=centre+k*(w/2+0.799);
        d.box(reader+s*0.048, 1.317, u, 0.116, 0.537, 0.364, steel, 'metal');
        d.box(reader+s*0.117, 1.317, u, 0.041, 0.481, 0.302, dark);
        put('tap', reader+s*0.141, 1.358, u, 0.247, 0.247, s*Math.PI/2);
        d.box(reader+s*0.145, 1.173, u, 0.038, 0.035, 0.213, 0x6fffd5, 'light');
        d.box(reader+s*0.015, 0.559, u, 0.043, 1.01, 0.068, steel, 'metal');
      }
    }
    for (const u of platformPosts) {
      d.box(u, 0.474, 10.278*s, 0.578, 0.924, 0.039, steel, 'metal');
      put('spray', u, 0.474, 10.302*s, 0.565, 0.912, face(s), {mirror:u<0});
    }
    for (const [x, z] of [...tramAds(s), ...quayAds(s)]) {
      // Totems on the raised tram platform stand on its floor.
      const y = stopFloor(x, z);
      for (const f of sides) {
        const front=x+f*0.23;
        put('spray', front+f*0.032, y + 0.126, z, 1.557, 0.22, f*Math.PI/2, {mirror:s===f});
        for (const k of sides) {
          d.box(front, y + 1.58, z+k*0.701, 0.038, 2.607, 0.034, steel, 'metal');
          d.add(new THREE.CircleGeometry(0.028, 6)
            .rotateY(f*Math.PI/2).translate(front+f*0.035, y + 0.116, z+k*0.614), zinc, 'metal');
        }
      }
    }
  }
}
