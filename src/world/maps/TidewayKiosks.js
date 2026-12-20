import * as THREE from 'three';

// Dimensions in metres. z is the centre of the blocked kiosk footprint.
// face points towards the queue. Only the front part is solid counter.
// The west branch has standing workstations and a narrower swing door.
export const counters = [
  { x: 7.3, z: -6.32, w: 5.36, depth: 2.1, face: 1, panels: true, top: 0xe6e6e2,
    desks: [5.76, 7.3, 8.84], glass: -5.47, bay: 1.54, well: 1.28, side: -1 },
  { x: -7.3, z: 6.32, w: 5.36, depth: 2.1, face: -1, panels: false, top: 0x2f2d2b,
    desks: [], well: 1.32, side: 1 },
  { x: -16.7, z: -4.12, w: 4.1, depth: 1.28, face: -1, panels: true, veneer: true, top: 0x262a2d,
    desks: [-17.68, -15.72], glass: -4.56, bay: 1.96, well: 0.78, side: -1 },
];

const dark = 0x191d20, steel = 0x9ba0a4, halfPi = Math.PI / 2;
const move = (m, x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));

export function operatorDoor({ z, face, depth, well, veneer }) {
  // Stop short of the raised rear lining. Allow for a jamb both ends.
  const start = z - face * (depth/2 - well + 0.03);
  const end = z - face * (depth/2 - (veneer ? 0.05 : 0.36));
  return { middle: (start+end)/2, width: Math.abs(end-start) };
}

export function worktop({ z, depth, face, well, veneer, desks }) {
  const lip = z + face * depth / 2;
  const deep = depth - well, seated = desks.length > 0 && !veneer;
  // Leave the undersurface of the seated counter accessible. Plinth,
  // wiring chase and facing are all in the first 310 mm on the public side.
  const core = seated ? 0.31 : deep;
  return { lip, deep, core, middle: lip - face * deep / 2,
    chase: lip - face * core / 2, inside: lip - face * deep };
}

export function parkedStools(kiosk) {
  const { desks, face } = kiosk;
  const { inside, deep, core } = worktop(kiosk);
  if (core === deep) return [];
  // Lockup. Tuck both seats under the lip, clear of the swing end.
  return [[desks[1] - 0.32, inside + face * 0.106, 0.14],
    [desks[2] - 0.32, inside + face * 0.071, -0.19]];
}

// Fixed locked doors. Hinge knuckles, keyed lever, strike jamb and
// removable kick plate all face the aisle on the outside of the kiosk.
export function counterEnds(d, svc, kiosk) {
  const { x, z, w, face, depth, veneer, well, side } = kiosk;
  const { middle, width } = operatorDoor(kiosk);
  const height = veneer ? 2.685 : 3.135, thick = veneer ? 0.085 : 0.35;
  const front = z+face*depth/2, back = z-face*depth/2;
  const join = back+face*well;
  const finish = veneer ? 'oak' : 'powder', color = veneer ? 0x815835 : 0x34373b;
  for (const k of [-1, 1]) {
    const edge = x + k*(w/2 - 0.006), u = edge - k*thick/2;
    // Each cheek begins at the counter top. The veneer meets the
    // glass face, with a small return down to the kick rail.
    const from = front-face*(veneer ? 0.2 : 0.018);
    const panel = (a, b, low, high) => d.box(u, (low+high)/2, (a+b)/2, thick,
      high-low, Math.abs(a-b), color, finish);
    if (k !== side) {
      panel(from, back, 1.18, height);
      panel(join, back, 0.012, 1.18);
      continue;
    }
    const a = middle + face*width/2, b = middle - face*width/2;
    panel(from, a, 1.18, height);
    panel(join, a, 0.012, 1.18);
    panel(b, back, 0.012, height);
    panel(a, b, 2.08, height);
    const hinge = middle-face*(width/2-0.02), handle = a-face*0.105;
    for (const v of [a,b]) d.box(u,1.0285,v,thick+0.018,2.057,0.036,steel,'stainless');
    d.box(u,2.077,middle,thick+0.018,0.04,width+0.036,steel,'stainless');
    d.box(edge-k*0.048,1.033,middle,0.047,2.036,width-0.046,color,finish,0.004);
    d.box(edge-k*0.022,0.166,middle,0.006,0.264,width-0.075,steel,'stainless');
    d.box(edge-k*0.018,1.542,middle,0.016,0.099,0.364,steel,'stainless',0.004);
    svc('staff',0.356,0.09,new THREE.Matrix4().makeRotationY(k*halfPi).setPosition(edge-k*0.009,1.542,middle));
    for (const h of [0.23,1.1,1.847]) d.rod([edge,h,hinge],[edge,h+0.112,hinge],0.01,steel,'stainless',8);
    d.box(edge-k*0.015,1,handle,0.02,0.195,0.047,steel,'stainless',0.005);
    d.rod([edge-k*0.009,1.04,handle],[edge+k*0.05,1.04,handle],0.012,steel,'stainless',10);
    d.rod([edge+k*0.05,1.04,handle],[edge+k*0.05,1.04,handle-face*0.135],0.011,steel,'stainless',10);
    d.rod([edge-k*0.008,0.954,handle],[edge,0.954,handle],0.013,dark,'laminate',10);
  }
}

