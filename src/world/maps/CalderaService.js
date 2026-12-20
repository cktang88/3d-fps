// Local controls, pressure door names and service tags share the
// instrument atlas. All coordinates in the artwork use logical units.
import * as THREE from 'three';
import { ageSign, signPanel } from './Signage.js';

export const service = {
  cooling:0, hall:1, boiler:2,
  fan:13, return:14, cooler:15, feeder:16, caution:17,
  valve:21, chiller:22, hot:27,
};

// Interchangeable cases and engraved safety labels in metres. Keep the
// controls the same size on a freestanding cabinet and a large machine.
export const localControl = [.42,.46];
export const disconnect = [.226,.153];
export const voltageLabel = [.091,.071];

// Motor, return and refrigeration panels have the same weatherproof
// housing. Each controls something different and reads in its own units.
const stations = [
  ['EXTRACT FAN', '#4a6670', 'DRIVE', '42.0 Hz', 'MOTOR', '16.2 A', 'FAN', 'FILTER'],
  ['CONDENSATE', '#775145', 'LEVEL', '62 %', 'RETURN', '77 °C', 'PUMP A', 'PUMP B'],
  ['COOLING LOOP', '#355d68', 'SUPPLY', '14.0 °C', 'RETURN', '18.5 °C', 'DUTY', 'STANDBY'],
];

// Radius, projection and radial component of the normal at each section.
// The fourth component narrows the selector into a raised finger grip.
// Keep the flush cap inside its seal and the lens proud of its collar.
const sections = {
  isolator: [[1,0,1],[.96,.71,.8],[.82,1,0]],
  pilot: [[1,0,1],[.99,.62,.98],[.9,.84,.56],[.75,.86,.24],[.63,.96,.18],[.36,1,0]],
  flush: [[1,0,1],[.99,.55,.97],[.92,.89,.63],[.81,1,0],[.765,.85,-.8],[.74,.85,0]],
  selector: [[1,0,1],[.99,.265,.98],[.89,.385,0],[.86,.4,.92,.46],[.79,.91,.72,.4],[.71,1,0,.35]],
};
const autoAngle = Math.PI/4;

// Project the same artwork onto the fittings and the door, including the
// turns of the selector. The six operators stay in the panel's single draw.
export function servicePanel(w,h,parts) {
  const g=signPanel(w,h,parts.filter(part=>!part[5]));
  const pos=[...g.attributes.position.array], uv=[...g.attributes.uv.array];
  const normals=[...g.attributes.normal.array], index=[...g.index.array];
  for (const [x,y,du,dv,depth,n,shape='isolator'] of parts) {
    if (!n) continue;
    const u=x+du/2, v=1-y-dv/2, center=pos.length/3;
    const section=sections[shape], stride=section.length;
    const angle=shape==='selector'?autoAngle:0;
    const ca=Math.cos(angle), sa=Math.sin(angle);
    const point=(a,b,z,nx,ny,nz)=>{
      pos.push((a-.5)*w,(b-.5)*h,.009+z);
      uv.push(a,b);
      normals.push(nx,ny,nz);
    };
    point(u,v,depth*section.at(-1)[1],0,0,1);
    for(let i=0;i<n;i++) {
      const theta=2*Math.PI*i/n, c=Math.cos(theta), s=Math.sin(theta);
      for(const [r,z,radial,k=1] of section) {
        const dx=(ca*c*k+sa*s)*du/2, dy=(ca*s-sa*c*k)*dv/2;
        // The ellipse normal scales inversely with its two radii.
        const len=radial/Math.hypot(c,s*k);
        point(u+dx*r,v+dy*r,z*depth,(ca*c+sa*s*k)*len,(ca*s*k-sa*c)*len,
          Math.sqrt(1-radial*radial));
      }
      let a=center+1+stride*i, b=center+1+stride*((i+1)%n);
      for(let j=1;j<stride;j++,a++,b++) index.push(a,b,b+1, a,b+1,a+1);
      index.push(center,a,b);
    }
  }
  g.setIndex(index);
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  return g;
}

