import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { berthGates, deckHousing, powerUnits, screenZ, trackRuns } from './KeelLanes.js';
import { intakeOffset } from './KeelBerths.js';
import { shiftGear } from './KeelOperations.js';

const sides = [-1,1], oxide = 0xa74630, amber = 0xe5a541, zinc = 0x82929d, iron = 0x28333b;
const field = new ImprovedNoise();
const variation = (x,z) => field.noise(x,z,0.331);

// A wind-scoured crown, a blue shoulder and an irregular skirt. Bury
// both ends in the support so there is no visible side seam at grazing angles.
function drift(d,x,y,z,length,width,height,alongZ=false) {
  const count = Math.max(4, Math.ceil(length*2.65)+1);
  // A deep bank spreads around each exposed rib foot. Give this shape
  // a rounded skirt. The thinner lips on beams need only three strips.
  const wide=y<.1 && width>2.3, rows=wide?7:3;
  const g = new THREE.PlaneGeometry(1,1,count,rows);
  const p = g.attributes.position, colors = [];
  const shape=wide ? [0,.14,.58,.94,.82,.43,.12,0] : [0,1,.68,0];
  for (let k=0;k<p.count;k++) {
    const i=k%(count+1), row=Math.floor(k/(count+1));
    const f=2*row/rows-1;
    const u=length*(i/count-.5)*(wide ? 1-.19*f*f : 1);
    const ripple=variation(x+u*1.76,z+row*0.82);
    const swell=variation(z-u*0.73,x+0.28);
    const end=Math.min(i,count-i,2)*0.5;
    const v=.5*f*width*(wide ? .67+.36*end+.16*swell+.17*variation(x+u*2,z+f)
      : .61+.49*end+.34*ripple+.41*swell);
    const h=height*shape[row]*Math.min(end*1.45,1)*Math.max(.17,1+.77*ripple+.8*swell);
    p.setXYZ(k,x+(alongZ ? v : u),y+h-0.016,z+(alongZ ? -u : v));
    const grain=0.87+ripple*0.37;
    colors.push(grain*0.81,grain*0.96,grain*1.03);
  }
  g.computeVertexNormals();
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(g,0xffffff,'stone');
}

// Under the cap the short tapers form clusters where melt runs off.
// One open pyramid per spike. The wide end always intersects the lip.
function fringe(d,x,y,z,length,alongZ=false) {
  const faces=[];
  for(let u=-length/2;u<length/2;u+=0.094+0.041*Math.sin(u*57.41)) {
    const n=variation(x+u*2.2,z+0.46);
    if(n<0.015) continue;
    const f=variation(z-u*5.37,x);
    const a=x+(alongZ?0:u), b=z+(alongZ?u:0);
    const r=0.018+0.011*f, h=0.061+0.167*n+0.13*f;
    if(h<0.045) continue;
    const corners=[[a-r,y,b-r],[a+r,y,b-r],[a+r,y,b+r],[a-r,y,b+r]];
    for(let i=0;i<4;i++) faces.push(...corners[i],...corners[(i+1)%4],a+0.012*f,y-h,b);
  }
  if(!faces.length) return;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(faces,3));
  g.computeVertexNormals();
  d.add(g,0xb6dcff,'stone');
}

// Twin lattice chords under a maintenance walk. The lights sit between
// truss faces, with slack in the service lines at each junction.
function gantry(d,x) {
  d.box(x,10.99,0,1.46,0.13,22.16,iron,'metal');
  for(const s of sides) {
    const a=x+s*0.584;
    d.box(a,9.83,0,0.19,0.16,21.59,oxide);
    d.box(a,10.84,0,0.19,0.14,21.59,oxide);
    for(let i=0;i<20;i++) {
      const z=(i-9.5)*1.08;
      d.box(a,10.335,z,0.127,1.36,0.116,oxide,'paint',0,0,i%2?0.82:-0.82);
    }
    const edge=x+s*0.672;
    for(const y of [11.56,12.03]) d.box(edge,y,0,0.063,0.062,21.88,amber);
    for(let k=-5;k<=5;k++) {
      d.box(edge,11.52,k*2.18,0.069,1.09,0.069,amber);
      if(k%2===0) d.box(a,10.32,k*2.18,0.148,1.07,0.139,iron);
    }
    d.box(edge,11.03,0,0.094,0.17,22.01,amber);
    d.box(edge,11.13,0,0.112,0.039,22.04,0xe0eff4,'stone');
    for (let i=0;i<3;i++) {
      const z=(i-1)*5.65;
      const drop=0.72+0.63*variation(x,z+s);
      d.pipe([[a,9.87,z-2.83],[a,9.83-drop,z-1.22],[a,9.78-drop,z+0.55],[a,9.87,z+2.83]],0.028,iron,'metal',4,7);
    }
  }
}

