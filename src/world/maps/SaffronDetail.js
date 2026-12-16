import * as THREE from 'three';

const pi = Math.PI, sides = [-1, 1];
const brass = 0xcc9542, ivory = 0xffdfaf, umber = 0xa36641, lapis = 0x225b71, iron = 0x504137;
const foliage = [0x74972c, 0x5d8531, 0xa7b63f, 0x415a2a, 0x568144];
const { sin, cos } = Math;

// A folded blade with a central vein and a slight curl at its tip.
// All vertices are authored in world metres. One mesh per cluster.
function spray(d, x, y, z, count, spread, rise, phase) {
  const points = [], indices = [];
  for (let i=0;i<count;i++) {
    const angle = phase + i*2.4, r = spread*(0.75+0.25*cos(i*11.1));
    const u = r*sin(angle), w = r*cos(angle), h = rise*(0.86+0.35*sin(i*1.7));
    const base = points.length/3;
    points.push(x, y, z, x+u*0.51, y+h*0.81, z+w*0.51,
      x+u*0.55-w*0.18, y+h*0.64, z+w*0.55+u*0.18,
      x+u*0.55+w*0.18, y+h*0.64, z+w*0.55-u*0.18,
      x+u, y+h*(0.87+0.24*cos(phase+i*4)), z+w);
    for (const j of [0,1,2, 2,1,4, 0,3,1, 1,3,4]) indices.push(base+j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  d.add(g, foliage[Math.abs(Math.floor(phase*17))%foliage.length], 'leaf');
}

// Distinguish pears, oranges and ribbed tomatoes by their profiles,
// with pressure dimples at the stem and slight variations within each tray.
export function produce(level, d, x, y, z, fruit, index) {
  const a = index*2.399+x+z;
  const pear = fruit<0, tomato = fruit>0;
  const sections=pear?12:tomato?9:10, rows=tomato?6:7;
  const g = new THREE.SphereGeometry(1, sections, rows);
  const p = g.attributes.position;
  const tall = (pear?0.134:tomato?0.093:0.11)*(1+0.045*cos(a));
  for (let j=0;j<p.count;j++) {
    const u=p.getX(j), v=p.getY(j), w=p.getZ(j);
    const bulge = pear ? 0.91-0.36*v : tomato ? 1+0.055*cos(5*Math.atan2(u,w)+a) : 1;
    const r = (0.107+0.003*sin(a))*bulge;
    const h = (v-(tomato?0.18:0.057)*Math.max(v,0)**12)*tall;
    p.setXYZ(j,x+u*r+(pear?0.019*sin(a)*v:0),y+h,z+w*r);
  }
  g.computeVertexNormals();
  // SphereGeometry duplicates the UV seam. Rejoin its shading normals
  // after shaping the fruit so neither pole shows a crease up close.
  const normal = g.attributes.normal;
  const a0=new THREE.Vector3(), a1=new THREE.Vector3();
  for(let row=0;row<=rows;row++) {
    const i=row*(sections+1);
    if(row===0 || row===rows) {
      for(let j=0;j<=sections;j++) normal.setXYZ(i+j,0,row===0?1:-1,0);
      continue;
    }
    a0.fromBufferAttribute(normal,i).add(a1.fromBufferAttribute(normal,i+sections)).normalize();
    normal.setXYZ(i,a0.x,a0.y,a0.z);
    normal.setXYZ(i+sections,a0.x,a0.y,a0.z);
  }
  level.mesh(pear?'olive':tomato?'terracotta':'orange',g,{worldUV:0.93});
  if(index%2 || tomato) {
    const tx = x+(pear?0.019*sin(a):0);
    spray(d,tx,y+tall*(tomato?0.82:0.927),z,tomato?5:2,tomato?0.056:0.065,0.028,a);
  }
}

// Woody centre remains in shade beneath the leaves. The greener outer
// whorl droops over the edge of the planter and carries the blossoms.
export function shrub(level,d,x,z,h) {
  const crown = new THREE.IcosahedronGeometry(1,1);
  const p = crown.attributes.position;
  for(let j=0;j<p.count;j++) {
    const a=p.getX(j), b=p.getY(j), c=p.getZ(j);
    const scale=0.19+0.062*cos(x*32+a*9+c*5);
    p.setXYZ(j,x+a*scale,0.88+h*(b>0?0.64*b:b),z+c*scale);
  }
  crown.computeVertexNormals();
  level.mesh('olive',crown,{worldUV:1.43});
  const phase=x*3+z;
  spray(d,x,0.88,z,12,0.304,0.84*h,phase);
  for(const t of sides) spray(d,x+t*0.099,0.897+h*0.53,z,6,0.163,0.435*h,phase+t);
}

export function fronds(d,x,z,h) {
  // Old leaf bases stack in rings on the trunk. New leaves emerge
  // upright in a tighter rosette than the long, mature outer fronds.
  const segments=11;
  for (let j=0;j<segments;j++) {
    const y=0.94+j*(h-1.1)/segments, r=0.185-j*0.005;
    d.rod([x,y,z],[x,y+0.084,z],r,j%2?0x8a6040:0x795234,'wood',8,r+0.029);
  }
  spray(d,x,h-0.07,z,23,1.07,0.93,x+z);
}

export function carvedArch(d,x,z,r,angle) {
  for(const sign of sides) {
    for (const [offset,rad,c] of [[0.032,0.046,ivory],[0.253,0.028,umber]]) {
      const g = new THREE.TorusGeometry(r+offset,rad,4,24,pi);
      d.add(g.translate(0,2.57,0.358*sign).rotateY(angle).translate(x,0,z),c,'stone');
    }
    // A stepped capital wraps each pier. Insets sit behind the face of
    // the springing stones and keep the actual arch opening unobstructed.
    const u=x+cos(angle)*(r+0.33)*sign, w=z-sin(angle)*(r+0.33)*sign;
    for(const [height,width,thick,c] of [[0.36,0.76,0.11,umber],[0.463,0.69,0.1,ivory],
      [2.30,0.72,0.11,ivory],[2.397,0.78,0.067,umber],[2.45,0.81,0.043,ivory]]) {
      d.box(u,height,w,width,thick,width,c,'stone');
    }
    const key = new THREE.CylinderGeometry(0.056,0.054,0.032,8);
    key.rotateX(pi/2).translate(0,2.77+r,sign*0.366).rotateY(angle).translate(x,0,z);
    d.add(key,brass,'metal');
  }
}

// Lathe profiles produce stepped lips, rolled handles and hollow necks.
function turn(d,x,y,z,profile,color,kind='stone',n=12) {
  const g = new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),n);
  d.add(g.translate(x,y,z),color,kind);
}

