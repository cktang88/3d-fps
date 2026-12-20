import * as THREE from 'three';
import { shutter } from './DepotShutters.js';
import { depotReturns, receivingLight } from './SpawnBays.js';

const steel=0xa9a998, iron=0x4d4d42, dark=0x282822;
const sides=[-1,1];

// Work from the OUTSIDE face of each precast panel. These shallow fittings
// stay within the 35 cm shoulder of the existing plinth. Break the conduits
// at returns and gaps so they never pass through an open route.
export function dressApproaches(level,layer,box,plate,inset) {
  transferBays(level,layer,box,plate,inset);
  serviceLane(level,layer,box);
  lightFeed(level,layer,box);
  precastFinish(level.mats.get('concrete'),false);
  precastFinish(level.mats.get('concreteDirty'),true);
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
    level.blob(x,z,1.43,1.17,0,y+.004);
    // A bedding seam surrounds the cast frame. Keep all ribs above it.
    layer.add(new THREE.PlaneGeometry(.725,.625).rotateX(-Math.PI/2)
      .translate(x,y+.005,z),0x3b3931,'metal');
    level.groundDecal('oil0',x+.095,z-.051,.952,.738,z*.93);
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
function transferBays(level,layer,box,plate,inset) {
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
    if(s>0) {
      // Raised directional chevrons on the south board. A single roll-up
      // control on the opposite jamb serves the transfer.
      for(const x of [-52.923,-52.363,-51.803]) {
        const g=new THREE.PlaneGeometry(0.159,0.383,1,2);
        const p=g.attributes.position;
        for (const i of [2,3]) p.setX(i,p.getX(i)-0.245);
        layer.add(g.rotateY(Math.PI).translate(x,1.839,2.036),0x78d8c3);
      }
      continue;
    }
    const stop=-53.628;
    layer.box(stop,1.61,s*2.018,0.326,0.496,0.158,rust,'paint',0.025);
    inset(stop,1.617,s*1.936,0.28,0.36,894,808,124,157,s<0?0:Math.PI);
    for(const [i,col] of [0x6bca86,amber,0xd13320].entries()) {
      const u=stop+0.081*s;
      layer.rod([u,1.679-i*0.08,s*1.943],[u,1.679-i*0.08,s*1.91],0.027,col,'paint',8);
    }
    layer.rod([stop,1.819,s*2.021],[stop,2.464,s*2.021],0.026,steel,'metal',6);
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
    shutter(layer,57.586,0.141,z,4.272,2.512,-half,accent,true);
    box(0x242426,57.575,0.068,z,0.105,0.121,4.284);
    box(steel,57.583,0.142,z,0.098,0.038,4.272);
    box(frame,57.566,1.712,z,0.018,0.775,0.798);
    // Pressed filler panels close the recesses between shutter guides.
    if (number > 0) {
      box(frame,57.664,1.899,z-3,0.177,2.957,1.52);
      for(let j=0;j<9;j++) box(0x495053,57.572,1.924,z-3.663+j*0.166,0.038,2.91,0.043);
      box(steel,57.639,0.434,z-3,0.21,0.071,1.51);
    }
    for(const k of sides) {
      const jamb=z+k*2.192;
      box(frame,57.605,1.416,jamb,0.164,2.727,0.133);
      box(0xffbf32,57.518,0.761,jamb,0.061,1.484,0.153);
      box(iron,57.518,0.059,jamb,0.191,0.062,0.218);
      for(const y of [0.177,1.362]) layer.bolt(57.489,y,jamb,0.024,iron,-1,0,0);
    }
    box(accent,57.501,2.831,z,0.527,0.381,4.643);
    box(dark,57.221,2.762,z,0.074,0.127,4.709);
    box(0xffd68d,57.193,2.661,z,0.117,0.085,1.528,0,true);
    inset(57.556,1.712,z,0.761,0.732,562+number*108,913,104,101,-half);
    const control=z-2.476;
    // Leave room for the call buttons, housing and conduit at each shutter.
    // The recesses also break up the long nav edge across the B1 exit.
    level.navGeos.push(new THREE.BoxGeometry(.25,2.39,.31).translate(57.49,1.195,control));
    box(0x856438,57.509,1.298,control,0.212,0.681,0.31);
    inset(57.397,1.372,control,0.256,0.327,894,808,124,157,-half);
    for (const [i,col] of [0x66bb7b,amber,0xd13320].entries()) {
      const y=1.415-i*0.075;
      layer.rod([57.398,y,control-0.076],[57.368,y,control-0.076],0.026,col,'paint',8);
    }
    layer.rod([57.48,0.024,control],[57.48,3.391,control],0.033,0xcad4d5,'metal',8);
    for(const y of [0.715,1.814,2.735]) box(0x898881,57.535,y,control,0.21,0.048,0.106);
    layer.rod([57.48,3.391,control],[57.749,3.391,control],0.043,steel,'metal',7);
    box(frame,57.649,3.391,control,0.297,0.259,0.21);
    box(dark,57.521,2.165,control,0.154,0.435,0.218);
    for(const k of sides) {
      const y=2.165+0.103*k;
      layer.rod([57.465,y,control],[57.409,y,control],0.098,0xb3b9b8,'metal',10);
      layer.rod([57.41,y,control],[57.379,y,control],0.078,k>0?0xf33624:0x308e53,'paint',10,0.059);
      layer.rod([57.38,y+0.029,control-0.014],[57.374,y+0.029,control-0.014],
        0.021,k>0?0xffbe91:0x99c5a3,'paint',6);
    }
  }
  // The east rack carries a pair of return pipes over the central doors.
  // Keep the lamp post in the open interval between its two bents.
  for(const z of [-2,4]) {
    // Narrow web recessed between flanges. The cross plates carry
    // the load from the wide pipe saddles back onto the beam.
    layer.box(54.763,3.671,z,6.307,0.29,0.076,0xbc6240,'metal');
    for (const y of [3.52,3.815]) box(0x7b4033,54.786,y,z,6.172,0.053,0.307);
    for (const s of sides) {
      const x=54.769+s*3.061;
      box(frame,x,3.302,z,0.305,0.776,0.411);
      layer.box(x-s*0.324,3.276,z,0.985,0.14,0.186,rust,'metal',0,0,0,-s*0.671);
      box(0x99563b,x-s*0.223,3.664,z,0.167,0.264,0.126);
      for(const k of sides) for(const y of [3.594,3.733])
        layer.bolt(x-s*0.223,y,z+k*0.062,0.031,steel,0,0,k);
      // The wall cap takes a sealed pair of risers. Bend each pipe into
      // its collar, keeping the tube-to-straight joins inside the clamps.
      const riser=s<0?51.52:57.72;
      box(frame,riser,3.473,z,0.523,0.313,0.954);
      box(steel,riser,3.631,z,0.498,0.073,0.899);
      for (const k of sides) {
        const u=z+k*0.212;
        layer.pipe([[riser,3.55,u],[riser,3.78,u],[riser-s*0.084,3.979,u],
          [riser-s*0.282,4.061,u],[riser-s*0.543,4.061,u]],0.162,k>0?rust:0xf1f5f7,'metal',12,7);
      }
    }
    for(const x of [52.056,55.223,57.184]) {
      box(frame,x,3.856,z,0.17,0.066,0.834);
      box(0x8b4933,x,3.671,z,0.054,0.262,0.28);
      for (const k of sides) {
        const u=z+k*0.212;
        layer.rod([x-0.043,4.061,u],[x+0.043,4.061,u],0.181,0x8a402c,'metal',12);
        box(frame,x,3.944,z+k*0.376,0.125,0.146,0.077);
        layer.bolt(x,3.95,z+k*0.413,0.032,steel,0,0,k);
      }
    }
    for (const k of sides) {
      const u=z+k*0.212;
      layer.rod([52.049,4.061,u],[57.191,4.061,u],0.162,k>0?rust:0xf1f5f7,'metal',12);
      // Thin raised laps in the galvanised jacket, with no hidden end caps.
      if(k<0) for(let x=52.373;x<57.12;x+=0.417) {
        if(Math.abs(x-55.223)<0.09) continue;
        layer.add(new THREE.CylinderGeometry(0.164,0.164,0.012,12,1,true)
          .rotateZ(-half).translate(x,4.061,u),0xc4c7c3,'metal');
      }
    }
  }
}