// The clipped ends of the hull panels carry local disconnects. Their
// looms curl back into the kick plate, clear of the walking surface.
function switchbox(d,x,z,s,glands=false) {
  d.box(x,1.94,z,0.164,1.24,0.815,iron,'metal');
  d.box(x+0.073*s,1.96,z,0.107,1.14,0.761,oxide,'paint',0.029);
  d.box(x+0.13*s,1.87,z,0.028,0.39,0.59,zinc,'metal');
  for(const t of sides) {
    d.box(x+0.15*s,1.88,z+t*0.14,0.026,0.29,0.23,iron);
    d.box(x+0.181*s,1.87,z+t*0.14,0.074,0.149,0.082,amber,'paint',0,0,t*0.35);
  }
  // A plate marks the cable entry on the berth wall. The tails must
  // turn normal to the wall before they pass through their brass glands.
  if(glands) d.box(x,0.397,z+s*0.141,0.108,0.339,0.811,zinc,'metal');
  for(let i=-1;i<=1;i++) {
    const b=z+i*0.196, end=b+s*0.141;
    d.rod([x,1.4,b],[x,1.23,b],0.061,zinc,'metal',6);
    if (glands) {
      const y=0.405+i*0.064;
      d.rod([x,y,end],[x+s*0.111,y,end],0.077,iron,'metal',6);
      d.rod([x+s*0.071,y,end],[x+s*0.115,y,end],0.056,amber,'paint',6);
      d.pipe([[x,1.26,b],[x+0.07*s,0.88,b],[x+0.22*s,0.53+i*0.08,end],
        [x+0.154*s,y,end],[x+0.01*s,y,end]],0.034,iron,'metal',4,9);
    } else {
      d.pipe([[x,1.26,b],[x+0.043*s,0.88,b],[x+0.108*s,0.53+i*0.08,end],
        [x-0.087*s,0.36+i*0.06,end]],0.034,iron,'metal',4,7);
    }
  }
}

function ridge(d,s,t) {
  const x=4.4*s,z=-21+t*3.67;
  drift(d,x,4.52,z,6.31,0.42,0.084);
  drift(d,x,3.412,z-0.14*t,6.57,0.73,0.113);
  fringe(d,x,4.465,z-t*0.184,6.28);
  // One caged marker at the end facing each stair landing.
  const a=s*6.44,b=z-.215*t, h=4.21;
  d.rod([a,h,b],[a,h,b-.045*t],.084,iron,'paint',6);
  d.rod([a,h,b-.036*t],[a,h,b-.09*t],.064,0xffcb85,'light',6,.049);
  for(const v of sides) d.box(a,h+v*.025,b-.092*t,.121,.01,.016,iron,'paint');
  d.box(a,h,b-.093*t,.011,.139,.015,iron,'paint');
  d.box(a,3.914,z-.217*t,.036,.577,.041,zinc,'metal');
}

// An insulated feed follows the stakes around the blind bend. Black
// rubber boots protect the cable where it enters the lamp standards.
function iceway(d) {
  const posts=[-27.92,-23.11];
  for (const x of posts) {
    for (const y of [1.85,2.68]) d.box(x,y,-30.249,0.205,0.119,0.232,iron,'metal');
    d.box(x,3.18,-30.27,0.313,0.086,0.328,oxide);
    d.box(x,3.24,-30.27,0.32,0.062,0.34,0xe2eff8,'stone');
    for (const y of [2.04,2.46]) d.bolt(x,y,-30.129,0.042,zinc);
  }
  for (const x of [-23.78,-23.45]) for (const s of sides)
    d.box(x,2.25+s*0.119,-30.115+0.004*s,0.087,0.334,0.036,amber,'paint',0,0,0,s*0.69);
  d.box(-25.52,2.657,-30.24,4.72,0.052,0.29,0xf6fbff,'stone');
  const lead=[];
  for (const z of [-23.78,-26.67,-29.84]) {
    d.rod([-30,1.12,z],[-29.636,1.12,z],0.068,zinc,'metal',6);
    d.box(-29.686,1.12,z,0.097,0.228,0.169,oxide);
    d.box(-29.638,1.12,z,0.036,0.124,0.111,amber);
    if (lead.length) lead.push([-29.686,0.84,z+1.46]);
    lead.push([-29.686,1.12,z]);
  }
  lead.push([-29.35,1.06,-30.083],[-28.66,0.88,-30.15],[-27.92,1.06,-30.244]);
  d.pipe(lead,0.032,amber,'paint',6,28);
}

