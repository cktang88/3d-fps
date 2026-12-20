import * as THREE from 'three';
import { crewFinish, frostFinish, saltFinish, shipwayFinish, treadFinish } from './KeelWeather.js';
import { ageSign, signMaterial, signPanel } from './Signage.js';
import { dressKeel, sculpt } from './KeelDetail.js';
import { berthGates, deckHousing, fitDryDock, freightDecks, millDrums, screenDepth, screenZ, yardBox } from './KeelLanes.js';
import { equipmentLabels, gateTurns, gearStores, yardSheetHeight } from './KeelOperations.js';
import { berthExterior, berthPitch } from './KeelBerths.js';

const V = (x,y,z) => new THREE.Vector3(x,y,z);
const trim = { collide: false, map: false, nav: false, cast: false };
const upper = { map: false, nav: false };
const sides = [-1,1];
const half = Math.PI / 2;
const face = s => s > 0 ? 0 : Math.PI;
const steel = 'steel', dark = 'metalDark', warm = 'light', cool = 'lightCool';

// Yard plates, hull numbers and inspection stickers share one draw per zone.
function plates(level) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = yardSheetHeight;
  const ctx = c.getContext('2d');
  const ink = '#1a303a', white = '#ebe7d6', orange = '#e7ac45';
  const fill = (m,x,y,w,h) => { ctx.fillStyle = m; ctx.fillRect(x,y,w,h); };
  const text = (m,str,x,y,size,w,face='Arial, sans-serif') => {
    ctx.fillStyle=m; ctx.font='bold '+size+'px '+face; ctx.fillText(str,x,y,w);
  };
  const signs = [
    ['KEEL','MARINE SALVAGE'],['RIGGING','CRANE OPERATIONS'],['CUT','HULL SECTION'],
    ['PORT','CREW BERTH'],['STBD','CREW BERTH'],['ICEWAY','UPPER DECK'],['RIBS','SHIPWAY'],
    ['MILL','MACHINE HALL'],['SHEAR','HULL SECTION'],['HAUL','MOORING WINCH'],
    ['STOP','CHECK OVERHEAD CLEARANCE'],['CAUTION','FALL HAZARD  /  KEEP OFF RAIL'],
    ['FUEL','DIESEL STORAGE'],['POWER','ELECTRICAL EQUIPMENT'],['DRY BAY','REPAIR BERTH'],['LIFT','DECK HOIST'],
  ];
  signs.forEach(([name,caption],i) => {
    const y=(i%8)*128, x=i<8?0:512, no=String(i+1).padStart(2,'0');
    ctx.save(); ctx.translate(x,y);
    fill(ink,0,0,512,128);
    if (i>=10 && i<=13) {
      // Hazard symbols and statutory wording occupy the same yellow
      // panels as before. Move inventory numbers to the small asset line.
      fill(orange,5,5,502,118); fill(ink,117,15,2,98);
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.moveTo(62,17); ctx.lineTo(108,100); ctx.lineTo(16,100); ctx.fill();
      ctx.fillStyle=orange;
      ctx.beginPath(); ctx.moveTo(62,30); ctx.lineTo(97,94); ctx.lineTo(27,94); ctx.fill();
      if (i===12) {
        // Flame rising from the baseline of the pictogram.
        ctx.fillStyle=ink; ctx.beginPath(); ctx.moveTo(53,83);
        ctx.bezierCurveTo(39,71,60,61,58,49);
        ctx.bezierCurveTo(68,54,62,63,68,65);
        ctx.bezierCurveTo(72,62,72,59,71,55);
        ctx.bezierCurveTo(85,74,78,80,70,83);
        ctx.bezierCurveTo(71,77,66,74,63,68);
        ctx.bezierCurveTo(62,76,54,78,58,83); ctx.fill();
        fill(ink,43,85,39,3);
      } else if(i===13) {
        ctx.fillStyle=ink; ctx.beginPath(); ctx.moveTo(61,46);
        for(const [u,v] of [[71,46],[63,63],[75,63],[54,89],[60,69],[50,69]]) ctx.lineTo(u,v);
        ctx.fill();
      } else text(ink,'!',54,88,53,17);
      text(ink,name,133,83,79,i===12?205:332);
      fill(ink,132,91,354,22); text(white,caption,139,108,16,276);
      text(orange,'YD-'+no,427,108,13,54,'monospace');
      if(i===12) {
        fill('#9f3d23',346,23,135,58);
        text(white,'NO OPEN',357,48,21,114);
        text(white,'FLAMES',358,72,24,114);
      }
    } else if(i===9) {
      // Manufacturer's plate, separate from the yard wayfinding system.
      fill('#b2b1a5',5,5,502,118); fill(ink,8,8,496,112);
      text(white,name,27,83,80,210); text(orange,caption,28,106,19,199);
      fill('#c8c5b3',243,16,244,96);
      ['TYPE','LINE PULL','MAX SPEED','MODEL'].forEach((key,k)=>{
        const v=17+k*24;
        fill(ink,243,v-1,244,1); fill(ink,353,v,1,24);
        text(ink,key,250,v+17,13,96);
        text(ink,[no,'160 kN','18 rpm','KS-74068'][k],365,v+18,17,109,'monospace');
      });
    } else {
      fill(white,9,9,494,110); fill(ink,12,12,488,104);
      text(white,name,29,86,85,325);
      text('#dfbc83',caption,31,107,15,290,'monospace');
      fill(white,368,14,130,100);
      text(ink,no,382,89,76,99,'monospace');
      text(ink,'DOCK YARD',395,107,13,76);
    }
    ageSign(ctx,0,0,512,128,848+i,'salt');
    ctx.restore();
  });
  // One extra row of square and half-width cells serves both berths.
  for (const i of [0,1]) {
    const x=i*128;
    fill(i?'#1e5268':'#933e2b',x,1024,128,128);
    text(white,i?'B':'A',x+24,1123,103,82);
    text(white,i?'STBD':'PORT',x+39,1141,15,52,'monospace');
    ageSign(ctx,x,1024,128,128,811+i,'salt');
    const col=256+i*192;
    fill('#e2dac5',col,1024,192,128);
    text(ink,'MAINTENANCE NOTICE',col+9,1046,16,174);
    fill(ink,col+9,1051,173,2);
    text(ink,i?'ICEWAY 06    /    DECK':'MILL 08    /    MACHINE HALL',col+10,1068,12,171);
    text(ink,i?'Heater cable   /   inspect':'Trap and valve   /   inspect',col+10,1089,11,158);
    text(ink,i?'Clear drains   /   verify':'Steam return   /   test',col+10,1106,11,158);
    fill('#842c20',col+9,1114,173,19);
    text(white,'SHIFT  02    06:00 - 14:00',col+16,1128,13,154,'monospace');
    ageSign(ctx,col,1024,192,128,814+i,'paper');
  }
  fill('#254f65',640,1024,128,128);
  text(white,'FROST',656,1076,30,96);
  text(white,'R-404A',655,1119,34,98,'monospace');
  ageSign(ctx,640,1024,128,128,721,'salt');
  for(const i of [0,1]) {
    fill(orange,768,1024+i*64,256,64);
    text(ink,i?'ICEWAY  >':'<  STEAM  >',788,1071+i*64,43,215);
    ageSign(ctx,768,1024+i*64,256,64,721+i,'salt');
  }
  const regions = equipmentLabels(ctx,fill,text);
  const atlas = signMaterial(c,'shipyard',0.12,0.66);
  const extra=[[0,1024,128,128],[128,1024,128,128],[256,1024,192,128],[448,1024,192,128],
    [640,1024,128,128],[768,1024,256,64],[768,1088,256,64]];
  return (id,x,y,z,w,a=0) => {
    const region=regions[id] ?? extra[id-16] ?? (signs[id] && [id<8?0:512,(id%8)*128,512,128]);
    if (!region) throw Error('Unknown yard marking '+id);
    const [u,v,width,height]=region;
    const g = signPanel(w,w*height/width), uv = g.attributes.uv;
    for (let i=0;i<uv.count;i++) uv.setXY(i,(u+2+uv.getX(i)*(width-4))/c.width,
      1-(v+2+(1-uv.getY(i))*(height-4))/c.height);
    level.mesh(atlas,g.rotateY(a).translate(x,y,z),trim);
  };
}

