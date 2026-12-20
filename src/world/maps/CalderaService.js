// Local controls, pressure door names and service tags. These cells share the existing
// enamel atlas. Leave the 2× instrument dials to the machine operators.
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

// Keep the printed face, switch guards and caps in the same atlas and
// draw. A pilot lens has a short black barrel with a rolled edge. Match
// the UV of the panel directly behind each lens so no paper shows at the
// sides. The last field selects a round fitting by its segment count.
export function servicePanel(w,h,parts) {
  const g=signPanel(w,h,parts.filter(part=>!part[5]));
  const pos=[...g.attributes.position.array], uv=[...g.attributes.uv.array];
  const normals=[...g.attributes.normal.array], index=[...g.index.array];
  for (const [x,y,du,dv,depth,n] of parts) {
    if (!n) continue;
    const u=x+du/2, v=1-y-dv/2, center=pos.length/3;
    const point=(a,b,z,nx,ny,nz)=>{
      pos.push((a-.5)*w,(b-.5)*h,.009+z);
      uv.push(a,b);
      normals.push(nx,ny,nz);
    };
    point(u,v,depth,0,0,1);
    for(let i=0;i<n;i++) {
      const theta=2*Math.PI*i/n, c=Math.cos(theta), s=Math.sin(theta);
      const dx=c*du/2, dy=s*dv/2;
      point(u+dx,v+dy,0,c,s,0);
      point(u+.96*dx,v+.96*dy,depth*.71,c*.8,s*.8,.6);
      point(u+.82*dx,v+.82*dy,depth,0,0,1);
      const a=center+1+3*i, b=center+1+3*((i+1)%n);
      index.push(a,b,b+1, a,b+1,a+1, a+1,b+1,b+2, a+1,b+2,a+2, center,a+2,b+2);
    }
  }
  g.setIndex(index);
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  return g;
}

export function printService(c, cells, { rect, text, dot, line, rim, fade }) {
  const x = 1024, black = '#141d1f', white = '#f4efd8', relief = {};
  const start = (id, col, row, width, height) => {
    const panels = relief[id] = [];
    cells[id] = [x+col,row,width,height];
    c.save(); c.translate(x+col,row);
    // Allow two texels of bleed around every insert.
    return (u,v,w,h,d,segments) => panels.push([(u-2)/(width-4),(v-2)/(height-4),w/(width-4),h/(height-4),d,segments]);
  };
  const finish = (id, material) => {
    const [,,w,h] = cells[id];
    ageSign(c,0,0,w,h,239+id,material);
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
    const raise = start(id,0,i*280,256,280);
    fade(0,0,256,280,'#a7a99e','#c7c4ac','#999d93');
    rect(56,23,144,20,color);
    text(title,128,38,13,125,white);
    raise(56,23,144,20,.002);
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
      dot(u,159,12,'#1a1e1966'); dot(u,157,11,'#465155'); dot(u,157,9,'#172224');
      collar(u,157,7); dot(u,157,5.8,'#181f1f');
      dot(u,157,4.6,['#60db85','#39413d','#63261e'][j]);
      dot(u-1.25,155.6,1.6,j?'#756d58':'#cefeb1');
      text(label,u,183,10,66,black,'mono');
      raise(u-10,147,20,20,.011,10);
    }
    line(18,193,238,193,1,'#626b64');
    for (const [j,label] of ['START','STOP','AUTO'].entries()) {
      const u=53+j*75;
      dot(u,229,18,'#1a1e1959');
      dot(u,226,17,'#343e40'); dot(u,226,16,'#162322');
      dot(u,226,13,'#363f40');
      if (j===2) {
        rect(u-4,213,8,26,'#10181c');
        rect(u-2,214,4,10,white);
        raise(u-4,213,8,26,.031);
      } else {
        // The projecting guard surrounds a flush industrial button.
        // The 13.2 texel cap spans 22 mm on the 420 mm front.
        dot(u,227,10,'#151c1d');
        collar(u,226,9);
        dot(u,226,7.5,'#2c3433');
        dot(u,226,6.6,j?'#bb422f':'#278157');
        line(u-2,223,u+2,223,1,'#f6f0de70');
      }
      rect(u-24,248,48,17,'#6b706a');
      rect(u-23,249,46,15,'#263033');
      text(label,u,261,11,41,white,'mono');
      raise(u-16,210,32,32,.018,12);
    }
    c.restore();
  }

  // A manual isolator on a passive feeder door. The small amber sticker
  // also identifies the supply side of a closed service cupboard.
  const raised = start(service.feeder,0,840,256,174);
  rect(0,0,256,174,'#bcc1b7');
  rect(13,13,230,28,'#394746'); text('MOTOR SUPPLY',128,33,17,209,white);
  rect(22,56,97,92,'#d4a634');
  dot(70,105,38,'#44281491'); dot(70,102,36,'#642c21'); dot(70,102,31,'#902215');
  rect(57,62,26,78,'#6b1e13'); rect(60,62,20,78,'#bb3621'); rect(66,64,8,17,white);
  raised(22,56,97,92,.008);
  raised(35,67,70,70,.019,16);
  raised(57,62,26,78,.042);
  text('I   ON',180,81,16,88,black,'mono');
  text('O  OFF',180,107,16,88,black,'mono');
  text('400 V AC',180,137,15,98,black,'mono');
  finish(service.feeder);
  // Small adhesive labels are flat against their cabinet doors.
  start(service.caution,0,1014,128,100);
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
    start(id,128+64*(i%2),1014+36*Math.floor(i/2),64,36);
    rect(0,0,64,36,'#d0c9ae');
    text('CH0'+(i+1),32,24,16,52,black,'mono');
    finish(id,'tape');
  }
  // Plain room names belong only on the three pressure locks.
  // At 320 × 76 mm the capitals are about 30 mm high.
  for(const [id,label] of [
    [service.cooling,'COOLING BAY'],[service.hall,'TURBINE HALL'],[service.boiler,'BOILER HOUSE'],
  ]) {
    start(id,0,1114+id*48,192,48);
    fade(0,0,192,48,'#c4c1b3','#d7d5c8','#c6c5b6');
    text(label,96,32,23,163,'#1d282a');
    finish(id,'enamel');
  }
  start(service.valve,0,1258,128,30);
  rect(0,0,128,30,'#bcb9a9');
  text('ISOLATION',64,21,13,105,black);
  finish(service.valve);
  start(service.hot,0,1306,256,38); rect(0,0,256,38,'#e2c35a');
  text('HOT RETURN',128,27,23,218,black,'mono'); finish(service.hot,'tape');
  return relief;
}