// Continue the asphalt from the crossing to the north service gate.
// The concrete pad ends at x=54. The kerb conceals the join at the road.
function serviceLane(level,layer,box) {
  level.mesh('asphalt',new THREE.PlaneGeometry(4,16.71)
    .rotateX(-Math.PI/2).translate(56,0.02,-8.895),{worldUV:5});
  // Keep the west crossing paved to the edge of the gate recess.
  level.mesh('asphalt',new THREE.PlaneGeometry(8,1.66)
    .rotateX(-Math.PI/2).translate(-54,0.02,-1.33),{worldUV:5});

  // The lane line swings clear of the mast before the tyre stack.
  // Interrupt the edges where trolley wheels scrub across the markings.
  function wornPaint(x,y,z,len,width,yaw,seed) {
    const paint=new THREE.PlaneGeometry(width,len,1,5);
    const p=paint.attributes.position;
    for(let i=0;i<p.count;i++) {
      const wear=0.5+0.5*Math.sin(i*13.82+seed*313);
      p.setX(i,p.getX(i)*(1-0.87*wear*wear));
    }
    layer.add(paint.rotateX(-Math.PI/2).rotateY(yaw).translate(x,y,z),
      Math.sin(seed*4)>0?0xbab4a0:0x968f7d);
  }
  // Both routes round the transfer pass through the gap in the T-wall.
  // The left branch crosses the existing raised lip at z=-0.55.
  for(const side of sides) {
    for(const [x,z,angle,len] of [[-51.68,.19,1.244,.639],[-50.94,.405,1.145,.639],
      [-50.242,.772,1.003,.633],[-49.593,1.21,.91,.635],[-49.114,1.832,.363,.61],
      [-48.997,2.585,.03,.613]]) {
      const y=side<0 && z>.6?0.006:0.027;
      wornPaint(x,y,z*side,len,.155,angle*side,x+side);
    }
    for(const k of sides) wornPaint(-48.997+.184*k,side<0?.006:.027,
      3.113*side,.449,.141,-k*side*.681,k+3*side);
  }
  for(const [a,b] of [[-15,-0.91],[0.42,3.6],[4.52,7.8],[8.98,15.98]]) {
    for(let z=a;z<b-0.35;z+=1.14) {
      const len=Math.min(b-z,0.64+0.21*Math.sin(11*z));
      const centre=z+len/2;
      const t=THREE.MathUtils.clamp((centre-3.75)/6.27,0,1);
      const x=54.083+2.58*t*t*(3-2*t);
      wornPaint(x,z>8.5?0.005:0.025,centre,len,t>0 ? .144 : .071,Math.atan(2.58*6*t*(1-t)/6.27),z);
    }
  }
  // The transverse kerbs are poured in sections. Bed the foot of
  // each lip into both surfaces and break the paint at the joints.
  for (const z of [-0.55,8.55]) {
    for(const s of sides) {
      for(const x of [53.002,55.753]) {
        const y=x<54?0.032:(z<0 || s<0 ? 0.025 : 0.005);
        level.blob(x,z+s*.079,x<54?2.61:3.47,.417,0,y);
      }
      for (const x of [52.79,53.94,55.26,56.417]) {
        layer.add(new THREE.PlaneGeometry(.019,.084).rotateY(s<0?Math.PI:0)
          .translate(x,.076,z+s*.103),0x413c31);
        layer.add(new THREE.PlaneGeometry(.019,.086).rotateX(-Math.PI/2)
          .translate(x,.122,z+s*.045),0x635b4e);
      }
    }
    for(let x=52.33;x<57.19;x+=0.692) {
      wornPaint(x,0.124,z,0.504+0.14*Math.sin(x*23),0.134,Math.PI/2,x+z);
    }
  }
  for(const [key,x,z,w,h,angle] of [
    ['patch',55.75,-2.03,2.07,0.94,0.17],['oil1',56.78,-4.36,1.23,0.78,1.32],
    ['crack',54.62,-2.57,2.74,1.12,0.62],['oil0',53.81,-3.08,0.79,0.54,-0.24],
    ['tyre',56.05,-5.15,2.8,0.34,0.16],['tyre',56.03,-3.81,2.67,0.35,0.14],
    ['tyre',56.04,1.78,2.61,0.34,-0.15],['tyre',56.1,0.41,2.57,0.37,-0.18],['crack',55.37,2.38,1.65,0.92,-1.3],
    ['oil0',56.74,6.41,1.31,0.86,0.45],['patch',54.92,10.29,1.76,1.16,-0.3],
  ]) level.decalA(key,new THREE.Vector3(x,0.031,z),new THREE.Vector3(0,1,0),w,h,angle);

  // The lamp footing is already solid. Seat the shaft on a bolted plate.
  for(const [x,z] of [receivingLight,[37.8,-26.5],...[-42,-18,6,30].map(x=>[x,-1.4]),
    ...[-30,-6,18].map(x=>[x,9.4])]) {
    box(iron,x,0.519,z,0.357,0.042,0.357);
    layer.rod([x,0.54,z],[x,0.76,z],0.128,0x8a918f,'metal',10,0.096);
    for(const u of sides) for(const v of sides) {
      layer.add(new THREE.CircleGeometry(0.027,6).rotateX(-Math.PI/2)
        .translate(x+u*0.133,0.542,z+v*0.133),steel,'metal');
    }
    level.blob(x,z,1.18,1.13,0,Math.max(0.02,level.groundTop(x,z))+0.005);
  }
}

