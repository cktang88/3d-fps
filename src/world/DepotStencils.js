import * as THREE from 'three';
import { drySideProfile, imprint } from './ContainerSkin.js';
import { doorFace, leafFrame } from './DepotContainer.js';

// ISO 6346 letter values skip 11 and its multiples. Use six serial
// digits and print the final digit separately in its customary box.
export function freightSerial(i) {
  const serial=String(326480+i*17051%642591);
  const number='ILNU'+serial;
  let sum=0;
  for (let j=0;j<number.length;j++) {
    const k=number.charCodeAt(j)-65;
    const value=k<0 ? Number(number[j]) : 10+k+Math.floor((k+9)/10);
    sum+=value*2**j;
  }
  return serial+(sum%11%10);
}

export function markFreight(sheet,units,plates) {
  const ctx=sheet.getContext('2d');
  const ink=new THREE.Color(0xe6e1d2), dark=new THREE.Color(0x2b302e);
  const text=(x,y,size,word,w)=>{
    ctx.font='bold '+size+'px Arial, sans-serif';
    ctx.fillText(word,x,y,w);
  };
  function stamp(g,x,y,w,h,tint=ink) {
    const {uv}=g.attributes;
    const colours=new Float32Array(3*uv.count);
    for (let j=0;j<uv.count;j++) {
      uv.setXY(j,(x+w*uv.getX(j))/sheet.width,1-(y+h*(1-uv.getY(j)))/sheet.height);
      tint.toArray(colours,3*j);
    }
    g.setAttribute('color',new THREE.BufferAttribute(colours,3));
    return g;
  }
  // Two rows of figures fit a pressing, keeping paint off the two
  // sloping returns. Use the spare rectangle below the shared plate.
  ctx.fillStyle='#fff';
  for (const [j,[key,metric,other]] of [
    ['MAX.GR.','30 480 KG','67 200 LB'],['TARE','2 350 KG','5 180 LB'],
    ['NET','28 130 KG','62 020 LB'],['CU.CAP.','33.2 M³','1 172 CU.FT.']
  ].entries()) {
    const y=605+(j%2)*111+232*Math.floor(j/2);
    text(27,y,51,key,178);
    ctx.textAlign='right';
    text(471,y,54,metric,243);
    text(471,y+48,51,other,243);
    ctx.textAlign='left';
  }
  ctx.save();
  ctx.globalCompositeOperation='destination-out';
  for(let j=0;j<421;j++) {
    ctx.globalAlpha=.25+(j*17%40)*.01;
    ctx.fillRect(21+j*131%457,561+j*89%442,1+j%4,1+j%2);
  }
  ctx.restore();

  // Every horizontal strip has four independent corners. This allows
  // separate rows of type to share one print without stretching it
  // across a fold or blurring adjacent pieces of the texture sheet.
  function strips(width,rows,tint) {
    const g=new THREE.PlaneGeometry(width,rows[0][0]-rows.at(-1)[1],1,2*rows.length-1);
    const {position:p,uv}=g.attributes;
    const cols=[],indices=[];
    for (const [i,[top,bottom,tx,ty,tw,th]] of rows.entries()) {
      const k=i*4;
      for(let j=0;j<4;j++) {
        p.setY(k+j,j<2?top:bottom);
        uv.setXY(k+j,(tx+tw*(j%2))/sheet.width,1-(ty+(j<2?0:th))/sheet.height);
        cols.push(tint.r,tint.g,tint.b);
      }
      indices.push(k,k+2,k+1,k+2,k+3,k+1);
    }
    g.setIndex(indices);
    g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
    return g;
  }

  // A separate CSC plate on the left door. Millimetres of rolled edge,
  // four rivets and a dark engraved strip for the individual unit.
  const x=16,y=276,w=436,h=264;
  const metal='#acaea9',black='#242828';
  ctx.fillStyle=metal; ctx.fillRect(x-4,y-4,w+8,h+8);
  ctx.fillStyle='#6d6962'; ctx.fillRect(x,y,w,h);
  ctx.fillStyle='#c6c6bf'; ctx.fillRect(x,y,w-2,h-3);
  ctx.fillStyle=metal; ctx.fillRect(x+2,y+2,w-4,h-5);
  ctx.fillStyle=black;
  text(x+61,y+32,26,'CSC SAFETY APPROVAL',w-122);
  ctx.fillRect(x+17,y+41,w-34,28);
  ctx.fillRect(x,y+84,w,25);
  ctx.fillStyle='#e1e1d9';
  text(x+158,y+62,21,'GB / IL 2204',145);
  ctx.fillStyle=black;
  for(const [j,[key,value]] of [
    ['MAX. OPERATING GROSS MASS','30 480 kg   67 200 lb'],
    ['STACKING LOAD FOR 1.8 g','192 000 kg   423 280 lb'],
    ['TRANSVERSE RACKING TEST','150 000 N'],
  ].entries()) {
    const v=y+140+j*32;
    text(x+18,v,15,key,216);
    text(x+244,v,16,value,176);
    ctx.fillRect(x+16,v+7,w-32,1);
  }
  text(x+40,y+243,17,'TYPE  22G1',103);
  text(x+222,y+243,16,'ACEP  GB / IL–09',175);
  for (const u of [x+16,x+w-16]) for (const v of [y+16,y+h-16]) {
    for (const [r,dy,c] of [[7,1,black],[6,-1,'#b4b4aa'],[4,0,'#7e7d78'],[2,1,'#373432']]) {
      ctx.fillStyle=c;
      ctx.beginPath();
      ctx.arc(u,v+dy,r,0,2*Math.PI); ctx.fill();
    }
  }
  // Fine brush lines also go over the ink, keeping edges softer than
  // new white paint. Protect this shared plate from the serial knockout.
  for(let i=0;i<371;i++) {
    ctx.fillStyle=i%2?'rgba(255,250,232,.06)':'rgba(30,24,20,.06)';
    ctx.fillRect(x+(211*i%351),y+(177*i%263),2+i*119%82,1);
  }

  // Share the top and bottom of the plate across all forty-four units.
  // Its personalised row uses only spare space under that unit's long
  // side stencil. Give each strip its own UVs at the two join lines.
  function approval(u,v,seq,month,year) {
    ctx.fillStyle=black;
    ctx.fillRect(u,v+61,180,35);
    ctx.fillStyle='#d7d8d2';
    text(u+16,v+86,20,month+' / '+year,43);
    text(u+81,v+86,21,'ILNU '+seq.slice(0,6)+' '+seq[6],85);
    return strips(.218,[
      [.066,.024,x,y,w,84],[.024,.0115,u+1,v+67,178,23],
      [.0115,-.066,x,y+109,w,h-109]
    ],ink);
  }

  const profile=drySideProfile.map(([u,z])=>[u-2.115,z]);
  const sides=[-1,1];
  for (const [i,{world,color,open}] of units.entries()) {
    const u=512+(i%5)*304, v=4+Math.floor(i/5)*101;
    if (v+97>sheet.height) throw new Error('Freight serial atlas exhausted');
    const serial=freightSerial(i), seq=serial.slice(0,6);
    const check=(x,y)=>{
      ctx.lineWidth=1.6; ctx.strokeStyle='#fff'; ctx.strokeRect(x,y,17,21);
      text(x+3,y+18,20,serial[6],12);
    };
    ctx.fillStyle='#fff';
    text(u+5,v+24,23,'ILNU  '+seq,143); check(u+155,v+5);
    text(u+110,v+51,22,'22G1',63);
    text(u+192,v+24,25,'ILNU',90);
    text(u+192,v+54,25,seq,83); check(u+279,v+34);
    text(u+192,v+84,25,'22G1',95);
    ctx.save();
    ctx.globalCompositeOperation='destination-out';
    ctx.globalAlpha=.72;
    for(let j=0;j<145;j++) ctx.fillRect(u+(j*67+i*43)%300,v+(j*31+i*3)%87,1+j%3,1);
    ctx.restore();
    const tint=color==='containerWhite' ? dark : ink;
    const paint=g=>plates.push(g.applyMatrix4(world));
    for (const k of sides) {
      const side=stamp(imprint(1.104,.352,profile),u,v,180,58,tint);
      paint(side.translate(2.115,2.208,.0018).rotateY(k<0 ? Math.PI:0));
    }
    // The right panel has a serial above the weight table. Each print
    // stays outboard of both rods and clear of the taper on the hinge.
    const door=(k,y,g)=>paint(g.translate(-.255*k,y,doorFace+.0018).applyMatrix4(leafFrame(k,open)));
    door(-1,2.026,stamp(new THREE.PlaneGeometry(.344,.274),u+186,v,116,92,tint));
    door(-1,1.366,strips(.340,[
      [.34,.10,14,556,470,220],[-.10,-.34,14,788,470,220],
    ],tint));
    const month=String(1+i*7%12).padStart(2,'0');
    door(1,.706,approval(u,v,serial,month,2013+i*3%10));
  }
}