export function winterYard(d,plate) {
  iceway(d);
  transferHeat(d);
  dockTracks(d);
  shiftGear(d,plate,powerUnits);
  for(const s of sides) {
    berth(d,plate,s);
    stair(d,plate,s);
    for(const i of [3.6,18]) gantry(d,i*s);
    const x=3.6*s,{z,depth}=deckHousing(s);
    drift(d,x,3.409,z,3.12,depth+1.12,0.19);
    drift(d,x,6.04,z,2.49,depth+0.03,0.13);
    drift(d,10.24*s,3.04,-1.28*s,7.45,1.101,0.14);
    drift(d,6*s,4.04,-4.27*s,8.56,1.26,0.137,true);
    switchbox(d,13.977*s,-1.28*s,s);
    for(const t of sides) {
      ridge(d,s,t);
      const u=x+t*1.16;
      fringe(d,x,6,z+t*(depth/2+0.015),2.49);
      fringe(d,x+t*1.25,6,z,depth,true);
      d.box(u,4.69,z,0.062,2.58,depth+0.042,oxide);
      for(const y of [3.59,4.74,5.81]) d.bolt(u,y,z+t*(depth/2+0.018),0.034,zinc,0,0,t);
      const a=10.24*s,b=-1.28*s+t*0.559;
      drift(d,a,0.012,b,7.91,1.02,0.27);
      fringe(d,a,3.022,b,7.37);
      for(const k of sides) d.box(a+3.59*k,1.51,b,0.118,2.94,0.088,oxide);
      // Snow deposited on both the sole plates and the ground around them.
      for(const i of [3.6,8.4,13.2,18]) {
        const v=i*s,q=t*8.5;
        drift(d,v,0.011,q,2.62,2.41,0.357);
        drift(d,v,0.342,q-0.59*t,1.31,0.37,0.141);
        drift(d,v,3.876,q,1.04,1.29,0.156);
        for(const y of [0.45,2.15,3.41]) {
          // Rivets through the outer flange and the web.
          d.bolt(v+s*0.477,y,q-0.49*t,0.038,0x967360,s,0,0);
        }
      }
      // Slotted tie plates and spikes anchoring the transfer rails.
      for(let i=2;i<=18;i+=2) {
        const v=i*s,q=t*4.5;
        d.box(v,0.022,q,0.204,0.016,0.524,0x62564b,'metal');
        for (const k of sides) d.bolt(v,0.03,q+k*0.19,0.047,0x8b735e,0,1,0);
      }
      for(const z of berthGates) {
        const v=s*33.84,q=screenZ(z);
        drift(d,v,0.01,q+1.64*t,2.9,0.92,0.215,true);
        fringe(d,v,4.685,q+5.84*t,0.17,true);
        // Bring the service conduit into the top of the vent box.
        d.pipe([[v,2.95,q+t*1.81],[v+s*0.117,2.49,q+t*1.89],[v+s*0.155,1.61,q+t*1.96],[v,1.18,q+t*1.46]],0.037,iron,'metal',4,7);
      }
    }
  }
}