function jug(d,x,y,z,size,color) {
  const profile = [[0.094,0],[0.135,0.023],[0.188,0.17],[0.173,0.263],[0.083,0.359],
    [0.078,0.405],[0.104,0.417],[0.101,0.443],[0.059,0.449],[0.05,0.315],[0,0.309]];
  turn(d,x,y,z,profile.map(([r,h])=>[r*size,h*size]),color,'paint');
  for(const k of sides) d.pipe([[x+k*0.071*size,y+0.399*size,z],
    [x+k*0.2*size,y+0.35*size,z],[x+k*0.179*size,y+0.21*size,z]],0.021*size,color,'paint',5,5);
  turn(d,x,y,z,[[0.191*size,0.183*size],[0.185*size,0.218*size]],ivory);
}

export function counter(d,x,z,fruit) {
  for(const k of sides) {
    const face=z+k*0.786;
    if(!fruit) d.box(x,2.624,z+k*0.735,3.36,0.094,0.276,0x714329,'wood');
    for(const j of sides) {
      const u=x+j*1.637;
      d.rod([u,2.29,z+k*0.69],[u-j*0.53,2.855,z+k*0.69],0.052,0x8c5830,'wood',6);
      d.box(u,1.12,z+k*0.68,0.153,0.13,0.151,iron,'metal');
    }
    for(let i=-6;i<=6;i++) d.box(x+i*0.25,0.58,face,0.229,0.65,0.043,i%2?0xa46539:0x895133,'wood');
    d.box(x,0.975,face,3.42,0.057,0.095,brass,'metal');
    for(let i=-8;i<=8;i++) {
      const u=x+i*0.224;
      d.rod([u,2.73,z+1.28*k],[u,2.61+0.026*sin(i),z+1.28*k],0.014,ivory,'leaf',4,0.027);
    }
  }
  if(fruit) {
    for(let j=-1;j<=1;j++) {
      for (const k of sides) {
        d.box(x+j*1.06,1.19,z+k*0.617,0.99,0.135,0.062,0xb37540,'wood');
        d.box(x+j*1.06+k*0.479,1.19,z,0.055,0.135,1.19,0xc38a53,'wood');
      }
    }
  }
}

