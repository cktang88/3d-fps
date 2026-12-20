import * as THREE from 'three';
import { crewFinish, frostFinish, saltFinish, shipwayFinish, treadFinish } from './KeelWeather.js';
import { equipmentMarkings } from './KeelMarkings.js';
import { dressKeel, sculpt } from './KeelDetail.js';
import { berthGates, deckHousing, fitDryDock, freightDecks, millDrums, powerUnits, screenDepth, screenZ, yardBox } from './KeelLanes.js';
import { gearStores } from './KeelOperations.js';
import { berthExterior, berthPitch } from './KeelBerths.js';

const V = (x,y,z) => new THREE.Vector3(x,y,z);
const trim = { collide: false, map: false, nav: false, cast: false };
const upper = { map: false, nav: false };
const sides = [-1,1];
const half = Math.PI / 2;
const face = s => s > 0 ? 0 : Math.PI;
const steel = 'steel', dark = 'metalDark', warm = 'light', cool = 'lightCool';

export function build(level) {
  const plate = equipmentMarkings(level), box = level.box.bind(level), beam = level.beam.bind(level);
  const prop = level.prop.bind(level), pipe = level.cyl.bind(level), light = level.interiorLight.bind(level);
  const art = (m,x,y,z,w,h,d) => box(m,x,y,z,w,h,d,trim);
  const solid = (m,x,z,w,h,d) => box(m,x,h/2,z,w,h,d);
  const opening = (at,w) => ({ at,w,y0:0,y1:4.2 });
  const paint = (name,color,metalness=0.22,roughness=0.6,source='steel') => {
    const coated = name === 'oxide' || name === 'polar';
    // Rolled hull plate, post flanges and equipment cabinets have no
    // shipping-container corrugation. Use the same flat painted stock
    // and calibrated linear mean as the welded-on detail parts.
    const base = level.mats.get(coated ? 'metalPainted' : source);
    const enamel = source === 'steel';
    const mat = new THREE.MeshStandardMaterial({
      name, color: new THREE.Color(color).multiplyScalar(enamel && !coated ? 1.91 : 1),
      map: enamel ? base.map : null, normalMap: base.normalMap,
      roughnessMap: base.roughnessMap, roughness, metalness, normalScale: new THREE.Vector2().setScalar(coated ? .46 : 1.25),
    });
    level.mats.surfaceOf.set(mat, metalness ? 'metal' : 'dirt');
    level.mats.applyUnify(mat, { grime:0.49, wet:0.44, contact:0.92, streaks:0.8, rmin:coated ? .48 : .23, sat:0.95,
      wear: coated || name==='hoist', scanMean: coated ? .156 : undefined });
    if (!enamel) frostFinish(mat,name==='snow');
    else if (coated || name==='hoist') saltFinish(mat, coated);
    return mat;
  };
  const snow = paint('snow',0xe5f9ff,0,0.95,'concreteFloor');
  const ice = paint('glacier',0x739cbb,0,0.29,'ground');
  const teal = paint('polar',0x36738e,.19,1), oxide = paint('oxide',0xb34e38,.19,1);
  const safety = paint('hoist',0xff9d16,0.18), white = paint('whiteMetal',0xe4eaec);
  const brass = paint('brass',0xe1a861,0.71,0.36);
  function berg(x,y,z,w,h,d,i=0) {
    const g = new THREE.DodecahedronGeometry(1,0);
    const p = g.attributes.position;
    for (let k=0;k<p.count;k++) {
      const v = p.getY(k);
      p.setXYZ(k,p.getX(k)*(1-v*0.38)+v*0.3, v, p.getZ(k)*(1-v*0.31));
    }
    g.rotateY(i*1.7).scale(w,h,d).translate(x,y,z);
    g.computeVertexNormals();
    level.mesh(i%3 ? ice : snow,sculpt(g,2,1.78),{worldUV:8,cast:false});
  }
  // Irregular terraced peaks and low moraine, with a broken snow line.
  // All the slopes of each material merge into the regular static batches.
  function peak(x,z,height,seed) {
    const faces = [[],[],[]];
    const rnd = k => 0.5+0.5*Math.sin(seed*27.1+k*41.5);
    const segments = 11;
    let ring;
    for (const layer of [0,1,2,3]) {
      const next=[];
      for (let i=0;i<segments;i++) {
        const angle = i*Math.PI*2/segments;
        const r = [19,12,7,0][layer] * (0.55+0.7*rnd(i*7));
        const y = height * ([0,0.41,0.63,1][layer]+(layer<3 ? 0.26*rnd(i*5+layer) : 0));
        next.push([x+Math.cos(angle)*r+layer*(rnd(2)-0.5)*5,y-3,z+Math.sin(angle)*r+layer*(rnd(3)-0.5)*4]);
      }
      if (ring) for (let i=0;i<segments;i++) {
        const j=(i+1)%segments;
        faces[layer-1].push(...ring[i],...next[i],...ring[j]);
        if (layer<3) faces[layer-1].push(...ring[j],...next[i],...next[j]);
      }
      ring=next;
    }
    for (const [i,mat] of [z<0&&Math.abs(x)<48?ice:'concreteDirty',ice,snow].entries()) {
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(faces[i],3));
      g.computeVertexNormals();
      level.mesh(mat,sculpt(g,z<0 && Math.abs(x)<48 ? (i===2 ? 6 : 3) : 2,3.95,i),{worldUV:9,cast:false});
    }
  }
  function cover(m,x,z,w,h,d,foot=0.28,cap=snow) {
    solid(m,x,z,w,h,d);
    if (cap) art(cap,x,h,z,w+0.09,0.08,d+0.08);
    art(dark,x,foot/2-0.01,z,w+0.04,foot+0.02,d+0.04);
    if (cap) art(steel,x,h-.06,z,w+.012,.026,d+.012);
    for (const s of sides) art(steel,x+w*.4*s,h/2,z,.037,h-.04,d+.028);
    level.blob(x,z,w+1.65,d+1.65);
  }
  function winch(x,z,flip=1) {
    const mill = z>17;
    // One data plate per machine. Face the mill aisle or the open
    // rigging yard, clear of the bulkheads behind the outdoor winches.
    const aisle = mill ? Math.sign(22-z) : z < -14 ? 1 : Math.sign(z);
    // Every flange needs the full sweep inside a recessed tray, including
    // the four stopped winches outdoors. Keep the original solid proxies.
    box(teal,x,0.75,z,4.4,1.5,2,{render:false});
    art(dark,x,0.2,z,4.5,0.34,2.1);
    box(dark,x,2.15,z,3.2,1.19,1.18,{render:false});
    const casing = { ...trim, cast:true };
    box(teal,x,0.52,z,4.4,1.04,2,casing);
    box(dark,x,1.056,z,3.2,0.032,1.72,casing);
    // 3.66 × 1.72 m opening, clearing the flange rims and rotating spokes.
    for (const s of sides) {
      box(teal,x+s*2.015,1.27,z,0.37,0.46,2,casing);
      box(teal,x,1.27,z+s*0.93,3.66,0.46,0.14,casing);
      // Return the steel lip over the inner faces without touching the spokes.
      art(steel,x+s*2.06,1.5,z,.48,.068,2.14);
      art(steel,x,1.5,z+s*0.955,3.64,.068,.23);
    }
    pipe(steel,V(x-2.1,2.18,z),V(x+2.1,2.18,z),0.46,16,trim);
    pipe(steel,V(x-1.48,2.18,z),V(x+1.48,2.18,z),0.675,32,trim);
    // Two end collars retain the continuous winding in KeelDetail.
    for (const s of sides) {
      pipe('cable',V(x+1.39*s,2.18,z),V(x+1.47*s,2.18,z),.713,32,trim);
    }
    for (const s of sides) {
      const u = x+s*1.6;
      pipe(safety,V(u-.041,2.18,z),V(u+.041,2.18,z),.943,32,trim);
      pipe(dark,V(u-.052,2.18,z),V(u+.052,2.18,z),.831,32,trim);
      art(oxide,x+s*1.99,1.92,z,0.25,0.86,1.25);
      art(steel,x+s*1.99,1.27,z,.268,.043,2.012);
      if (s===aisle) plate('drum',x,.974,z+1.002*s,.159,face(s));
      const end = x + s * 2.12;
      const disc = (mat,y,offset,r,depth,count=14) =>
        pipe(mat,V(end+s*offset,y,z),V(end+s*(offset+depth),y,z),r,count,trim);
      disc(steel,2.18,-0.19,0.49,0.19);
      disc(dark,2.18,0,0.4,0.048);
      disc(brass,2.18,0.045,0.25,0.064,8);
      disc(steel,2.18,0.106,0.17,0.047,8);
      for (let i=0;i<8;i++) {
        const v = z+Math.sin(i*Math.PI/4)*0.325, y = 2.18+Math.cos(i*Math.PI/4)*0.325;
        pipe(white,V(end+s*0.04,y,v),V(end+s*.065,y,v),.018,6,trim);
      }
      art(steel,x+2.21*s,0.91,z,0.05,0.92,1.62);
      art(teal,x+2.24*s,0.91,z,0.03,0.87,1.54);
      for (let i=0;i<6;i++) art(dark,x+2.256*s,.596+i*.037,z+.12*s,.012,.014,.647);
      // The feed enters at the motor end. The opposite end supports
      // the idler bearing and has a ventilated, closed service cover.
      if (s===Math.sign(x)) {
        plate('shock',x+2.257*s,1.11,z+0.12*s,.078,s*half);
        art(dark,x+2.26*s,.93,z-.56*s,.018,.257,.087);
        for (let i=0;i<3;i++) {
          const y=.85+i*.079, cz=z-.56*s;
          pipe(steel,V(x+2.267*s,y,cz),V(x+2.281*s,y,cz),.026,8,trim);
          pipe([teal,brass,oxide][i],V(x+2.28*s,y,cz),V(x+2.297*s,y,cz),.017,8,trim);
        }
      }
      for (let i=0;i<6;i++) art(dark,x+1.53*flip,.578+i*.039,z+1.004*s,.463,.014,.013);
    }
    level.blob(x,z,6.7,3.55);
  }
  const hoists = [];
  function tower(x,z,h,s) {
    for (const t of sides) {
      const u=x+t*1.28;
      solid(safety,u,z,0.58,h,0.94);
      cover(dark,u,z,0.97,1.21,1.24);
      // The fixed collar below the fourth cross brace marks the hook's
      // working height and retains the original painted trim bounds.
      art(steel,u,8.34,z,.638,.042,.992);
      for (let k=1;k<h-1;k+=2.5) {
        art(dark,u,k,z,.611,.045,.976);
        // Opposing diagonals mount on opposite sides of each upright.
        const faceZ=z+t*0.11;
        beam(safety,V(x+t*1.2,k,faceZ),V(x-t*1.2,k+2.5,faceZ),.069,.078);
      }
    }
    box(oxide,x,h,z,4.2,2.74,3.68,upper);
    art(dark,x,h+0.12,z,4.31,1.23,3.71);
    for (const t of sides) art(steel,x+t*1.48,h+0.15,z,0.12,1.43,3.78);
    art(snow,x,h+1.45,z,4.39,0.17,3.92);
    const top = V(x,h+6.1,z), end = V(x+13*s,h+4,z-1.6);
    // A through-truss has two braced sides. Keep the space between
    // them open. The falls pass between the end ties to the head block.
    const heel=V(x-5*s,h+1.58,z), tip=end.clone().add(V(0,.64,0));
    beam(teal,V(x,h,z),top,.196,.205);
    pipe(dark,top,tip,.021,7,trim);
    pipe(dark,top,heel.clone().add(V(0,.64,0)),.021,7,trim);
    const point=(i,y,t)=>heel.clone().lerp(end,i/11).add(V(0,y*.64,t*.35));
    for (const t of sides) {
      for (const y of sides) beam(oxide,point(0,y,t),point(11,y,t),.083,.096);
      for(let i=0;i<11;i++) {
        const rise=i%2?1:-1;
        beam(safety,point(i,rise,t),point(i+1,-rise,t),.056,.059);
      }
      for (const i of [0,11]) beam(oxide,point(i,-1,t),point(i,1,t),.079,.087);
    }
    for(let i=0;i<=11;i++) {
      const y=i%2?1:-1;
      beam(steel,point(i,y,-1),point(i,y,1),.065,.071);
    }
    // Both tension stays terminate on the upper ties. The diagonal
    // sequence starts low at the heel, so close that frame here.
    beam(steel,point(0,1,-1),point(0,1,1),.065,.071);
    for(const p of [heel,end]) art(steel,p.x,p.y,p.z,.234,.316,.745);
    hoists.push(end);
    art(warm,x,h+6.157,z,.121,.122,.121);
  }

  box(snow,0,-0.4,0,90,0.8,68,{baseGround:true, map:false,uv:3.5});
  const berthSlab = crewFinish(level);
  const tread = treadFinish(level);
  // Crushed frost, rails and a dark shipway beneath the rib arches.
  art(shipwayFinish(level),0,0,0,42,0.014,16);
  for (const s of sides) {
    // Seat the outer six metres beyond the last sleeper in the snow.
    art(steel,0,.017,s*4.5,48,.033,.067);
    for (let i=-18;i<=18;i+=2) art('woodDark',i,0.01,s*4.5,0.16,0.014,1.3);
    for (let i=-7;i<=7;i++) {
      const x=i*11;
      const h=13+((i+8)*17)%19;
      peak(x,s*(65+3*(i%3)),h*1.35,i+11);
      peak(71*s,x,h,i+15);
    }
    // Keep the sheer above a chained mantle from the highest freight roof.
    // Keep the collision shell intact. The ice fits between the side walls
    // and laps over the locked sheds beyond the two crew rooms.
    box(ice,0,6.1,s*33.78,90,12.2,0.44,{render:false});
    box(ice,0,6.1,s*33.79,88.96,12.2,0.46,{...trim,cast:true});
    for (let i=-7;i<=7;i++) {
      const h = 8+3*Math.sin(i*4.8);
      berg(i*6.4,-1,41.5*s,7.8,h,5.8,i+7);
      if (s>0) continue;
      for (const k of [0,1,2,3]) {
        const n = i*6.4, y = 4.1+k*1.16;
        const edge = u => V(u,y+0.32*Math.sin(u*2+k),-33.566);
        beam(k===1 ? white : snow,edge(n),edge(n+6.4),0.064,0.03+0.06*Math.cos(i+3*k)**2,trim);
      }
      art(snow,i*6.4,12.21,-33.77,6.4,0.19,0.61);
    }
    solid('facadeB',44.74*s,0,0.52,11,68);
    // One dry assembly room per crew. The whole floor stays open, with
    // the trusses, lights and supply lines carried by the outside walls.
    const crew = new THREE.Box3().setFromCenterAndSize(V(s*40.6,2.2,0),V(8,6.4,24.4));
    crew.userData = {chunk:s<0?'I1':'I2',fill:[0.125,0.143,0.16]};
    level.indoorVolumes.push(crew);
    level.wall('corrugated',36.6*s,-34,36.6*s,34,0,8.5,0.57,berthGates.map(z=>opening(z+34,3.84)),
      { name:'Crew room', doorFrame:steel });
    level.rainShelter(box('corrugated',40.68*s,5.32,0,7.64,0.25,24.38,upper));
    art(berthSlab,40.68*s,0,0,7.58,0.018,24.36);
    art(teal,44.45*s,1.07,0,0.145,2.18,24.32);
    art(white,44.41*s,2.13,0,.157,.061,24.28);
    art(dark,44.39*s,0.17,0,0.19,0.33,24.39);
    for (let i=-2;i<=2;i++) {
      const z=i*berthPitch;
      art(steel,40.68*s,4.981,z,7.65,.446,.019);
      art(dark,40.68*s,4.756,z,7.66,.023,.204);
      art(steel,44.32*s,2.32,z+1.97,0.21,4.67,0.14);
      art(teal,40.79*s,4.704,z,1.283,.097,.136);
      art(i===0?cool:warm,40.79*s,4.645,z,1.18,.029,.079);
    }
    light(41*s,4.24,0,0xa4dfff,39,9);
    for (const z of berthGates) {
      const x=s*33, q=screenZ(z);
      // Join the blast screen to the door header. The return shields the
      // open floor from a player climbing the opposite winch shelter.
      cover(oxide,x,q,1.6,4.84,screenDepth);
      level.rainShelter(box('corrugated',35.02*s,4.94,q,2.64,0.22,screenDepth+0.15,upper));
      art(snow,35.02*s,5.071,q,2.68,0.079,screenDepth+0.2);
      for (const t of sides) {
        art(steel,35.04*s,4.69,q+t*5.84,2.58,0.31,0.16);
        art(warm,35.04*s,4.81,q+t*3.29,.086,.052,1.132);
      }
      for (let j=-2;j<=2;j++) art(dark,x-s*.802,.897+j*.052,q,.015,.016,1.122);
      for (const t of sides) {
        art(safety,38.03*s,0.012,z+1.82*t,2.26,.005,.064);
        for (let i=0;i<4;i++)
          art(white,(37.37+i*0.63)*s,0.013,z+t*1.55,.249,.006,.049);
      }
      light(39*s,3.9,z,0xffb262,36,8);
    }
    // Stagger the rear row so each teammate sees a doorway past the front row.
    for (const [x,inner,outer] of [[40.16,0.88,2.48],[42.4,1.48,3.08]]) {
      for (const z of [-outer,-inner,inner,outer]) {
        const gate=berthGates[z<0?0:1];
        level.spawns[s>0?1:0].push({pos:V(s*x,0,z),yaw:Math.atan2(s*(x-36.6),z-gate),jitter:0.15});
      }
    }
  }
  // The face of every member follows the same two shell slopes.
  // A cut perpendicular to each length leaves daylight in the outer
  // flange. Intersect the two offset planes at the turning frame.
  const lower=1.88/3.81, upperFlare=.5/3.34;
  const bend=(Math.hypot(1,upperFlare)-Math.hypot(1,lower))/(lower-upperFlare);
  function reach(y,q) {
    const m=y<7.52 ? lower : upperFlare;
    return 10.38+(y-7.52)*m+q*Math.hypot(1,m);
  }
  function formed(x,s,w,d,offset,foot,top,cast=true) {
    for(const low of [true,false]) {
      const g=new THREE.BoxGeometry(w,1,d), p=g.attributes.position;
      for(let i=0;i<p.count;i++) {
        const q=offset+s*p.getZ(i);
        const end=p.getY(i)>0;
        const y=end===low ? 7.52+q*bend : end ? top : foot;
        p.setXYZ(i,x+p.getX(i),y,s*reach(y,q));
      }
      g.computeVertexNormals();
      level.mesh(oxide,g,{worldUV:2,cast});
    }
  }
  // A grounded hull opens in two offset cuts. One side of the missing
  // plating remains attached to each rib pair. The open ends cross at zero.
  for (const s of sides) {
    for (const i of [3.6,8.4,13.2,18]) {
      const x = i*s;
      for (const t of sides) {
        const z = 8.5*t;
        // The rib's own sole plate, flanges and cap replace the cover trim.
        solid(oxide,x,z,0.91,3.8,1.11);
        level.blob(x,z,2.56,2.76);
        formed(x,t,.018,.671,0,3.81,10.812);
        for(const face of sides) formed(x,t,.399,.026,.335*face,3.81,10.812);
        art(steel,x,10.826,10.88*t,.511,.076,.759);
        for (const y of [1,3.55]) art(dark,x,y,z,.977,.035,1.16);
      }
      if (i===3.6 || i===18) {
        art(oxide,x,10.55,0,.031,.68,22);
        for(const y of [10.211,10.884]) art(oxide,x,y,0,.432,.032,22);
        for (const t of sides) {
          beam(dark,V(x,8.1,10.4*t),V(x,10.52,t*6),.123,.151);
        }
      }
    }
    // A salvaged length of shell remains on opposite sides of the
    // shipway. The plate sits on the outboard flanges. A horizontal
    // return at the broadside cap supports the first strake.
    formed(10.8*s,s,19.2,.015,.353,4.36,10.787,false);
    const toe=reach(4.36,.354);
    art(oxide,9.79*s,4.36,(8.68+toe)*.5*s,17.18,.024,toe-8.68);
    for(const y of [4.39,5.885,7.39,8.92]) {
      art(oxide,10.8*s,y,(reach(y,.346)-.064)*s,19.2,.015,.141);
    }
    art(oxide,11*s,10.54,10.88*s,15.3,.556,.019);
    for(const y of [10.27,10.778]) art(oxide,11*s,y,10.88*s,15.3,.026,.718);
    art(snow,11*s,10.832,10.88*s,15.37,.092,.737);
    for (const t of sides) level.wire(V(s*3.6,10.211,t*7.2),V(s*18,10.211,t*7.2),1.88,.013);
    // Cropped armor panels make a diagonal gateway into the hull.
    cover(oxide,6*s,-4.27*s,1.2,4,8.45,0.32);
    cover(oxide,10.24*s,-1.28*s,7.4,3,1.06);
    for (const t of sides) {
      const z=-1.28*s+t*0.55;
      level.decalA('leak1',V(12.5*s,1.49,z),V(0,0,t),1.83,2.94);
      for (let k=0;k<2;k++) {
        const x=(7.97+4.52*k)*s;
        art(steel,x,1.62,z,.726,.679,.047);
        for (let j=0;j<9;j++) art(dark,x,1.374+j*.059,z+t*.019,.651,.024,.021);
        for (const a of sides) art(steel,x+a*.289,1.918,z+t*.023,.018,.018,.014);
      }
    }
    cover(teal,16*s,-4.96*s,1.42,1.34,3.99);
    prop('generator',13.5*s,-4.93*s);
    prop('barrel1',12*s,-5.9*s);
    prop('barrel2',11.5*s,-4.6*s);
    // The case feet settle 6 mm into the 40 mm of snow above the steel.
    const railHeight=1.14;
    cover(tread,4.51*s,4.54*s,4.9,railHeight,1.74);
    prop('crate',5.31*s,4.44*s,0.15,{y:railHeight+.034,mount:true,scale:0.75});
    tower(24.9*s,-7*s,s>0?16:14,-s);
    level.container(...yardBox(s),false,{fluted:true});
    winch(27.5*s,9.8*s);
    for (const t of sides) {
      const x=t<0?28.62:27, z=t<0?-15.94:18;
      prop('barrel2',x*s,z);
      prop('propane',x*s,z+1.21);
      prop('barrel3',(x+t)*s,z+0.65);
    }
  }
  // The ridge is the remains of the upper deck. A third staircase reaches
  // it from behind the rib, shortening the return to the yard.
  function flight(x,z,yaw,width,run,options) {
    const rise=3.4, count=Math.round(rise/.2);
    level.stairs(tread,x,z,yaw,width,rise,run,0,options);
    // Bolt the treads up in replaceable sections. The first and final
    // lips carry the conspicuous marking, the others are bare zinc.
    const bays=width>4 ? 3 : 2, span=(width-.14)/bays;
    for(let i=0;i<count;i++) {
      const marked=i===0 || i===count-1;
      const depth=marked ? .061 : .037;
      const along=i*run/count;
      const mount=(m,offset,w,profile)=>{
        const g=new THREE.PlaneGeometry(w,1,1,profile.length-1);
        for(const [row,[u,v]] of profile.entries()) for(let k=0;k<2;k++) {
          const j=row*2+k, side=g.attributes.position.getX(j)+offset;
          g.attributes.position.setXYZ(j,side,v,u);
          g.attributes.uv.setXY(j,.5*side+.29*i,.5*(v+u)+.1*i);
        }
        g.computeVertexNormals();
        level.mesh(m,g.rotateY(yaw).translate(x+along*Math.sin(yaw),
          rise*(i+1)/count,z+along*Math.cos(yaw)),trim);
      };
      const lip=[[-.003,-.023],[-.003,.001],[.001,.004],[depth,.004],[depth+.002,-.001]];
      // A 9 mm shadow line down each joint also crosses the riser.
      const joint=[[-.002,-.199],[-.002,.002],[run/count-.002,.002]];
      for(let j=0;j<bays;j++) {
        mount(marked ? safety : steel,(j+.5-bays/2)*span,span-.011,lip);
        if(j) mount(dark,(j-bays/2)*span,.009,joint);
      }
    }
  }
  level.rainShelter(box(teal,0,3.2,-21,22,0.4,7.8));
  art(snow,0,3.4,-21,21.94,0.018,7.74);
  for (const t of sides) art(steel,0,2.99,-21+t*3.67,21.66,0.22,0.38);
  for (const s of sides) {
    flight(19.5*s,-21,-s*half,5.8,8.5,{name:'Top deck'});
    for (const t of sides) {
      const z=-21+t*3.67;
      for (const x of [4.2,9.9]) {
        cover(oxide,s*x,z,1.1,3.08,0.95,.28,null);
      }
      box(teal,s*4.4,3.94,z,6.2,1.08,0.34);
      art(steel,s*4.4,4.479,z,6.24,.032,.379);
      for (const j of [2.36,6.44]) art(steel,s*j,3.938,z,.066,1.055,.371);
      for (const a of sides) {
        for (const j of [2.36,6.44]) {
          for (const y of [3.76,4.21]) pipe(brass,V(j*s,y,z+.184*a),V(j*s,y,z+.196*a),.014,6,trim);
        }
      }
    }
    // The slipway has asphalt patch repairs. The deck is welded
    // plate, scuffed and sanded along the path behind the drives.
    for (let k=0;k<9;k++) art(steel,(1.08+1.13*k)*s,3.409,-21,.014,.009,7.6);
    const {z,depth}=deckHousing(s);
    box(oxide,s*3.6,4.69,z,2.45,2.56,depth);
    art(snow,s*3.6,6,z,2.53,0.09,depth+0.05);
    // One hooded strip per span. Its diffuser and the existing point
    // light share the same centre in plan.
    art(dark,6*s,2.947,-21,1.327,.119,.166);
    art(warm,6*s,2.875,-21,1.18,.036,.108);
    for (const t of sides) art(steel,6*s,2.921,-21+t*.079,1.33,.122,.009);
    light(6*s,2.56,-21,0xffb24c,32,8);
    cover(ice,16*s,-29.9,10,4.56,6.26);
    for (let j=0;j<4;j++) berg((13.3+j*1.8)*s,7.25,-35.91,1.4,2+j*0.54,1.59,j);
    winch(24*s,-15.44);
  }
  flight(-9.12,-10.6,Math.PI,3,6.5,{name:'Rib stair'});
  cover(teal,11.92,-12,8,2.6,1.62);
  prop('woodCrate',8.7,-13.57);
  prop('woodCrate',8.7,-14.93);
  // A dry machine hall provides a sheltered route through salvage equipment.
  const hall = new THREE.Box3(V(-20,-1,14),V(14,8,30));
  hall.userData = {chunk:'I0',fill:[0.135,0.11,0.086]};
  level.indoorVolumes.push(hall);
  const options = {doorFrame:steel,trim:steel,name:'Mill'};
  art('concreteFloor',-3,0,22,33.8,0.017,15.8);
  box('corrugated',-3,8,22,35,0.27,17,upper);
  art(snow,-3,8.16,22,35.1,0.12,17.1);
  for (const s of sides) {
    const x=-3+17*s, z=22+8*s;
    level.wall('corrugated',x,14,x,30,0,8,0.4,[opening(8,5.1)],options);
    const bays=s<0 ? [opening(11.6,4.16),opening(27.2,3.5)] : [];
    level.wall('containerBlue',-20,z,14,z,0,8,0.4,bays,options);
    art(white,-3,6.71,z,33.8,.094,.433);
    for (const k of [-18,-12.3,-5,4.93,12.28]) {
      art(oxide,k,3.97,z,0.52,8,0.68);
      art(safety,k,1.163,z,.524,.061,.692);
      art(steel,k,4.2,z,.55,.034,.74);
    }
    for (const q of [-16.5,-5,6.5]) {
      const v=22+4*s;
      if (s===1) art(dark,q,7.56,22,0.35,0.72,16);
      poleLamp(q,v,s>0);
    }
  }
  function poleLamp(x,z,cold) {
    pipe(steel,V(x,7.58,z),V(x,5.772,z),.014,6,trim);
    art(teal,x,5.777,z,1.536,.149,.226);
    art(cold?cool:warm,x,5.689,z,1.422,.039,.158);
    // Seat the source inside the 6 mm overlap of lens and housing.
    // An exposed point beneath the glass reflects in its own diffuser.
    light(x,5.705,z,cold?0x9adfff:0xffae63,52,11);
  }
  for (const x of [-10.4,4.8]) {
    // A monorail bridges the mill. Its lower flange carries the trolley
    // wheels on either side of the web. Leave the runway clear of ribs.
    art(safety,x,6.94,22,.026,.847,15.86);
    art(safety,x,7.362,22,.522,.034,15.87);
    art(safety,x,6.514,22,.592,.039,15.97);
    for (let i=0;i<6;i++) art(safety,x,7.075,15+i*2.63,.447,.549,.018);
    for (const t of sides) art(dark,x,6.594,22+t*7.482,.602,.192,.105);
    box(dark,x,5.78,22,2.15,1.2,1.79,{...upper,render:false});
    const shaft=(l,r,y,z,radius,m,n=10)=>pipe(m,V(x+l,y,z),V(x+r,y,z),radius,n,trim);
    art(steel,x,6.234,22,1.792,.046,1.425);
    for(const s of sides) {
      art(dark,x+s*.326,6.493,22,.035,.514,1.375);
      for(const t of sides) {
        const z=22+t*.491;
        shaft(s*.141,s*.289,6.643,z,.111,steel,12);
        shaft(s*.254,s*.367,6.643,z,.044,dark);
        shaft(s*.365,s*.386,6.643,z,.026,brass,6);
      }
      art(teal,x+s*.731,5.899,22,.274,.66,1.272);
      art(dark,x+s*.732,5.562,22,.315,.036,1.311);
      shaft(s*.863,s*.953,5.871,22,.251,steel,14);
      shaft(s*.947,s*.98,5.871,22,.184,dark,14);
      shaft(s*.97,s*1.024,5.871,22,.078,brass,8);
      shaft(s*.521,s*.56,5.871,22,.335,safety,16);
      for(const t of sides) {
        pipe(dark,V(x+s*.377,5.871,22+t*.273),V(x+s*.23,4.414,22+t*.19),.011,6,trim);
        art(safety,x+s*.234+t*.056,4.414,22,.018,.397,.448);
      }
      shaft(s*.181,s*.286,4.414,22,.191,dark,16);
      shaft(s*.106,s*.321,4.414,22,.049,steel,8);
    }
    shaft(-.612,.612,5.871,22,.274,dark,20);
    // The lower block carries both sheaves on a common pin.
    art(safety,x,4.323,22,.391,.278,.363);
    pipe(dark,V(x,4.212,22),V(x,3.969,22),.049,8,trim);
    const hook = new THREE.TorusGeometry(.162,.034,8,18,Math.PI*1.54);
    hook.rotateZ(Math.PI/2).translate(x,3.812,22);
    level.mesh(steel,hook,trim);
  }
  // Tyres pick up grit at the ends of the shipway and carry slush
  // through the west door. The power units block a straight crossing.
  const up=V(0,1,0);
  const mark=(key,x,z,w,h,spin=0)=>level.decalA(key,V(x,z>14 ? .0085 : .007,z),up,w,h,spin,{lift:.001});
  for(const [x,z] of [[-19.78,.44],[17.29,-.22],[-18.94,24.91]]) {
    for(const side of sides) for(const i of [0,1])
      mark('tyre',x+1.34*i,z+side*.64,1.34,.32);
  }
  mark('patch',-15,-2.54,2.19,1.24,.02);
  mark('patch',7,2.14,1.84,1.75,-.08);
  mark('crack',-13.62,-2.06,.83,.32,.45);
  mark('crack',6.35,3.31,.59,.25,1.09);
  // A 50 mm line encloses the working space on the control side of each unit.
  for(const [x,z] of powerUnits) {
    const s=-Math.sign(x);
    art(safety,x+1.80*s,.009,z,.05,.002,3.90);
    for(const a of sides) art(safety,x+1.33*s,.009,z+1.925*a,.89,.002,.05);
  }
  // Grease below the drum bearings and hairline cracks radiating
  // from the corners of the two heavily loaded machine bases.
  for(const [x,z,rate] of millDrums) {
    const s=Math.sign(rate);
    winch(x,z,s);
    mark(s>0?'oil0':'oil1',x-s*1.83,z+s*1.08,.61,.42,s*.24);
    mark('crack',x+s*2.48,z+s*1.19,s>0 ? .71 : .56,.24,s>0 ? -.43 : -.72);
  }
  level.rack(-13,26.94);
  for (const [x,z,,stock] of gearStores) {
    if(stock==='oil') mark('oil1',x+1.68,z+.24,.43,.32,1.08);
    cover(oxide,x,z,2.36,2.6,1.62,.28,stock==='fuel'?snow:steel);
    prop('barrel1',x+1.91,z);
    prop('jerrycan',x+1.79,z-0.86);
  }
  for (const [x,z,yaw,mat,y] of freightDecks) level.container(x,z,yaw,mat,y);
  fitDryDock(level,plate,{teal,oxide,safety,snow,ice,white});
  berthExterior(level,{snow,white,teal});
  for (const [x,z,y=0] of [[-27.6,-23],[24,-21],[0,-21,3.4],[0,-21],[0,-14],[0,0],[-9,-6],[9,6],[21,5.9],
    [-21,-5.9],[0,11],[-15,22],[11,22],[0,22],[-26,4],[23,18]]) level.patrolPoints.push(V(x,y,z));
  dressKeel(level,hoists,plate);
  const cliff = level.group.children.find(m=>m.name==='detail-stone');
  if (cliff) {
    // Axis changes in the detail UVs can isolate one triangle on a
    // curved ice face. Project contacts only onto connected panels.
    cliff.userData.minContactVertices = 4;
    frostFinish(cliff.material);
  }
  const fittings = level.group.children.find(m=>m.name==='detail-paint');
  if (fittings) saltFinish(fittings.material);
}