export function build(level) {
  const plate = plates(level), box = level.box.bind(level), beam = level.beam.bind(level);
  const prop = level.prop.bind(level), pipe = level.cyl.bind(level), light = level.interiorLight.bind(level);
  const art = (m,x,y,z,w,h,d) => box(m,x,y,z,w,h,d,trim);
  const solid = (m,x,z,w,h,d) => box(m,x,h/2,z,w,h,d);
  const opening = (at,w) => ({ at,w,y0:0,y1:4.2 });
  const paint = (name,color,metalness=0.22,roughness=0.6,source='steel') => {
    const rusty = name === 'oxide' || name === 'polar';
    const base = level.mats.get(rusty ? 'containerRed' : source);
    const enamel = source === 'steel';
    const mat = new THREE.MeshStandardMaterial({
      name, color: rusty ? new THREE.Color(0xfffcf7) : new THREE.Color(color).multiplyScalar(enamel ? 1.91 : 1),
      map: enamel ? base.map : null, normalMap: base.normalMap,
      roughnessMap: base.roughnessMap, roughness, metalness, normalScale: new THREE.Vector2(1.25,1.25),
    });
    level.mats.surfaceOf.set(mat, metalness ? 'metal' : 'dirt');
    level.mats.applyUnify(mat, { grime:0.49, wet:0.44, contact:0.92, streaks:0.8, rmin:0.23, sat:0.95,
      wear: rusty || name==='hoist', paint: rusty ? color : undefined, ribs: rusty ? base.userData.unify?.ribs : undefined });
    if (!enamel) frostFinish(mat,name==='snow');
    else if (rusty || name==='hoist') saltFinish(mat, rusty);
    return mat;
  };
  const snow = paint('snow',0xe5f9ff,0,0.95,'concreteFloor');
  const ice = paint('glacier',0x739cbb,0,0.29,'ground');
  const teal = paint('polar',0x297599), oxide = paint('oxide',0xeb542e);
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
    art(safety,x,h-0.27,z,w+0.036,0.09,d+0.036);
    for (const s of sides) art(steel,x+w*0.4*s,h/2,z,0.09,h-0.04,d+0.07);
    level.blob(x,z,w+1.65,d+1.65);
  }
  function winch(x,z,flip=1) {
    const mill = z>17;
    // One data plate per machine. Face the mill aisle or the open
    // rigging yard, clear of the bulkheads behind the outdoor winches.
    const aisle = mill ? Math.sign(22-z) : z < -14 ? 1 : Math.sign(z);
    // The indoor drums turn inside a recessed steel tray. Keep the solid
    // case and drum proxies intact for traversal, cover and the minimap.
    box(teal,x,0.75,z,4.4,1.5,2,{render:!mill});
    art(dark,x,0.2,z,4.5,0.34,2.1);
    box(dark,x,2.15,z,3.2,1.19,1.18,{render:!mill});
    if (mill) {
      const casing = { ...trim, cast:true };
      box(teal,x,0.52,z,4.4,1.04,2,casing);
      box(dark,x,1.056,z,3.2,0.032,1.72,casing);
      // 3.66 × 1.72 m opening, clearing the flange rims and rotating spokes.
      for (const s of sides) {
        box(teal,x+s*2.015,1.27,z,0.37,0.46,2,casing);
        box(teal,x,1.27,z+s*0.93,3.66,0.46,0.14,casing);
        // Return the steel lip over the inner faces without touching the spokes.
        art(steel,x+s*2.06,1.5,z,0.48,0.17,2.14);
        art(steel,x,1.5,z+s*0.955,3.64,0.17,0.23);
      }
      pipe(steel,V(x-2.1,2.18,z),V(x+2.1,2.18,z),0.46,16,trim);
      pipe(steel,V(x-1.48,2.18,z),V(x+1.48,2.18,z),0.675,32,trim);
    } else {
      art(steel,x,1.5,z,4.6,0.17,2.14);
      pipe(steel,V(x-2.1,2.18,z),V(x+2.1,2.18,z),0.68,16,trim);
    }
    for (let i=-10;i<=10;i++) {
      if (mill && Math.abs(i)<10) continue; // only the two end collars remain fixed
      pipe('cable',V(x+i*0.13,2.18,z),V(x+i*0.13+0.091,2.18,z),0.73,16,trim);
    }
    for (const s of sides) {
      const u = x+s*1.6;
      pipe(safety,V(u-0.12,2.18,z),V(u+0.12,2.18,z),0.96,20,trim);
      pipe(dark,V(u-0.145,2.18,z),V(u+0.145,2.18,z),0.81,20,trim);
      art(oxide,x+s*1.99,1.92,z,0.25,0.86,1.25);
      art(safety,x+s*1.99,1.27,z,0.28,0.12,2.05);
      if (s===aisle) plate(9,x,.974,z+1.018*s,1.74,face(s));
      const end = x + s * 2.12;
      const disc = (mat,y,offset,r,depth,count=14) =>
        pipe(mat,V(end+s*offset,y,z),V(end+s*(offset+depth),y,z),r,count,trim);
      disc(steel,2.18,-0.19,0.49,0.19);
      disc(dark,2.18,0,0.4,0.048);
      disc(brass,2.18,0.045,0.25,0.064,8);
      disc(steel,2.18,0.106,0.17,0.047,8);
      for (let i=0;i<8;i++) {
        const v = z+Math.sin(i*Math.PI/4)*0.325, y = 2.18+Math.cos(i*Math.PI/4)*0.325;
        pipe(white,V(end+s*0.04,y,v),V(end+s*0.095,y,v),0.035,6,trim);
      }
      art(steel,x+2.21*s,0.91,z,0.05,0.92,1.62);
      art(teal,x+2.24*s,0.91,z,0.03,0.87,1.54);
      for (let i=0;i<4;i++) art(dark,x+2.26*s,0.57+i*0.081,z+0.12*s,0.04,0.05,1.04);
      // The feed enters at the motor end. The opposite end supports
      // the idler bearing and has a ventilated, closed service cover.
      if (s===Math.sign(x)) {
        plate(13,x+2.28*s,1.11,z+0.12*s,0.75,s*half);
        art(dark,x+2.266*s,0.9,z-0.56*s,0.052,0.59,0.162);
        for (let i=0;i<3;i++) {
          const y=.71+i*.19, cz=z-.56*s;
          pipe(steel,V(x+2.282*s,y,cz),V(x+2.329*s,y,cz),.059,8,trim);
          pipe([teal,brass,oxide][i],V(x+2.327*s,y,cz),V(x+2.36*s,y,cz),.045,8,trim);
        }
      }
      for (let i=0;i<6;i++) art(dark,x+1.53*flip,0.58+i*0.105,z+1.02*s,0.63,0.052,0.04);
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
      art(safety,u,8.34,z,0.68,0.23,1.03);
      for (let k=1;k<h-1;k+=2.5) {
        art(dark,u,k,z,0.65,0.19,1);
        // Opposing diagonals mount on opposite sides of each upright.
        const faceZ=z+t*0.11;
        beam(safety,V(x+t*1.2,k,faceZ),V(x-t*1.2,k+2.5,faceZ),0.14,0.15);
      }
    }
    box(oxide,x,h,z,4.2,2.74,3.68,upper);
    art(dark,x,h+0.12,z,4.31,1.23,3.71);
    for (const t of sides) art(steel,x+t*1.48,h+0.15,z,0.12,1.43,3.78);
    art(snow,x,h+1.45,z,4.39,0.17,3.92);
    const top = V(x,h+6.1,z), end = V(x+13*s,h+4,z-1.6);
    beam(teal,V(x,h,z),top,0.36,0.39);
    beam(safety,V(x-5*s,h+1.58,z),end,0.64,0.68);
    pipe(dark,top,end,0.067,8,trim);
    pipe(dark,top,V(x-5*s,h+1.58,z),0.064,8,trim);
    for (const t of sides) for (let k=0;k<=10;k++) {
      const p = V(x-5*s,h+1.58,z).lerp(end,k/11);
      const q = V(x-5*s,h+1.58,z).lerp(end,(k+1)/11);
      beam(safety,p.add(V(0,t*0.69,t*0.065)),q.add(V(0,-t*0.69,t*0.065)),0.11,0.13);
    }
    for (const t of sides) beam(oxide,V(x-5*s,h+1.58+t*0.69,z),end.clone().add(V(0,t*0.69,0)),0.18,0.13);
    hoists.push(end);
    art(warm,x,h+6.25,z,0.19,0.18,0.21);
  }

  box(snow,0,-0.4,0,90,0.8,68,{baseGround:true, map:false,uv:3.5});
  const berthSlab = crewFinish(level);
  const tread = treadFinish(level);
  // Crushed frost, rails and a dark shipway beneath the rib arches.
  art(shipwayFinish(level),0,0,0,42,0.014,16);
  for (const s of sides) {
    // Seat the outer six metres beyond the last sleeper in the snow.
    art(steel,0,0.020,s*4.5,48,0.046,0.12);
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
      { name:'Crew room', doorFrame:safety });
    level.rainShelter(box('corrugated',40.68*s,5.32,0,7.64,0.25,24.38,upper));
    art(berthSlab,40.68*s,0,0,7.58,0.018,24.36);
    art(teal,44.45*s,1.07,0,0.145,2.18,24.32);
    art(white,44.41*s,2.13,0,0.157,0.17,24.28);
    art(dark,44.39*s,0.17,0,0.19,0.33,24.39);
    plate(s<0?3:4,44.36*s,1.37,0,3.47,-s*half);
    for (let i=-2;i<=2;i++) {
      const z=i*berthPitch;
      art(steel,40.68*s,4.97,z,7.65,0.5,0.17);
      art(dark,40.68*s,4.71,z,7.66,0.085,0.32);
      art(steel,44.32*s,2.32,z+1.97,0.21,4.67,0.14);
      art(teal,40.79*s,4.59,z,3.61,0.21,0.41);
      art(i===0?cool:warm,40.79*s,4.47,z,3.44,0.076,0.32);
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
        art(warm,35.04*s,4.77,q+t*3.29,0.2,0.15,2.76);
      }
      // The header identifies the gate. The turn panel on its opposite
      // screen gives both onward routes before the traveler reaches the wall.
      plate(z<0?1:8,x-s*0.82,2.41,q,2.83,-s*half);
      for (let j=-2;j<=2;j++) art(dark,x-s*0.826,0.87+j*0.103,q,0.04,0.054,2.72);
      plate(gateTurns(s,z).join('-'),x+s*.815,1.87,Math.sign(z)*6.64,1.704,s*half);
      plate(z<0?5:7,37.16*s,4.19,z,2.41,s*half);
      for (const t of sides) {
        art(safety,38.03*s,0.012,z+1.82*t,2.26,0.005,0.11);
        for (let i=0;i<4;i++)
          art(white,(37.37+i*0.63)*s,0.013,z+t*1.55,0.34,0.006,0.084);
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
        const a=V(x,3.64,z), b=V(x,7.52,10.38*t), c=V(x,10.86,10.88*t);
        beam(oxide,a,b,0.75,0.8); beam(oxide,b,c,0.75,0.8);
        beam(steel,V(x,3.45,z-t*0.48),V(x,7.17,9.79*t),0.83,0.13);
        art(white,x,10.65,10.9*t,0.94,0.49,0.98);
        for (const y of [1,2.34,3.6]) art(dark,x,y,z,1.02,0.15,1.21);
      }
      if (i===3.6 || i===18) {
        art(oxide,x,10.55,0,0.84,0.61,22);
        for (const t of sides) {
          beam(dark,V(x,8.1,10.4*t),V(x,10.52,t*6),0.31,0.34);
          art(warm,x,10.22,4*t,0.56,0.14,1.6);
        }
      }
    }
    // One continuous sheet and four stringers across the four rib bays.
    art('containerRed',10.8*s,6.88,9.94*s,19.2,6.4,0.33);
    for (let k=0;k<4;k++) art(steel,10.8*s,k*1.42+4.55,9.74*s,19.1,0.085,0.13);
    art(oxide,11*s,10.54,10.78*s,15.3,0.56,0.86);
    art(snow,11*s,10.87,10.78*s,15.37,0.1,0.91);
    plate(s>0?0:1,10.78*s,8,9.65*s,7.36,face(-s));
    for (const t of sides) level.wire(V(s*3.6,10.12,t*7.2),V(s*18,10.12,t*7.2),1.88,0.047);
    // Cropped armor panels make a diagonal gateway into the hull.
    cover('containerRed',6*s,-4.27*s,1.2,4,8.45,0.32);
    cover(oxide,10.24*s,-1.28*s,7.4,3,1.06);
    for (const t of sides) {
      const z=-1.28*s+t*0.55;
      plate(s<0?2:8,10.15*s,1.74,z,2.7,face(t));
      level.decalA('leak1',V(12.5*s,1.49,z),V(0,0,t),1.83,2.94);
      level.decalA('tape',V(10.14*s,0.55,z),V(0,0,t),4.54,0.27);
      for (let k=0;k<2;k++) {
        const x=(7.97+4.52*k)*s;
        art(steel,x,1.67,z,1,1.17,0.075);
        for (let j=0;j<6;j++) art(dark,x,1.29+j*0.15,z,0.91,0.094,0.088);
        for (const a of sides) art(brass,x+a*0.38,2.17,z,0.061,0.057,0.093);
      }
    }
    cover(teal,16*s,-4.96*s,1.42,1.34,3.99);
    prop('generator',13.5*s,-4.93*s);
    prop('barrel1',12*s,-5.9*s);
    prop('barrel2',11.5*s,-4.6*s);
    cover(tread,4.51*s,4.54*s,4.9,1.14,1.74);
    prop('crate',5.31*s,4.44*s,0.15,{y:1.19,mount:true,scale:0.75});
    tower(24.9*s,-7*s,s>0?16:14,-s);
    level.container(...yardBox(s));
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
    // A folded replaceable nosing. The leading bevel catches light
    // from above. The back lip returns into the gripped walking face.
    for(let i=0;i<count;i++) {
      const depth=(i===0 || i===count-1) ? .119 : .061;
      const g=new THREE.PlaneGeometry(width-.18,1,1,4);
      const section=[[-.006,-.051],[-.006,.001],[.002,.008],[depth,.008],[depth+.003,-.001]];
      for(const [row,[u,v]] of section.entries()) for(let k=0;k<2;k++) {
        const j=row*2+k, side=g.attributes.position.getX(j);
        g.attributes.position.setXYZ(j,side,v,u);
        g.attributes.uv.setXY(j,.5*side+.29*i,.5*(row===4 ? depth+.018 : v+u)+.1*i);
      }
      g.computeVertexNormals();
      const along=i*run/count;
      level.mesh(safety,g.rotateY(yaw).translate(x+along*Math.sin(yaw),
        rise*(i+1)/count,z+along*Math.cos(yaw)),trim);
    }
  }
  level.rainShelter(box(teal,0,3.2,-21,22,0.4,7.8));
  art(snow,0,3.4,-21,21.94,0.018,7.74);
  // Seen while turning out of the narrow ice passage. Direct a
  // player on foot through the gap to the lower rib yard.
  plate(6,0,3.196,-24.908,1.326,Math.PI);
  for (const t of sides) art(steel,0,2.99,-21+t*3.67,21.66,0.22,0.38);
  for (const s of sides) {
    flight(19.5*s,-21,-s*half,5.8,8.5,{name:'Top deck'});
    for (const t of sides) {
      const z=-21+t*3.67;
      for (const x of [4.2,9.9]) {
        cover(oxide,s*x,z,1.1,3.08,0.95,.28,null);
      }
      box(teal,s*4.4,3.94,z,6.2,1.08,0.34);
      art(safety,s*4.4,4.46,z,6.32,0.13,0.38);
      for (const j of [2.36,6.44]) art(steel,s*j,3.95,z,0.145,1,0.407);
      for (const a of sides) {
        // From the rib yard the upper route is visible on both sides
        // of the opening. On the far side only the ice faces the rail.
        if(a!==t) plate(11,5.246*s,4.061,z+.179*a,1.29,face(a));
        else if(t>0) plate(5,4.4*s,4.005,z+.179*a,2.14,face(a));
        level.decalA('tape',V(4.4*s,3.57,z+0.186*a),V(0,0,a),5.68,0.16);
        for (const j of [2.36,6.44]) {
          for (const y of [3.76,4.21]) pipe(brass,V(j*s,y,z+0.2*a),V(j*s,y,z+0.23*a),0.042,6,trim);
        }
      }
    }
    // The slipway has asphalt patch repairs. The deck is welded
    // plate, scuffed and sanded along the path behind the drives.
    for (let k=0;k<9;k++) art(steel,(1.08+1.13*k)*s,3.415,-21,0.037,0.017,7.6);
    const {z,depth}=deckHousing(s);
    box(oxide,s*3.6,4.69,z,2.45,2.56,depth);
    art(snow,s*3.6,6,z,2.53,0.09,depth+0.05);
    plate(15,s*3.6,5.17,z+(depth/2+.012)*s,1.46,face(s));
    // One hooded strip per span. Its diffuser and the existing point
    // light share the same centre in plan.
    art(dark,6*s,2.92,-21,2.34,.16,.47);
    art(warm,6*s,2.839,-21,2.12,.045,.302);
    for (const t of sides) art(steel,6*s,2.913,-21+t*.215,2.37,.206,.042);
    light(6*s,2.56,-21,0xffb24c,32,8);
    cover(ice,16*s,-29.9,10,4.56,6.26);
    for (let j=0;j<4;j++) berg((13.3+j*1.8)*s,7.25,-35.91,1.4,2+j*0.54,1.59,j);
    winch(24*s,-15.44);
  }
  flight(-9.12,-10.6,Math.PI,3,6.5,{rail:true,name:'Rib stair'});
  cover(teal,11.92,-12,8,2.6,1.62);
  prop('woodCrate',8.7,-13.57);
  prop('woodCrate',8.7,-14.93);
  // A dry machine hall provides a sheltered route through salvage equipment.
  const hall = new THREE.Box3(V(-20,-1,14),V(14,8,30));
  hall.userData = {chunk:'I0',fill:[0.135,0.11,0.086]};
  level.indoorVolumes.push(hall);
  const options = {doorFrame:safety,trim:steel,name:'Mill'};
  art('concreteFloor',-3,0,22,33.8,0.017,15.8);
  box('corrugated',-3,8,22,35,0.27,17,upper);
  art(snow,-3,8.16,22,35.1,0.12,17.1);
  for (const s of sides) {
    const x=-3+17*s, z=22+8*s;
    level.wall('corrugated',x,14,x,30,0,8,0.4,[opening(8,5.1)],options);
    const bays=s<0 ? [opening(11.6,4.16),opening(27.2,3.5)] : [];
    level.wall('containerBlue',-20,z,14,z,0,8,0.4,bays,options);
    for (const t of sides) {
      // From the eastern opening the western trolley lies across the
      // opposite door. Keep the two boards to either side of the pulley.
      const westInside = s < 0 && t > 0;
      if (westInside) {
        plate(10,x+0.22,5.42,19.31,4.52,half);
        plate(14,x+0.22,5.42,24.69,4.52,half);
      } else if(s===t) {
        // The transfer canopies at both ends meet the hall at 4.92 m.
        // Mount the signs on the lintels below them, clear of the door.
        art(dark,x+.485*s,4.448,22,.156,.471,1.672);
        plate(s>0?7:10,x+.567*s,4.444,22,1.607,s*half);
      } else plate(7,x-.22,5.42,22,4.12,-half);
      // The back of the repair bay adjoins the closed stores.
      if(s<0 || t<0) plate(s>0?14:1,0,5.39,z+t*0.22,4.18,face(t));
    }
    art(white,-3,6.71,z,33.8,0.67,0.49);
    for (const k of [-18,-12.3,-5,4.93,12.28]) {
      art(oxide,k,3.97,z,0.52,8,0.68);
      art(safety,k,1.3,z,0.57,0.23,0.71);
      art(steel,k,4.2,z,.55,.13,.74);
    }
    for (const q of [-16.5,-5,6.5]) {
      const v=22+4*s;
      if (s===1) art(dark,q,7.56,22,0.35,0.72,16);
      poleLamp(q,v);
      light(q,5.66,v,s>0?0x9adfff:0xffae63,52,11);
    }
  }
  function poleLamp(x,z) {
    pipe(steel,V(x,7.58,z),V(x,5.88,z),0.046,6,trim);
    art(teal,x,5.84,z,2.59,0.28,0.65);
    art(warm,x,5.67,z,2.42,0.09,0.5);
  }
  for (const x of [-10.4,4.8]) {
    art(safety,x,6.94,22,0.48,0.86,15.8);
    art(safety,x,6.56,22,0.79,0.13,16);
    for (let i=0;i<6;i++) art(dark,x,6.94,15+i*2.63,0.49,0.69,0.23);
    box(dark,x,5.78,22,2.15,1.2,1.79,upper);
    for (const s of sides) pipe(dark,V(x+s*0.74,5.89,22),V(x+s*0.37,4.51,22),0.059,6,trim);
    art(safety,x,4.42,22,1,0.58,0.86);
    for (const t of sides) {
      const a=22+0.45*t;
      level.decalA('tape',V(x,4.42,a),V(0,0,t),0.94,0.24);
      art(steel,x+t*0.39,4.41,22,0.088,0.65,0.95);
      pipe(steel,V(x+t*0.8,5.78,22-0.97),V(x+t*0.8,5.78,22+0.97),0.36,12,trim);
    }
    pipe(dark,V(x,4.18,22),V(x,3.98,22),0.08,8,trim);
    const hook = new THREE.TorusGeometry(0.204,0.058,6,12,Math.PI*1.54);
    hook.rotateZ(Math.PI/2).translate(x,3.79,22);
    level.mesh(steel,hook,trim);
  }
  // Cracked concrete, fork tracks and faded markings around the dry bay.
  const up=V(0,1,0);
  for (const s of sides) {
    for (const z of [0,22]) {
      const y=z?0.013:0.01;
      for (let i=-2;i<=2;i++) {
        const x=i*7.2-(z?3:0);
        level.decalA('tyre',V(x,y,z+0.94*s),up,7.25,0.9);
        level.decalA('crack',V(x+1.1*s,y,z+4.7*s),up,3.45,1.4,Math.sin(x));
      }
      // Saw-cut asphalt repairs on the yard. The dry-bay hall is a power-floated
      // slab: it collects drips from the machines instead.
      for (const x of [-15,-8,0,9]) {
        if (z) level.decalA('oil'+(x<0?1:0),V(x,y,z+2.6*s),up,1.7,1.25,Math.cos(x));
        else level.decalA('patch',V(x,y,z+2.6*s),up,4.2,2.7,Math.cos(x));
      }
    }
    for (let k=0;k<21;k++) art(safety,-19+k*1.6,0.012,22+s*1.91,0.96,0.005,0.094);
    for (const x of [-19.4,13.4]) level.decalA('tape',V(x,0.016,22+s*1.18),up,2.29,0.38,half);
  }
  for (const [x,z] of [[-6,19.1],[5.2,25],[11,18],[-12,25],[-25,-15],[12,-6],[-4,4]]) {
    level.decalA('oil0',V(x,0.013,z),up,2.72,2.22,x);
    level.decalA('oil1',V(x+1,0.014,z+0.35),up,1.32,1.52,z);
  }
  for(const [x,z,rate] of millDrums) winch(x,z,Math.sign(rate));
  level.rack(-13,26.94);
  for (const [x,z,,stock] of gearStores) {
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