// The two precast scans differ substantially in average brightness.
// Bring the casts closer together and trace runoff from their 1.5 m
// expansion joints onto the projecting foot, using the weather samples.
function precastFinish(material, dirty) {
  const compile=material.onBeforeCompile;
  const key=material.customProgramCacheKey()+'|depotPanel'+dirty;
  material.customProgramCacheKey=()=>key;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('float baseWet =',`
      float panelX = min(abs(P.x-51.5),abs(P.x+50.0));
      if (uUnifyMode < 0.5 && abs(P.z)<34.5 && P.y<3.41
          && panelX < (P.y>0.501 ? 0.2 : 0.54) && P.y>0.04) {
        float seam = abs(mod(P.z+0.75,1.5)-0.75);
        float runnel = 1.0-smoothstep(0.0,0.034+0.15*streak+0.05*n2.a,seam);
        float splash = 1.0-smoothstep(0.0,0.045+0.32*n2.a,abs(P.y-0.5));
        splash *= 1.0-smoothstep(0.16,0.31+0.2*n2.r,panelX);
        float toe = (1.0-smoothstep(.07,.13+.17*n2.g,P.y))*smoothstep(.39,.46,panelX);
        float stain = clamp(0.56*runnel+0.61*splash+0.23*streak+0.63*toe,0.0,0.89);
        if (P.y>0.5) diffuseColor.rgb *= ${dirty?'vec3(1.24,1.32,1.45)':'vec3(0.84,0.83,0.81)'};
        diffuseColor.rgb *= mix(vec3(1.0),vec3(0.28,0.33,0.23),stain);
        streak = max(streak,stain);
      }
      float baseWet =`);
  };
}

