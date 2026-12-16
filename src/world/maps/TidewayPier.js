// Stainless hardware at the promenade and passenger deck. World space,
// metres. The stair ramp and handrail centre lines belong to Level.stairs.
import * as THREE from 'three';
import { quayAds, tramAds } from './TidewayFinish.js';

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
  for (let i=0; i<=3; i++) {
    const x = xAt(5*i);
    d.rod([x, i+0.012, rail], [x, i+1.01, rail], 0.042, zinc, 'metal', 9);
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

// Behind the outer mullions, a narrow ceiling lamp lights the partition
// above a dark bench. Its reflection dims at the jambs and below the seat.
function cabin(d, x, y, z, i) {
  const ceiling = new THREE.Color([0xffce80, 0xb6cbd6, 0xf9ac66, 0xffdda3, 0xfbbd79][i%5]);
  const pane = new THREE.PlaneGeometry(1.21, 0.78, 3, 3);
  const color = [];
  const side = i%2 ? 1 : -1;
  // Retain the warmer cabin lamps through both the ship and pier glazing.
  const output = i%5 === 1 ? 1.37 : i%3 === 0 ? 2.4 : 3.7;
  for (const row of [.74, 1, .48, .095]) {
    for (const col of [.23, side > 0 ? .58 : 1, side < 0 ? .58 : 1, .29]) {
      color.push(...ceiling.clone().multiplyScalar(row * col * output).toArray());
    }
  }
  pane.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  d.add(pane.translate(x, y+2.07, z+.076), 0xffffff, 'light');
  d.add(new THREE.PlaneGeometry(.334, .062).translate(x+.27*side, y+2.237, z+.082),
    new THREE.Color(0xfff2bc).multiplyScalar(output*1.5), 'light');
  if (i%3) d.add(new THREE.PlaneGeometry(.176,.626)
    .translate(x-.47*side, y+2.021, z+.083), 0x584444);
}

function ferry(d, put) {
  // Window sills, a deep coaming and lowered blinds cast distinct breaks in
  // the two long decks of lit cabins. The bridge sits proud of the deck.
  for (const [x, y, w, z] of [[0, 2.9, 36, -34.75], [2, 5.76, 28, -35.225], [8, 8.63, 9, -35]]) {
    const n = Math.floor(w/1.45);
    d.box(x, y+1.6, z+0.09, w+0.08, 0.073, 0.21, steel, 'metal');
    d.box(x, y+2.62, z+0.44, w+1.42, 0.105, 0.083, steel, 'metal');
    for (let i=0; i<n; i++) {
      const u = x+(i+0.5-n/2)*1.45;
      const blind = 0.06 + 0.22 * ((7*i+n)%5) / 4;
      d.box(u, y+2.46-blind/2, z+0.09, 1.23, blind, 0.016, (i%3===1 ? dark : 0x957459));
      if (i%4 === 1) continue;
      cabin(d, u, y, z, i+n);
      d.box(u+0.31, y+1.805, z+0.09, 0.245, 0.26, 0.021, dark);
    }
    put('spray', x, y+0.67, z+0.015, w, 1.29, 0, {mirror:n%2===1});
  }
  for (const s of sides) {
    const x=8+s*4.5;
    d.box(x, 10.7, -35.08, 0.24, 1.27, 0.6, ivory);
    d.box(x, 11.55, -35.4, 0.2, 1.07, 0.21, ivory);
    // Ribbed intake above the davit, companion door and exposed conduit.
    const u=2+s*11.4;
    d.box(u, 6.68, -35.13, 2.14, 1.31, 0.21, dark);
    for (let j=0; j<9; j++) d.box(u, 6.17+0.129*j, -34.985, 2.04, 0.069, 0.12, zinc, 'metal', 0, 0, 0.38);
    d.box(s*16.42, 3.86, -34.687, 1.16, 1.87, 0.14, steel);
    d.box(s*16.42, 3.86, -34.59, 0.994, 1.74, 0.076, ivory);
    d.box(s*16.42, 4.27, -34.54, 0.45, 0.53, 0.05, dark);
    d.box(s*16.42, 4.99, -34.56, 0.76, 0.105, 0.19, 0xffd381, 'light');
    // Containerised life raft secured in a cradle behind the ship's rail.
    const a = s*14.87;
    d.rod([a-0.84, 3.52, -34.14], [a+0.84, 3.52, -34.14], 0.377, ivory, 'paint', 12);
    for (const k of sides) {
      const b=a+0.55*k;
      d.rod([b-0.037, 3.52, -34.14], [b+0.037, 3.52, -34.14], 0.39, steel, 'metal', 12);
      d.box(b, 3.058, -34.2, 0.105, 0.46, 0.77, steel, 'metal');
    }
    const mast = 2+s*12.6;
    d.rod([mast, 8.66, -36.8], [mast, 10.36, -36.8], 0.097, ivory, 'paint', 7);
    d.add(new THREE.SphereGeometry(0.331, 10, 6).translate(mast, 10.47, -36.8), ivory);
  }
  for (let i=-9; i<=9; i++) {
    const x=i*2.2, z=-39+6.37*Math.sqrt(1-(x/25.5)**2)+0.04;
    d.box(x, 2.09, z, 0.028, 0.37, 0.049, dark, 'metal');
    d.box(x, 2.09, z, 0.37, 0.028, 0.052, dark, 'metal');
  }
}

export function pierFittings(d, put) {
  ferry(d, put);
  for (const s of sides) for (const t of sides) stairs(d, put, s, t);
  // Socket plates bite into the concrete coping. Drizzle and dried salt
  // sit between the stiles. Crop the drip map differently on each pane.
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
    put('spray', x+1, 0.48, -25.692, 2, 0.95, 0, {mirror:i%2===0, crop:[0.03, 0.09, 0.67, 0.91]});
  }
}