export function printService(c, cells, { rect, text, dot, line, rim, fade }) {
  const black = '#141d1f', white = '#f4efd8', relief = {};
  const start = (id, x, y, width, height, density=2) => {
    const panels = relief[id] = [];
    // Two logical units of bleed on all inserts. The higher density
    // operator panels are clipped to the same four-texel margin.
    const w=(width-4)*density+8, h=(height-4)*density+8;
    cells[id]=[x,y,w,h];
    c.save(); c.beginPath(); c.rect(x,y,w,h); c.clip();
    c.translate(x+4,y+4); c.scale(density,density); c.translate(-2,-2);
    return (u,v,a,b,...part) => panels.push([(u-2)/(width-4),(v-2)/(height-4),a/(width-4),b/(height-4),...part]);
  };
  // The remainder of the service sheet is printed at twice density.
  const finish = (id, material) => {
    const [,,w,h] = cells[id];
    ageSign(c,0,0,w/2,h/2,239+id,material);
    c.restore();
  };
  const collar = (u,v,r) => {
    const g = c.createLinearGradient(u-r,v-r,u+r,v+r);
    g.addColorStop(0,'#666d64');
    g.addColorStop(.26,'#b6bcae');
    g.addColorStop(.64,'#545b55');
    g.addColorStop(1,'#90938a');
    dot(u,v,r,g);
  };

  for (const [i,[title,color,upper,a,lower,b,pilot,aux]] of stations.entries()) {
    const id = service.fan+i;
    // 672 × 736 useful texels give 1.6 samples per mm on either axis.
    const raise = start(id,i*680,672,256,280,8/3);
    // A nominal 22 mm operator takes a 22.5 mm mounting hole.
    // The outer barrel is about 30 mm across on this family of fittings.
    const operator = (u,v,diameter,depth,kind) => {
      const size=diameter*252/420;
      raise(u-size/2,v-size/2,size,size,depth,20,kind);
    };
    fade(0,0,256,280,'#a7a99e','#c7c4ac','#999d93');
    rect(72,25,112,16,color);
    text(title,128,37,10,99,white);
    raise(72,25,112,16,.002);
    // The abrasion belongs to the painted case. The inset LCD and
    // wiping surfaces of the switches stay clear of paint chips.
    ageSign(c,0,0,256,280,239+id);
    rim(31,58,194,76);
    fade(38,65,180,62,'#101f1d','#21332c','#11211d');
    line(43,96,213,96,1,'#526758');
    for (const [j,key,value] of [[0,upper,a],[1,lower,b]]) {
      const y = 88+27*j;
      text(key,46,y,12,73,'#b4c7a8','mono','left');
      text(value,209,y,18,85,'#bfe0ad','mono','right');
    }
    raise(31,58,194,76,.011);
    // One green running pilot. The second circuit is in reserve.
    for (const [j,label] of [pilot,aux,'FAULT'].entries()) {
      const u=53+j*75;
      dot(u,158,9.7,'#1a1e1955'); dot(u,157,9.1,'#172224');
      collar(u,157,8.1); dot(u,157,7,'#181f1f');
      dot(u,157,6.1,['#60db85','#39413d','#63261e'][j]);
      dot(u-1.8,155.2,1.45,j?'#877965':'#cefeb1');
      text(label,u,178,8,53,black,'mono');
      operator(u,157,29.6,.011,'pilot');
    }
    line(18,193,238,193,1,'#626b64');
    for (const [j,label] of ['START','STOP','MODE'].entries()) {
      const u=53+j*75;
      dot(u,227.4,9.8,'#1a1e1959');
      dot(u,226,9.2,'#162322');
      collar(u,226,8.45);
      if (j===2) {
        dot(u,226,7.8,'#232e30');
        for(const [k,name] of ['HAND','OFF','AUTO'].entries()) {
          const t=(k-1)*autoAngle;
          line(u+10.4*Math.sin(t),226-10.4*Math.cos(t),
            u+13.1*Math.sin(t),226-13.1*Math.cos(t),.8,black);
          text(name,u+(k-1)*20, k===1?210:217,6.8,17,black);
        }
        c.save(); c.translate(u,226); c.rotate(autoAngle);
        rect(-3,-7.4,6,14.8,'#10181c');
        rect(-.82,-6.2,1.64,5.45,white);
        c.restore();
        operator(u,226,29.8,.0279,'selector');
      } else {
        // The painted cap sits 1.5 mm below the rolled edge.
        dot(u,226,7.3,'#151c1d');
        dot(u,226,6.6,j?'#bb422f':'#278157');
        line(u-1.7,223,u+1.7,223,.65,'#f6f0de70');
        operator(u,226,29.6,.010,'flush');
      }
      rect(u-17,243,34,13,'#6b706a');
      rect(u-16.5,243.5,33,12,'#263033');
      text(label,u,252.5,8.4,28,white,'mono');
    }
    c.restore();
  }

  // A manual isolator on a passive feeder door. The small amber sticker
  // also identifies the supply side of a closed service cupboard.
  const raised = start(service.feeder,0,1416,256,174);
  rect(0,0,256,174,'#bcc1b7');
  rect(13,13,230,28,'#394746'); text('MOTOR SUPPLY',128,33,17,209,white);
  rect(22,56,97,92,'#d4a634');
  dot(70,105,38,'#44281491'); dot(70,102,36,'#642c21'); dot(70,102,31,'#902215');
  rect(57,62,26,78,'#6b1e13'); rect(60,62,20,78,'#bb3621'); rect(66,64,8,17,white);
  raised(22,56,97,92,.008);
  raised(35,67,70,70,.019,24);
  raised(57,62,26,78,.042);
  text('I   ON',180,81,16,88,black,'mono');
  text('O  OFF',180,107,16,88,black,'mono');
  text('400 V AC',180,137,15,98,black,'mono');
  finish(service.feeder);
  // Small adhesive labels are flat against their cabinet doors.
  start(service.caution,512,1416,128,100);
  rect(0,0,128,100,'#dcb943'); rect(4,4,120,92,'#2d3031'); rect(7,7,114,86,'#e6ba3b');
  c.fillStyle=black; c.beginPath();
  c.moveTo(64,12); c.lineTo(34,67); c.lineTo(94,67); c.closePath(); c.fill();
  c.fillStyle=white; c.beginPath();
  c.moveTo(65,26); c.lineTo(54,47); c.lineTo(64,47);
  c.lineTo(61,62); c.lineTo(74,41); c.lineTo(64,41); c.closePath(); c.fill();
  text('400 V',64,87,18,107,black,'mono');
  finish(service.caution,'tape');
  for (let i=0; i<4; i++) {
    const id=service.chiller+i;
    start(id,512+128*(i%2),1616+72*Math.floor(i/2),64,36);
    rect(0,0,64,36,'#d0c9ae');
    text('CH0'+(i+1),32,24,16,52,black,'mono');
    finish(id,'tape');
  }
  // Plain room names belong only on the three pressure locks.
  // At 320 × 76 mm the capitals are about 30 mm high.
  for(const [id,label] of [
    [service.cooling,'COOLING BAY'],[service.hall,'TURBINE HALL'],[service.boiler,'BOILER HOUSE'],
  ]) {
    start(id,768,1416+id*96,192,48);
    fade(0,0,192,48,'#c4c1b3','#d7d5c8','#c6c5b6');
    text(label,96,32,23,163,'#1d282a');
    finish(id,'enamel');
  }
  start(service.valve,1152,1416,128,30);
  rect(0,0,128,30,'#bcb9a9');
  text('ISOLATION',64,21,13,105,black);
  finish(service.valve);
  start(service.hot,1152,1476,256,38); rect(0,0,256,38,'#e2c35a');
  text('HOT RETURN',128,27,23,218,black,'mono'); finish(service.hot,'tape');
  return relief;
}
