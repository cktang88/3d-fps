import { imprint } from '../ContainerSkin.js';
import { signMaterial } from './Signage.js';
import { millDrums } from './KeelLanes.js';

const trim = { collide:false, map:false, nav:false, cast:false };

// Only marks that travel with a physical item belong here. Use bare
// metal around a cargo stencil, with no backing board or self-lighting.
export function equipmentMarkings(level) {
  const sheet=document.createElement('canvas');
  sheet.width=1024; sheet.height=704;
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
  for(const [i,key] of ['STOP','CLOSE','OPEN'].entries()) cell(key,640+i*128,448,112,56,()=>{
    ctx.textAlign='center';
    text(white,key,56,40,36,96);
  });
  for(const [i,key] of ['RUN','TRIP'].entries()) cell(key,768+i*128,512,112,56,()=>{
    ctx.textAlign='center';
    text(white,key,56,40,36,96);
  });
  // The 86 and 90 mm faces can fill nearly 200 pixels. Reserve the final
  // row for the four faces, keeping the same texture density on the yard.
  const sweep=v=>Math.PI*(.75+1.5*v);
  function scale(unit,limit,divisions,major,step) {
    ctx.textAlign='center';
    const radius=unit==='V'?46:52;
    for(let j=0;j<=divisions;j++) {
      const a=sweep(j/divisions);
      const big=j%major===0;
      ctx.save();ctx.rotate(a);
      fill(ink,big?67:74,big?-1.5:-.9,big?14:7,big?3:1.8);
      ctx.restore();
      if(j%step===0)
        text(ink,String(j*limit/divisions),Math.cos(a)*radius,Math.sin(a)*radius+7,unit==='V'?17:20,33);
    }
    text(ink,unit,0,65,18,48);
  }
  // The pressure gauge has a separate metal needle and a cream dial.
  cell('pressure',576,512,192,192,()=>{
    ctx.translate(96,96);
    scale('bar',10,50,5,10);
  });
  const meters=[['volts',400,500,'V']];
  for(const [x,,speed] of millDrums)
    meters.push([x<0?'rpmWest':'rpmEast',Math.abs(speed)*30/Math.PI,20,'RPM']);
  for(const [i,[key,value,limit,unit]] of meters.entries()) {
    cell(key,i*192,512,192,192,()=>{
      const disc=(r,color)=>{
        ctx.fillStyle=color;
        ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
      };
      fill('#232d32',0,0,192,192);
      ctx.translate(96,96);
      disc(92,'#637178'); disc(89,ink); disc(87,'#ece6d8');
      if(unit==='V') scale(unit,limit,25,5,5);
      else scale(unit,limit,40,5,10);
      ctx.rotate(sweep(value/limit));
      ctx.fillStyle='#951f14';ctx.beginPath();
      ctx.moveTo(-10,-3);ctx.lineTo(81,-.8);ctx.lineTo(81,.8);ctx.lineTo(-10,3);ctx.fill();
      disc(11,ink);disc(7,'#8f8063');disc(3,'#414147');
    });
  }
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
