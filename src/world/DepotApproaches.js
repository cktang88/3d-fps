import * as THREE from 'three';
import { depotReturns } from './SpawnBays.js';

const steel=0xa9a998, iron=0x4d4d42, dark=0x282822;
const sides=[-1,1];

// Work from the OUTSIDE face of each precast panel. These shallow fittings
// stay within the 35 cm shoulder of the existing plinth. Break the conduits
// at returns and gaps so they never pass through an open route.
export function dressApproaches(level,layer,box,plate,inset) {
  transferBays(layer,box,plate,inset);
  const v=(x,y,z)=>new THREE.Vector3(x,y,z);
  for (const [x,zc,s] of level.spawnPanels) {
    const n=v(s,0,0);
    const j=Math.round((zc-.75)/1.5);
    // Vertical sealant joints and local drips from the lifting sockets.
    const face=(u,y,z,w,h,tone)=>layer.add(new THREE.PlaneGeometry(w,h)
      .rotateY(s*Math.PI/2).translate(x+s*u,y,z),tone);
    face(.003,1.949,zc-.733,.025,2.894,iron);
    face(.004,.527,zc,1.47,.041,0x554b3d);
    if (j%3!==0) level.decalA('leak'+Math.abs(j%4),v(x,2.103,zc-.118),n,
      1.32,2.558,0,{lift:.006,flip:j%2===0});
    for(const y of [1.08,2.136]) for (const k of sides) {
      face(.008,y,zc+.502*k,.029,.034,dark);
    }
    const bracket=zc+.593;
    box(iron,x+s*.01,.69,bracket,.02,.279,.177);
    for (const y of [.617,.758]) {
      layer.add(new THREE.CircleGeometry(.031,6).rotateY(s*Math.PI/2)
        .translate(x+s*.022,y,bracket),j%2===0?0x9c623b:steel);
    }
    if (j%3===0) {
      // Rust grows outwards from the fixing rather than across the slab.
      level.decalA('leak1',v(x,.649,bracket-.04),n,.289,.279,0,{lift:.025});
    }
  }

  for (const [x,s,a,b] of [
    [-50,-1,-22.5,-2.41],[-50,-1,2.419,16.583],[-50,-1,16.914,23.999],
    [51.5,1,-20.997,-9.003],[51.5,1,-5.996,7.493],[51.5,1,10.504,16.579],
    [51.5,1,16.93,20.99],
  ]) {
    const rail=x+s*.294;
    for (const y of [2.691,2.807]) layer.rod([rail,y,a],[rail,y,b],.026,steel,'paint',6);
    for(let z=a+.38;z<b;z+=1.48) box(iron,x+s*.231,2.749,z,.201,.273,.065);
    for (const k of sides) {
      const z=k<0?a+.089:b-.089;
      box(iron,rail,2.748,z,.213,.34,.223);
      box(steel,rail+s*.11,2.748,z,.039,.281,.176);
    }
    // Down-facing lamps in angled hoods. Emission shares the signage
    // sheet, with no dynamic lights or extra shadow pass.
    const spacing=s>0 ? 4.54 : 5.25;
    for(let z=a+(s>0 ? 1.13 : 1.96);z<b-.74;z+=spacing) {
      box(iron,x+s*.221,2.469,z,.172,.635,.165);
      box(dark,x+s*.335,2.382,z,.254,.18,.536);
      layer.box(x+s*.327,2.50,z,.319,.109,.582,0x80796b,'paint',0,0,0,-s*.218);
      box(0xffdc92,x+s*.341,2.281,z,.221,.032,.448,0,true);
      for (const k of sides) box(iron,x+s*.317,2.321,z+k*.253,.263,.151,.038);
      const u=x+s*.194;
      box(iron,u,3.078,z,.151,.265,.397);
      for (let j=0;j<4;j++) box(steel,u+s*.084,2.982+.063*j,z,.038,.024,.376);
    }
  }

  // The throat of a drain meets the asphalt just before the road kerb.
  // Shape the ribs as single faces rather than hundreds of boxes.
  for (const [x,z] of [[-51.34,9.095],[-51.36,3.383],[52.989,-10.697],
    [52.948,-1.324],[53.255,11.22],[-51.264,-13.706]]) {
    const y=level.groundTop(x,z);
    box(dark,x,y+.006,z,.603,.014,.506);
    for (const k of sides) {
      box(iron,x,y+.017,z+k*.229,.588,.012,.039);
      box(iron,x+k*.277,y+.017,z,.042,.012,.419);
    }
    for(let i=0;i<8;i++) {
      layer.add(new THREE.PlaneGeometry(.032,.418).rotateX(-Math.PI/2)
        .translate(x-.231+i*.066,y+.022,z),i%3===0?0x84664e:0x71746a);
    }
    level.groundDecal('crack',x,z,1.638,.953,z*.62);
  }
  for (const [a,b,z] of [[-57.3,-50.62,8.843],[52.22,57.357,-8.93],
    [52.2,57.398,8.861],[-56.94,-50.81,-15.42]]) {
    for(let x=a+.3;x<b-.2;x+=.69)
      layer.add(new THREE.PlaneGeometry(.46+.063*Math.sin(x*19),.105)
        .rotateX(-Math.PI/2).translate(x,level.groundTop(x,z)+.009,z),0xddac53);
  }
}