// The return line sits in a recessed heater cabinet beside the rear
// landing. Continue the wall columns across the ceiling as deck joists.
function transferHeat(d) {
  const blue=0x225165;
  for (const x of [15.52,17.39,22.97,25.76]) {
    d.box(x,4.811,27.27,0.152,0.232,5.55,zinc,'metal');
    d.box(x,4.68,27.27,0.294,0.067,5.59,iron,'metal');
    d.box(x,4.49,29.61,0.203,0.157,0.83,iron,'metal',0,0,0.62);
  }
  // Carrier on the side of the equipment island. The unit on the far
  // wall is fed by the pair of insulated risers above the hall doorway.
  d.box(19.74,0.22,25.64,3.042,0.42,0.148,iron,'metal');
  d.box(19.74,4.39,25.67,3.072,0.293,0.177,blue);
  for(const z of [25.42,26]) {
    d.rod([14.17,3.51,z],[14.33,3.51,z],0.264,iron,'metal',10);
    d.rod([14.256,3.51,z],[14.365,3.51,z],0.222,zinc,'metal',10);
  }
  const mid=27.16;
  d.box(14.223,1.78,mid,0.156,2.73,3.02,blue);
  d.box(14.301,1.76,mid,0.071,2.34,2.66,iron,'metal');
  d.box(14.318,3.106,mid,0.18,0.16,3.047,oxide);
  for (const z of [25.82,28.5]) {
    d.box(14.347,1.78,z,0.153,2.39,0.142,oxide);
    for (const y of [0.8,1.78,2.76]) d.bolt(14.422,y,z,0.048,zinc,1,0,0);
  }
  for (const y of [0.83,2.69]) {
    d.rod([14.39,y,25.96],[14.39,y,28.36],0.121,zinc,'metal',8);
    for (const z of [26.07,28.19])
      d.rod([14.39,y,z],[14.39,y,z+0.105],0.157,iron,'metal',8);
  }
  for (let i=0;i<13;i++) {
    const z=26.27+i*0.147;
    d.rod([14.388,0.86,z],[14.388,2.65,z],0.066,0x8e8574,'metal',6);
  }
  for(const y of [1.23,2.34]) d.box(14.467,y,mid,0.084,0.064,2.74,iron,'metal');
  // Keep the blind end of the cabinet visible from the tight turn.
  d.box(14.34,3.976,27.79,0.284,0.155,1.74,blue);
  d.box(14.414,3.891,27.79,0.203,0.075,1.51,0xffdbac,'light');
}

// The steam header meets the air handler on the other side of the
// standpipe. Seat the shutter blades inside a bolted two-piece frame.
function airHandler(d,s) {
  const x=36.92*s,z=intakeOffset*s;
  const blue=0x2c586c;
  d.box(x,1.81,z,0.128,3.57,3.65,blue);
  d.box(x+s*0.082,0.28,z,0.166,0.554,3.7,iron);
  d.box(x+s*0.079,2.21,z,0.103,2.05,2.74,0x13191e,'paint');
  for (const t of sides) {
    d.box(x+s*0.124,1.79,z+1.45*t,0.12,3.49,0.13,zinc,'metal');
    d.box(x+s*0.115,2.21+t*1.1,z,0.147,0.14,2.89,zinc,'metal');
    for (const y of [0.69,1.68,2.73,3.47]) d.bolt(x+s*0.183,y,z+1.45*t,0.046,iron,s,0,0);
  }
  for(let i=0;i<9;i++) {
    const y=1.36+0.216*i;
    const blade=d.box(x+s*0.181,y,z,0.16,0.024,2.638,0x8f9da4,'metal',0,0,0,-s*0.73);
    // Each folded sheet shades the back of the one below it.
    const p=blade.attributes.position, colors=[];
    for(let k=0;k<p.count;k++) {
      const exposed=0.6+variation(z,y*3)*0.22+(y-p.getY(k))*6.3;
      colors.push(exposed,exposed,exposed);
    }
    blade.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    d.box(x+s*0.239,y-0.059,z,0.018,0.021,2.612,0xb9bfbd,'metal');
  }
  for (const t of sides) for(let k=-2;k<=2;k++)
    d.bolt(x+s*0.186,2.21+t*1.1,z+0.541*k,0.044,0x584b3f,s,0,0);
  d.box(x+s*0.268,2.21,z,0.074,2.066,0.11,blue);
  const a=x+s*0.177;
  d.pipe([[a,3.87,s*0.51],[a,3.87,s*1.22],[a,3.87,s*2.15],
    [a,3.76,s*2.35],[a,3.51,z]],0.18,zinc,'metal',10,12);
  d.box(x+s*0.118,3.5,z,0.531,0.215,0.712,iron,'metal');
  for(const k of [0.88,1.93]) d.rod([a,3.87,k*s],[a,3.87,(k+0.12)*s],0.219,iron,'metal',8);
}

