import * as THREE from 'three';

const sides=[-1,1];
const trim={collide:false,nav:false,map:false,cast:false};
const high={nav:false,map:false};
const face=s=>s>0?0:Math.PI;
const steel='steel',dark='metalDark';

// The two deck lifts pass the centreline on opposite sides. Fit their
// handles, vents, snow skirts and covers against the same shell.
export const deckHousing=s=>({z:-21-0.96*s,depth:2.58});

export const berthGates=[-21.1,-13.5,0,13.5,21.1];
// Offset the blast screens towards the keel. The resulting dogleg
// protects the crew pads from views down either length of the shipyard.
export const screenZ=z=>Math.sign(z)*(Math.abs(z)<16?12.24:20.6);
export const screenDepth=z=>z===0?9.1:Math.abs(z)<16?7.46:5.86;

// The refrigerated freight now rides above the lanes, on the glacier
// and on the flat roof over the mill's locked service annexes.
export const freightDecks=[
  [20,27.36,-0.55,'containerRed',5.42],[-24,27.26,0.53,'containerWhite',5.42],
  [-6.8,-29.36,-0.25,'containerTan',5.66],[6.8,-29.36,0.25,'containerTan',5.66],
];

// A fracture cuts back into the brow above head height. Keep the
// foot close to the collider and the top flat beneath the reefer skids.
function iceFoot(level,ice,x,z,w,h,d) {
  level.box(ice,x,h/2,z,w,h,d,{render:false});
  const g=new THREE.BoxGeometry(w,h,d,Math.ceil(w*3),11,Math.ceil(d*2));
  const p=g.attributes.position;
  for (let i=0;i<p.count;i++) {
    const u=x+p.getX(i), y=h/2+p.getY(i), v=z+p.getZ(i);
    const f=Math.sin(u*1.59+y*0.51+v*0.36), split=Math.max(0,f)**7;
    const depth=0.06+0.26*THREE.MathUtils.smoothstep(y,1.9,4);
    const bend=(0.42*f+0.29*Math.cos(u*2.8-y*3.9)-1.17*split)*depth;
    p.setXYZ(i,u,y+0.057*Math.sin(y*5+u)*Math.sin(Math.PI*y/h),v+bend);
  }
  g.computeVertexNormals();
  level.mesh(ice,g,{worldUV:3.75});
}