export function fountain(d, mosaic) {
  const x=-2.6,z=-1;
  for (let j=0;j<8;j++) {
    const a=pi/8+j*pi/4;
    for (const [height,r] of [[0.352,1.368],[0.647,1.41]]) {
      mosaic(x+sin(a)*r,height,z+cos(a)*r,1.109,0.288,a,0.286);
    }
    d.box(x+sin(a)*1.47,0.891,z+cos(a)*1.47,1.19,0.051,0.026,brass,'metal',0,a);
    // Raised jets and graduated ripples centred on their point of impact.
    if (j%2===0) {
      const u=x+cos(a)*1.13,w=z+sin(a)*1.13;
      for (const r of [0.052,0.099,0.128]) {
        d.add(new THREE.TorusGeometry(r,0.007,3,11).rotateX(pi/2).translate(u,1.023,w),0x92e6cd,'glass');
      }
      d.rod([x+cos(a)*0.76,2.151,z+sin(a)*0.76],[x+cos(a)*0.879,2.151,z+sin(a)*0.879],
        0.064,brass,'metal',8,0.047);
    }
  }
  turn(d,x,1,z,[[0.506,0],[0.566,0.05],[0.502,0.148],[0.457,0.163],[0.463,0.237],[0.404,0.273],
    [0.338,0.45],[0.325,0.544],[0.399,0.572],[0.329,0.647],[0.383,0.767],[0.931,1.024],[0.939,1.062]],ivory,'stone',20);
  turn(d,x,1,z,[[0.353,0.491],[0.358,0.543],[0.409,0.57],[0.412,0.59]],brass,'metal',16);
  turn(d,x,1,z,[[0.849,0.959],[0.948,1.029],[0.944,1.078],[0.921,1.115]],lapis,'paint',20);
  turn(d,x,2.12,z,[[0.298,0],[0.276,0.124],[0.158,0.171],[0.13,0.342],[0.18,0.381]],brass,'metal');
  turn(d,x,2.79,z,[[0.152,0],[0.074,0.104],[0.105,0.143],[0.005,0.28]],brass,'metal');
  d.rod([x,0.995,z],[x,1.016,z],1.364,0x4cbbb2,'glass',8);
  for(const k of sides) {
    // Narrow vases displayed safely on existing masonry counters.
    for(let i=0;i<3;i++) {
      jug(d,k*(6.25+i*0.552),1.353,-13,0.65+0.17*(i%3),[lapis,0xa2482d,0xc08855,lapis][i]);
      jug(d,k*(6.17+i*0.71),1.253,10.77,0.89+0.14*sin(i),[0xcd845b,lapis,0xdb9b5d,0x357c79][i]);
    }
  }
}