const amber=0xeeb64a, teal=0x377579, frame=0x384247, rust=0xa64f30;

// Bolt the perpendicular walls to the panel runs. The folded corner
// guards stop short of both the route signs and their striped reveals.
function transferBays(layer,box,plate,inset) {
  const half=Math.PI/2;
  for(const [left,right,z,open,lane] of depotReturns) {
    const w=right-left, middle=(left+right)/2;
    const paint=[amber,teal,rust][lane];
    box(frame,middle,0.187,z,w-0.044,0.365,0.421);
    box(paint,middle,0.435,z,w-0.057,0.115,0.382);
    box(frame,middle,3.56,z,w+0.053,0.178,0.489);
    const jamb=open>0?right:left;
    box(frame,jamb,1.794,z,0.097,3.521,0.372);
    box(steel,jamb+open*0.04,0.323,z,0.087,0.578,0.425);
    for(const s of sides) {
      const x=middle+s*(w/2-0.552);
      box(frame,x,1.926,z,0.137,3.192,0.457);
      box(paint,x,1.05,z,0.156,1.173,0.48);
      box(steel,x,3.251,z,0.242,0.361,0.471);
    }
    if(lane===1) continue;
    // Braced channel, cable and marker light over each outer gate.
    box(frame,middle,2.682,z,2.488,0.172,0.716);
    for(const side of sides) {
      const face=z+side*0.304;
      box(0xffdd9b,middle,2.57,face,1.487,0.062,0.087,0,true);
      for(const k of sides) {
        const u=middle+1.058*k;
        layer.rod([u,2.685,face],[u,3.227,z+side*0.171],0.039,steel,'metal',6);
        box(paint,u,0.96,z+side*0.182,0.205,0.742,0.084);
      }
    }
  }

  // West transfer. A lantern over the middle of the steel canopy keeps
  // the sky visible between its two short roofs. Posts land against the
  // returns, with the clear aisle running straight through both frames.
  for(const s of sides) {
    const z=2.009*s;
    box(frame,-52.34,3.483,z,4.786,0.293,0.185);
    box(teal,-52.36,3.717,1.464*s,4.863,0.123,1.534);
    box(steel,-52.361,3.827,s*0.741,4.924,0.227,0.123);
    for(const x of [-54.08,-50.62]) {
      box(frame,x,1.96,z,0.168,3.257,0.146);
      layer.box(x,3.097,s*1.732,0.159,0.893,0.134,steel,'paint',0,0,-s*0.778);
      box(teal,x,0.833,z,0.195,0.84,0.161);
      for(const y of [0.574,1.134,2.818]) layer.bolt(x,y,z-s*0.081,0.042,steel,0,0,-s);
    }
    const inner=s*1.986;
    box(iron,-52.326,2.442,inner,2.497,0.176,0.23);
    box(0xffe6b1,-52.326,2.329,inner,1.864,0.059,0.136,0,true);
    // Painted kick rail below the sign and a keyed selector to its side.
    box(teal,-52.337,0.998,2.077*s,3.239,0.526,0.055);
    box(steel,-52.34,1.297,s*2.041,3.252,0.051,0.119);
    layer.box(-53.628,1.61,s*2.018,0.326,0.496,0.158,rust,'paint',0.025);
    inset(-53.628,1.617,s*1.936,0.28,0.36,894,808,124,157,s<0?0:Math.PI);
    for(const [i,col] of [0x6bca86,amber,0xd13320].entries()) {
      const u=-53.628+0.081*s;
      layer.rod([u,1.679-i*0.08,s*1.943],[u,1.679-i*0.08,s*1.91],0.027,col,'paint',8);
    }
    layer.rod([-53.628,1.819,s*2.021],[-53.628,2.464,s*2.021],0.026,steel,'metal',6);
  }
  for(const x of [-54.08,-52.35,-50.62]) {
    box(frame,x,3.476,0,0.206,0.223,4.07);
    box(steel,x,3.349,0,0.302,0.071,3.878);
  }
  // Closed transfer container at the end of B. The transverse arrows and
  // both clearance lamps tell a runner to turn before reaching its skin.
  plate(4,-47.938,1.626,0,2.234,-half);
  for(const s of sides) {
    box(teal,-47.887,1.21,s*2.626,0.082,1.93,0.197);
    box(0xffd068,-47.943,1.707,s*2.626,0.041,0.173,0.142,0,true);
    for(const k of sides) for(const off of [1.46,1.969]) {
      layer.box(-47.901+k*0.006,1.634+0.174*k,s*off,0.048,0.482,0.132,amber,'paint',0,0,-s*k*0.793);
    }
    box(steel,-47.884,0.576,s*1.268,0.053,0.18,2.435);
    box(teal,-47.879,0.724,s*1.268,0.043,0.083,2.415);
  }

  // East receiving bays. The shutter head boxes, hinges and apron sit on
  // the perimeter wall, between the existing fence posts at six-metre centres.
  for (const [z,number] of [[-5,0],[1,1],[7,2]]) {
    box(frame,57.72,1.431,z,0.159,2.796,4.532);
    const accent=number===1?rust:teal;
    for(let j=0;j<13;j++) {
      const colour=j===4?accent:j%3===1?0x89948d:0x737d79;
      box(colour,57.618,0.214+j*0.198,z,0.071,0.178,4.243);
    }
    for(const k of sides) {
      const jamb=z+k*2.192;
      box(frame,57.605,1.416,jamb,0.164,2.727,0.133);
      box(amber,57.518,0.742,jamb,0.061,1.347,0.153);
      box(steel,57.495,0.339,jamb,0.082,0.49,0.185);
    }
    box(accent,57.501,2.831,z,0.527,0.381,4.643);
    box(dark,57.221,2.762,z,0.074,0.127,4.709);
    box(0xffd68d,57.193,2.661,z,0.117,0.085,1.528,0,true);
    inset(57.556,1.712,z,0.761,0.732,562+number*108,913,104,101,-half);
    box(frame,57.509,1.298,z-2.476,0.212,0.681,0.31);
    inset(57.397,1.372,z-2.476,0.256,0.327,894,808,124,157,-half);
    layer.rod([57.566,1.507,z-2.476],[57.566,3.483,z-2.476],0.036,steel,'metal',6);
    box(frame,57.649,3.391,z-2.476,0.297,0.259,0.21);
  }
  // The east rack carries a pair of return pipes over the central doors.
  // Keep the lamp post in the open interval between its two bents.
  for(const z of [-2,4]) {
    box(frame,54.763,3.694,z,6.307,0.29,0.22);
    box(rust,54.786,3.54,z,6.172,0.095,0.316);
    for (const s of sides) {
      const x=54.769+s*3.061;
      box(frame,x,3.302,z,0.305,0.776,0.411);
      layer.box(x-s*0.324,3.276,z,0.985,0.14,0.186,steel,'paint',0,0,0,-s*0.671);
      // The wall cap takes a sealed pair of risers. Bend each pipe into
      // its collar, keeping the tube-to-straight joins inside the clamps.
      const riser=s<0?51.52:57.72;
      box(frame,riser,3.473,z,0.523,0.313,0.954);
      box(steel,riser,3.631,z,0.498,0.073,0.899);
      for (const k of sides) {
        const u=z+k*0.212;
        layer.pipe([[riser,3.55,u],[riser,3.78,u],[riser-s*0.084,3.979,u],
          [riser-s*0.282,4.061,u],[riser-s*0.543,4.061,u]],0.162,k>0?rust:steel,'paint',10,8);
      }
    }
    for (const k of sides) {
      layer.rod([52.049,4.061,z+k*0.212],[57.191,4.061,z+k*0.212],0.162,k>0?rust:steel,'paint',10);
      for(const x of [52.056,55.223,57.184]) {
        box(frame,x,3.821,z+k*0.171,0.12,0.202,0.303);
        layer.rod([x-0.064,4.061,z+k*0.212],[x+0.064,4.061,z+k*0.212],0.204,frame,'metal',10);
      }
    }
  }
}