// A cast channel with slotted covers. Keep the upper flange flush with
// the platform markers. Covers share a narrow cell on the paperwork sheet.
function drain(d, put, x, z, count) {
  const width=count*0.52;
  d.box(x, 0.012, z, width, 0.013, 0.17, steel, 'metal');
  for (let i=0; i<count; i++) put.flat('drain', x-width/2+0.26+i*0.52, 0.019, z, 0.14, 0.518, Math.PI/2);
}

export function platformFittings(d, put) {
  // Narrow aluminium canopies shade each bank of tram lights. The end
  // caps interrupt the pink diffuser at the replaceable tube joints.
  d.box(0,4.883,10.528,41,.036,.108,steel,'metal');
  d.box(0,4.814,10.525,41,.019,.078,dark,'metal');
  for (let j=-8; j<=8; j++) {
    d.box(j*2.4,4.85,10,.102,.134,1.135,steel,'metal');
  }
  // Hooded fluorescent cases return above the two arrivals doors and
  // ticket windows. Their light washes over the frame beside each opening.
  for (const s of sides) {
    for (const bay of [7.25,14]) {
      const x = s*bay;
      d.box(x,3.694,10.367,3.04,.128,.378,dark);
      d.box(x,3.629,10.486,2.874,.064,.096,steel,'metal');
      d.box(x,3.61,10.447,2.796,.058,.187,new THREE.Color(0xffe0ae).multiplyScalar(2.8),'light');
    }
    d.level.interiorLight(11.55*s,3.15,11.62,0xffce97,9.8,6.4);
    d.level.interiorLight(16.42*s,3.17,11.27,0xffdfb8,7.3,5.9);
  }
  drain(d, put, 0, 13.84, 96);
  for (const s of sides) {
    drain(d, put, 14*s, -17.386, 16);
    for (const k of sides) {
      // Platform-facing steel window boards. Rust runs from the returns,
      // while the middle catches lighter abrasion from passengers' bags.
      const x = k*7.25, z = 10.21*s;
      put('spray', x, 0.446, z, 4.99, 0.876, face(s), {mirror:k===s});
      put('spray', x, 4.219, z, 4.99, 1.18, face(s), {mirror:k!==s, crop:[0, 0, 0.94, 0.62]});
      for (const dx of [-1.25, 0, 1.25]) d.box(x+dx, 0.452, z, 0.019, 0.883, 0.013, steel);
      d.box(x, 0.873, z, 5.1, 0.046, 0.129, zinc, 'metal');
      d.box(x, 0.086, z, 4.98, 0.142, 0.061, steel, 'metal');
      // Inboard stainless splash guards at the gate hall entrances.
      for (const [centre, w] of [[9*k, 4], [22*k, 3.8]]) {
        const wall=33.25*s;
        d.box(33*s, 0.007, centre, 0.93, 0.014, w, dark, 'metal');
        for (let j=-3; j<=3; j++) d.box(33*s+j*0.116, 0.015, centre, 0.014, 0.007, w-0.03, steel);
        for (const t of sides) {
          const u=centre+t*(w/2+0.35);
          d.box(wall+s*0.021, 0.388, u, 0.066, 0.752, 0.636, steel, 'metal');
          put('spray', wall+s*0.058, 0.388, u, 0.631, 0.741, s*Math.PI/2, {mirror:k===t,
            crop: t===k ? [0.05, 0.22, 0.37, 0.78] : [0.66, 0.02, 0.34, 0.96]});
          d.box(wall+s*0.012, 2.163, u+t*0.021, 0.031, 2.689, 0.028, steel, 'metal');
          const corner=centre+t*(w/2+0.05);
          put('edge', wall+s*0.038, 0.946, corner, 0.284, 0.076, s*Math.PI/2, {roll:Math.PI/2});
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
    for (const u of [-18, -11, -4, 4, 11, 18]) {
      d.box(u, 0.474, 10.278*s, 0.578, 0.924, 0.039, steel, 'metal');
      put('spray', u, 0.474, 10.302*s, 0.565, 0.912, face(s), {mirror:u<0});
    }
    for (const [x, z] of [...tramAds(s), ...quayAds(s)]) {
      for (const f of sides) {
        const front=x+f*0.23;
        put('spray', front+f*0.032, 0.126, z, 1.557, 0.22, f*Math.PI/2, {mirror:s===f});
        for (const k of sides) {
          d.box(front, 1.58, z+k*0.701, 0.038, 2.607, 0.034, steel, 'metal');
          d.add(new THREE.CircleGeometry(0.028, 6)
            .rotateY(f*Math.PI/2).translate(front+f*0.035, 0.116, z+k*0.614), zinc, 'metal');
        }
      }
    }
  }
}