// Flanged stop valve. The casting sits between two gasketed joints. A
// tap above the valve supplies a gauge where it can be read past the rim.
function stopValve(d,a,s,z) {
  const brass=0xb0804d, casting=0x796655;
  const across=(u,v,y,b,r,c,n=10,r2=r) =>
    d.rod([a+s*u,y,b],[a+s*v,y,b],r,c,'metal',n,r2);
  for (const t of sides) {
    const y=2.06+t*0.304;
    d.rod([a,y,z],[a,2.06,z],0.163,casting,'metal',12,0.239);
    d.rod([a,y-0.081,z],[a,y+0.081,z],0.241,casting,'metal',12);
    d.rod([a,y-0.018,z],[a,y+0.018,z],0.249,iron,'metal',12);
    for(let i=0;i<6;i++) {
      const angle=i*Math.PI/3;
      const x=a+0.201*Math.cos(angle), b=z+0.201*Math.sin(angle);
      d.rod([x,y-0.117,b],[x,y+0.117,b],0.034,brass,'metal',6);
    }
  }
  across(0.12,0.24,2.06,z,0.161,casting,10,0.129);
  across(0.215,0.267,2.06,z,0.164,zinc);
  across(0.267,0.421,2.06,z,0.049,brass,8);
  const x=a+s*0.383;
  d.add(new THREE.TorusGeometry(0.23,0.028,6,18).rotateY(s*Math.PI/2)
    .translate(x,2.06,z),0xb72e1e);
  for(let i=0;i<3;i++) d.box(x,2.06,z,0.03,0.47,0.035,oxide,'paint',0,0,i*Math.PI/3+0.21);
  d.bolt(x,2.06,z,0.064,casting,s,0,0);

  const b=z-0.41*s, y=3.032;
  d.pipe([[a,2.58,z],[a,2.58,b+s*0.065],[a,2.65,b],[a,y,b]],0.026,brass,'metal',6,7);
  d.rod([a,2.70,b],[a,2.81,b],0.049,brass,'metal',6);
  across(-0.046,0.074,y,b,0.147,iron,16);
  d.rod([a+s*0.068,y,b],[a+s*0.079,y,b],0.12,0xf6f0df,'paint',16);
  d.box(a+s*0.084,y+0.015,b-s*0.015,0.012,0.144,0.016,iron,'metal',0,0,-s*0.77);
  d.bolt(a+s*0.084,y,b,0.022,iron,s,0,0);
}

// Pressed sheet drum with a rolled perimeter and a radial web. The
// supply goes to the swivel. The wound side ends at a clipped nozzle.
function drainReel(d,a,z) {
  const red=0xb63222, hose=0x1e2025, y=1.77;
  d.rod([a,y,z],[a-0.22,y,z],0.555,hose,'paint',20);
  for(const t of sides) {
    d.add(new THREE.TorusGeometry(0.552,0.048,5,20)
      .rotateY(Math.PI/2).translate(a-0.114+t*0.047,y,z),hose);
  }
  d.rod([a-0.214,y,z],[a-0.263,y,z],0.612,red,'paint',24);
  d.add(new THREE.TorusGeometry(0.595,0.031,6,24)
    .rotateY(Math.PI/2).translate(a-0.251,y,z),0xdd4b32);
  for(let i=0;i<8;i++) {
    const angle=i*Math.PI/4;
    d.box(a-0.265,y+0.366*Math.cos(angle),z+0.366*Math.sin(angle),
      0.026,0.371,0.041,0xcc3c23,'paint',0,0,angle);
    if(i%2) d.bolt(a-0.33,y+0.138*Math.cos(angle),z+0.138*Math.sin(angle),0.022,zinc,-1,0,0);
  }
  d.rod([a-0.258,y,z],[a-0.33,y,z],0.192,iron,'metal',14);
  d.rod([a-0.32,y,z],[a-0.388,y,z],0.066,zinc,'metal',8);
  const b=z+0.691;
  d.pipe([[a-0.36,y,z],[a-0.377,1.23,z+0.018],[a-0.31,0.81,z-0.166],
    [a-0.174,0.829,z-0.421],[a-0.128,1.18,z-0.5],[a,1.27,z-0.5]],0.036,hose,'paint',6,16);
  d.rod([a,1.27,z-0.5],[a-0.081,1.27,z-0.5],0.063,zinc,'metal',8);
  d.pipe([[a-0.066,1.55,z+0.50],[a-0.084,1.264,z+0.418],[a-0.133,1.079,z+0.512],
    [a-0.142,1.14,b],[a-0.129,1.4,b]],0.028,hose,'paint',5,9);
  d.box(a-0.052,1.76,b,0.166,0.112,0.14,iron);
  d.rod([a-0.13,1.39,b],[a-0.13,1.86,b],0.059,zinc,'metal',8);
  d.rod([a-0.13,1.846,b],[a-0.13,2.023,b],0.065,0xbb9459,'metal',8,0.032);
}

