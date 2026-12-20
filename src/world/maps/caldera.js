// Caldera • twin flash-steam generators cut into a basalt mountainside.
import * as THREE from 'three';
import { signMaterial, signPanel } from './Signage.js';
import { calderaPrint, drumPanel } from './CalderaPrint.js';
import { service, servicePanel, localControl, disconnect, voltageLabel } from './CalderaService.js';
import { plantFinishes } from './CalderaStation.js';
import { dressGenerators } from './CalderaDetail.js';
import { fanBank } from '../FanBank.js';
import { plantMarks } from './CalderaMaintenance.js';
import { boilerOffset, buildBulkheads, coldPosts, coldPumps, coldUnits, gantryStations, upperWall } from './CalderaBulkheads.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const detail = { map: false, nav: false, collide: false, cast: false };
const high = { map: false, nav: false };
const P = Math.PI, SIDES = [-1, 1];

// One atlas for the instruments, circuit labels and pressure lock names.
function labels(l) {
  const { canvas, cells, instruments, relief } = calderaPrint();
  const mat = signMaterial(canvas, 'calderaPanels', .035, .76);
  return (id, x, y, z, ry, w, h, insert) => {
    // An instrument belongs to the machine on its mounting wall.
    const instrument = id === 9 ? instruments[insert] : null;
    const [u, v, width, height] = instrument ? instrument.cell : cells[id];
    const pad = instrument ? 4 : 2;
    const g = instrument ? signPanel(w,h,instrument.reliefs) :
      relief[id]?.length ? servicePanel(w,h,relief[id]) : new THREE.PlaneGeometry(w,h);
    const uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++) {
      const s=uv.getX(j);
      uv.setXY(j, (u + pad + (width - 2*pad) * s) / canvas.width,
        1 - (v + pad + (height - 2*pad) * (1 - uv.getY(j))) / canvas.height);
    }
    l.mesh(mat, g.rotateY(ry).translate(x,y,z), detail);
  };
}

