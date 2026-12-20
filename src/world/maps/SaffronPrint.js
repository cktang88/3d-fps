import * as THREE from 'three';
import { ageSign } from './Signage.js';

// One sheet for the removable tickets, returnable boxes, weighing scales
// and small enamel street numbers. Only the printed face uses this material.
export function marketPrint(level) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const c = canvas.getContext('2d'), cells = new Map();
  const paper = '#f2dfac', ink = '#243131', blue = '#194359', green = '#264d38', red = '#86392c';
  const fill = (x,y,w,h,color) => {
    c.fillStyle = color;
    c.fillRect(x,y,w,h);
  };
  const text = (s,x,y,size,color,width,font='bold Georgia,serif') => {
    const [weight,family] = font.split(' ');
    c.fillStyle = color;
    c.font = weight+' '+size+'px '+family;
    c.textAlign = 'center';
    c.fillText(s,x,y,width);
  };
  const cell = (id,x,y,w,h,paint) => {
    cells.set(id,[x,y,w,h]);
    c.save();
    c.translate(x,y);
    c.beginPath(); c.rect(0,0,w,h); c.clip();
    paint();
    c.restore();
  };
  for (const [i,[name,price,fruit,origin]] of [
    ['Limoni','2,80','LIMONI','SIRACUSA'],
    ['Arance','2,30','ARANCE BIONDE','RIBERA'],
    ['Tarocco','3,10','ARANCE TAROCCO','CATANIA'],
  ].entries()) {
    const tint = [green,blue,red][i];
    cell('price'+i,i*192,0,192,116,()=>{
      fill(0,0,192,116,i===1?'#fff1cb':paper);
      fill(6,6,180,104,tint);
      fill(9,9,174,98,i===1?'#fff1cb':paper);
      text(name,96,45,36,ink,161,'italic Georgia,serif');
      text('€ '+price,75,86,44,tint,117,'italic Georgia,serif');
      text('/ kg',153,85,20,ink,43);
      // Leave the lower center for the spring clip, even on a tilted card.
      text('Italia',49,104,16,ink,69);
      text('Cat. I',143,104,16,ink,69);
      ageSign(c,0,0,192,116,110+i,'paper');
    });
    cell('box'+i,i*256,116,256,86,()=>{
      fill(0,0,256,86,tint);
      fill(4,4,248,78,'#e5ce95');
      fill(7,7,242,72,tint);
      for (const [x,r] of [[34,19],[59,15]]) {
        c.beginPath(); c.ellipse(x,48,r,r*(i?.99:1.2),x*.09,0,Math.PI*2);
        c.fillStyle = ['#eac836','#ef982a','#cc551a'][i]; c.fill();
        c.beginPath(); c.ellipse(x+8,25,13,5,-.8,0,Math.PI*2);
        c.fillStyle = '#7e9b49'; c.fill();
      }
      text(fruit,159,36,25,'#fff2be',163);
      text(origin+'  •  ITALIA',159,58,16,'#f0d879',164,'bold sans-serif');
      ageSign(c,0,0,256,86,451+i,'paper');
    });
  }

  // An unloaded spring scale points to zero at noon. Each fifth tick is
  // half a kilo. Leave the lower dial clear for the unit and spindle.
  cell('dial',576,0,116,116,()=>{
    fill(0,0,116,116,'#ede7ce');
    c.translate(58,58);
    for (let i=0;i<50;i++) {
      c.save();
      c.rotate(i*Math.PI/25);
      const mark = i%5===0;
      fill(mark?-1.5:-.6,-52,mark?3:1.2,mark?10:5,ink);
      c.restore();
      if (i%10===0) text(String(i/10),35*Math.sin(i*Math.PI/25),5-35*Math.cos(i*Math.PI/25),16,ink,18,'bold sans-serif');
    }
    text('kg',0,19,13,ink,24,'bold sans-serif');
    fill(-1.5,-47,3,53,red);
    fill(-4,-4,8,8,ink);
  });

  for (const i of [0,1]) cell('jam'+i,692,i*58,76,58,()=>{
    fill(0,0,76,58,paper);
    fill(2,2,72,54,i?red:green);
    fill(4,4,68,50,paper);
    c.beginPath(); c.ellipse(36,22,13,i?12:15,.67,0,Math.PI*2);
    c.fillStyle = i?'#d96e22':'#e4ab14'; c.fill();
    c.beginPath(); c.ellipse(51,11,10,4,-.27,0,Math.PI*2);
    c.fillStyle = green; c.fill();
    text(i?'ARANCE':'LIMONI',38,48,12,ink,59);
  });
  for (let i=0;i<12;i++) cell('number'+i,i*64,202,64,54,()=>{
    fill(0,0,64,54,'#eee9da');
    text(String(2+i),32,38,31,'#283637',46);
  });
  // A flush stone street name and a small warning for the cistern.
  // Leave the shop fronts and the routes through the arches unlettered.
  cell('Vicolo',0,256,272,120,()=>{
    fill(0,0,272,120,'#d8cdb8');
    text('VICOLO',136,45,26,ink,183);
    text('DEI VASAI',136,89,39,ink,227);
    ageSign(c,0,0,272,120,925);
  });
  cell('Acqua',272,256,192,124,()=>{
    fill(0,0,192,124,'#ede9dd');
    text('ACQUA',96,53,33,red,145,'bold sans-serif');
    text('NON POTABILE',96,89,22,ink,164,'bold sans-serif');
    for (const x of [12,180]) for (const y of [11,113]) {
      c.beginPath(); c.arc(x,y,1.8,0,Math.PI*2);
      c.fillStyle=ink; c.fill();
    }
    ageSign(c,0,0,192,124,926);
  });

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({name:'prices',map,roughness:.82});
  return (id,x,y,z,w,h,yaw=0,roll=0) => {
    const [left,top,width,height] = cells.get(id);
    const jar = id.startsWith('jam');
    const panel = id==='dial' ? new THREE.CircleGeometry(w/2,20) : new THREE.PlaneGeometry(w,h,jar?5:1);
    if (jar) {
      const p=panel.attributes.position;
      for(let i=0;i<p.count;i++) {
        const theta=p.getX(i)/.044;
        p.setXYZ(i,.044*Math.sin(theta),p.getY(i),.044*(Math.cos(theta)-1));
      }
      panel.computeVertexNormals();
    }
    const uv = panel.attributes.uv;
    for (let i=0;i<uv.count;i++) uv.setXY(i,
      (left+2+(width-4)*uv.getX(i))/canvas.width,
      1-(top+2+(height-4)*(1-uv.getY(i)))/canvas.height);
    level.mesh(material,panel.rotateZ(roll).rotateY(yaw).translate(x,y,z),{cast:false});
  };
}