// Scraped snow breaks into a low, dirty apron at the foot of each wall.
// The buried edge sits against the kick plate. Each lump fades toward
// the wet concrete at its base, leaving the broken upper face pale.
function berthSnow(d,s,from,to) {
  const steps=Math.ceil((to-from)*9);
  const g=new THREE.PlaneGeometry(1,1,steps,4), p=g.attributes.position, colors=[];
  for(let j=0;j<p.count;j++) {
    const i=j%(steps+1), k=Math.floor(j/(steps+1));
    const z=from+(to-from)*i/steps;
    const grit=variation(z*4.2,s*1.26+k*1.41);
    // Wind pushes a little snow past each jamb. Heat from the steam
    // line clears the centre of the room before the rest of the slab.
    const spill=1-THREE.MathUtils.smoothstep(Math.abs(Math.abs(z)-6.4),2.17,3.89);
    const pile=Math.max(0,0.52+variation(s*1.533,z*1.65))*spill;
    const apron=(0.19+pile*0.54)*(1+grit*0.23);
    const rise=(0.13+grit*0.09)*pile*[1.45,1.21,0.87,0.45,0][k];
    const y=Math.min(i,steps-i,1)*rise-0.012;
    p.setXYZ(j,s*(36.88+apron*k*0.25),y,z);
    const c=Math.min(1,0.15+4.52*rise+0.22*grit);
    colors.push(c,c*0.98,c*(0.91+rise));
  }
  // Keep the winding facing up on opposite sides of the dock.
  if(s>0) {
    const index=g.index.array;
    for(let i=0;i<index.length;i+=3) [index[i],index[i+2]]=[index[i+2],index[i]];
  }
  g.computeVertexNormals();
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(g,0xffffff,'stone');
}

// Worn heel and paired chevrons in the thin layer of grit. The tracks
// curve across the room and turn out through the open ends of both gates.
function crewTracks(d,s) {
  for(let i=0;i<25;i++) {
    const side=i%2 ? 1 : -1;
    const t=Math.PI*(i-12)/25;
    const grain=variation(i*.86,s*1.315);
    if(grain<-.24) continue;
    // Alternate across the path normal, even as it turns through the gate.
    const tangent=Math.atan2(-s*3.28*Math.sin(t),6.34*Math.cos(t));
    const x=s*(36.97+3.28*Math.cos(t)+.18*grain)+side*.134*Math.cos(tangent);
    const z=6.34*Math.sin(t)+.13*Math.sin(1.21*i)-side*.134*Math.sin(tangent);
    const yaw=tangent+.13*side+.36*grain;
    boot(d,x,.0108,z,yaw,i,grain,false);
  }
}

// The outer prints follow continuous curves between the actual openings.
// Sample by arc length so each stride spans the same distance on a bend.
function dockTracks(d) {
  for(const [y,path] of trackRuns) {
    const track=new THREE.CatmullRomCurve3(path.map(([x,z])=>new THREE.Vector3(x,y,z)));
    const count=Math.floor(track.getLength()/.647);
    for(let i=0;i<count;i++) {
      const t=(i+.5)/count, p=track.getPointAt(t), v=track.getTangentAt(t);
      const grain=variation(p.x*2.29,p.z*1.84);
      if(grain<-.08) continue;
      const side=i%2?1:-1, step=side*(.114+grain*.041);
      const x=p.x+step*v.z, z=p.z-step*v.x;
      const yaw=Math.atan2(v.x,v.z)+.108*side+.18*grain;
      boot(d,x,y+.0048,z,yaw,i,grain,y===0);
    }
  }
}

function boot(d,x,y,z,yaw,i,grain,ice) {
  // A boot lands on one side of the heel and rolls off the opposite
  // toe. Where little grit remains only part of that tread transfers.
  const heel=variation(x*.76,z*1.45);
  const roll=variation(z*.91,i*.53);
  const size=.97+.23*grain;
  const vertices=[], indices=[];
  for(const k of [-.123,-.086,-.012,.028,.069,.107,.143]) {
    for(const v of sides) {
      const worn=variation(z*2.79+k*20,v*1.08+x);
      const contact=worn-.13*grain+(k<0?heel:-heel)*.54+roll*v*k*4;
      if(contact<-.21) continue;
      const w=(Math.abs(k)>.12?.049:.068)+.014*worn;
      const h=Math.min(.03,.019+.016*contact);
      const a=.008*v,b=w*v;
      const slit=.023+.011*heel;
      const lug=[[a,k],[b,k-slit],[b,k-slit+h],[a,k+h]];
      const base=vertices.length/3;
      for(const [u,r] of lug) vertices.push(u*size,0,r*size);
      for(const j of (v<0?[0,1,2,0,2,3]:[0,2,1,0,3,2])) indices.push(base+j);
    }
  }
  if(!indices.length) return;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);
  const stain=new THREE.Color(ice?0x617581:0x40352d).lerp(new THREE.Color(ice?0xacc0c9:0x74675a),.48+.54*grain);
  d.add(g.rotateY(yaw).translate(x,y,z),stain,'stone');
}

