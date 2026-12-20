import { doorStation, lampSwitch } from './DepotControls.js';
import * as THREE from 'three';
import { shutter } from './DepotShutters.js';
import { depotReturns, receivingLight } from './SpawnBays.js';

const steel=0xa9a998, iron=0x4d4d42, dark=0x282822;
const sides=[-1,1];

// Work from the OUTSIDE face of each precast panel. These shallow fittings
// stay within the 35 cm shoulder of the existing plinth. Break the conduits
// at returns and gaps so they never pass through an open route.
export function dressApproaches(level,layer,box,inset) {
  transferBays(level,layer,box,inset);
  serviceLane(level,layer,box);
  lightFeed(level,layer,box,inset);
  precastFinish(level.mats.get('concrete'),false);
  precastFinish(level.mats.get('concreteDirty'),true);
  const v=(x,y,z)=>new THREE.Vector3(x,y,z);
  for (const [x,zc,s] of level.spawnPanels) {
    const n=v(s,0,0);
    const j=Math.round((zc-.75)/1.5);
    // Joint sealant stops at free ends. Clip each run of drips to its cast.
    const face=(u,y,z,w,h,tone)=>layer.add(new THREE.PlaneGeometry(w,h)
      .rotateY(s*Math.PI/2).translate(x+s*u,y,z),tone);
    if (level.spawnPanels.some(([,z,d])=>d===s&&z===zc-1.5)) {
      face(.002,1.949,zc-.733,.011,2.894,iron);
    }
    face(.004,.527,zc,1.47,.041,0x554b3d);
    if (j%3!==0) level.decalA('leak'+Math.abs(j%4),v(x,2.103,zc-.109),n,
      1.22,2.558,0,{lift:.004,flip:j%2===0});
    const bracket=zc+.593;
    box(iron,x+s*.01,.69,bracket,.014,.189,.095);
    for (const y of [.641,.739]) {
      layer.add(new THREE.CircleGeometry(.013,6).rotateY(s*Math.PI/2)
        .translate(x+s*.016,y,bracket),j%2===0?0x9c623b:steel);
    }
    if (j%3===0) {
      // Rust grows outwards from the fixing rather than across the slab.
      level.decalA('leak1',v(x,.649,bracket-.04),n,.289,.279,0,{lift:.003});
    }
  }

  for (const [x,s,a,b] of [
    [-50,-1,-22.5,-2.41],[-50,-1,2.419,16.583],[-50,-1,16.914,23.999],
    [51.5,1,-20.997,-9.003],[51.5,1,-5.996,7.493],[51.5,1,10.504,16.579],
    [51.5,1,16.93,20.99],
  ]) {
    // Two 25 mm conduits held off the precast by bent straps. Each one
    // terminates in a sealed box at the gate break.
    // The cast faces step by 50 mm. Seat each box and clip on its own
    // panel, with one clear line above the proudest cast for both feeds.
    const seat=(target,r)=>{
      const start=Math.floor(target/1.5)*1.5;
      return THREE.MathUtils.clamp(target,start+r,start+1.5-r);
    };
    const rail=x+s*.205, ends=[seat(a+.092,.092),seat(b-.092,.092)];
    const mount=(u,y,z,h,d)=>{
      const [skin]=level.spawnPanels.find(([,zc,side])=>s===side&&Math.abs(z-zc)<.75);
      const front=x+s*u;
      box(iron,(skin+front)*.5,y,z,Math.abs(front-skin),h,d);
    };
    for (const y of [2.714,2.784]) layer.rod([rail,y,ends[0]],[rail,y,ends[1]],.0125,steel,'paint',8);
    for (let z=a+.38;z<ends[1]-.1;z+=1.48) {
      mount(.192,2.749,z,.133,.032);
      for (const y of [2.714,2.784])
        layer.rod([rail,y,z-.010],[rail,y,z+.010],.016,iron,'metal',8);
    }
    for (const z of ends) {
      mount(.236,2.748,z,.158,.132);
      box(steel,x+s*.2405,2.748,z,.009,.139,.115);
    }
    // Keep each down-facing lamp and its drop on a single casting.
    const count=Math.ceil((b-a)/10);
    for (let i=0;i<count;i++) {
      const z=seat(a+(b-a)*(i+.5)/count,.2);
      layer.rod([rail,2.432,z],[rail,2.714,z],.009,iron,'metal',7);
      mount(.205,2.397,z,.137,.149);
      box(dark,x+s*.275,2.382,z,.151,.086,.334);
      layer.box(x+s*.28,2.426,z,.184,.019,.352,0x80796b,'paint',0,0,0,-s*.09);
      box(0xd7ceb8,x+s*.284,2.338,z,.108,.017,.302);
      for (const k of sides) box(iron,x+s*.275,2.355,z+k*.16,.137,.057,.013);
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

// Returns protect the service strip from turning traffic. The cap is
// concrete, with a steel shoe on the exposed end and a small rub curb.
function transferBays(level,layer,box,inset) {
  const half=Math.PI/2;
  for(const [left,right,z,open,lane] of depotReturns) {
    const w=right-left, middle=(left+right)/2;
    box(iron,middle,0.135,z,w-0.044,0.24,0.414);
    box(steel,middle,0.254,z,w-0.057,0.014,0.427);
    const jamb=open>0?right:left;
    box(frame,jamb+open*.004,.675,z,.008,1.343,.354);
    for (const side of sides) {
      box(iron,jamb-open*.04,.675,z+side*.174,.081,1.343,.008);
      for (const y of [.369,1.212]) {
        layer.bolt(jamb-open*.049,y,z+side*.178,.011,steel,0,0,side);
      }
    }
    if (lane===1) continue;
    // The joint between the two precast panels stops at the coping.
    for (const side of sides) {
      box(0x47433c,middle,1.928,z+side*.171,.014,3.279,.002);
      for (const x of [middle-0.116,middle+0.116]) for (const y of [.59,3.102])
        layer.bolt(x,y,z+side*.172,.015,iron,0,0,side);
    }
  }

  // Two short canopy roofs flank a daylight slot. The lamp receives
  // power along the north post, leaving the opposite wall free.
  for(const s of sides) {
    const z=2.009*s;
    box(frame,-52.34,3.479,z,4.786,0.176,0.097);
    box(0x667373,-52.36,3.585,1.464*s,4.863,0.042,1.534);
    box(steel,-52.361,3.587,s*0.741,4.924,0.101,0.015);
    for(const x of [-54.08,-50.62]) {
      box(frame,x,1.724,z,0.086,3.359,0.091);
      layer.box(x,3.076,s*1.738,0.059,0.852,0.048,steel,'paint',0,0,-s*0.778);
      box(iron,x,0.14,z,0.137,0.241,0.152);
      for(const y of [0.574,1.134,2.818]) layer.bolt(x,y,z-s*0.046,0.012,steel,0,0,-s);
    }
    // Rolled rub rail and two seat angles on the precast face.
    box(0x686d6a,-52.337,0.831,2.045*s,3.239,0.117,0.049);
    for(const x of [-53.791,-50.902]) box(iron,x,0.804,s*2.060,0.072,0.169,0.042);
    if (s>0) continue;
    const lead=-53.988;
    box(iron,-52.326,2.448,-2.026,1.282,0.065,0.109);
    box(0xffecd1,-52.326,2.401,-2.025,1.197,0.032,0.076,0,true);
    layer.pipe([[lead,3.45,-2.057],[lead,2.49,-2.057],[lead,2.448,-2.057],
      [-53.945,2.448,-2.057],[-52.946,2.448,-2.057]],.011,steel,'metal',7);
    for (const [x,y] of [[lead,3.09],[lead,2.617],[-53.416,2.448]])
      box(steel,x,y,-2.059,0.037,0.035,0.043);
  }
  for(const x of [-54.08,-52.35,-50.62]) {
    // Flanges sit against the roof sheets and the web lands on the
    // perimeter beam. The roof no longer hovers above the cross rails.
    box(frame,x,3.488,0,0.009,0.145,3.976);
    for(const y of [3.412,3.56]) box(steel,x,y,0,0.094,0.009,4.046);
  }

  // East receiving bays. The shutter head boxes, hinges and apron sit on
  // the perimeter wall, between the existing fence posts at six-metre centres.
  for (const [z,number] of [[-5,0],[1,1],[7,2]]) {
    box(frame,57.72,1.431,z,0.159,2.796,4.532);
    const accent=number===1?rust:teal;
    shutter(layer,57.586,0.141,z,4.272,2.512,-half,accent,true);
    box(0x242426,57.575,0.068,z,0.105,0.121,4.284);
    box(steel,57.583,0.142,z,0.098,0.038,4.272);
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
      for(const y of [0.177,1.362]) layer.bolt(57.489,y,jamb,0.011,iron,-1,0,0);
    }
    box(accent,57.501,2.831,z,0.527,0.381,4.643);
    box(dark,57.224,2.705,z,0.044,0.064,4.694);
    box(0xffebcb,57.223,2.657,z,0.06,0.035,1.197,0,true);
    // The bay number stays on the fixed head when the curtain rises.
    box(frame,57.2285,2.875,z+1.76,0.018,0.254,0.261);
    inset(57.217,2.875,z+1.76,0.242,0.235,562+number*108,12,104,101,-half);
    const control=z-2.476;
    // Leave room for the call buttons, housing and conduit at each shutter.
    // The recesses also break up the long nav edge across the first exit.
    level.navGeos.push(new THREE.BoxGeometry(.25,2.39,.31).translate(57.49,1.195,control));
    // Flush controls on a 153 by 214 mm station. Feed the motor
    // and the amber/red interlock from above the shutter drum.
    box(iron,57.599,1.283,control,0.147,0.214,0.153);
    doorStation(layer,inset,57.5245,control,-1,0);
    layer.rod([57.55,1.387,control],[57.55,3.391,control],0.013,steel,'metal',8);
    for(const y of [1.521,1.953,2.735,3.242]) box(0x898881,57.609,y,control,0.155,0.018,0.052);
    layer.rod([57.55,3.391,control],[57.749,3.391,control],0.014,steel,'metal',7);
    box(frame,57.651,3.391,control,0.224,0.133,0.129);
    box(dark,57.587,2.198,control,0.181,0.265,0.138);
    for(const k of sides) {
      const y=2.198+0.061*k;
      layer.rod([57.5,y,control],[57.471,y,control],0.049,iron,'metal',12);
      layer.rod([57.472,y,control],[57.446,y,control],0.04,k>0?0x9e2919:0x294c36,'paint',12,0.034);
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
        layer.bolt(x-s*0.223,y,z+k*0.062,0.014,steel,0,0,k);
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
        layer.bolt(x,3.95,z+k*0.413,0.014,steel,0,0,k);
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
  // Contacts and daylight become available after the level is built.
  const key=material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey=()=>key()+'|depotPanel2'+dirty;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('float baseWet =',`
      float panelX = min(abs(P.x-51.5),abs(P.x+50.0));
      if (uUnifyMode < 0.5 && abs(P.z)<34.5 && P.y<3.41
          && panelX < (P.y>0.501 ? 0.2 : 0.54) && (P.y>.04 || aN.y<.01)) {
        float seam = abs(mod(P.z+0.75,1.5)-0.75);
        float runnel = 1.0-smoothstep(0.0,0.034+0.15*streak+0.05*n2.a,seam);
        float splash = 1.0-smoothstep(0.0,0.045+0.32*n2.a,abs(P.y-0.5));
        splash *= 1.0-smoothstep(0.16,0.31+0.2*n2.r,panelX);
        float toe = (1.0-smoothstep(.07,.13+.17*n2.g,P.y))*smoothstep(.39,.46,panelX);
        float stain = clamp(0.56*runnel+0.61*splash+0.23*streak+0.63*toe,0.0,0.89);
        diffuseColor.rgb *= mix(vec3(1.0),vec3(0.28,0.33,0.23),stain);
        ${dirty ? `
        // Match the coarser scan to the stem. Keep the foot darker.
        diffuseColor.rgb *= P.y<=.5 ? vec3(1.10,1.23,1.72) : vec3(1.25,1.40,1.96);` : `
        if (P.y>.5) {
          float batch = fract(floor(P.z/1.5)*.38197);
          diffuseColor.rgb *= vec3(.82,.81,.79)*(.944+.112*batch);
        }
        // Two faint rows of plugged form ties, then darker paired
        // handling sockets under the crown. Keep both faces registered.
        if (panelX > .115 && P.y>.51 && aN.x>.99 && abs(seam-.248)<.05) {
          vec2 d = vec2(seam-.248,mod(P.y-.552,1.056)-.528);
          float topRow = step(3.,P.y);
          float r = mix(.0105,.020,topRow);
          float w = .001 + .58*exp2(lod-9.);
          float l = length(d);
          float coverage = 1.-smoothstep(r-w,r+w,l);
          float lip = 1.-smoothstep(r*.64-w,r*.64+w,l);
          float edge = clamp(d.y/r,-1.,1.);
          diffuseColor.rgb *= 1.-(1.-smoothstep(r*.65,2.*r,w))
            * (coverage*(.24+.27*topRow+edge*.3)+lip*(.04+.32*topRow-edge*.3));
        }`}
        streak = max(streak,stain);
      }
      float baseWet =`);
  };
}

// The jamb mast carries a sodium lamp high above the lane. A short
// cantilever takes the supply off the south pipe bridge to the cutout.
// Keep all the lower hardware inside the cast base.
function lightFeed(level,layer,box,inset) {
  const [x,z]=receivingLight;
  const collar=(lo,hi,r,tone)=>layer.rod([x,lo,z],[x,hi,z],r,tone,'metal',10);
  collar(3.303,3.593,0.139,0x68737a);
  box(frame,x,3.416,(z+4.062)/2,0.138,0.166,3.956-z);
  box(rust,x,3.453,3.956,0.284,0.104,0.247);
  box(iron,x-0.093,3.331,4.027,0.168,0.232,0.178);
  // Clamps and a swept bend under the tray at the mast.
  box(steel,x-0.034,3.317,3.723,0.212,0.222,0.062);
  layer.pipe([[x-0.093,3.26,4],[x-0.093,3.26,z+0.214],
    [x-0.093,3.194,z+0.059],[x-0.093,3.083,z],[x-0.093,1.67,z]],0.013,steel,'metal',7,10);
  for(const y of [1.758,2.746]) collar(y,y+.022,.108,steel);
  layer.box(x,1.461,z,.225,.422,.219,0x646c68,'metal',.008);
  box(iron,x,1.463,z-.117,.217,.402,.016);
  lampSwitch(layer,inset,x,1.449,z-.125);
  for (const k of sides) {
    const y=1.463+k*.158;
    for (const j of sides) layer.bolt(x+j*.084,y,z-.125,.005,steel,0,0,-1);
    box(steel,x+.107,y,z-.098,.012,.034,.03);
  }
  for(const y of [0.753,1.045]) collar(y,y+0.114,0.099,0xffba31);
  // Reflective tape on the two sides facing approaching traffic.
  for(const s of sides) {
    level.decalA('tape',new THREE.Vector3(x,0.321,z+s*0.25),new THREE.Vector3(0,0,s),
      0.427,0.066,0,{lift:0.005,flip:s<0});
    // The wall closes the back of the keep-clear marking.
    const stripe=(u,v,len,angle)=>layer.add(new THREE.PlaneGeometry(0.097,len)
      .rotateX(-Math.PI/2).rotateY(angle).translate(x+u,0.024,z+v),0xe1b34e);
    stripe(-0.546,0.252*s,0.472,0);
    stripe(-0.273,0.796*s,0.69,s*0.74);
  }
}