// The jamb mast carries a sodium lamp high above the lane. A short
// cantilever takes the supply off the south pipe bridge to the cutout.
// Keep all the lower hardware inside the cast base.
function lightFeed(level,layer,box) {
  const [x,z]=receivingLight;
  const collar=(lo,hi,r,tone)=>layer.rod([x,lo,z],[x,hi,z],r,tone,'metal',10);
  collar(3.303,3.593,0.139,0x68737a);
  box(frame,x,3.416,(z+4.062)/2,0.138,0.166,3.956-z);
  box(rust,x,3.453,3.956,0.284,0.104,0.247);
  box(iron,x-0.093,3.331,4.027,0.168,0.232,0.178);
  // Clamps and a swept bend under the tray at the mast.
  box(steel,x-0.034,3.317,3.723,0.212,0.222,0.062);
  layer.pipe([[x-0.093,3.26,4],[x-0.093,3.26,z+0.214],
    [x-0.093,3.194,z+0.059],[x-0.093,3.083,z],[x-0.093,1.707,z]],0.034,steel,'metal',7,10);
  for(const y of [1.758,2.746]) collar(y,y+0.047,0.132,steel);
  layer.box(x,1.461,z,0.294,0.518,0.286,0x646c68,'metal',0.017);
  box(iron,x,1.463,z-0.153,0.276,0.452,0.031);
  box(amber,x,1.449,z-0.174,0.173,0.217,0.022);
  layer.rod([x,1.449,z-0.183],[x,1.449,z-0.224],0.062,0xcf3819,'paint',10);
  for(const s of sides) box(steel,x,1.47+s*0.168,z-0.165,0.165,0.025,0.021);
  for(const y of [0.753,1.045]) collar(y,y+0.114,0.099,0xffba31);
  // Reflective tape on the two sides facing approaching traffic.
  for(const s of sides) {
    level.decalA('tape',new THREE.Vector3(x,0.321,z+s*0.25),new THREE.Vector3(0,0,s),
      0.47,0.178,0,{lift:0.005,flip:s<0});
    // The wall closes the back of the keep-clear marking.
    const stripe=(u,v,len,angle)=>layer.add(new THREE.PlaneGeometry(0.097,len)
      .rotateX(-Math.PI/2).rotateY(angle).translate(x+u,0.024,z+v),0xe1b34e);
    stripe(-0.546,0.252*s,0.472,0);
    stripe(-0.273,0.796*s,0.69,s*0.74);
  }
}
