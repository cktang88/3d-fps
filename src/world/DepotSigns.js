import * as THREE from 'three';
import { ageSign } from './maps/Signage.js';
import { officeDoors } from './DepotOffice.js';
import { yardLines, crossover, switchId } from './DepotStationery.js';

const trim = { map:false, nav:false, collide:false, cast:false };
const direction = yaw => new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));

// Draw the insert at two texels per mm. The 154 mm capitals and 20 mm
// principal strokes stay the same size on systems with different fonts.
function exitInsert() {
  const c=document.createElement('canvas');
  c.width=640;
  c.height=352;
  const ctx=c.getContext('2d');
  ctx.scale(2,2);
  ctx.fillStyle='#090c0a';
  ctx.fillRect(0,0,320,176);
  ctx.fillStyle='#59df92';
  ctx.fillRect(13,11,20,154);
  for (const y of [11,78,145]) ctx.fillRect(32,y,y===78?45:51,20);
  for (const x of [95,181]) {
    ctx.save();
    ctx.translate(x,11);
    if (x===181) ctx.scale(-1,1);
    ctx.beginPath();
    ctx.moveTo(0,0); ctx.lineTo(23,0); ctx.lineTo(86,154); ctx.lineTo(63,154);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.fillRect(194,11,20,154);
  ctx.fillRect(227,11,80,20);
  ctx.fillRect(257,30,20,135);
  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  const m=new THREE.MeshStandardMaterial({color:0x171b1a, emissive:0xffffff,
    emissiveMap:texture, emissiveIntensity:1.25, roughness:.48});
  m.name='exitSign';
  m.userData.noUnify=true;
  return m;
}

function exitLight(level, x, z, yaw, wall) {
  const normal=direction(yaw), y=2.668;
  const housing=new THREE.Vector3(x,y,z).addScaledVector(normal,wall/2+.022);
  level.box('metalPainted',housing.x,y,housing.z,.342,.201,.044,{...trim,rot:yaw});
  const p=housing.addScaledVector(normal,.023);
  const face=new THREE.PlaneGeometry(.32,.176);
  const material=level.mats.mats.exitSign ??= exitInsert();
  level.mesh(material,face.rotateY(yaw).translate(p.x,y,p.z),{cast:false});
}

function print() {
  const atlas=document.createElement('canvas');
  atlas.width=1024;
  atlas.height=1344;
  const ctx=atlas.getContext('2d');
  ctx.textBaseline='middle';
  ctx.save();
  ctx.textAlign='center';
  ctx.fillStyle='#244246'; ctx.fillRect(0,0,1024,224);
  ctx.fillStyle='#ecebe2'; ctx.font='bold 111px sans-serif';
  ctx.fillText('Driver check-in',512,117,872);
  ageSign(ctx,0,0,1024,224,605);
  ctx.fillStyle='#e5e3d7'; ctx.fillRect(0,242,512,180);
  ctx.fillStyle='#2f3738'; ctx.font='bold 84px sans-serif';
  ctx.fillText('Staff only',256,334,433);
  ageSign(ctx,0,242,512,180,613);
  ctx.restore();
  ctx.fillStyle = '#dad4b7'; ctx.fillRect(6, 454, 1012, 436);
  // The dispatcher diagram shares its paper and frame with the upstairs
  // copy. Keep the clean type under the folds, grease pencil and tape.
  ctx.fillStyle = '#27393a'; ctx.fillRect(24,470,976,57);
  ctx.fillStyle = '#e9dfbd'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText('NORTH YARD   /   TRACK DIAGRAM', 40, 501);
  ctx.font = 'bold 18px monospace';
  ctx.fillText('NY–14    REV  06', 800, 501);
  for (let i=0;i<26;i++) {
    ctx.fillStyle = i%5 ? '#41361c15' : '#41361c26';
    ctx.fillRect(30+38*i,540,1,273);
  }
  for (const [i,name] of yardLines.entries()) {
    const y=573+51*i;
    ctx.font='bold 18px monospace';
    ctx.fillStyle = i === 2 ? '#a53820' : '#354449';
    ctx.fillText(name,30,y,100); ctx.fillRect(132,y-3,836,6);
    ctx.strokeStyle=ctx.fillStyle; ctx.lineWidth=4;
    for(const [j,start] of [164,422,766].entries()) {
      const left = start + 31*i;
      ctx.fillRect(left-7,y-8,15,16);
      ctx.fillText(String(switchId(i,j)),left-43,y-18);
      if (!crossover(i,j)) continue;
      ctx.beginPath(); ctx.moveTo(left,y); ctx.lineTo(left+66,y+51); ctx.stroke();
    }
  }
  ctx.fillStyle='#534638'; ctx.fillRect(29,817,955,2);
  ctx.font='bold 16px monospace';
  ctx.fillText('TRACK OFFICE    •    SHEET 1 / 2        NOT TO SCALE',38,852);
  // Duplicate the clean diagram for Briefing before the handwritten
  // annotations. Only the dispatch copy carries the handover slip.
  ctx.drawImage(atlas,0,448,1024,448,0,896,1024,448);
  ageSign(ctx,6,902,1012,436,686,'paper');
  ctx.strokeStyle='#873827'; ctx.lineWidth=3;
  ctx.beginPath(); ctx.ellipse(467,666,59,44,-0.24,0,2*Math.PI); ctx.stroke();
  ctx.save(); ctx.translate(786,744); ctx.rotate(-0.12);
  ctx.fillStyle='#bdae6d'; ctx.fillRect(4,5,155,113);
  ctx.fillStyle='#e7d382'; ctx.fillRect(0,0,155,113);
  ctx.fillStyle='#f2eac0ad'; ctx.fillRect(38,-12,74,22);
  ctx.fillStyle='#372f24'; ctx.font='italic 22px serif';
  ctx.fillText('Check 203',14,34); ctx.fillText('at handoff',14,63);
  ctx.fillText('– N.C.',67,91); ctx.restore();
  for(const x of [354,671]) {
    ctx.fillStyle='#241b1430'; ctx.fillRect(x,454,3,436);
    ctx.fillStyle='#ffffe453'; ctx.fillRect(x+3,454,2,436);
  }
  ageSign(ctx,6,454,1012,436,345,'paper');
  const signs=new THREE.CanvasTexture(atlas);
  signs.colorSpace=THREE.SRGBColorSpace;
  signs.anisotropy=4;
  const material=new THREE.MeshStandardMaterial({map:signs,roughness:.66});
  material.name='officeSigns';
  return material;
}

export function officeSigns(level, floorHeight, wall) {
  const plate=print();
  // Place the metal back directly against the supporting surface. The two
  // track diagrams have shallow frames. The enamel sheets have folded lips.
  function face(x,y,z,yaw,offset,width,v,du,dv,frame=false) {
    const height=width*dv/du;
    const depth=frame ? .021 : .004, edge=frame ? .014 : .003;
    const normal=direction(yaw);
    const p=new THREE.Vector3(x,y,z).addScaledVector(normal,offset+depth/2);
    level.box('metalDark',p.x,p.y,p.z,width+edge,height+edge,depth,{...trim,rot:yaw});
    const g=new THREE.PlaneGeometry(width,height), uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      uv.setXY(i,(3+uv.getX(i)*(du-6))/1024,1-(v+3+(1-uv.getY(i))*(dv-6))/1344);
    }
    p.addScaledVector(normal,depth/2+.0008);
    g.rotateY(yaw).translate(p.x,p.y,p.z);
    level.mesh(plate,g,{cast:false});
  }
  for(const {x,z,outside,checkIn} of officeDoors) {
    if(checkIn) face(x,3.35,z,outside,2.64,.56,0,1024,224);
    exitLight(level,x,z,outside+Math.PI,wall);
  }
  // Read from the public side of the counter, alongside the staff jamb.
  face(2.973,1.536,38,Math.PI,.075,.224,242,512,180);
  face(1.25,1.603,38,Math.PI,.075,1.16,448,1024,448,true);
  face(-9.9,floorHeight+1.603,38,0,.075,1.16,896,1024,448,true);
}
