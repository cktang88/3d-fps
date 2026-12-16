import { ageSign } from './maps/Signage.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DetailLayer, detailMaterial } from './DetailLayer.js';
import { prepareStaticBatch } from './StaticBatch.js';
import { worldBox } from './Geo.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const dark = 0x344049, steel = 0x8e9795, orange = 0xe99742, teal = 0x33767a;
const yellow = 0xe4b454, red = 0xad462e, chalk = 0xe1d7bb;
const ink = 0x19262b;
const sides = [-1, 1], pi = Math.PI;

function tint(g, color) {
  const shade = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) shade.toArray(colors, i);
  return g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

// Only the freight skid affects navigation. Keep its trim, wall fixtures,
// floor inlays and services out of the collision, nav and PVS inputs.
export function dressDepot(level) {
  const solid = new DetailLayer(level), illuminated = [];
  function finish(g, color, lit = false) {
    if (!lit) return solid.add(g, color);
    tint(g, color);
    if (lit === true) {
      // White patch of the signage atlas, tinted by vertex color.
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.94, 0.02);
    }
    illuminated.push(g);
  }
  function box(color, x, y, z, w, h, d, yaw = 0, lit = false) {
    finish(new THREE.BoxGeometry(w,h,d).rotateY(yaw).translate(x,y,z), color, lit);
  }
  function member(color, start, end, r, square = false) {
    const dir = end.clone().sub(start), length = dir.length();
    const g = square ? new THREE.BoxGeometry(r,length,r) : new THREE.CylinderGeometry(r,r,length,10);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0,1,0), dir.normalize()));
    finish(g.translate(...start.lerp(end,0.5).toArray()), color);
  }
  const signs = ['07  RECEIVING', '04  DISPATCH', '02  SERVICE', 'WEST  YARD',
    'B  TRANSFER', '06  PARCELS', 'SECTOR  12', 'MAINTENANCE', 'KEEP CLEAR', 'POWER  03'];
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 1024;
  const c = sheet.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0,0,1024,1024);
  for (let id = 0; id < signs.length; id++) {
    const accent = ['#ecb257','#77b6b3','#d88355'][id % 3];
    const x = id % 2 * 512, y = Math.floor(id / 2) * 160;
    c.fillStyle = id === 8 ? '#712e1c' : '#19252a'; c.fillRect(x,y,512,160);
    c.fillStyle = accent; c.fillRect(x+22,y+13,468,4);
    c.fillRect(x+15,y+25,5,107);
    c.font = 'bold 17px sans-serif';
    c.fillText(['FREIGHT  /  INBOUND','OFFICE  /  LEVEL 01','WORKSHOP  /  EAST','FREIGHT  /  WEST',
      'YARD  /  CROSSING','OUTBOUND  /  SORT','PLATFORM  /  EAST','TRACK  /  ACCESS',
      'LOADING  /  NO PARKING','SUBSTATION  /  EAST'][id],x+32,y+39,335);
    c.fillStyle = '#eee3c8'; c.font = 'bold 65px sans-serif';
    c.fillText(signs[id],x+29,y+105,451);
    c.fillStyle = '#bcb39b'; c.fillRect(x+31,y+116,451,1);
    c.font = 'bold 14px monospace';
    c.fillText('IRONLINE   •   NORTH YARD      /      NY–0'+(31+id),x+32,y+137,342);
    for (let j=0;j<37;j++) c.fillRect(x+383+2.7*j,y+123,1+((j*17+id)%5)*0.31,16);
    ageSign(c,x,y,512,160,701+id,id===1?'enamel':'salt');
  }
  // Dedicated switch legend in the spare atlas column. Keep (963,1004)
  // white for all the illuminated trim sharing this texture.
  c.fillStyle='#d8c99f'; c.fillRect(894,808,124,157);
  c.fillStyle='#292c26'; c.fillRect(897,811,118,35);
  print(914,811,85,33,'ROLL-UP','#eddfb7',21);
  for (const [i,word] of ['OPEN','HOLD','CLOSE'].entries())
    print(945,848+35*i,67,30,word,'#352c22',18);
  ageSign(c,894,808,124,157,33);
  function plate(id,x,y,z,width,yaw = 0) {
    const h = width * 0.3125;
    box(dark, x, y, z, width+0.1, h+0.1, 0.096, yaw);
    const g = new THREE.PlaneGeometry(width,h);
    const { uv } = g.attributes;
    for (let j=0;j<4;j++) uv.setXY(j,(id%2*512+3+506*uv.getX(j))/1024,
      1-(Math.floor(id/2)*160+157-154*uv.getY(j))/1024);
    finish(g.rotateY(yaw).translate(x+Math.sin(yaw)*0.056,y,z+Math.cos(yaw)*0.056),0xffffff,'plate');
    // Folded edge and a run-off lip break up the box outline at grazing angles.
    const nx = Math.sin(yaw), nz = Math.cos(yaw);
    box(steel,x+0.06*nx,y+h/2+0.024,z+0.06*nz,width+0.15,0.021,0.15,yaw);
    box(0x695241,x+0.05*nx,y-h/2-0.015,z+0.05*nz,width+0.04,0.023,0.04,yaw);
  }
  // Thin ribbed storm drains with a painted setback. Recess strips run
  // through the yard on both sides of the warehouse.
  function drain(x,z,length) {
    box(0x11171b,x,0.007,z,length,0.012,0.48);
    const n = Math.ceil(length / 0.22);
    for (let i=0;i<n;i++) box(steel,x+length*((i+0.5)/n-0.5),0.014,z,0.108,0.013,0.42);
    for (const s of sides) box(steel,x,0.009,z+s*0.257,length-0.03,0.013,0.044);
  }
  function hatch(x,z,w,d) {
    for (const s of sides) {
      box(yellow,x,0.008,z+s*d*0.5,w,0.01,0.105);
      box(yellow,x+s*w*0.5,0.008,z,0.105,0.01,d-0.12);
    }
    for (let i=0;i<w-1.4;i++) box(yellow,x-w/2+0.74+i,0.009,z,0.21,0.01,d*1.12,0.53);
  }
  // Dispatch doors and service awnings. The cantilever braces land on
  // the wall between openings, leaving both rows of windows clear.
  for (const [x,z,s] of [[-9.5,44,1],[-2.4,32,-1],[5.7,32,-1]]) {
    box(teal,x,3.41,z+s*1.28,4.64,0.14,2.59);
    box(dark,x,3.28,z+s*2.57,4.72,0.18,0.14);
    for (const k of sides) {
      const u=x+k*2.05;
      box(dark,u,2.89,z+s*0.22,0.16,1.27,0.2);
      member(steel,v(u,2.4,z+s*0.25),v(u,3.34,z+s*2.42),0.12,true);
      box(orange,u,3.28,z+s*1.42,0.17,0.17,2.37);
      box(0xffc578,u,3.21,z+s*2.656,0.44,0.07,0.05,0,true);
    }
    plate(s>0?5:1,x,3.12,z+s*2.67,2.67,s>0?0:pi);
    box(0xffdbac,x,3.29,z+s*1.76,1.8,0.06,0.17,0,true);
  }
  // Gate motors and roof services facing the office yard.
  for (const [x,id] of [[-17,8],[-5,2],[7,7],[19,5]]) {
    box(dark,x,1.87,57.67,5.01,3.68,0.19);
    for (let j=0;j<14;j++) {
      // A few replaced slats have a colder finish. The lowest runs are
      // darker where runoff collects under the lip of each sliding joint.
      const tone = j < 2 ? 0x646257 : (j+id)%7 === 3 ? 0x9ca3a2 : (j%3 === 1 ? 0x858c89 : steel);
      box(j===5 ? orange : tone,x,0.17+j*0.208,57.549,4.71,0.17,0.082);
    }
    box(teal,x,3.93,56.36,5.62,0.15,3.1);
    box(dark,x,3.77,54.84,5.64,0.23,0.15);
    plate(id,x,3.52,54.73,2.41,pi);
    for (const k of sides) {
      const u=x+k*2.46;
      box(orange,u,1.93,57.54,0.19,3.89,0.23);
      member(dark,v(u,2.73,57.54),v(u,3.81,54.87),0.16,true);
      box(0xffb565,u,3.72,54.74,0.24,0.12,0.09,0,true);
      box(chalk,u,0.009,55.21,0.12,0.012,4.24);
    }
    hatch(x,53.86,4,1.42);
    // The fixed post carries the operator and cable. The slats behind
    // can travel up to the drum without dragging the switch assembly.
    const post = x+2.46;
    box(dark,post,1.54,57.383,0.15,0.39,0.104);
    box(0x282b29,post,1.54,57.317,0.27,0.49,0.05);
    solid.box(post,1.54,57.23,0.245,0.415,0.137,0x963d24,'paint',0.021);
    inset(post,1.54,57.158,0.219,0.294,894,808,124,157,pi);
    for (let i=0;i<3;i++) {
      const u=post+0.059, y=1.586-i*0.065;
      solid.rod([u,y,57.162],[u,y,57.138],0.029,steel,'metal',12);
      solid.rod([u,y,57.14],[u,y,57.122],0.021,[0x327863,0xcd4225,0x322f28][i],'paint',12);
    }
    solid.pipe([[post,1.742,57.24],[post,1.82,57.24],[post,1.94,57.302],
      [post,2.44,57.302],[post,2.57,57.322],[post,2.6,57.46]],0.021,0x827460,'metal',7,13);
    box(steel,post,1.766,57.24,0.09,0.042,0.072);
    for (const h of [2.09,2.4]) {
      box(steel,post,h,57.352,0.09,0.042,0.17);
    }
  }
  // An offset freight skid breaks up the long rear yard. Two independent
  // load colliders let the player look over the low end. The setback along
  // the office keeps both sill landings and the parcel doorway clear.
  for(const [x,z,w,d,h] of [[-0.75,49.52,3.34,2.42,2.32],[1.82,49.91,1.78,1.64,1.24]]) {
    level.box('planks',x,h/2,z,w,h,d,{uv:1.63});
    level.blob(x,z,w+1.54,d+1.54);
    // Trim the abutting straps short of the joint between pallets.
    for(const y of [0.1,h-0.09]) box(dark,x,y,z,w+0.006,0.14,d+0.026);
    for(const s of sides) {
      for(const t of sides) {
        box(dark,x+s*(w/2-0.106),h/2,z+t*(d/2-0.08),0.214,h,0.205);
        box(orange,x+s*(w/2-0.106),0.29,z+t*(d/2-0.08),0.219,0.27,0.216);
        const u=x+s*w*0.286;
        box(teal,u,h/2,z+t*(d/2+0.013),0.103,h,0.045);
        box(steel,u,h*0.78,z+t*(d/2+0.042),0.155,0.115,0.038);
      }
      box(teal,x+s*w*0.286,h,z,0.101,0.047,d+0.046);
      const u=x+s*(w/2+0.028);
      if(x*s>0) {
        member(steel,v(u,0.17,z-d/2+0.11),v(u,h-0.17,z+d/2-0.11),0.096,true);
        member(steel,v(u+0.019*s,h-0.17,z-d/2+0.11),v(u+0.019*s,0.17,z+d/2-0.11),0.096,true);
      }
      if(h>2) plate(5,x,1.38,z+s*(d/2+0.047),1.45,s>0?0:pi);
    }
  }
  for (const s of sides) {
    box(chalk,0,0.011,49.72+s*1.78,6.79,0.012,0.125);
    box(chalk,s*3.39,0.011,49.72,0.125,0.012,3.408);
  }
  drain(1,52.4,42);
  for (const x of [-13,8]) {
    for (const k of sides) {
      member(k>0?red:steel,v(x+0.28*k,5.93,44.1),v(x+0.28*k,5.93,57.86),0.218);
      box(dark,x,5.49,50.9+6.2*k,1.42,0.31,0.72);
      for (let j=0;j<7;j++) member(dark,v(x+0.28*k,5.93,44.6+j*2),v(x+0.28*k,5.93,44.73+j*2),0.256);
    }
    box(dark,x,5.12,57.6,1.01,3.44,0.39);
    box(orange,x,5.54,50.98,0.18,0.19,13.78);
    box(0xffc88a,x,5.42,50.98,0.14,0.08,1.43,0,true);
  }
  // Loading bays. Make each side identifiable from the long approach.
  for (const s of sides) {
    const z=s<0?-34:-36, accent=s<0?orange:teal;
    const yaw=s*pi/2;
    box(dark,19.58*s,4.93,z,3.16,0.22,6.5);
    box(accent,21.14*s,4.79,z,0.15,0.26,6.62);
    plate(0,s*21.28,4.45,z,3.43,yaw);
    for (const k of sides) {
      const u=z+k*2.98;
      box(accent,s*18.23,2.58,u,0.22,4.74,0.32);
      member(dark,v(s*18.23,3.63,u),v(s*21.13,4.8,u),0.16,true);
      box(0xffc28a,21.23*s,4.78,u,0.08,0.11,0.34,0,true);
      box(0xffe7bc,19.73*s,4.77,z+1.36*k,0.19,0.11,1.78,0,true);
      box(chalk,s*25.52,0.01,u,10.78,0.01,0.13);
      box(orange,s*18.36,1.26,u,0.08,1.3,0.24);
      for (let i=0;i<4;i++) box(dark,18.42*s,0.71+i*0.35,u,0.05,0.15,0.27);
    }
    hatch(s*27.61,z+4.19,11,1.64);
    drain(26*s,z-4.46,11.6);
    plate(s<0?3:6,s*37.2,1.96,s<0?-40.82:-42.15,4.2,s<0?pi:0);
    hatch(s*38.7,s<0?-46.74:-38.61,9,1.91);
    for (const k of sides) {
      const x=s*(37.5+4.2*k);
      box(chalk,x,0.011,s<0?-50.76:-35.63,0.125,0.01,5.5);
    }
    // North end power conduit follows the perimeter, with insulators
    // and brackets against the wall rather than freestanding posts.
    const x=37*s;
    for (let i=0;i<5;i++) {
      const u=x+6*(i-2);
      box(dark,u,3.49,-57.59,0.23,3.91,0.22);
      box(dark,u,4.06,-57.26,0.24,0.24,1.12);
      member(steel,v(u,3.15,-57.6),v(u,4.06,-56.73),0.13,true);
      box(orange,u,4.28,-57.1,0.13,0.6,0.84);
      box(0xffbc72,u,3.91,-56.84,0.22,0.16,0.27,0,true);
      if (i%2===1) {
        plate(i===1?8:7,u,2.46,-57.34,2.67);
        hatch(u,-55.9,5.82,1.86);
      }
    }
    for (const k of sides) {
      const u=x+11.82*k;
      member(red,v(u,2.72,-57.84),v(u,4.38,-57.11),0.198);
    }
    member(red,v(x-12,4.38,-57.11),v(x+12,4.38,-57.11),0.19);
    for (const u of [-6.9,15.65]) {
      plate(4,s*15.27,3.36,u,3.81,yaw);
      for (const k of sides) {
        box(dark,15.27*s,1.82,u+2.38*k,0.14,3.53,0.28);
        for (let i=0;i<3;i++) box(yellow,15.36*s,0.38+i*0.48,u+2.38*k,0.06,0.21,0.27);
      }
    }
  }
  // Exposed masonry, temporary lighting and bent shoring at the west ruins.
  const brick=[0x984734,0x9a5e49,0x69372c,0x83675c];
  for (const [x,z,d] of [[-37.9,-16,7],[-38,18,7],[-34.5,34,6]]) {
    const a=z+d*0.3;
    for (let i=0;i<6;i++) {
      for (const k of sides) {
        const u=a+k*(d*0.118+0.08*Math.sin(i*4+k));
        box(brick[i%4],x+0.184,1.055+i*0.14,u,0.075,0.129,0.27);
      }
    }
    for (let i=0;i<7;i++) {
      box(brick[i%4],x+0.17,1.86,a+(i-3)*0.185,0.09,0.14,0.177);
      if(i<4) box(brick[3-i],x+0.18,2.0,a+(i-2)*0.19,0.077,0.119,0.18);
      if(i>3) box(brick[6-i],x+0.19,0.94,a+(i-4)*0.235,0.065,0.128,0.228);
    }
    for(let i=0;i<30;i++) {
      const u=z+(1.48+0.91*Math.sin(i*3))*(i%2?1:-1);
      const size=0.12+0.09*Math.sin(i*33);
      finish(new THREE.BoxGeometry(size*(1+0.3*Math.sin(i*5)),0.84*size,(1.6+0.8*Math.cos(i*4))*size)
        .rotateZ(i*0.39).rotateY(i*2.5).translate(x+1.32+0.56*Math.sin(6*i),size*0.35,u),
        i%5===0?steel:brick[i%4]);
    }
    member(dark,v(x-0.2,3.21,z+d*0.46),v(x+0.23,3.21,z-0.51),0.148,true);
    for (let i=0;i<3;i++) {
      const u=z+i*0.7+0.8;
      member(0x70402f,v(x-0.05,3.16,u),v(x+0.16*i,3.56+0.43*Math.sin(i*2),u-0.16),0.021);
    }
    box(dark,x+0.29,2.85,z+0.21,0.32,0.36,0.76);
    box(orange,x+0.45,2.87,z+0.21,0.071,0.29,0.72);
    box(0xffd294,x+0.49,2.87,z+0.21,0.03,0.2,0.62,0,true);
    member(dark,v(x+0.23,2.81,z+0.51),v(x+0.23,2.6,z+d*0.44),0.025);
    member(dark,v(x+0.23,2.6,z+d*0.44),v(x+0.23,0.27,z+d*0.44),0.025);
    box(teal,x+0.24,1.3,z+d*0.44,0.158,0.72,0.42);
  }
  // Pack local paperwork, a shift monitor and aisle markers in the blank
  // foot of the existing signage atlas. Leave the white light swatch clear.
  function print(u,v,w,h,word,color,sz) {
    c.fillStyle=color;
    c.font='bold '+sz+'px sans-serif';
    c.fillText(word,u,v+h*0.8,w);
  }
  c.fillStyle='#13232b'; c.fillRect(0,808,396,212);
  print(12,818,368,26,'DISPATCH   /   NORTH  YARD','#9edee4',22);
  for (let j=0;j<6;j++) {
    const y=854+j*26;
    c.fillStyle=j===2?'#89542d':j%2?'#213f4a':'#294958';
    c.fillRect(7,y,381,23);
    print(14,y,365,21,['016','911','024','165','933','365'][j]+'     '+['Steel coils','Coal hoppers','Transfer','Brass fittings','Fuel pumps','Coolant'][j], '#c9eceb',17);
    print(286,y,90,21,['05:30','05:45','HOLD','06:10','06:35','08:15'][j],j===2?'#fff7b8':'#77ebba',17);
  }
  c.fillStyle='#ddd5b9'; c.fillRect(401,808,154,212);
  print(411,817,126,24,'WAYBILL','#142532',22);
  for(let j=0;j<9;j++) {
    c.fillStyle='#516068'; c.fillRect(411,852+j*13,126,1);
    c.fillRect(414,848+j*13,14+(j*31)%91,3);
  }
  for(let j=0;j<42;j++) c.fillRect(415+j*2.9,972,1+j%2,29);
  c.save();
  c.translate(476,920); c.rotate(-0.17);
  c.strokeStyle='#813323'; c.lineWidth=3; c.strokeRect(-48,-19,96,33);
  print(-44,-20,88,33,'CLEARED','#973c27',20);
  c.restore();
  ageSign(c,401,808,154,212,430,'paper');
  for(let j=0;j<6;j++) {
    const u=562+(j%3)*108, w=808+Math.floor(j/3)*105;
    c.fillStyle=j<3?'#d88634':'#2e7181'; c.fillRect(u,w,104,101);
    print(u+10,w+7,84,81,(j<3?'A':'B')+(1+j%3),'#fff2cd',65);
    ageSign(c,u,w,104,101,940+j);
  }
  function inset(x,y,z,w,h,u,v,du,dv,yaw=0,pitch=0) {
    const g = new THREE.PlaneGeometry(w,h), uv=g.attributes.uv;
    for(let j=0;j<4;j++) uv.setXY(j,(u+2+(du-4)*uv.getX(j))/1024,
      1-(v+2+(dv-4)*(1-uv.getY(j)))/1024);
    finish(g.rotateX(pitch).rotateY(yaw).translate(x,y,z),0xffffff,'plate');
  }
  // The two standing counters share a monitor and a sorting tray. The other
  // terminals sit on the existing 78 cm desks. Keep the aisle edge clear.
  for (const [x,y,z] of [[0.45,1.05,35.4],[-9,0.84,34.3],[1.2,0.84,41.1],[-9.65,4.18,40.95],[0.8,4.18,35.6]]) {
    box(ink,x,y+0.015,z+0.18,0.27,0.03,0.19);
    box(dark,x,y+0.16,z+0.2,0.068,0.28,0.05);
    box(ink,x,y+0.29,z+0.15,0.565,0.325,0.07);
    inset(x,y+0.293,z+0.113,0.535,0.285,0,808,396,212,pi);
    box(0x6ff4cc,x-0.24,y+0.136,z+0.112,0.018,0.005,0.006,0,true);
    box(dark,x,y+0.012,z-0.18,0.419,0.024,0.153);
    for(let k=0;k<5;k++) box(ink,x,y+0.027,z-0.23+k*0.026,0.404,0.012,0.021);
    box(ink,x-0.293,y+0.018,z-0.16,0.062,0.036,0.104);
    box(0xa8824e,x+0.522,y+0.015,z-0.069,0.276,0.03,0.343,0.17);
    inset(x+0.522,y+0.047,z-0.069,0.235,0.301,401,808,154,212,pi+0.17,-pi/2);
    for(let j=0;j<4;j++) box(j===2?red:chalk,x+0.522,y+0.032+j*0.004,z-0.069,0.239,0.004,0.31,0.17+0.036*j);
    // Ceramic cup with rolled lip and dark inset.
    const mx=x-0.465,mz=z+0.021;
    member(teal,v(mx,y,mz),v(mx,y+0.121,mz),0.055);
    member(chalk,v(mx,y+0.117,mz),v(mx,y+0.124,mz),0.057);
    member(ink,v(mx,y+0.124,mz),v(mx,y+0.125,mz),0.05);
    finish(new THREE.TorusGeometry(0.036,0.008,5,12).translate(mx-0.055,y+0.063,mz),teal);
  }
  for(let i=0;i<5;i++) {
    const x=1.64+i*0.119;
    box([teal,red,yellow,dark,steel][i],x,1.22,35.57,0.112,0.34,0.26);
    box(chalk,x,1.27,35.435,0.086,0.124,0.014);
    box(ink,x,1.134,35.435,0.044,0.037,0.014);
  }
  // Pinboard, overhead conduits and a shaded strip above the yard plan.
  box(0x805b3c,5.89,1.76,37.882,1.47,1.22,0.089);
  for(let j=0;j<8;j++) {
    const x=5.38+(j%4)*0.336, y=2.01-Math.floor(j/4)*0.5;
    inset(x,y,37.83,0.301,0.411,401,808,154,212,pi);
    box(j%2?red:teal,x,y+0.171,37.82,0.033,0.032,0.024);
  }
  for(const dz of [0.16,0.32]) member(steel,v(-3.92,3,38-dz),v(6.9,3,38-dz),0.035);
  for(const x of [-2.68,0.28,2.22,5.5]) box(dark,x,3.069,37.76,0.065,0.16,0.41);
  box(dark,1.25,2.57,37.783,2.31,0.094,0.3);
  box(0xffdaa5,1.25,2.51,37.69,2.18,0.041,0.061,0,true);

  // A bridge crane travels along the two overhead rails between the racks.
  // Its hoist is parked over the eastern aisle, above the highest cargo.
  for (const z of [-35.2,-41.5]) {
    box(steel,0,6.44,z,35.6,0.19,0.16);
    for(const x of [-15,-9,-3,3,9,15]) {
      box(dark,x,6.93,z,0.179,1.04,0.18);
      box(orange,x,6.56,z,0.31,0.19,0.34);
    }
  }
  for(const x of [10.66,11.62]) {
    box(orange,x,5.99,-38.35,0.3,0.68,7.33);
    for(const y of [5.66,6.29]) box(yellow,x,y,-38.35,0.45,0.085,7.46);
    for(let i=0;i<9;i++) box(red,x,5.98,-41.77+0.86*i,0.356,0.55,0.048);
  }
  box(ink,11.14,5.47,-37.28,1.68,0.32,1.47);
  member(steel,v(10.44,5.28,-37.28),v(11.83,5.28,-37.28),0.214);
  warehouseMotion(level, solid);
  // Warm aisle markers contrast with the cooler light from the upper panes.
  for(let i=0;i<6;i++) {
    const x=-8+8*(i%3), z=i<3?-38.5:-32;
    for(const s of sides) {
      box(orange,x+3*s,2.36,z,0.101,0.16,1.23);
      box(ink,x+3.065*s,2.38,z,0.061,0.43,0.42);
      inset(x+3.099*s,2.38,z,0.368,0.368,562+(i%3)*108,i<3?808:913,104,101,s*pi/2);
      for(const y of [0.148,1.31,2.5]) box(yellow,x,y,z+s*0.592,5.99,0.059,0.028);
      // Reflective inventory strips sit on a channel, with one barcode
      // below each shelf. Only the row marker emits light here.
      for(const u of [-1.47,1.47]) {
        box(ink,x+u,2.416,z+s*0.561,1.69,0.108,0.071);
        box(chalk,x+u,2.416,z+s*0.6,1.585,0.066,0.015);
        inset(x+u,2.416,z+s*0.611,0.301,0.074,408,964,134,44,s>0?0:pi);
      }
    }
  }
  for(const s of sides) {
    const z=s<0?-34:-36;
    box(ink,18*s,4.39,z,1.03,0.69,5.12);
    for(const k of sides) box(dark,18*s,2.31,z+k*2.422,1.05,4.62,0.147);
    for(const x of [17.47,18.51]) {
      box(teal,x*s,4.39,z,0.37,0.81,5.29);
      box(0xffdb8f,(x+(x<18?-0.223:0.223))*s,4.031,z,0.136,0.071,4.86,0,true);
      for(const k of sides) {
        box(orange,x*s,2.33,z+k*2.422,0.32,4.65,0.18);
        for(let j=0;j<4;j++) box(ink,x*s,0.412+0.426*j,z+k*2.422,0.358,0.21,0.231);
      }
    }
    // Framing and luminous fluted glass above the receiving entrance.
    const x=18*s;
    box(ink,x,6.55,z,0.38,2.758,6.22);
    for(let i=0;i<12;i++) {
      const u=z-2.75+0.5*i;
      for(let j=0;j<3;j++) box([0x98b8be,0xc4d0c8,0xa5bcc2,0x869ca5][(i*5+j*i)%4],
        x,5.73+0.82*j,u,0.409,0.768,0.457,0,true);
    }
    for(const h of [5.25,7.86]) box(steel,x,h,z,0.57,0.09,6.51);
    for(const k of sides) {
      const u=z+6.24*k;
      box(teal,17.782*s,1.025,u,0.094,2.024,6.88);
      box(yellow,17.699*s,2.058,u,0.075,0.08,6.91);
      for(const t of sides) member(steel,v(17.71*s,2.1,u+2.91*t),v(17.71*s,5.84,u-2.91*t),0.093,true);
    }
  }
  // Each tape stripe ends in a stop bar and loading edge. The 4 cm
  // concrete overlay sits above the exterior ground in this footprint.
  for(const s of sides) {
    box(chalk,s*11.55,0.046,-35.08,0.152,0.016,13.723);
    for (const z of [-35.25,-41.2,-28.9]) {
      box(yellow,s*11.594,0.056,z,0.364,0.017,0.667);
      for(const side of sides) box(ink,s*11.597,0.067,z+side*0.222,0.352,0.012,0.091);
    }
  }
  // Power cubicle on the short northern return of the east shelter.
  // Its vertical straps follow the corner and stop short of the aisle.
  box(teal,32.23,0.622,-40.26,0.07,1.221,4.36);
  box(orange,32.253,1.238,-40.25,0.101,0.105,4.35);
  for(const z of [-38.12,-41.87]) {
    box(dark,32.254,1.998,z,0.17,3.98,0.21);
    box(yellow,32.255,0.93,z,0.193,1.84,0.229);
    for(let i=0;i<4;i++) box(ink,32.26,0.27+i*0.43,z,0.199,0.158,0.231);
  }
  for(const z of [-39.61,-39.78,-40.43]) {
    member(steel,v(32.311,0.1,z),v(32.311,3.873,z),0.044);
    for(const y of [0.431,2.999,3.671]) box(dark,32.282,y,z,0.181,0.067,0.143);
  }
  box(dark,32.34,1.717,-40,0.26,1.252,1.437);
  box(steel,32.44,1.716,-40,0.118,1.17,1.354);
  for(let j=0;j<7;j++) box(ink,32.502,1.56+j*0.091,-39.747,0.073,0.046,0.678);
  plate(9,32.39,2.69,-40,2.49,pi/2);
  box(0xfcc579,32.51,2.23,-40.44,0.032,0.071,0.216,0,true);
  box(0xbc4231,32.51,2.06,-40.44,0.041,0.131,0.18);
  // Rigid wall brackets carry both power and signal. The red drop pipes
  // frame the window bays without crossing any usable opening.
  for(const x of [-12.8,-5.75,2.14,8.85]) {
    member(red,v(x,0.12,44.25),v(x,7.94,44.25),0.115);
    for(const y of [0.24,1.19,3.39,5.55,7.11]) box(steel,x,y,44.195,0.27,0.116,0.399);
    box(dark,x,4.29,44.199,0.564,0.991,0.199);
    box(teal,x,4.29,44.312,0.51,0.923,0.152);
    for(let j=0;j<6;j++) box(ink,x,4.08+j*0.07,44.395,0.413,0.033,0.051);
    box(0xffb264,x,4.62,44.4,0.218,0.074,0.031,0,true);
  }
  for(const y of [6.53,6.69]) member(ink,v(-14,y,44.192),v(10,y,44.192),0.052);
  // Weathered grain elevators beyond the western boundary. One long belt
  // gallery runs between the head houses. The two risers break the skyline
  // at different heights from Receiving and the wet lane behind Dispatch.
  function hopper(x,z,h,r,color) {
    const ring = (y,top,base,height,col) =>
      finish(new THREE.CylinderGeometry(top,base,height,18).translate(x,y,z),col);
    ring(h/2,r,r,h,color);
    for(const y of [0.64*h,0.86*h,h-0.24]) ring(y,r+0.08,r+0.08,0.21,dark);
    ring(h-1.95,r+0.044,r+0.044,1.08,red);
    ring(h+r*0.195,r*0.19,r*1.032,r*0.39,steel);
    box(dark,x,h+r*0.39,z,1.5,1.11,1.5);
    for(const side of sides) box(steel,x+r,0.5*h,z+side*0.34,0.102,h,0.098);
    for(let i=1;i<h;i+=0.68) box(dark,x+r+0.047,i,z,0.082,0.066,0.82);
    for(let i=0;i<10;i++) {
      const a=i*pi/5;
      box(dark,x+r*Math.cos(a),h+0.48,z+r*Math.sin(a),0.12,1.31,0.12);
    }
    finish(new THREE.TorusGeometry(r,0.061,3,20).rotateX(pi/2).translate(x,h+1.05,z),dark);
  }
  const beltX=-74;
  for(const [z,h] of [[-36,21],[52,26]]) {
    box(steel,beltX,h/2-0.28,z,7.64,h-0.56,6.61);
    box(red,beltX,h-1.64,z,8.6,3.89,7.04);
    box(ink,beltX,h+0.37,z,9.04,0.247,7.29);
    for(let i=-2;i<=2;i++) box(i===1?0xffcf82:ink,beltX+4.32,h-1.3,z+i*1.196,0.079,1.68,1.02,0,i===1);
    for(const k of sides) {
      const end=z+k*7.82;
      hopper(beltX,end,h-5+k,4.14,k<0?0xb7b196:0x855749);
      member(teal,v(beltX,h-2.34,z),v(beltX,h-3.66+k,end),0.69,true);
      member(dark,v(beltX+3.8,-0.07,z+k*2.927),v(beltX+3.8,h,z+k*2.927),0.34,true);
      member(steel,v(beltX,h+0.31,z+k*2.3),v(beltX,h+3.1,z+k*2.3),0.122);
      box(0xff6031,beltX,h+3.24,z+k*2.3,0.31,0.34,0.31,0,true);
    }
  }
  // Level conveyor with inclined steel bracing and a visible cable tray.
  const railX=beltX+1.42;
  box(dark,railX,21.12,8,1.55,0.218,82);
  box(steel,railX,19.43,8,1.47,0.236,82);
  box(red,railX,19.98,8,1.21,0.53,82);
  for(let i=0;i<41;i++) {
    const a=-33+2*i;
    member(steel,v(railX+0.66,i%2?21.1:19.41,a),v(railX+0.66,i%2?19.41:21.1,a+2),0.153,true);
  }
  for(const z of [-19,4,30]) {
    for(const s of sides) member(dark,v(railX,0,z+s*2.54),v(railX,19.48,z+s*0.77),0.403,true);
    box(red,railX,18.73,z,1.495,1.21,2.52);
    for(let i=0;i<5;i++) member(steel,v(railX,i*3.56,z-2.42+i*0.33),v(railX,i*3.56+3.56,z+2.12-i*0.33),0.139,true);
  }

  // Three low cowls, ridge vent and tall extraction trunk stand on the roof
  // slab. Keep the machinery above the clerestory and below the utility span.
  box(ink,4,9.43,-37.41,23,0.51,4.1);
  box(teal,4,9.984,-37.41,22.53,0.94,3.88);
  for(const z of [-39.42,-35.4]) {
    for(let i=0;i<4;i++) box(steel,4,9.725+0.19*i,z,22.4,0.076,0.309);
  }
  for(const x of [-6.6,-1.1,4.4,9.9,15]) box(steel,x,10.48,-37.41,0.16,0.15,4.32);
  for(const [x,z,h] of [[13.25,-37.61,1.58],[8.64,-37.61,2.25],[3.22,-37.61,1.37]]) {
    const y=10.39+h;
    member(dark,v(x,10.39,z),v(x,y,z),0.833);
    member(red,v(x,y-0.82,z),v(x,y-0.51,z),0.86);
    member(steel,v(x,y-0.29,z),v(x,y-0.107,z),0.931);
    finish(new THREE.CylinderGeometry(0.35,1.067,0.416,12).translate(x,y+0.18,z),dark);
  }
  // Braced rooftop platform with a rear walkway and obstruction lights.
  for(const z of [-43.6,-41.2]) {
    for(const x of [8.2,13.63]) {
      box(dark,x,10.29,z,0.14,2.17,0.138);
      member(steel,v(x-1.876,9.2,z),v(x,11.22,z),0.108,true);
    }
    box(red,10.919,11.21,z,5.7,0.238,0.32);
  }
  box(steel,10.91,11.369,-42.4,5.88,0.139,2.65);
  for(const k of sides) {
    const x=10.91+2.81*k;
    box(dark,x,11.84,-42.4,0.081,1.12,0.113);
    box(0xff6a2b,x,12.415,-42.4,0.172,0.246,0.172,0,true);
  }
  // Galvanized rooftop exhausts opposite the bridge. Their chimneys rise at
  // different heights so the power house still reads in the backlight.
  for(const [x,z,y] of [[-6.1,37.3,10.1],[1.17,39.1,9.39],[4.44,37.9,10.23]]) {
    box(steel,x,7.88,z,2.14,1.72,1.98);
    for(let j=0;j<6;j++) box(ink,x,7.59+0.169*j,z+1,1.88,0.094,0.092);
    member(dark,v(x,8.73,z),v(x,y,z),0.52);
    member(steel,v(x,y-0.43,z),v(x,y-0.25,z),0.646);
    finish(new THREE.CylinderGeometry(0.351,0.766,0.324,10).translate(x,y+0.123,z),red);
  }

  // Marks in the concrete under the racks. Carry two wheel scuffs across
  // each expansion joint, interrupted at patches of old pale aggregate.
  // Stream the small planes together instead of constructing an object
  // for each fleck. One partial batch per aisle keeps culling effective.
  const marks = [], tints = [], indices = [], shade = new THREE.Color();
  function chip(x,z,w,d,angle,color,y) {
    const a=Math.cos(angle), b=Math.sin(angle), n=marks.length/3;
    shade.set(color);
    for(const s of sides) for(const t of sides) {
      const u=w*t*0.5, v=d*s*0.5;
      marks.push(x+u*a+v*b,y,z+v*a-u*b);
      tints.push(shade.r,shade.g,shade.b);
    }
    indices.push(n,n+2,n+1,n+1,n+2,n+3);
  }
  function flushMarks() {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(marks,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
    g.setIndex(new THREE.Uint16BufferAttribute(indices,1));
    finish(g,0xffffff);
    marks.length=tints.length=indices.length=0;
  }
  for(const x of [-13.54,-9.67,-5.8,-1.93,1.94,5.81,9.68,13.55]) {
    chip(x,-36.28,0.027,16.71,0,0x51463b,0.043);
    chip(x-0.023,-36.28,0.016,16.71,0,0xab9882,0.044);
  }
  flushMarks();
  for(const z of [-35.25,-41.2,-28.9]) {
    for(const k of sides) {
      chip(0,z+k*1.309,22.89,0.078,0,yellow,0.047);
      chip(0,z+k*1.407,22.89,0.047,0,chalk,0.048);
      for(let j=0;j<50;j++) {
        const x=-11.29+0.456*j;
        const wander=0.22*Math.sin(0.184*x+z)+0.012*Math.cos(j*3.7);
        const shade=[0x66554a,0x51483f,0x483e38,0x7a685c][(j*17)%4];
        chip(x,z+0.773*k+wander,0.322+0.1*Math.cos(4.32*j),0.135+0.068*Math.cos(1.64*j),
          -0.078*Math.cos(x*0.3),shade,0.046);
        const u=x+0.115*Math.sin(j*341);
        chip(u,z+k*1.307,0.074+0.044*Math.sin(1.38*j),0.089,0.23*j,0x705a46,0.052);
      }
    }
    flushMarks();
  }
  // Reinforced feet and inventory tags reveal the age and function of each rack.
  for(const x of [-8,0,8]) for(const z of [-38.5,-32]) {
    for(const k of sides) {
      const u=x+3*k;
      for(const side of sides) {
        const t=z+side*0.553;
        box(dark,u,0.142,t,0.235,0.201,0.251);
        box(yellow,u,0.34,t,0.143,0.237,0.137);
        box(red,u,0.238,t,0.154,0.072,0.155);
      }
      for(const side of sides) {
        const a=u+0.075*k;
        member(orange,v(a,0.49,z+0.515*side),v(a,1.226,z-0.512*side),0.031,true);
      }
      box(steel,u+0.061*k,1.262,z,0.072,0.181,1.21);
      for(let i=-2;i<=2;i++) box(i%2?ink:yellow,u+0.106*k,1.26,z+i*0.207,0.032,0.134,0.185);
    }
  }
  solid.finish();
  const map=new THREE.CanvasTexture(sheet);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const backlit=new THREE.MeshBasicMaterial({ map,vertexColors:true });
  const mesh = new THREE.Mesh(mergeGeometries(illuminated, false), backlit);
  mesh.name = backlit.name = 'depotSigns';
  mesh.matrixAutoUpdate = false;
  for (const part of illuminated) part.computeBoundingBox();
  prepareStaticBatch(mesh, illuminated);
  level.group.add(mesh);
}