// The two main crew exits share a service pipe. The port side supplies
// steam and a drain reel. On the other berth a locked power distribution
// box and a cable trunk feed the deck heaters.
function berth(d,plate,s) {
  airHandler(d,s);
  crewTracks(d,s);
  for(const t of sides) {
    berthSnow(d,s,3.5*t-.92,3.5*t+.92);
    berthSnow(d,s,9.34*t-.92,9.34*t+.92);
  }
  const x=36.92*s,z=berthGates[s<0?1:0], yaw=s*Math.PI/2;
  const left=z+3.56*s, right=z-3.03*s;
  const color=s<0?oxide:0x326481;
  // The gussets pick up both the overhead feed and the jamb at 2.05 m.
  d.box(x,1.81,left+0.81*s,0.10,3.54,4.28,color);
  for(let i=0;i<10;i++) d.box(x+s*0.061,1.81,left+s*(i*0.439-1.16),0.062,3.56,0.064,color);
  d.box(x+s*0.05,0.28,left+0.81*s,0.161,0.55,4.29,iron);
  plate(s<0?16:17,x+s*0.107,2.029,left,1.83,yaw);
  plate(s<0?18:19,x+s*0.012,1.98,right,1.24,yaw);
  for(const t of sides) {
    // Roof joists land on bolted shoes above the pipe.
    const b=2.41*t;
    d.box(40.66*s,5.028,b,7.65,0.334,0.09,iron,'metal');
    d.box(40.66*s,4.875,b,7.65,0.046,0.175,iron,'metal');
    d.box(x,4.971,b,0.146,0.401,0.428,0x674e3e,'metal');
    for(const k of sides) d.bolt(x+0.066*s,4.947,b+k*0.145,0.042,zinc,s,0,0);
    d.box(x+s*0.019,2.38,right+0.55*t,0.035,0.104,0.27,0xa58d63,'paint',0,0,t*0.57);
  }
  const a=x+s*0.177;
  d.rod([a,3.87,z+s*2.01],[a,3.87,z+s*6.91],0.237,0xbcc3c9,'metal',14);
  const feed=z+s*6.35;
  d.rod([a,0,feed],[a,3.87,feed],0.159,0xbcc3c9,'metal',12);
  for(const y of [0.69,2.67,3.51]) {
    d.box(x,y,feed,0.23,0.19,0.35,iron);
    d.rod([a,y,feed],[a,y+0.108,feed],0.195,iron,'metal',8);
  }
  d.rod([a,3.87,z+s*6.87],[a,3.87,z+s*6.96],0.264,iron,'metal',10);
  stopValve(d,a,s,feed);
  for(const q of [2.18,2.49,4.1,4.23,5.62,6.17,6.58]) {
    d.rod([a,3.87,z+s*q],[a,3.87,z+s*(q+0.075)],0.278,iron,'metal',10);
    d.box(a-s*0.117,3.88,z+s*q,0.349,0.63,0.066,iron);
  }
  for(const q of [2.49,4.23,5.62]) {
    const b=z+s*(q+0.032);
    d.box(x+s*0.118,3.57,b,0.144,0.399,0.124,iron);
    d.bolt(x+s*0.188,3.44,b,0.038,0x99846b,s,0,0);
  }
  for(const q of [2.74,3.79,4.83,5.91]) {
    const b=z+s*q;
    d.rod([a,3.87,b],[a,3.87,b+s*0.037],0.246,0xc7c8be,'metal',14);
  }
  plate(s<0?21:22,a+s*0.241,3.862,left-0.28*s,1.22,yaw);
  const reel=z+s*5.394;
  d.box(x+s*0.135,1.75,reel,0.135,1.51,1.447,iron);
  for(const t of sides) for(const u of sides)
    d.bolt(x+s*0.2,1.75+t*0.668,reel+u*0.625,0.04,zinc,s,0,0);
  if(s<0) {
    drainReel(d,a,reel);
  } else {
    d.box(a+s*0.106,1.75,reel,0.196,1.33,1.35,0x788d96,'metal');
    plate(13,a+s*0.213,1.99,reel,1.04,yaw);
    for(let i=-1;i<=1;i++) {
      d.box(a+s*0.216,1.44,reel+i*0.369,0.123,0.31,0.26,iron);
      d.box(a+s*0.28,1.45,reel+i*0.369,0.132,0.194,0.131,amber,'paint',0,0,i*0.31);
      d.rod([a,1.24,reel+i*0.313],[a,0,reel+i*0.313],0.079,iron,'metal',6);
    }
  }
  const disconnect=right-s*1.307;
  switchbox(d,x,disconnect,s,true);
  d.rod([x,2.41,disconnect],[x,3.88,disconnect],0.058,zinc,'metal',6);
  d.box(x,3.78,disconnect,0.246,0.42,0.28,iron);
  d.pipe([[x,1.3,disconnect],[x+s*0.122,0.65,disconnect-s*0.357],
    [x+s*0.149,0.82,disconnect-s*0.76],[x+s*0.131,3.65,disconnect-s*0.76],
    [x,3.87,disconnect-s*1.04]],0.052,iron,'metal',6,14);
}

