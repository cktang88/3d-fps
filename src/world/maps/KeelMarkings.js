import { imprint } from '../ContainerSkin.js';
import { signMaterial } from './Signage.js';
import { millDrums } from './KeelLanes.js';

const trim = { collide:false, map:false, nav:false, cast:false };

// Only marks that travel with a physical item belong here. Use bare
// metal around a cargo stencil, with no backing board or self-lighting.
export function equipmentMarkings(level) {
  const sheet=document.createElement('canvas');
  sheet.width=1024; sheet.height=512;
  const ctx=sheet.getContext('2d'), cells={};
  const white='#deded2', ink='#18212a';
  const fill=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const text=(color,value,x,y,h,w)=>{
    ctx.fillStyle=color;
    ctx.font='bold '+h+'px Arial, sans-serif';
    ctx.fillText(value,x,y,w);
  };
  const cell=(key,x,y,w,h,paint)=>{
    ctx.save();ctx.translate(x,y);
    ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    cells[key]=[x,y,w,h];
    paint();
    ctx.restore();
  };
  const checkDigit=(color,value,x,y,size)=>{
    ctx.lineWidth=2;ctx.strokeStyle=color;
    ctx.strokeRect(x,y,size*.87,size);
    text(color,value,x+size*.13,y+size*.88,size,size*.63);
  };
  const units=['5631842','5692719','5521402','5519745','2715575','2720611'];
  for(const [i,serial] of units.entries()) {
    const type=i<4?'22R1':'22G1', door=i>0&&i<4?ink:white;
    cell('side'+i,(i%3)*320,i<3?0:112,320,112,()=>{
      text(white,'KYDU '+serial.slice(0,6),10,47,49,250);
      checkDigit(white,serial[6],269,8,42);
      text(white,type,181,98,48,121);
    });
    // The four lock rods leave a narrow panel on the right leaf.
    cell('end'+i,i*160,224,160,112,()=>{
      text(door,'KYDU',8,33,34,105);
      text(door,serial.slice(0,6),8,68,34,111);
      checkDigit(door,serial[6],126,42,29);
      text(door,type,8,102,33,99);
    });
  }
  const weights=[
    ['coldMass',white,'32000','2860','29140','28.1'],
    ['dryMass',white,'30480','2350','28130','33.2'],
    ['lightMass',ink,'32000','2860','29140','28.1'],
  ];
  for(const [i,[key,color,...data]] of weights.entries()) {
    cell(key,i*128,336,128,104,()=>{
      for(const [j,label] of ['GROSS','TARE','NET','CAP'].entries()) {
        const y=24+j*23;
        text(color,label,5,y,16,45);
        text(color,data[j]+(j<3?' KG':' M³'),58,y,16,64);
      }
    });
  }

  // Small etched data plates. Machine numbers and actual ratings are
  // read from the service side, within reach of the disconnect.
  for(const [i,key] of ['liftWest','liftEast','feederWest','feederEast'].entries()) {
    cell(key,384+i*160,336,160,67,()=>{
      fill('#afb4af',0,0,160,67);
      text(ink,(i<2?'H':'M')+(1+i%2)+'    400 V',10,29,21,130);
      text(ink,i<2?'HOIST DRIVE':'MAIN ISOLATOR',10,50,13,125);
      for(const x of [6,151]) fill('#58636b',x,32,3,3);
    });
  }
  for(let i=0;i<8;i++) cell('peg'+i,384+48*i,404,48,36,()=>{
    text(white,'0'+(i+1),6,28,29,36);
  });
  cell('shock',0,448,68,64,()=>{
    for(const [dy,dx,color] of [[0,0,ink],[5,6,'#e9b236']]) {
      ctx.fillStyle=color;
      ctx.beginPath();ctx.moveTo(34,4+dy);
      ctx.lineTo(64-dx,59-dy);ctx.lineTo(4+dx,59-dy);ctx.fill();
    }
    ctx.beginPath();ctx.moveTo(34,21);
    for(const [x,y] of [[42,21],[35,33],[42,33],[28,51],[33,37],[26,37]]) ctx.lineTo(x,y);
    ctx.fillStyle=ink;ctx.fill();
  });
  cell('diesel',72,448,152,64,()=>{
    fill('#e0dfce',0,0,152,64);
    ctx.save();ctx.translate(34,32);ctx.rotate(Math.PI/4);
    fill('#ac3729',-19,-19,38,38);fill(white,-15,-15,30,30);ctx.restore();
    ctx.fillStyle=ink;ctx.beginPath();ctx.moveTo(30,41);
    ctx.bezierCurveTo(19,33,34,29,32,18);
    ctx.bezierCurveTo(39,22,34,33,41,26);
    ctx.bezierCurveTo(45,32,42,39,36,41);
    ctx.bezierCurveTo(37,38,35,35,33,31);
    ctx.bezierCurveTo(33,37,29,37,30,41);ctx.fill();
    fill(ink,25,43,18,2);
    text(ink,'DIESEL',66,32,20,79);text(ink,'NO SMOKING',67,46,11,75);
  });
  cell('drum',224,448,148,64,()=>{
    fill('#b4b3ac',0,0,148,64);
    for(const [j,value] of ['KS-74068   /   10','160 kN    18 rpm','MOORING WINCH'].entries())
      text(ink,value,11,18+18*j,14,125);
    for(const x of [5,140]) fill('#58636b',x,31,3,3);
  });
  cell('coolant',372,448,124,64,()=>{
    fill('#c8d2d2',0,0,124,64);
    text(ink,'REFRIGERANT',10,24,14,103);text(ink,'R-404A',10,51,29,104);
  });
  cell('oil',496,448,128,64,()=>{
    fill('#d3cabc',0,0,128,64);
    text(ink,'HYDRAULIC OIL',10,26,14,107);text(ink,'ISO VG 32',11,49,19,107);
  });
  // Printed graduations sit behind a physical needle and spindle. Leave
  // the cream face of the steam gauge visible between the ticks.
  cell('pressure',920,408,96,96,()=>{
    ctx.translate(48,48);
    ctx.textAlign='center';
    for(let j=0;j<=50;j++) {
      const a=Math.PI*(.75+1.5*j/50);
      ctx.save();ctx.rotate(a);
      fill(ink,j%5?39:34,-.85,j%5?5:10,1.7);
      ctx.restore();
      if(j%10===0) text(ink,String(j/5),Math.cos(a)*29.5,Math.sin(a)*29.5+4,10,12);
    }
    text(ink,'bar',0,36,10,18);
  });
  for(const [i,key] of ['STOP','CLOSE','OPEN'].entries()) cell(key,960,i*32,64,32,()=>{
    text(white,key,6,24,22,52);
  });
  const meters=[['volts',400,500,'V']];
  for(const [x,,speed] of millDrums)
    meters.push([x<0?'rpmWest':'rpmEast',Math.abs(speed)*30/Math.PI,20,'RPM']);
  for(const [i,[key,value,limit,unit]] of meters.entries()) {
    cell(key,640+i*64,448,64,64,()=>{
      fill(ink,0,0,64,64);ctx.translate(32,32);ctx.fillStyle=white;
      ctx.beginPath();ctx.arc(0,0,26,0,Math.PI*2);ctx.fill();
      const sweep=v=>Math.PI*(.78+1.44*v);
      const ticks=unit==='V'?25:20;
      ctx.textAlign='center';
      for(let j=0;j<=ticks;j++) {
        const a=sweep(j/ticks);
        ctx.save();ctx.rotate(a);
        fill(ink,j%5?21:17,-.68,j%5?3:7,1.36);ctx.restore();
        if(j%5===0)
          text(ink,String(j*limit/ticks),Math.cos(a)*13,Math.sin(a)*13+2,6,10);
      }
      text(ink,unit,0,18,8,17);
      ctx.rotate(sweep(value/limit));
      fill('#b52c19',-3,-1,26,2);fill(ink,-3,-3,6,6);
    });
  }
  for(const [i,key] of ['RUN','TRIP'].entries()) cell(key,832,448+32*i,64,32,()=>{
    text(white,key,7,24,22,50);
  });
  const atlas=signMaterial(sheet,'shipyard',0,.68);
  atlas.alphaTest=.31;
  return (key,x,y,z,w,yaw=0,profile=null) => {
    const [u,v,width,height]=cells[key];
    const g=imprint(w,w*height/width,profile), uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) uv.setXY(i,(u+2+uv.getX(i)*(width-4))/sheet.width,
      1-(v+2+(1-uv.getY(i))*(height-4))/sheet.height);
    level.mesh(atlas,g.rotateY(yaw).translate(x,y,z),trim);
  };
}