export function build(l) {
  const box = l.box.bind(l), cyl = l.cyl.bind(l), beam = l.beam.bind(l), prop = l.prop.bind(l);
  const trim = (mat, x, y, z, w, h, d, rot = 0) => box(mat, x,y,z,w,h,d,{ ...detail, rot });
  const sign = labels(l), mark = plantMarks(l);
  const extractors = [];
  const paint = (name, color, base='metalPainted') => {
    const mat = l.mats.get(base).clone();
    delete mat.userData.unify;
    mat.name = name; mat.color.set(color); l.mats.surfaceOf.set(mat, 'metal');
    l.mats.applyUnify(mat, 'prop');
    return mat;
  };
  const gold = paint('ochre', 0xd79a39), teal = paint('coolant', 0x408d93), red = paint('boiler', 0xbc5137);
  // Printed lines have no vertical edges. Keep long strips in short
  // spans and separate layers slightly at color crossings. For a raised
  // threshold, follow its top instead of lifting the entire approach.
  function stripe(material,x,z,w,d,y=.005,angle=0) {
    const g=new THREE.PlaneGeometry(w,d,Math.ceil(w/3),Math.ceil(d/3));
    g.rotateX(-P/2).rotateY(angle).translate(x,y,z);
    l.mesh(material,g,{worldUV:2,cast:false});
  }
  const led = color => new THREE.MeshStandardMaterial({ color: 0x040406, emissive: color, emissiveIntensity: 4 });
  const hot = led(0xffe1be), ice = led(0xddeaf5);
  hot.name = 'hot'; ice.name = 'ice';
  const dark = 'metalDark', steel = 'steel', wall = 'concreteWall';
  // Broken columnar basalt at the cut edge of the excavation.
  const { basalt, yellow } = plantFinishes(l,red);
  const formation = (x, z, y, width, depth, lean, foot=0) => {
    const rock = new THREE.CylinderGeometry(width * 0.83, width, y, 6, 3).toNonIndexed();
    const a = rock.attributes.position;
    for(let i=0; i<a.count; i++) {
      const u=a.getX(i), h=a.getY(i)/y+0.5, t=a.getZ(i);
      const k=0.93 + 0.12*Math.cos(t+u*3+x+h*4);
      a.setXYZ(i, x+u*k+lean*h, foot + h*(y+Math.sin(x+u*0.5+t)*1.7)-0.3, z+t*depth*k/width);
    }
    rock.computeVertexNormals();
    l.mesh(basalt,rock,{worldUV:3.2});
  };
  // Pipe flanges with a red cast wheel and a recessed gauge. Mounted on
  // service cabinets and concrete pillars, outside the walking surface.
  const valve = (x, y, z, facing) => {
    const point = (d, h=0, offset=0) => v(x + d*facing, y+h, z+offset);
    cyl(steel,point(0),point(0.24),0.058);
    cyl(dark,point(0.02),point(0.11),0.116,14);
    const wheel = new THREE.TorusGeometry(.165,.018,6,20);
    l.mesh(red,wheel.rotateY(P/2).translate(x+facing*0.24,y,z),detail);
    for(let i=0;i<3;i++) {
      const a = i*P/3;
      const spoke = r => point(0.24,r*Math.sin(a),r*Math.cos(a));
      cyl(red,spoke(.022),spoke(.163),.014,6,detail);
    }
    cyl(gold,point(.21),point(.27),.037,8,detail);
    cyl(steel,point(.049,.03),point(.049,.386),.019,8,detail);
    cyl(dark,point(0,.386),point(.153,.386),.094,16,detail);
    // Paint only the lip. A painted cap has its own polygon offset and
    // could obscure the numbers on the dial when viewed obliquely.
    cyl('paint',point(.151,.386),point(.16,.386),.078,24,{...detail,open:true});
    mark('gauge',point(.1535,.386).toArray(),.155,.155,facing*P/2);
    beam(red,point(.166,.386),point(.166,.434,-.041),.006,.005,detail);
    cyl(steel,point(.152,.386),point(.173,.386),.008,8,detail);
  };
  const zone = (x, z, w, d, h, fill) => {
    const b = new THREE.Box3(v(x-w/2,-1,z-d/2), v(x+w/2,h,z+d/2));
    b.userData = { chunk: 'I0', fill };
    l.indoorVolumes.push(b);
  };
  l.indoorVolumes = [];
  l.doors = [];
  l.bounds = 43;
  const doorway = 5.65;
  // Warm-white task lights over the boiler aisle. Keep the amber
  // inspection lights at the fans and the red paint on the steam mains.
  const boilerWhite=0xffe6cf;
  zone(0,20,60,12,5.6,[.14,.103,.078]);
  zone(-18.5,29.5,21,7,5.6,[.14,.103,.078]);
  zone(-15.825,-20.2,14.65,11.6,5.6,[0.131,0.181,0.216]);
  zone(0, 0, 60, 28, 12.5, [0.22,0.245,0.265]);
  box('concreteFloor', 0,-0.25,0,85,0.5,53,{ uv: 3.5, baseGround: true, map: false });
  // On the boiler side the steam main detours seven metres to the south
  // around the west pump block. Join the new floor at the old slab edge.
  box('concreteFloor',-18.5,-0.25,29.875,21.8,0.5,6.75,{uv:3.5,map:false});
  box(wall,-35.5,5,26.4,13,10,0.8);
  box(wall,17,5,26.4,50,10,0.8);
  box(wall,-18.5,5,33.4,22.6,10,0.8);
  box('concreteDirty',-18.5,5.75,29.5,21,0.5,7,high);
  for(const x of [-29.4,-7.6]) box(wall,x,5,29.9,0.8,10,6.2);
  // A guard post at each change of direction catches all three returns.
  for(const x of [-28.65,-8.35]) {
    box(dark,x,1.318,25.699,0.804,2.636,0.85);
    trim(red,x,2.393,25.677,0.853,0.273,0.903);
  }
  for(const x of [-26.9,-22.9,-18.5,-14.1,-10.1]) {
    trim(steel,x,5.294,29.47,0.4,0.416,7.06);
    trim(dark,x,5.029,29.335,0.348,0.14,3.11);
    trim('light',x,4.935,29.33,0.284,0.089,2.73);
    l.interiorLight(x,4.37,29.55,boilerWhite,27,8);
    for (const z of [27.25,31.82]) trim(steel,x,4.888,z,0.26,0.615,0.198);
  }
  for (const z of [27.25,31.82]) {
    cyl(red,v(-29,4.51,z),v(-8,4.51,z),0.267,14);
    for(let x=-27;x<-8;x+=3) cyl(dark,v(x,4.51,z),v(x+0.218,4.51,z),0.35,12);
  }
  // Turn the pedestrian lane around the pump block. The upper mains
  // run straight into the end walls, the route rejoins the boiler aisle.
  const west = -24.14, east = -16.22, turn = 26.24, exit = 22.03;
  for (const r of [1.34,4.045]) {
    stripe('paint',(east+west)/2,turn+r,east-west,.064);
    for (const side of SIDES) {
      const x = side < 0 ? west : east;
      const bend = new THREE.RingGeometry(r-.032,r+.032,12,1,side<0?P:1.5*P,P/2);
      l.mesh('paint',bend.rotateX(-P/2).translate(x,.005,turn),{worldUV:2,cast:false});
      stripe('paint',x+r*side,(turn+exit)/2,.064,turn-exit);
    }
  }
  // Short service bays flank the two cabinets outside the lane.
  for (const x of [-24,-12]) {
    stripe('paint',x,30.621,2.306,.052);
    for (const side of SIDES) stripe('paint',x+side*1.127,31.273,.052,1.25);
  }
  for (const s of SIDES) {
    zone(s*36,0,12,52,7.2,[0.148,0.161,0.172]);
    box(wall,42.4*s,5,0,0.8,10,53);
    box('concrete',36*s,7.25,0,12,0.5,52,high);
    box('concrete',s*17.5,12.25,0,25,0.5,28,high);
    box('concrete',0,12.25,s*11,10,0.5,6,high);
    // The cold circuit enters under the gallery from opposite ends. The
    // low boiler passage has one central exit into the return manifold.
    const z = s*14, tint = s < 0 ? teal : red;
    const pier=upperWall(l,z);
    let from = -30;
    for (const x of s < 0 ? [-9,9] : [0]) {
      const half = 1.62;
      pier(from,x-half);
      pier(x-half,x+half,4,2);
      l.doors.push({name:s < 0 ? 'Cold Run' : 'Boiler', x, z, nx:0,nz:s,y0:0,top:3.8,w:2*half});
      for (const a of SIDES) {
        trim(tint,x+a*(half+0.13),2,z,0.27,4.15,1.03);
        trim(dark,x+a*(half+0.13),0.42,z,0.35,0.84,1.08);
        trim(tint,x,4,z+a*0.47,2*half+0.56,0.2,0.16);
        trim(s < 0 ? ice : hot,x,3.95,z+a*.57,1.15,.036,.072);
      }
      from=x+half;
    }
    pier(from,30,0,2);
    for (const k of [-27,-16,-5,5,16,27]) {
      trim(tint,k,1.32,z,3,0.55,0.843);
      trim(dark,k,0.26,z,3.12,0.48,0.92);
      l.decalA('leak'+Math.abs(k)%4,v(k,3.1,z-s*0.43),v(0,0,-s),2,5.8);
    }
    // One unpartitioned intake room per team. Both exits open into the
    // protected side of the relay bank. The outer service runs turn back
    // behind the equipment before reaching the north and south routes.
    const half = 1.55, room = 8.13;
    const intake = s<0 ? teal : red;
    const x = 35*s;
    box(wall,x,3.5,0,0.75,7,2*(doorway-half));
    trim(dark,x,0.3,0,0.84,0.6,8.04);
    trim(intake,x,1.58,0,0.8,0.34,8.06);
    // Fresh-air intake above the cooling controls.
    trim(steel,35.415*s,3.8,0,0.147,1.419,3.84);
    trim(dark,35.502*s,3.8,0,0.094,1.224,3.592);
    for(let i=-5;i<=5;i++) trim(steel,35.561*s,3.8+i*.103,0,.103,.017,3.478);
    // The isolator bolts into the supply pipe beside the intake grille.
    // Both instruments sit proud of the folded steel service panels.
    valve(35.43*s,1.31,2.73,s);
    sign(s<0?service.cooler:service.return,35.574*s,1.496,-2.73,s*P/2,...localControl);
    l.decalA('leak2',v(35.39*s,3.5,2.87),v(s,0,0),1.82,6.86);
    for(const a of SIDES) {
      const z = a*doorway;
      box(wall,37.44*s,3.5,a*(26+room)/2,9.12,7,26-room);
      box(wall,x,3.5,a*(room+doorway+half)/2,0.75,7,room-doorway-half);
      box(wall,x,5.385,z,0.75,3.23,half*2,high);
      l.doors.push({name:'Intake',x,z,nx:s,nz:0,y0:0,top:3.73,w:2*half});
      trim('metalPainted',x,0.007,z,1.48,0.012,2*half);
      for(const i of SIDES) {
        const u=z+i*half;
        trim(dark,x,1.98,u,0.97,3.96,0.21);
        trim(a<0?teal:red,35.493*s,2.1,u,.022,3.17,.034);
        trim(gold,x,0.232,u,1,0.464,0.24);
        trim(steel,x,0.49,u,1,0.052,0.24);
        const edge=z+i*1.18;
        stripe('paint',34.015*s,edge,.49,.074);
        stripe('paint',x,edge,1.48,.074,.017);
        stripe('paint',36.805*s,edge,2.13,.074);
      }
      trim(dark,x,4.191,z,0.98,0.916,3.43);
      trim('lightCool',x,3.717,z,.114,.039,1.219);
      // Seat the emitter in the opal strip, just above the underside
      // of the lintel. A point below it lights up the metal back.
      l.interiorLight(x,3.736,z,a<0?0xe1effa:0xffe8cd,16,9);
      l.decalA('oil1',v(34.1*s,0.013,z),v(0,1,0),2.44,1.67);
      l.fluoroLamp(37.6*s,z,0,6.966);
      l.interiorLight(37.6*s,6.596,z,0xe5eef5,43,11);
      trim(dark,38.53*s,0.28,a*8.108,6.123,0.56,0.112);
      trim(steel,37.74*s,3.38,a*8.092,0.207,6.76,0.156);
      trim(intake,36.572*s,1.421,a*8.106,2.016,0.782,0.095);
    }
    for (const zz of [-19,-7,7,19]) {
      for(const offset of [-2.51,2.51]) {
        trim(steel,30.45*s,1.391,zz+offset,.18,2.613,1.016);
        trim(dark,30.55*s,1.393,zz+offset,.09,2.454,.896);
        for(let k=0;k<3;k++) trim(steel,30.61*s,.22+k*.079,zz+offset,.09,.046,.656);
      }
      l.interiorLight(s*30.82,2.962,zz,0xffecd0,Math.abs(zz)<12?7:11,8);
      box(wall,s*30,6,zz,0.8,12,8.8);
      trim('corrugated',30*s,2.8,zz,0.9,5.6,7.7);
      // The inbound face is a relay room. A pair of conduits, isolation
      // wheels and handles belong to the equipment in each bay.
      const inward = -s * P / 2;
      const line = zz < -13 ? teal : zz > 13 ? red : gold;
      trim(dark, s*29.51, 2.15, zz, 0.12, 3.94, 4.12);
      trim(line, s*29.43, 3.99, zz, 0.09, 0.19, 4.16);
      for (const a of SIDES) {
        const u = zz + 2.64*a;
        trim(steel,s*29.48,2.18,u,0.19,4.33,0.89);
        trim(dark,s*29.355,2.18,u,0.09,4,0.73);
        valve(29.32*s,1.31,u,-s);
        trim(line,s*29.403,1.73,zz+a*1.05,0.122,1.89,1.68);
        if (a===s) {
          const id=zz===-19?service.cooler:zz===19?service.return:service.feeder;
          sign(id,s*29.335,1.53,zz+a*1.05,inward,...(id===service.feeder?disconnect:localControl));
        }
        // The east chiller is missing one louver. Its service bay and
        // exposed terminal rails are built with the relay fittings.
        else if (!(s>0 && zz===-19)) {
          for(let i=0;i<12;i++) trim(steel,s*29.295,1.07+i*0.12,zz+a*1.05,0.13,0.067,1.51);
        }
        for(let i=0;i<2;i++) {
          const zc = zz+a*(3.27+i*0.29);
          cyl(i===0?steel:line,v(s*29.46,0,zc),v(s*29.46,4.77,zc),0.105,10,detail);
          for (const h of [0.51,2.1,3.99]) trim(dark,s*29.43,h,zc,0.35,0.098,0.29);
        }
      }
      trim(dark,s*29.51,4.59,zz,0.27,0.75,7.63);
      trim(line,s*29.355,4.59,zz,0.054,0.18,7.54);
      trim('lightCool',s*29.349,4.34,zz,.054,.042,1.195);
      l.blob(s*29.36,zz,2.51,8.28);

      for (const a of SIDES) trim(steel,30*s,2.9,zz+a*4,.933,5.8,.091);
    }
    for (const zz of [-24,-13,0,13,24]) {
      trim(dark,s*30,6.8,zz,0.9,0.4,zz===0?5.3:3.7);
      trim('lightCool',s*30,6.596,zz,.105,.043,1.212);
    }
    for (const zz of [-6,4.2]) {
      trim(steel,s*41.9,3.5,zz,0.3,7,0.46);
      prop('utilityBox',41.9*s,zz+1.1,-s*P/2,{mount:true,y:2.3});
    }
    for (const y of [4.22,4.65,5.08]) cyl(y>5 ? gold:steel,v(41.62*s,y,-room),v(41.62*s,y,room),.108);
    // Tall shoulders define a smaller chamber at either end of the hall.
    for (const side of SIDES) {
      const zz=side*4.2;
      box(wall,16*s,6,zz,1.25,12,4.15);
      trim(dark,16*s,0.48,zz,1.46,0.96,4.36);
      trim(gold,16*s,3.2,zz,1.38,0.372,3.78);
      trim('light',16.823*s,3.47,1.966*side,0.079,0.09,0.266);
      prop('utilityBox2',16.69*s,zz,s*P/2,{mount:true,y:1.45});
    }
    box(wall,16*s,7.8,0,1.25,8.4,4.25,high);
    // A through-wall switch room isolates the two turbine entrances.
    // The inner doors serve the hall and the louvered back serves the
    // intake. Both paths around it go to the same turbine portal.
    box('concreteDirty',24*s,1.85,0,2.7,3.7,5.3);
    trim(dark,24*s,3.78,0,2.84,0.2,5.45);
    trim(dark,24*s,.169,0,2.823,.338,5.429);
    prop('generator',20*s,5.21,0.04*s);
    prop('barrel2',21.34*s,5.46,0);
    prop('barrel1',18.73*s,5.41,0);
    prop('wetSign',22*s,2.63,0.3);
    prop('cardboard',24*s,-3.17,0.4);
    prop('barrel3',25*s,-3.48,0);
    l.interiorLight(s*21,5,-1,0xffd7a3,80,15);
  }
  // North gallery is a loop over the cold-run connections.
  box('metalPainted',0,3.39,-10,24,0.42,3.4);
  for (const s of SIDES) {
    // The inclined wall terminates at the landing. A plain steel
    // shutter covers the exposed edge without trapping controls behind it.
    trim(steel,s*11.97,1.52,-10,0.16,2.87,3.27);
    for(const a of SIDES) {
      const z=-10+1.78*a;
      beam(gold,v(s*12,3.28,z),v(s*19.24,0.05,z),0.103,0.115,detail);
      trim(steel,s*13.33,0.98,z,2.48,1.89,0.15);
      for (let j=0;j<9;j++) trim(dark,s*13.33,.39+j*.14,z,1.98,.021,.22);
    }
    for(const a of SIDES) {
      const x=16*a, z=13.52*s;
      trim(steel,x,2.05,z,3.54,3.55,0.23);
      trim(dark,x,2.14,z-0.14*s,3.29,3.19,0.092);
      for (const k of SIDES) {
        trim(s>0?red:teal,x+1.43*k,1.76,z-0.23*s,0.15,2.21,0.118);
        if (k<0) sign(s>0?service.return:service.cooler,x+0.66*k,1.5,z-.193*s,s>0?P:0,...localControl);
        else sign(service.feeder,x+0.66*k,1.47,z-.193*s,s>0?P:0,...disconnect);
        // Run the pipes beside the truss columns at x = ±14.
        const u = x+2.54*k;
        cyl(steel,v(u,0,z),v(u,6.06,z),0.108,10,detail);
        for(const y of [0.22,2.81,4.68]) trim(dark,u,y,z,0.34,0.16,0.32);
        // Mark the corners of the operator's 1.1 m working space.
        stripe('paint',x+1.68*k,12.58*s,.051,1.1);
        stripe('paint',x+1.42*k,12.004*s,.56,.051);
      }
      trim(dark,x,5.99,z,5.46,0.48,0.44);
    }
    l.stairs('metalDark',20*s,-10,-s*P/2,3.4,3.6,8);
    // Fold a bare steel nosing over each dark tread. Stop short of
    // the post welds and follow the visual steps above the ramp.
    const {steps,rise,run} = l.footSurfaces.at(-1);
    for(let i=0;i<steps;i++) {
      const x=s*(20-i*run/steps), top=(i+1)*rise/steps;
      trim(steel,x-s*.023,top+.001,-10,.054,.006,3.27);
      trim(steel,x+s*.002,top-.01,-10,.004,.016,3.27);
    }
    for (const z of [-8.3,-11.7]) {
      // Welded tube with a smaller knee rail. Continue both bars from
      // the stair up to the deck on the same line as their colliders.
      const grip=.0212, middle=.01685, pitch=Math.atan2(3.6,8);
      const tilt = new THREE.Quaternion().setFromAxisAngle(v(0,0,1), -s*pitch);
      for (const [y,r] of [[.46,middle],[1.02,grip]]) {
        cyl(yellow,v(s*20,y,z),v(s*12,y+3.6,z),r,10,detail);
        l.game.physics.addStaticBox(v(16*s,1.8+y,z),v(Math.hypot(4,1.8),r,r),tilt,{surface:'metal'});
        box(gold,s*6,y+3.6,z,12,2*r,2*r,{ ...high, render:false });
        cyl(yellow,v(0,y+3.6,z),v(s*12,y+3.6,z),r,10,detail);
      }
      for(let i=0;i<=6;i++) {
        const x=s*(20-i*8/6), deck=i*.6;
        // Six equal bays. Every third tread seats a post.
        cyl(yellow,v(x,deck,z),v(x,deck+1.022,z),grip,8,detail);
        trim(steel,x,deck+.011,z,.127,.022,.091);
      }
      trim(steel,s*6.025,3.538,z,12.05,.137,.065);
      for (let x=.75;x<12;x+=1.5) {
        cyl(yellow,v(x*s,3.59,z),v(x*s,4.62,z),grip,8,detail);
        // Weld a seat across the beam for the two flange anchors.
        trim(steel,x*s,3.612,z,.085,.012,.155);
      }
      trim('lightCool',6*s,3.163,z,1.213,.038,.095);
    }
    box('metalPainted',s*3,4.69,-10-0.67*s,2,2.18,1.72);
    trim(steel,s*3,5.793,-10-0.67*s,2.057,.043,1.79);
    sign(9,s*4.01,4.965,-10-0.67*s,s*P/2,.356,.468,2);
    l.patrolPoints.push(v(8*s,3.6,-10),v(22*s,0,-10));
  }
  l.patrolPoints.push(v(0,3.6,-10));
  // Pair of independent steam drums. A narrow crossing between their
  // bases and a wider bypass beneath the bridge allow mid-round rotations.
  for (const s of SIDES) {
    const x=5*s, z=2*s;
    const ring=(r,y,h,m) => cyl(m,v(x,y,z),v(x,y+h,z),r,32,{uv:2.5});
    box('concreteDirty',x,0.42,z,5.3,0.84,5.3);
    ring(2.53,0.84,0.28,dark);
    ring(2.3,1.12,2.67,'metalPainted');
    ring(2.2,3.79,2.12,'corrugated');
    ring(2.45,5.91,0.37,steel);
    ring(1.9,6.28,0.65,'metalPainted');
    cyl(dark,v(x,6.93,z),v(x,7.9,z),1.78,32,{r2:0.96});
    ring(0.87,7.89,4.5,'rustPipe');
    for (const [y,r] of [[1.3,2.37],[2.4,2.36],[3.75,2.52],[4,2.3],[5.76,2.34],[6.62,2]]) ring(r,y,y===3.75?.14:.069,y<4?steel:gold);
    ring(2.47,3.88,0.06,steel);
    ring(2.38,5.78,0.045,dark);
    for(let i=0;i<16;i++){
      const a=i*P/8, c=Math.cos(a), d=Math.sin(a);
      cyl(steel,v(x+2.4*c,1,z+2.4*d),v(x+2.4*c,3.74,z+2.4*d),.044,8);
      trim(dark,x+2.21*c,4.91,z+2.21*d,0.2,1.72,0.11,-a);
      trim(steel,x+2.34*c,6.297,z+2.34*d,.069,.056,.069);
    }
    const body = new THREE.CylinderGeometry(2.39,2.39,5.4,20).translate(x,3.54,z);
    l.game.physics.addTrimesh(new THREE.Mesh(body), {surface:'metal'});
    l.navGeos.push(body);
    for(const side of SIDES){
      trim(dark,x+side*2.51,drumPanel.y,z,.18,.531,.417);
      sign(9,x+side*2.61,drumPanel.y,z,side*P/2,drumPanel.width,drumPanel.height,s>0?3:0);
    }
    l.blob(x,z,9,9,0,0.012,1);
    l.interiorLight(x,5.41,z-s*4.48,0xc9e8ff,26,12);
    for(const y of [7.8,8.66]){
      cyl('rustPipe',v(x,y,z),v(x,y,s*14),0.35,16);
      for(let i=4;i<14;i+=2) cyl(steel,v(x,y,s*i),v(x,y,s*(i+0.18)),0.41,16);
    }
    // Steel trusses frame the opening to the sky.
    for(const k of gantryStations){
      const xx=k*s;
      trim(steel,xx,11.4,0,.36,.188,28);
      trim(steel,xx,10.06,0,.349,.201,28);
      // Brace ends sit inside the chords, shy of the next diagonal.
      for(let j=-14;j<14;j+=2) beam(steel,v(xx,j%4?11.35:10.13,j+.056),v(xx,j%4?10.13:11.35,j+1.944),.086,.087);
      for(const a of SIDES) {
        trim(steel,xx,5,a*13.5,0.48,10,0.23);
        beam(steel,v(xx,7.75,13.51*a),v(xx,10.06,10.6*a),.143,.166);
        trim('lightCool',xx,9.937,6*a,.112,.052,1.495);
      }
    }
    for (const x of [-14,0,14]) l.decalA('oil0',v(x,0.002,s*4.4),v(0,1,0),3.8,2.55,s);
    // Southern conduit. Full-height alternating baffles and open riser
    // links to the hall divide the corridor into three short encounters.
    for (const X of s < 0 ? [6.5] : [6.5,17.6]) {
      const z = X < 10 ? 20+s*2.23 : 20-s*2.23;
      box(wall,X*s,2.75,z,1.5,5.5,7.23);
      trim(red,X*s,2.03,z,1.65,1.07,7.29);
      trim(dark,X*s,0.3,z,1.75,0.6,7.32);
      for (const a of SIDES) {
        // The eastern return is cast into the pump house on one side.
        if (X>10 && a>0) continue;
        sign(service.valve,X*s+a*.883,2.018,z-2.36,a*P/2,.158,.036);
        if (X<10) {
          // Exhaust rises through the roof. Offset each branch towards
          // the aisle to miss the neighbouring steam and return mains.
          const point = (depth, dy=0, dz=0) => v(X*s+a*depth, 3.14+dy, z+dz);
          cyl(dark,point(0.75),point(0.94),1.14,32);
          const offset=-s*.472;
          cyl(steel,point(.702,.863,offset),point(.702,2.39,offset),.267,14);
          for(const y of [1.149,2.195]) cyl(dark,point(.702,y,offset),point(.702,y+.138,offset),.306,14,detail);
          extractors.push(new THREE.Matrix4().makeRotationY(a*P/2).setPosition(point(1.03)));
          cyl(red,point(0.93),point(1.12),0.27,14);
          for(const radius of [0.57,0.96,1.09]) {
            const hoop = new THREE.TorusGeometry(radius,radius>1?.025:.008,6,36);
            l.mesh(radius>1?gold:steel,hoop.rotateY(P/2).translate(X*s+a*1.11,3.14,z),detail);
          }
          for(let i=-6;i<=6;i++) {
            const h = Math.sqrt(1.09**2-(i*.159)**2);
            cyl(steel,point(1.119,-h,i*.159),point(1.119,h,i*.159),.006,5,detail);
          }
          // The valve and fan stay legible when the point-light budget
          // is assigned to a neighbouring passage.
          trim(steel,X*s+a*1.011,3.89,z-1.92,.536,.068,1.247);
          trim('light',X*s+a*1.199,3.846,z-1.92,.101,.039,1.198);
          l.interiorLight(X*s+a*2.35,3.43,z-1.31,0xffd3a2,22,7);
        }
      }
      for (const side of SIDES) {
        trim(steel,X*s+side*0.79,1.32,z+2.46,0.16,2.48,1.04);
        sign(X>10?service.return:service.fan,X*s+side*.88,1.526,z+2.46,side*P/2,...localControl);
        if (X>10 && side>0) continue;
        trim(dark,X*s+side*0.78,1.96,z-2.36,0.2,3.89,0.56);
        valve(X*s+side*0.88,1.15,z-2.36,side);
        const feed = h => v(X*s+side*.952,h,z-2.36);
        cyl(steel,feed(-.005),feed(1.072),.076,8,detail);
        for (const y of [.034,.797]) cyl(dark,feed(y),feed(y+.089),.11,8,detail);
      }
    }
    for (const x of [3,12,23]) {
      l.interiorLight(x*s,4.32,20,boilerWhite,28,12);
      trim(dark,x*s,5.12,20,0.4,0.38,11.6);
      trim('light',x*s,4.907,20,.109,.051,1.498);
      // Land both knees on the header outside the pipe hangers.
      beam(steel,v(x*s,5,15.74),v(x*s,3.1,14.46),0.28,0.33);
      const back = 25.8+boilerOffset(x*s);
      // The return gallery has its own ceiling ribs seven metres south.
      // Keep its knee braces beside the overhead mains, clear of the
      // conduit glands on the switch cabinets.
      if (back < 30) beam(steel,v(x*s,5,24.26),v(x*s,3.1,back),0.28,0.33);
      else beam(steel,v(x*s,5.302,back-2.5),v(x*s,5.302,back+0.097),0.28,0.405);
      trim(dark,x*s,1.7,back,0.32,3.4,0.34);
    }
    // Gland plates terminate overhead and floor mains against the outer wall.
    for(const z of [17,23]) {
      trim(dark,29.77*s,4.53,z,0.51,1.13,1.78);
      trim(red,29.79*s,4.88,z,0.41,0.14,1.92);
      trim(steel,29.8*s,4.93,z,0.28,1.16,0.35);
    }
    trim(dark,29.78*s,1.34,25.76,0.82,2.69,0.47);
    for(const z of [16.6,17.38,22.6,23.4]) {
      const mat=z<20?red:steel;
      cyl(mat,v(0,4.51,z),v(s*30,4.51,z),0.31,14);
      for(let i=1;i<30;i+=3) cyl(dark,v(s*i,4.51,z),v(s*(i+0.2),4.51,z),0.39,12);
    }
    for (const y of [0.64,1.35,2.06]) {
      const pipe = y>1?dark:red;
      cyl(pipe,v(0,y,25.65),v(s<0?-8.299:30,y,25.65),0.26);
      if(s<0) {
        cyl(pipe,v(-30,y,25.65),v(-28.701,y,25.65),0.26);
        cyl(pipe,v(-29.027,y,32.65),v(-7.973,y,32.65),0.26);
        for(const x of [-28.65,-8.35]) cyl(pipe,v(x,y,26),v(x,y,32.73),0.26);
      }
    }
    for (const x of [2,12,24]) {
      const dz = boilerOffset(s*x);
      box('metalPainted',s*x,1.12,24.46+dz,1.8,2.24,1.23);
      // The pumps run off the condensate header. The supplies have
      // local disconnects. Only the generators carry field exciters.
      if (x===12) sign(service.feeder,x*s,1.47,23.841+dz,P,...disconnect);
      else sign(service.return,x*s,1.414,23.83+dz,P,...localControl);
      sign(service.hot,x*s,.917,23.842+dz,P,.212,.034);
    }
    for(const z of [18.25,21.75]) stripe('paint',s*14.6,z,29.2,.064);
    prop('generator',s*14,16.1,0);
    prop('barrel1',s*12.4,16.13,0);
    prop('propane',s*11.72,16.16,0);
    l.decalA('oil1',v(s*13.2,0.007,16.8),v(0,1,0),3,2.7);
    // Cold run. Full-height heat exchangers hide the entry to each bend.
    for (const {x,z,front,number,flanks} of coldUnits(s)) {
      box('concreteDirty',x,0.42,z,3.05,0.84,3.54);
      box('corrugated',x,2.25,z,2.82,2.86,3.3);
      for(const a of SIDES){
        trim(teal,x,2.29,z+a*1.63,2.9,2.96,0.24);
        trim(dark,x+a*1.4,2.29,z,0.2,2.92,0.19);
      }
      trim(steel,x,3.749,z,2.98,.16,3.518);
      const yaw=front>0?0:P;
      trim(steel,x,1.677,z+1.819*front,.509,.61,.14);
      sign(service.cooler,x,1.667,z+1.893*front,yaw,...localControl);
      sign(service.chiller+number-1,x+.391*front,1.876,z+1.752*front,yaw,.122,.068);
      for(const side of flanks) {
        // Seat the valve through the screen on the exchanger. CH01 has
        // its tapping offset to clear the end of the service passage.
        const u=z-(number===1?.353:0);
        cyl(steel,v(x+1.36*side,1.66,u),v(x+1.542*side,1.66,u),.089,10,detail);
        valve(x+1.51*side,1.66,u,side);
      }
      // The model origin is the drain tail. The two mounting angles
      // are 320 mm above it, offset from the centre of the case.
      for(const dx of [-.282,.256]) trim(dark,x+dx,3.874,z-.015,.073,.096,.352);
      prop('aircon',x,z,0,{mount:true,y:3.599});
      l.blob(x,z,5.5,6.15);
    }
    for (const z of [-16.1,-24]) stripe(teal,s*14.58,z,29.16,.064);
    cyl(teal,v(0,4.95,-25.48),v(s*30,4.95,-25.48),0.39,20);
    for(let i=1;i<30;i+=3) cyl(steel,v(i*s,4.95,-25.48),v((i+0.13)*s,4.95,-25.48),0.51,12);
    const posts=coldPosts(s);
    for (const i of posts) {
      const x=i*s;
      trim(steel,x,3.22,-25.86,0.51,6.44,0.38);
      trim(dark,x,4.29,-25.26,0.37,0.23,1.51);
      beam(steel,v(x,3.27,-25.8),v(x,4.26,-24.76),0.16,0.17);
      trim(ice,x,4.14,-25.24,0.14,0.04,0.72);
      trim(teal,x,1,-25.7,0.54,0.29,0.15);
      l.blob(x,-25.88,3.7,3);
    }
    for(const j of SIDES) {
      // Separate the two cable runs in depth and terminate each span
      // on its own side of the bracket, in front of the feed boxes.
      const socket = x => v(x*s,3.87,-25.692+j*0.022);
      l.wire(socket(posts[0]+.1),socket(posts[1]-.1),0.84+j*0.09);
      l.wire(socket(posts[1]+.1),socket(20.9),0.66+j*0.09);
      l.wire(socket(21.1),socket(27.9),0.93+j*0.09);
    }
    prop('barrier',s*12,-20.4,P/2);
    prop('barrel2',s*12.85,-19.7,0);
    prop('barrel3',s*12.72,-20.47,0);
    prop('woodCrate',s*26,-17,0.15*s);
    prop('jerrycan',s*25.23,-16.77,0);
    for(let k=0;k<7;k++) {
      const x=s*(2+k*4.34);
      const y=12+6*Math.cos(x*0.83);
      formation(x,-38.25,y,2.86,1.95,Math.sin(k));
      formation(x-1.15,-38.83,y*1.09,1.24,2.49,Math.sin(x)*0.87);
      if (k!==1 && k!==2 && k!==5) l.decalA('leak'+k%4,v(x,3,-25.95),v(0,0,1),3.2,5.84);
    }
    // Fractured shafts project in front of the retaining wall only
    // above the cooling main and the cross-aisle racks.
    for(let k=0;k<24;k++) {
      const x = (k+0.54)*1.214*s;
      const h = 5.1+2.25*Math.sin(1.77*x)**2;
      const y = 5.93+0.55*Math.cos(x)+(Math.abs(Math.abs(x)-13)<2.72?2.14:0);
      // Step the western foot at the centre seam. The mirrored columns
      // otherwise share a flat underside just in front of the wall.
      const step = k===0 && s<0 ? 0.32 : 0;
      formation(x,-35.911,h-step,0.937,0.792+0.16*Math.sin(3*x),0.28*Math.cos(x),y+step);
    }
    // Elevated return line over the ravine. The caged run carries insulated
    // silver pipes between the wall brackets and the main plant.
    const rack = s * 13;
    for (const z of [-25.76, -14.64]) {
      trim(dark, rack, 6.78, z, 3.38, 1.54, 0.48);
      trim(teal, rack, 6.36, z, 3.49, 0.19, 0.5);
    }
    for (const a of SIDES) {
      const x = rack + a * 1.29;
      for (const y of [6.43, 7.54]) trim(steel, x, y, -20, 0.17, 0.16, 11.4);
      for (let k = 0; k < 9; k++) {
        const z = -25.6 + k * 1.24;
        beam(teal, v(x, k % 2 ? 7.54 : 6.43, z+0.06), v(x, k % 2 ? 6.43 : 7.54, z + 1.18), .074, .074, detail);
      }
      cyl(steel, v(rack + a * 0.48, 7, -25.76), v(rack + a * 0.48, 7, -14.64), 0.39, 12, {...detail,open:true});
    }
    // Recessed pump housings with louvers, cable inlet and a sealed
    // power cabinet below the main. Avoid adding protruding collision.
    for (const [xx,dz] of coldPumps(s)) {
      const x = s * xx;
      trim(dark, x, 1.65, dz-25.925, 3.76, 2.97, .183);
      trim(teal, x, 2.94, dz-25.81, 3.66, 0.29, 0.082);
      // Sloped sheet-metal blades and folded lips follow the sill in coolingTrench.
      trim(steel, x + 1.23, 1.41, dz-25.77, 0.92, 1.93, 0.21);
      sign(service.cooler,x+1.23,1.476,dz-25.65,0,...localControl);
      sign(service.caution,x+1.23,.951,dz-25.66,0,...voltageLabel);
      l.blob(x, dz-25.64, 5.1, 1.99);
      l.decalA('crack', v(x, 0.011, dz-24.91), v(0, 1, 0), 2.69, 1.13, s * 0.13);
    }
    for (const {x,z,flanks} of coldUnits(s)) {
      // Two screened relief outlets, each with a rain cap and cooling fins.
      for (const a of SIDES) {
        const cx = x + a * 0.88;
        cyl(dark, v(cx, 3.83, z), v(cx, 4.73, z), 0.32, 12, detail);
        for (const y of [4.07, 4.42, 4.57, 4.72]) {
          cyl(y < 4.2 ? teal : steel, v(cx, y, z), v(cx, y + 0.064, z), 0.41, 12, detail);
        }
        for (const j of flanks) {
          const u = x + 1.48 * j;
          trim(steel, u, 2.2, z + 1.21 * a, 0.07, 2.68, 0.14);
          trim(teal, u, 2.24, z + 0.87 * a, 0.1, 0.2, 0.49);
          for (const h of [1.17, 2.78]) cyl(gold, v(u, h, z + 1.21 * a), v(u + j * 0.093, h, z + 1.21 * a), 0.055, 8, detail);
        }
      }
    }
    // Service trench lids run between the hot and cold pipe banks.
    for (const z of [-22.11, 19.48]) {
      const mat = z < 0 ? teal : gold;
      trim(dark, 14.81 * s, 0.006, z, 29.6, 0.009, 0.71);
      for (const a of SIDES) trim(mat, 14.81 * s, 0.009, z + a * 0.406, 29.6, 0.008, 0.034);
      if(z<0) {
        for(let i=0;i<20;i++) {
          const g=new THREE.PlaneGeometry(1.442,0.639).rotateX(-P/2).translate(s*(i+0.5)*1.48,0.014,z);
          l.mesh('grating',g,{worldUV:1.23,cast:false});
          trim(steel,s*(i+0.5)*1.48,0.014,z+0.34,1.473,0.018,0.034);
          trim(steel,s*(i+0.5)*1.48,0.014,z-0.34,1.473,0.018,0.034);
        }
      } else for (let i = 0; i < 98; i++) trim(steel, (i + 0.5) * s * 0.3, 0.014, z, 0.235, 0.01, 0.62);
    }
    for (const a of SIDES) {
      const x = 6.5 * s, z = 20 + s * 2.23;
      const px = x + a * 0.88;
      for (const dy of [0.91, 1.23]) {
        cyl(steel, v(px, dy, z - 1.64), v(px, dy, z + 1.728), 0.066, 8, detail);
        for (const dz of [-1.48, -0.62, 0.7, 1.54]) {
          cyl(gold, v(px, dy, z + dz), v(px, dy, z + dz + 0.09), 0.083, 8, detail);
        }
      }
      for (const dz of [-1.48, 1.54]) trim(dark, px, 1.06, z + dz, 0.19, 0.64, 0.1);
      l.decalA('leak2', v(x + a * 0.758, 4.09, z + 1.57), v(a, 0, 0), 0.93, 2.43);
      l.blob(x + a * 0.9, z, 2.28, 8.36);
    }
    // A shallow stagger keeps the outer shoulders out of the diagonal
    // from the stairwell, even at the corners of the spawn jitter square.
    // The penultimate west position is the fixed Explore entry.
    for (const [row,z] of [
      [38.44,-3.1],[38.44,-1.46],[38.44,1.46],[38.44,3.1],
      [41.28,-2.42],[40.44,-0.84],[40.44,0.84],[41.28,2.42],
    ]) {
      const pos = v(s*row,0,z);
      const yaw = Math.atan2(s*(row-35),z-Math.sign(z)*doorway);
      l.spawns[s<0?0:1].push({pos,yaw,jitter:0.14});
    }
    for(const [x,z] of [[37,5.65],[37,-5.65],[31.6,-19],[31.6,19],[32,0],[25,13],[23,-21],[s<0?25:23,20],[18,0],[11,6],[s<0?14:21,20],[4,19],[9,-12.8],[1,6],[7,-6],[10,9.7],[5,11.2],[3,-10]]) l.patrolPoints.push(v(s*x,0,z));
  }
  trim(dark,11.034,0.22,25.96,37.932,0.44,0.11);
  trim(dark,-18.5,0.22,32.96,21,0.44,0.11);
  // Keep the full overhead collider. The visible roof starts at the
  // inside face of the wall, leaving a single surface above the returns.
  box('concreteDirty',0,5.75,20,60,0.5,12,{...high,render:false});
  box('concreteDirty',0,5.75,20.2,60,0.5,11.6,{...high,collide:false});
  for (let i=-11;i<=11;i++) {
    const x=i*4.3, h=14+12*Math.sin(i*0.47+1)**2;
    formation(x,-41,h,4.3,3.2,0.72*Math.sin(i));
  }
  l.patrolPoints.push(v(0,0,0),v(0,0,-21),v(0,0,20));
  buildBulkheads(l, { sign, trim, teal, red, hot, ice, gold });
  fanBank(l, 'caldera-extractors', extractors, 8, 0.867, 35);
  dressGenerators(l,mark,sign);
}
