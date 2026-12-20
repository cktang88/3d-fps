import * as THREE from 'three';
import { signMaterial } from './Signage.js';

// From the receiving book to the tasting bench. The east and west sides
// of the store hold different wines. Serials identify individual vessels.
export const lots = [
  { name:'RÉSERVE', year:2017, code:'08', ink:'#723029', cap:0x702839 },
  { name:'BLANC', year:2019, code:'21', ink:'#294838', cap:0xb99a56 },
];

// One non-emissive print atlas for the desk, merchandise, stock numbers and a
// handful of room identifiers. Leave room for the mip footprint at edges.
export function estatePrint(level) {
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=1024;
  const c=canvas.getContext('2d');
  let row=0;
  const regions = new Map();
  const paper = '#c4b99f', ink = '#3c3325', cream = '#d2cab8';
  function panel(key, x, y, w, h, back, colour, paint) {
    regions.set(key,[x,row+y,w,h]);
    c.save();
    c.translate(x,row+y);
    c.fillStyle=back;
    c.fillRect(0,0,w,h);
    c.strokeStyle=colour;
    c.lineWidth=1;
    c.textAlign='center';
    c.textBaseline='middle';
    const word=(s,v,px,col=colour,style='bold',family='Georgia, serif')=>{
      c.font=style+' '+px+'px '+family;
      c.fillStyle=col;
      c.fillText(s,w/2,v,w-26);
    };
    paint(word);
    c.restore();
  }
  panel('welcome',0,0,162,64,'#37453b',cream,word=>word('Accueil',33,25));
  panel('office',162,0,162,64,'#443c32',cream,word=>word('Bureau',33,25));
  panel('private',324,0,188,64,'#3a433f',cream,word=>word('Privé',33,25));
  row=128;
  for (let side=0;side<2;side++) {
    const {name,year,code,ink:stamp}=lots[side];
    for(let i=0;i<3;i++) {
      const serial=code+'–0'+(i+1);
      panel(serial,i*168,side*90,168,90,i===1?'#c7b68f':paper,stamp,word=>{
        word(name+'  '+year,27,17);
        word('N° '+serial,59,29,ink,'bold','monospace');
      });
    }
    panel('bottle'+side,side*256,768,256,128,side?'#cdc0a2':'#ded6c0',stamp,word=>{
      c.strokeRect(10,10,236,108);
      word('Vin de France',28,15,ink,'italic');
      word(name,56,23);
      word(String(year),81,20,ink);
      word('75 cl     •     LOT '+code,103,12,ink);
    });
    panel('tun'+side,side*230,274,230,70,'#a48861',ink,word=>{
      word('N° '+(side+1)+'    /    '+code,36,27,ink,'normal','monospace');
    });
    panel('case'+side,side*256,180,256,92,'#b18b67','#522f22',word=>{
      word(name+'  ·  '+year,32,24);
      word('6 × 75 cl    LOT '+code,65,19);
    });
  }
  panel('wines',0,350,288,162,'#dfd5bc',ink,word=>{
    word(lots[1].name+'   '+lots[1].year,36,21,ink,'italic');
    word(lots[0].name+'   '+lots[0].year,75,21,ink,'italic');
    word('2 × 5 cl    /    8 €',125,20);
  });

  // The cellar book tracks the serials on the heads. Visiting customers
  // order the corresponding bottles by lot on a much smaller pad.
  panel('ledger',0,512,400,240,paper,'#95866a',()=>{
    c.fillStyle='#867755';
    c.fillRect(198,0,4,240);
    c.lineWidth=1;
    lots.forEach(({code,year,name},side)=>{
      const x=side*200;
      c.fillStyle='#4d3827';
      c.font='bold 14px Georgia, serif';
      c.fillText(name+'   '+year,x+98,25);
      for(let i=0;i<11;i++) {
        c.fillStyle='#a79b83';
        c.fillRect(x+14,40+17*i,172,1);
      }
      for(const u of [60,126])c.fillRect(x+u,40,1,171);
      c.font='italic 13px Georgia, serif';
      c.fillStyle='#3f4140';
      c.fillText('Fût',x+37,49);
      c.fillText('Contrôle',x+93,49);
      c.fillText('Temp.',x+151,49);
      for(let i=0;i<6-side;i++) {
        const y=66+i*17;
        c.fillText(code+'–0'+(1+i%3),x+37,y);
        c.fillText(i<3?'4 oct.':'11 oct.',x+95,y+i%2);
        c.fillText(['13°','12,5°','13°','12°'][i%4],x+151,y);
      }
    });
  });
  panel('order',404,512,108,143,'#dfd6bd','#5c5b53',word=>{
    word('Bon n° 134',22,13);
    for(let i=0;i<8;i++)c.fillRect(14,34+i*13,80,1);
    word('08     × 6',41,11,ink,'italic');
    word('21     × 3',54,11,ink,'italic');
  });

  const material=signMaterial(canvas,'estate',0,.83);
  return (key,x,y,z,width,yaw=0,tilt=0,roll=0,radius=0) => {
    const [u,v,w,h]=regions.get(key);
    const g=radius ? new THREE.CylinderGeometry(radius,radius,.088,12,1,true,-width/(2*radius),width/radius)
      : new THREE.PlaneGeometry(width,width*h/w);
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      uv.setXY(i,(u+3+(w-6)*uv.getX(i))/material.map.image.width,
        1-(v+3+(h-6)*(1-uv.getY(i)))/material.map.image.height);
    }
    g.rotateZ(roll).rotateX(tilt).rotateY(yaw).translate(x,y,z);
    level.mesh(material,g,{cast:false});
  };
}
