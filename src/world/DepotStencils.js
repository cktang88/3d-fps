import * as THREE from 'three';
import { drySideProfile, imprint } from './ContainerSkin.js';
import { leafFrame } from './DepotContainer.js';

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
  // A twenty-foot general purpose unit carries this weight table.
  // The ordinary data plate is small, fixed low on the opposite leaf.
  ctx.fillStyle='#fff';
  for (const [j,[key,mass]] of [['MAX GROSS','30 480 KG'],['TARE','2 350 KG'],['NET','28 130 KG'],['CU. CAP.','33.2 M³']].entries()) {
    text(14,299+j*41,23,key,100);
    text(122,299+j*41,26,mass,127);
  }
  ctx.fillStyle='#b2b1a7'; ctx.fillRect(275,269,218,152);
  ctx.fillStyle='#272826'; text(289,296,18,'SAFETY APPROVAL',185);
  text(289,323,15,'TYPE      22 G1',185);
  text(289,346,15,'MAXIMUM    30480 KG',185);
  text(289,369,15,'TARE         2350 KG',184);
  for (let j=0;j<3;j++) ctx.fillRect(288,385+j*8,182,2);
  for (const u of [281,487]) for (const v of [275,414]) ctx.fillRect(u,v,3,3);
  // The rounded socket in a corner casting has a worn rim, a sliver of
  // lit steel inside the mouth and a black recess at its centre.
  for (const [r,y,color] of [[42,506,'#784a32'],[38,508,'#9b9280'],[35,505,'#242522'],[29,500,'#111514']]) {
    ctx.fillStyle=color; ctx.beginPath();
    ctx.arc(62,y,r,Math.PI/2,Math.PI*1.5);
    ctx.arc(118,y,r,Math.PI*1.5,Math.PI/2);
    ctx.closePath(); ctx.fill();
  }
  const slot=(w,h)=>stamp(new THREE.PlaneGeometry(w,h),12,460,156,94);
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
      for (const j of sides) for (const y of [.059,2.531]) {
        paint(slot(.092,.058).rotateY(k>0?0:Math.PI).translate(j*2.941,y,k*1.2218));
        paint(slot(.087,.058).rotateY(j*Math.PI/2).translate(j*3.0318,y,k*1.139));
      }
    }
    // The right panel has a serial above the weight table. Each print
    // stays inside one pressing so none of the paint spans thin air.
    const door=(k,y,g)=>paint(g.translate(0,y,.0328).applyMatrix4(leafFrame(k,open)));
    door(-1,2.026,stamp(new THREE.PlaneGeometry(.53,.274),u+186,v,116,92,tint));
    door(-1,1.586,stamp(new THREE.PlaneGeometry(.413,.257),6,266,251,168,tint));
    door(1,.266,stamp(new THREE.PlaneGeometry(.289,.201),276,270,216,150));
  }
}
