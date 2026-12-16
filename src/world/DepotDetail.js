import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldUV } from './Geo.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const dark = 0x344049, steel = 0x8e9795, orange = 0xe99742, teal = 0x33767a;
const yellow = 0xe4b454, red = 0xad462e, chalk = 0xe1d7bb;
const sides = [-1, 1], pi = Math.PI;

// Only the freight skid affects navigation. Keep its trim, wall fixtures,
// floor inlays and services out of the collision, nav and PVS inputs.
export function dressDepot(level) {
  const solid = [], illuminated = [];
  function finish(g, color, lit = false) {
    const { position } = g.attributes;
    const shade = new THREE.Color(color);
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < colors.length; i += 3) shade.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (!lit) {
      worldUV(g, 1.8);
      g.deleteAttribute('uv1');
    } else if (lit === true) {
      // White patch of the signage atlas, tinted by vertex color.
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.94, 0.02);
    }
    (lit ? illuminated : solid).push(g);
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
    const accent = ['#ffb944','#58b9bc','#f28146'][id % 3];
    const x = id % 2 * 512, y = Math.floor(id / 2) * 160;
    c.fillStyle = '#111d24'; c.fillRect(x,y,512,160);
    c.fillStyle = accent; c.fillRect(x+10,y+10,492,6);
    c.fillRect(x+10,y+21,7,129);
    c.fillStyle = '#f6e8c8'; c.font = 'bold 67px sans-serif';
    c.fillText(signs[id], x+33, y+99, 447);
    c.fillStyle = accent; c.font = 'bold 20px sans-serif';
    c.fillText('I R O N L I N E    /    L O G I S T I C S',x+34,y+135,364);
    for (let j=0;j<5;j++) c.fillRect(x+416+15*j,y+118,8,18);
  }
  function plate(id,x,y,z,width,yaw = 0) {
    const h = width * 0.3125;
    box(dark, x, y, z, width+0.1, h+0.1, 0.096, yaw);
    const g = new THREE.PlaneGeometry(width,h);
    const { uv } = g.attributes;
    for (let j=0;j<4;j++) uv.setXY(j,(id%2*512+3+506*uv.getX(j))/1024,
      1-(Math.floor(id/2)*160+157-154*uv.getY(j))/1024);
    finish(g.rotateY(yaw).translate(x+Math.sin(yaw)*0.056,y,z+Math.cos(yaw)*0.056),0xffffff,'plate');
  }
  // Thin ribbed storm drains with a painted setback. Recess strips run
  // through the yard on both sides of the warehouse.
  function drain(x,z,length) {
    box(0x11171b,x,0.007,z,length,0.012,0.48);
    const n = Math.ceil(length / 0.22);
    for (let i=0;i<n;i++) box(steel,x+length*((i+0.5)/n-0.5),0.014,z,0.108,0.013,0.42);
    for (const s of sides) box(steel,x,0.009,z+s*0.257,length,0.013,0.044);
  }
  function hatch(x,z,w,d) {
    for (const s of sides) {
      box(yellow,x,0.008,z+s*d*0.5,w,0.01,0.105);
      box(yellow,x+s*w*0.5,0.008,z,0.105,0.01,d);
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
  for (const [x,id] of [[-17,9],[-5,2],[7,7],[19,5]]) {
    box(dark,x,1.87,57.67,5.01,3.68,0.19);
    for (let j=0;j<14;j++) box(j===5 ? orange : steel,x,0.17+j*0.208,57.549,4.71,0.17,0.082);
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
    box(red,x+1.82,1.76,57.45,0.29,0.51,0.14);
    box(0xfc5439,x+1.82,1.83,57.37,0.13,0.08,0.024,0,true);
  }
  // An offset freight skid breaks up the long rear yard. Two independent
  // load colliders let the player look over the low end. The setback along
  // the office keeps both sill landings and the parcel doorway clear.
  for(const [x,z,w,d,h] of [[-0.75,49.52,3.34,2.42,2.32],[1.82,49.91,1.78,1.64,1.24]]) {
    level.box('planks',x,h/2,z,w,h,d,{uv:1.63});
    level.blob(x,z,w+1.54,d+1.54);
    for(const s of sides) {
      for(const t of sides) {
        box(dark,x+s*(w/2-0.083),h/2,z+t*(d/2-0.08),0.214,h,0.205);
        box(orange,x+s*(w/2-0.083),0.29,z+t*(d/2-0.08),0.219,0.27,0.216);
        const u=x+s*w*0.286;
        box(teal,u,h/2,z+t*(d/2+0.013),0.103,h,0.045);
        box(steel,u,h*0.78,z+t*(d/2+0.042),0.155,0.115,0.038);
      }
      for(const y of [0.1,h-0.09]) box(dark,x,y,z,w+0.032,0.14,d+0.03);
      box(teal,x+s*w*0.286,h,z,0.103,0.047,d+0.046);
      const u=x+s*(w/2+0.028);
      member(steel,v(u,0.17,z-d/2+0.11),v(u,h-0.17,z+d/2-0.11),0.096,true);
      member(steel,v(u,h-0.17,z-d/2+0.11),v(u,0.17,z+d/2-0.11),0.096,true);
      if(h>2) plate(5,x,1.38,z+s*(d/2+0.047),1.45,s>0?0:pi);
    }
  }
  for (const s of sides) {
    box(chalk,0,0.011,49.72+s*1.78,6.79,0.012,0.125);
    box(chalk,s*3.39,0.011,49.72,0.125,0.012,3.56);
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
      box(orange,u,4.28,-57.12,0.13,0.6,0.84);
      box(0xffbc72,u,3.91,-56.84,0.22,0.16,0.27,0,true);
      if (i%2===1) {
        plate(i===1?8:9,u,2.46,-57.34,2.67);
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
      finish(new THREE.BoxGeometry(size,0.84*size,2*size)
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
  const paint=new THREE.MeshStandardMaterial({
    vertexColors:true, normalMap:level.mats.get('metalPainted').normalMap,
    normalScale:new THREE.Vector2(0.34,0.34), roughness:0.58, metalness:0.27
  });
  level.mats.applyUnify(paint,'prop');
  const map=new THREE.CanvasTexture(sheet);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const backlit=new THREE.MeshBasicMaterial({ map,vertexColors:true });
  for (const [name,parts,mat] of [['depotServices',solid,paint],['depotSigns',illuminated,backlit]]) {
    const mesh=new THREE.Mesh(mergeGeometries(parts,false),mat);
    mesh.name=mat.name=name;
    mesh.receiveShadow=parts===solid;
    mesh.matrixAutoUpdate=false;
    level.group.add(mesh);
  }
}