export function fitDryDock(level,plate,{teal,oxide,safety,snow,ice,white}) {
  const box=level.box.bind(level);
  const art=(m,x,y,z,w,h,d)=>box(m,x,y,z,w,h,d,trim);
  // Refrigeration skid. The centre cut meets a blind face, with the
  // short path to the underpass on its left and the crate run on its right.
  box(teal,1.8,1.93,-11.87,5.9,3.86,1.1);
  art(steel,1.8,3.86,-11.87,6.06,0.14,1.28);
  art(snow,1.8,3.97,-11.87,6.08,0.11,1.34);
  for (const s of sides) {
    const front=-11.87+0.566*s;
    for (const x of [-0.1,3.7]) {
      art(dark,x,1.78,front,1.46,2.75,0.059);
      for (let i=0;i<12;i++) art(steel,x,0.6+0.214*i,front+s*0.055,1.32,0.102,0.092);
    }
    plate(20,1.8,2.26,front,1.32,face(s));
    for (const y of [0.34,3.48]) art(white,1.8,y,front,5.94,0.11,0.12);

    // Two cuts per broadside. The outboard cuts sit between the second
    // and third ribs. Only the north cut has a stair immediately behind it.
    const z=8.5*s;
    const cuts=[{x:-1.6*s,w:3},{x:10.8*s,w:3.68}];
    level.wall(oxide,-18,z,18,z,0,4.42,0.42,
      cuts.map(({x,w})=>({at:18+x,w,y0:0,y1:3.08})),
      {doorFrame:safety,name:'Hull cut'});
    for (const t of sides) {
      // A continuous rub rail marks the top edge above both openings.
      art(dark,0,4.301,z+t*0.23,35.92,0.19,0.123);
      for (const {x,w} of cuts) {
        plate(t===s?6:s<0?5:7,x,3.806,z+0.231*t,2.58,face(t));
        art(steel,x,3.276,z+0.32*t,w+0.13,0.13,0.235);
        art('light',x,3.226,z+0.445*t,w*0.68,0.082,0.056);
      }
      box(teal,23.3*t,1.94,8.28*s,10.6,3.88,0.58);
      level.rainShelter(box('corrugated',23.35*t,3.95,10.18*s,10.62,0.22,4.62,high));
      art(snow,23.35*t,4.094,10.18*s,10.69,0.087,4.71);
      art(oxide,23.35*t,3.81,12.45*s,10.73,0.36,0.18);
      for (const x of [19.17,23.38,27.55])
        art(steel,x*t,3.72,10.52*s,0.17,0.29,3.93);
      plate(6,23.35*t,2.41,7.968*s,3.74,face(-s));
      art(white,23.3*t,0.68,7.978*s,10.45,0.23,0.065);
    }

    // The old ice foot spreads inwards beside each crew gate.
    iceFoot(level,ice,7.1*s,-30.05,7.8,5.66,7.02);
    iceFoot(level,ice,23.3*s,-29.88,4.6,5.46,7.36);
    iceFoot(level,ice,28.9*s,-28.46,6.6,6.74,10.2);
    for (const t of sides) {
      box(teal,38.34*s,3.54,28.58*t,12.28,7.08,9.96);
      for (const x of [38.14,41.02,43.9]) art(steel,x*s,3.46,23.54*t,0.17,6.96,0.22);
      art(dark,40.68*s,0.31,23.56*t,7.65,0.63,0.175);
      art(white,40.68*s,3.24,23.57*t,7.66,0.32,0.13);
      plate(s>0?4:3,42.46*s,1.98,23.574*t,2.46,face(-t));
    }
    box(teal,24.5*s,2.02,-18.03,9.4,4.04,0.46);

    art(snow,24.5*s,4.062,-18.03,9.54,0.14,0.6);
    for (const x of [20.06,22.35,26.65,28.94])
      art(steel,x*s,1.97,-18.03,0.123,3.97,0.55);
    for (const t of sides) {
      art(white,24.5*s,3.38,-18.03+t*0.245,9.33,0.325,0.069);
      plate(5,24.5*s,2.32,-18.03+t*0.253,3.18,face(t));
    }

    // The hall's carriageway continues behind a pair of loading sheds.
    const inner=-3+17.2*s,outer=29.2*s;
    const span=Math.abs(outer-inner),mid=(outer+inner)/2;
    level.wall('corrugated',inner,20,outer,20,0,4.94,0.36,
      [{at:Math.abs(23.6*s-inner),w:3.7,y0:0,y1:3.75}],
      {doorFrame:safety,name:'Mill siding'});
    box('corrugated',(32.2*s+inner)/2,2.71,28.69,Math.abs(32.2*s-inner),5.42,9.74);
    level.rainShelter(box('metalDark',mid,5.01,22,span+0.34,0.18,5.1,high));
    art(oxide,mid,4.94,19.47,span,0.39,0.18);
    art(white,mid,4.94,19.36,span-0.14,0.09,0.082);
    art(safety,outer,4.65,22,0.21,0.55,3.64);
    art('light',mid,4.82,22,span*0.76,0.21,0.19);
    for (const t of sides) {
      plate(7,23.6*s,4.24,20+0.204*t,2.73,face(t));
      for (const x of [21.41,25.79]) art(oxide,x*s,2.31,20+0.19*t,0.22,4.63,0.15);
    }
    art(teal,mid,1.32,23.79,span-0.12,0.71,0.11);
    art(white,mid,0.79,23.785,span-0.15,0.16,0.135);
    for (let x=28.76;x>Math.abs(inner);x-=2.79)
      art(steel,x*s,2.31,23.68,0.17,4.63,0.2);
  }

  // Enclose two transfer bays against the machine hall. Leave clear
  // sky over the western loading yard and a short covered run to the east.
  for (const x of [-13.74,4.93]) box('corrugated',x,2.42,11.25,0.5,4.84,5.08);
  level.rainShelter(box('corrugated',9.3,4.96,11.24,9.28,0.25,5.48,high));

  // Power enclosures opposite the two winches offset the mill crossing.
  for (const [x,z] of [[-10.15,21.3],[9.32,22.98]]) {
    box(teal,x,1.58,z,1.7,3.16,5.1);
    art(steel,x,3.17,z,1.84,0.14,5.22);
    art(dark,x,0.23,z,1.77,0.42,5.18);
    for (const t of sides) {
      const u=x+t*0.864;
      plate(13,u,2.14,z,2.46,t*Math.PI/2);
      for (let k=0;k<6;k++) art(dark,u,0.86+k*0.117,z,0.064,0.058,2.1);
      for (const a of sides) {
        art(steel,u,1.74,z+2.08*a,0.089,2.6,0.133);
        art(safety,u,1.55,z+2.08*a,0.102,0.44,0.155);
      }
      plate(13,x,1.83,z+t*2.57,1.45,face(t));
    }
  }
  // Roller shutters seal the old rear yard and the front centre bay.
  for (const [x,z] of [[0,14],[-15,30],[0,30],[8.6,30]]) {
    for (const q of z===14?sides:[-1]) {
      const v=z+q*0.228;
      art(dark,x,2.12,v,4.54,4.23,0.112);
      for (let j=0;j<16;j++) art(steel,x,0.28+j*0.238,v+q*0.068,4.19,0.196,0.064);
      art(safety,x,0.33,v+q*0.103,4.23,0.14,0.053);
      art(oxide,x,4.03,v+q*0.089,4.62,0.38,0.25);
      plate(10,x,1.74,v+q*0.123,2.21,face(q));
    }
  }
  box('corrugated',-3,3.92,31.88,34.4,7.84,3.36);
  iceFoot(level,ice,0,-30.88,6.4,7.9,5.36);
}