function stair(d,plate,s) {
  // The rib stair has its own steel rails. Its four posts on each
  // side land on brackets attached to the sloped stringer.
  const railX=-9.12+1.55*s;
  d.box(railX-.036*s,1.635,-13.85,.087,.216,Math.hypot(3.4,6.5),iron,
    'paint',0,0,Math.atan2(3.4,6.5));
  for (let i=0;i<=3;i++) {
    const y=i*3.4/3, z=-10.6-i*6.5/3;
    d.box(railX-.031*s,y-.052,z,.157,.194,.174,iron);
    d.box(railX,y+.062,z,.092,.072,.118,zinc,'metal');
  }
  // On the two main flights each post shoe bites into the end
  // of its tread without reducing the navigable stair width.
  for(const t of sides) {
    const z=-21+t*2.95;
    d.rod([19.5*s,1.1,z],[11*s,4.5,z],.029,amber,'paint',8);
    d.rod([19.5*s,.61,z],[11*s,4.01,z],.021,amber,'paint',6);
    for(let i=0;i<=6;i++) {
      const x=s*(19.5-i*8.5/6),y=i*3.4/6;
      d.rod([x,y,z],[x,y+1.1,z],.034,amber,'paint',8);
      const tread=Math.min(17,1+Math.floor(i*17/6))*0.2;
      d.box(x,tread-0.065,z-t*0.051,0.19,0.24,0.223,iron,'paint');
      d.box(x,tread+.034,z,.146,.088,.142,zinc,'metal');
      if(i===0||i===6) d.rod([x,y+.881,z],[x,y+1.103,z],.042,iron,'paint',8);
    }
    for(let i=0;i<17;i++) {
      const x=(19.234-i*.5)*s;
      // Wind scoops clean pockets along the exposed rail, while the
      // bank facing the glacier retains more snow. Keep the centre open.
      const pack=variation(x*.69,z)+.43*variation(x*2.16,z-.7)-.16*t;
      if(pack<.057) continue;
      // Seat the low cap inside the scuffed, partly melted crust at
      // the rail. Avoid isolated pockets along the walking line.
      const width=.127+.256*pack;
      drift(d,x-.034*s,.2*(i+1),z-t*(.081+width*.491),.347,width,.031+.047*pack);
    }
  }
  // The climbable shelf is shielded by insulated refrigeration panels.
  // All vents and piping sit against the cladding, below the shelf edge.
  const z=-26.77;
  for(let k=0;k<5;k++) {
    const x=(12+k*2)*s;
    d.box(x,2.269,z,1.96,4.33,0.058,k%2?0x4d83a4:0x527b94);
    d.box(x,1.85,z+0.035,2,0.068,0.04,zinc,'metal');
    d.box(x+s*0.921,2.28,z+0.031,0.062,4.49,0.082,zinc,'metal');
    for (const j of sides) d.bolt(x+s*j*0.811,1.85,z+0.053,0.037,zinc);
    if (k===1 || k===3) continue;
    for(const y of [1.14,3.26]) {
      d.box(x,y,z+0.057,1.5,0.865,0.084,zinc,'metal');
      d.box(x,y,z+0.108,1.408,0.785,0.038,iron);
      for(let j=0;j<6;j++) d.box(x,y-0.32+0.124*j,z+0.135,1.352,0.042,0.087,0x5e7f8f,'paint',0,0,0.33);
    }
    drift(d,x,3.69,z+0.053,1.56,0.174,0.101);
    fringe(d,x,3.689,z+0.079,1.45);
    plate(20,x+s*0.41,2.33,z+0.03,0.47);
  }
  drift(d,16*s,0,z+0.14,10.14,1.02,0.51);
  drift(d,16*s,4.601,z,10.07,0.44,0.156);
  fringe(d,16*s,4.56,z+0.029,9.98);
}