export function cardTerminal(d, svc, x, z, face) {
  const m = new THREE.Matrix4().makeRotationY(face > 0 ? 0 : Math.PI)
    .multiply(new THREE.Matrix4().makeRotationX(-0.48)).setPosition(x, 1.287, z);
  // A hollow stand carries the power and data lead through the
  // worktop. The tilting carrier cups the pin at the top of the post.
  const tilt = move(m, 0, -.007, -.041);
  const pivot = new THREE.Vector3().setFromMatrixPosition(tilt);
  d.rod([x,1.18,z],[x,1.19,z],.044,0x2a2d30,'laminate',14);
  d.rod([x,1.19,z],[x,1.201,z-face*.005],.018,dark,'laminate',10);
  d.rod([x,1.193,z],pivot.toArray(),.013,0x2a2d30,'laminate',10);
  d.add(new THREE.BoxGeometry(.058,.087,.005).applyMatrix4(move(m,0,-.007,-.019)),0x42484b,'powder');
  for (const side of [-1,1])
    d.add(new THREE.BoxGeometry(.005,.026,.028).applyMatrix4(move(m,side*.017,-.007,-.0355)),dark,'laminate');
  d.rod([x-.021,pivot.y,pivot.z],[x+.021,pivot.y,pivot.z],.009,steel,'stainless',10);
  d.add(new THREE.BoxGeometry(0.087,0.164,0.033).applyMatrix4(m),dark,'laminate');
  svc('terminal',0.07,0.047,move(m,0,0.044,0.017));
  svc('tvmPad',0.076,0.072,move(m,0,-0.028,0.017));
  d.add(new THREE.BoxGeometry(0.06,0.003,0.005).applyMatrix4(move(m,0,-0.074,0.017)),0x090a0a,'laminate');
}

// Offset every monitor from its deal tray. The public sees the ventilated
// rear casing. The operator sees a sleeping panel and a clear slot. Staff
// left no tickets in the printer after the close of the shift.
export function ticketDesk(d, svc, kiosk, cx) {
  const { face, glass, veneer, depth, z } = kiosk;
  const u = cx - face*0.412, zs = glass - face*(veneer ? 0.115 : 0.237);
  const at = v => zs - face*v;
  const back = new THREE.Matrix4().makeRotationY(face > 0 ? 0 : Math.PI).setPosition(u,1.399,zs);
  d.box(u,1.399,zs,0.48,0.291,0.038,0x2a2d30,'laminate',0.006);
  d.box(u,1.399,at(0.02),0.456,0.266,0.004,0x11171b,'glass',0.002);
  d.box(u,1.385,at(-0.029),0.254,0.189,0.024,0x23272a,'laminate',0.01);
  d.box(u,1.25,at(-0.031),0.058,0.16,0.031,dark,'powder',0.005);
  d.box(u,1.186,zs,0.208,0.012,0.136,dark,'powder',0.004);
  for (let i=-8; i<=8; i++) {
    d.box(u+i*0.012,1.446,at(-0.0415),0.005,0.031,0.002,0x08090a,'laminate');
  }
  svc('serviceTag',0.09,0.036,move(back,0.043,-0.055,0.042));
  d.rod([u+0.161,1.18,at(-0.043)],[u+0.161,1.184,at(-0.043)],0.021,dark,'laminate',10);
  d.pipe([[u+0.161,1.183,at(-0.043)],[u+0.155,1.21,at(-0.062)],
    [u+0.076,1.239,at(-0.061)],[u+0.076,1.304,at(-0.031)]],0.004,0x0b0c0d,'laminate',4,4);
  const keys = at(veneer ? 0.124 : 0.232);
  d.box(u,1.187,keys,0.322,0.014,0.104,dark,'laminate',0.004);
  const pad = new THREE.Matrix4().makeRotationY(face > 0 ? Math.PI : 0);
  pad.multiply(new THREE.Matrix4().makeRotationX(-halfPi)).setPosition(u,1.194,keys);
  svc('keys',0.314,0.099,pad);
  const printer = cx+face*0.387, feed = at(veneer ? 0.077 : 0.183);
  d.box(printer,1.24,feed,0.158,0.12,0.172,0x3b3e40,'laminate',0.011);
  d.box(printer,1.3,feed-face*0.026,0.119,0.003,0.014,0x090b0c,'laminate');
  d.box(printer,1.276,feed,0.159,0.002,0.154,dark,'laminate');
  cardTerminal(d,svc,u,z+face*(depth/2-0.107),face);
}