function dome(d) {
  for(let j=0;j<14;j++) {
    const a=2*pi*j/14;
    const g = new THREE.TorusGeometry(2.258,0.031,4,13,pi/2);
    d.add(g.scale(1,1.32,1).rotateY(a).translate(0,14.86,-9.7),brass,'metal');
  }
  for(const k of sides) for(const y of [10.41,10.89,14.18]) {
    const r = y>12?2.23:2.543;
    d.box(0,y,-9.7+k*r,2*r+0.18,0.102,0.197,ivory,'stone');
    d.box(k*(r+0.074),y,-9.7,0.197,0.102,2*r,ivory,'stone');
  }
}

// A hood moulding protects the recessed fanlight above each shutter.
export function fanlight(d,x,y,z,yaw) {
  const face = (g,c,kind='stone') => d.add(g.rotateY(yaw).translate(x,y+1.115,z),c,kind);
  const r=0.658;
  face(new THREE.CircleGeometry(r,13,0,pi).translate(0,0,0.036),lapis,'glass');
  face(new THREE.TorusGeometry(r+0.038,0.082,5,14,pi).translate(0,0,0.085),ivory);
  for(let i=1;i<6;i++) {
    const a=i*pi/6;
    face(new THREE.BoxGeometry(r,0.034,0.046).translate(r*0.5,0,0.079).rotateZ(a),brass,'metal');
  }
  face(new THREE.BoxGeometry(0.171,0.216,0.201).translate(0,r+0.036,0.073),umber);
  face(new THREE.CircleGeometry(0.155,8,0,pi).translate(0,0,0.112),brass,'metal');
}

export function bellTower(d) {
  dome(d);
  // Turned limestone rosette over the entrance. Radial bronze tracery
  // catches the light independently of the recessed blue glass.
  const front = (g,c,kind='stone') => d.add(g.translate(0,4.87,-7.2),c,kind);
  front(new THREE.CircleGeometry(1.16,28).translate(0,0,0.029),lapis,'glass');
  for(const [r,rim,color] of [[1.18,0.087,ivory],[1.05,0.027,brass],[0.31,0.039,ivory]]) {
    front(new THREE.TorusGeometry(r,rim,5,28).translate(0,0,0.114),color);
  }
  for(let i=0;i<12;i++) {
    const a = pi*i/6;
    const rose = new THREE.TorusGeometry(0.339,0.032,4,10);
    front(rose.scale(1,0.435,1).translate(0.68,0,0.126).rotateZ(a),brass,'metal');
    front(new THREE.BoxGeometry(0.23,0.139,0.211).translate(1.21,0,0.04).rotateZ(a),ivory);
  }
  front(new THREE.SphereGeometry(0.218,12,7).translate(0,0,0.074),brass,'metal');
  for (const s of sides) {
    // Hooded corner corbels and staggered teeth below the bell chamber.
    for (let j=-6;j<=6;j++) {
      for (const y of [10.23,13.99]) {
        d.box(j*0.37,y,-9.7+s*(y>12?2.2:2.51),0.149,0.257,0.273,ivory,'stone');
        d.box((y>12?2.2:2.55)*s,y,-9.7+j*0.37,0.273,0.257,0.149,ivory,'stone');
      }
    }
    for(const t of sides) {
      const x = s*1.93, z=-9.7+t*1.93;
      d.box(x,11.17,z,0.85,0.23,0.85,ivory,'stone');
      d.box(x,11.36,z,0.72,0.15,0.72,umber,'stone');
      d.box(x,13.51,z,0.72,0.15,0.72,umber,'stone');
    }
    // Hand-laid barrel tiles cap the long courtyard walls.
    for (let j=-27;j<=27;j++) {
      const g = new THREE.CylinderGeometry(0.142,0.142,1.53,10,1,false,0,pi);
      d.add(g.rotateZ(pi/2).translate(s*30.5,3.651,j*0.253),j%3?0xb55833:0xb96c43,'stone');
    }
  }
}