function warehouseMotion(level, solid) {
  // Project the scan in the part's own frame, so it turns with the hardware.
  // Keep the same texel density on a narrow strap as on the full blade.
  const metal = detailMaterial(level, 'metal'), tile = 0.86;
  function plate(w, h, d, x, y, z) {
    return worldBox(w,h,d,tile,{ offset: {x,y,z} }).deleteAttribute('uv1').translate(x,y,z);
  }
  function cylinder(r, h, segments, base = r) {
    const g = new THREE.CylinderGeometry(r,base,h,segments);
    const uv = g.attributes.uv;
    const wall = (segments + 1) * 2;
    for (let i = 0; i < uv.count; i++) {
      const w = i < wall ? pi*(r+base) : 2*r;
      uv.setXY(i, uv.getX(i)*w/tile, uv.getY(i)*(i < wall ? h : w)/tile);
    }
    return g;
  }
  // The cables, block and hook swing around the drum axis as one part.
  // Measure the pendulum to the heavy block, 1.10 m below the drum.
  const fall = 1.1, rig = [];
  for (const x of [-0.38, 0.38]) {
    for (const s of sides) {
      const rope = cylinder(0.028, Math.hypot(fall, 0.17), 6);
      rig.push(tint(rope.rotateX(s * Math.atan2(0.17, fall)).translate(x, -fall/2, s*0.095), ink));
    }
    rig.push(tint(plate(0.23,0.4,0.36,x,-fall+0.03,0), yellow));
    rig.push(tint(cylinder(0.081,0.399,12).rotateX(pi/2).translate(x,-fall,0), dark));
    rig.push(tint(cylinder(0.054,0.43,6).rotateX(pi/2).translate(x,-fall,0), steel));
  }
  rig.push(tint(plate(1.15,0.29,0.38,0,-fall,0), orange));
  rig.push(tint(cylinder(0.115,0.083,12).translate(0,-fall-0.176,0), dark));
  rig.push(tint(new THREE.TorusGeometry(0.17,0.048,6,16,pi*1.54).rotateZ(pi*0.48)
    .rotateY(-pi/2).translate(0,-fall-0.319,0), steel));
  const hook = new THREE.Mesh(mergeGeometries(rig), metal);
  hook.name = 'depot-hoist';
  hook.receiveShadow = true;
  hook.position.set(11.14, 5.28, -37.28);
  const omega = Math.sqrt(9.81 / fall);
  level.addMotion(hook, (time, wind) => {
    hook.rotation.x = (0.053 + 0.014 * wind.z) * Math.sin(time * omega);
  });

  // The slow ceiling fans hang from the lower truss chords. The 4.8 m
  // sweeps stay south of the bridge crane, below the lights and above B.
  const z = -31.2, height = 6.25;
  for (const x of [-9, 9]) {
    solid.box(x,7.31,z,0.31,0.09,0.41,dark);
    solid.rod([x,6.53,z],[x,7.3,z],0.064,steel);
    for (const s of sides) solid.rod([x,6.6,z],[x,7.37,z+s*0.63],0.018,ink,'paint',5);
    solid.rod([x,6.31,z],[x,6.59,z],0.23,teal,'paint',16,0.18);
    solid.rod([x,6.5,z],[x,6.55,z],0.21,orange,'paint',16);
  }
  const rotor = [tint(cylinder(0.32,0.19,16,0.284),dark),
    tint(cylinder(0.183,0.047,12).translate(0,-0.11,0),orange),
    tint(cylinder(0.078,0.038,6).translate(0,-0.146,0),steel)];
  for (let i = 0; i < 6; i++) {
    // Pitched blades, retaining straps and upturned high-visibility tips.
    const blade = plate(2.14,0.054,0.255,1.32,0,0);
    const strap = plate(0.23,0.09,0.27,0.35,0,0);
    const tip = plate(0.055,0.19,0.285,2.38,0.045,0);
    for (const [part, color] of [[blade,0xd8d9c9],[strap,steel],[tip,yellow]]) {
      rotor.push(tint(part.rotateX(0.19).rotateY(i*pi/3), color));
    }
  }
  const fans = new THREE.InstancedMesh(mergeGeometries(rotor), metal, 2);
  fans.name = 'depot-ceiling-fans';
  fans.receiveShadow = true;
  fans.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const spin = new THREE.Matrix4();
  function turn(time) {
    fans.setMatrixAt(0, spin.makeRotationY(29*pi/30*time).setPosition(-9,height,z));
    fans.setMatrixAt(1, spin.makeRotationY(34*pi/30*time+0.57).setPosition(9,height,z));
    fans.instanceMatrix.needsUpdate = true;
  }
  turn(0);
  fans.computeBoundingSphere();
  level.addMotion(fans, turn);
}
