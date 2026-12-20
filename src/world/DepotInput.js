import * as THREE from 'three';

// Tenkeyless office keyboard. Coordinates on the switch plate are in
// 19.05 mm units. Align the bevels, gaps and glyphs from this one layout.
export const pitch = .01905;
function layout() {
  const keys=[];
  function row(y,x,...legends) {
    for (const token of legends) {
      if (typeof token==='number') { x+=token; continue; }
      const [legend,width]=Array.isArray(token) ? token : [token,1];
      keys.push({legend,width,x:x+width/2,y:y+.5});
      x+=width;
    }
  }
  const f=i=>Array.from({length:4},(_,j)=>'F'+(i+j));
  row(0,0,'Esc',1,...f(1),.5,...f(5),.5,...f(9),.5,'Prt','Scr','Pau');
  row(1.4,0,...'`1234567890-=', ['Backspace',2],.5,'Ins','Home','PgUp');
  row(2.4,0,['Tab',1.5],...'QWERTYUIOP[]',['\\',1.5],.5,'Del','End','PgDn');
  row(3.4,0,['Caps',1.75],..."ASDFGHJKL;'",['Enter',2.25]);
  row(4.4,0,['Shift',2.25],...'ZXCVBNM,./',['Shift',2.75],1.5,'↑');
  row(5.4,0,...['Ctrl','Win','Alt'].map(t=>[t,1.25]),['',6.25],
    ...['Alt','Fn','Menu','Ctrl'].map(t=>[t,1.25]),.5,'←','↓','→');
  return keys.map(k=>{
    // Use spare space between the rack tags and the dispatch forms.
    // inset() reserves two texels on each edge of the registered image.
    const w=k.width*43-6, h=38;
    return {...k,uv:[8+43*k.x-w/2,1060+43*k.y-h/2,w,h]};
  });
}
export const keys=layout();

const shifted = new Map(Array.from("`1234567890-=[]\\;',./",(ch,i) =>
  [ch, '~!@#$%^&*()_+{}|:"<>?'[i]]));

export function legends(c) {
  c.save();
  c.fillStyle='#26282a'; c.fillRect(0,1052,814,288);
  c.textAlign='left'; c.textBaseline='middle';
  for (const {uv:[u,v,w,h],legend,y} of keys) {
    c.fillStyle=y<1 ? '#343638' : '#2b2e30';
    c.fillRect(u-1,v-1,w+2,h+2);
    c.fillStyle='#d5d6ce';
    // A 4 mm cap height on a 19.05 mm switch pitch. The operator's
    // left edge carries the legends, leaving space for the finger.
    const pair=shifted.get(legend);
    if (pair) {
      c.font='11px sans-serif';
      c.fillText(pair,u+7,v+10,w-12);
      c.fillText(legend,u+7,v+26,w-12);
    } else if (legend) {
      const arrow='←↑↓→'.includes(legend);
      c.font=legend.length>1?'9px sans-serif':'13px sans-serif';
      c.fillText(legend,u+(arrow?12:6),v+(y<1||arrow?19:12),w-11);
    }
  }
  c.restore();
}

// Three rings define the mould draft and the narrow roll under the top.
// Eight chamfered corners avoid knife-edge glints at grazing incidence.
function cap(width,height) {
  const pos=[],norm=[],idx=[];
  for (const [inset,h,r,ny] of [[.0007,0,.001,.24],[.00225,height-.00082,.001,.34],[.0027,height,.0009,.91]]) {
    const a=width/2-inset, b=pitch/2-inset, side=Math.sqrt(1-ny*ny);
    for (const [x,z,nx,nz] of [[-a+r,-b,-.3,-.954],[a-r,-b,.3,-.954],
      [a,-b+r,.954,-.3],[a,b-r,.954,.3],[a-r,b,.3,.954],
      [-a+r,b,-.3,.954],[-a,b-r,-.954,.3],[-a,-b+r,-.954,-.3]]) {
      pos.push(x,h,z);
      norm.push(nx*side,ny,nz*side);
    }
  }
  for (let i=0;i<16;i++) {
    const j=i%8===7?i-7:i+1;
    idx.push(i,i+8,j, j,i+8,j+8);
  }
  for (let j=1;j<7;j++) idx.push(16,16+j+1,16+j);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
  g.setIndex(idx);
  return g;
}

// One continuous lower shell with a shallow seam and a deeper pocket at
// the wheel. Sections in millimetres [z, half width, top, shoulder, sole].
export function mouseShell() {
  const profile=[
    [-56.5,0,13,13,13],[-56,6,14.4,12.2,9.8],[-55,11,15.8,12,7.1],
    [-53,16,17,12,5],[-49,21,19,12,2.8],[-45,23.3,21.1,12.6,1.2],
    [-42,24.4,22.7,13,.6],[-40,25,23.7,13.4,.34],[-37,25.8,25.2,14,.12],
    [-32,26.9,27.8,14.8,.05],[-26,28,30.5,15.8,0],[-23,28.5,31.7,16.1,0],
    [-20,28.9,32.8,16.6,0],[-18,29.1,33.5,17,0],[-9,30,36,18.6,0],
    [0,30.7,37.5,19.8,0],[4,30.86,37.9,20.1,0],[8,31,38,20.4,0],
    [13,30.9,37.8,20.4,0],[22,30,36,19.9,0],[31,28.1,32.6,18.4,0],
    [39,24.9,27.8,16.6,.3],[46,20.3,22.1,14.4,.8],[51,15.1,17.9,12.6,2.2],
    [54,10.4,15.1,11.3,4.2],[55.8,5.4,12.7,10.6,7],[56.5,0,10,10,10]
  ];
  const pos=[], colors=[], idx=[];
  const plastic=new THREE.Color(0x383b3d), edge=new THREE.Color(0x25282a);
  const dark=new THREE.Color(0x101214), lower=new THREE.Color(0x2d3031);
  function vertex(x,y,z,c) {
    colors.push(c.r,c.g,c.b);
    pos.push(.001*x,.001*y,.001*z);
    return pos.length/3-1;
  }
  let first=vertex(0,13,-56.5,edge), previous=0, count;
  for (const [z,w,h,s,b] of profile.slice(1,-1)) {
    const split=1-THREE.MathUtils.smoothstep(z,0,5);
    const slot=THREE.MathUtils.smoothstep(z,-42,-37)*(1-THREE.MathUtils.smoothstep(z,-23,-18));
    const gap=.16+split*.16+slot*4.28, recess=.66*split+slot*6.8;
    const side=[
      [gap*.8,h-recess,split ? dark : plastic],
      [gap,h-.27*split,split ? dark : plastic],
      [gap+.54,h-.06,plastic]
    ];
    for (let j=1;j<=7;j++) {
      const a=j*Math.PI/14;
      side.push([gap+.54+(.967*w-gap-.54)*Math.sin(a),s+(h-s)*Math.cos(a),plastic]);
    }
    // Follow the parting line between the switch shell and base all the
    // way around the tail. Adjacent stations share the actual edge.
    for (const [k,t,c] of [[.944,.955,dark],[.949,.847,dark],[.994,.73,lower],
      [1,.5,lower],[.963,.23,lower],[.853,.025,edge],[.73,0,dark]])
      side.push([k*w,b+t*(s-b),c]);
    const start=pos.length/3;
    for (const [x,y,c] of side) vertex(x,y,z,c);
    for (let j=side.length-1; j>=0; j--) {
      const [x,y,c]=side[j];
      vertex(-x,y,z,c);
    }
    count=side.length*2;
    for (let j=0; j<count; j++) {
      const k=(j+1)%count;
      if (!previous) idx.push(first,start+j,start+k);
      else idx.push(previous+j,start+j,previous+k, previous+k,start+j,start+k);
    }
    previous=start;
  }
  const last=vertex(0,10,56.5,edge);
  for (let j=0;j<count;j++) idx.push(last,previous+(j+1)%count,previous+j);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function mouse(solid, frame) {
  const piece=(g,col)=>solid.add(g.applyMatrix4(frame),col,'laminate');
  piece(mouseShell(),0xffffff);
  const wheel=new THREE.CylinderGeometry(.0098,.0098,.0067,72);
  const p=wheel.attributes.position;
  // The shallow lands run across the rubber tyre, never out past its rim.
  for (let j=0;j<p.count;j++) {
    const x=p.getX(j), z=p.getZ(j);
    const k=1+.028*Math.cos(24*Math.atan2(x,z));
    p.setXYZ(j,x*k,p.getY(j),z*k);
  }
  wheel.computeVertexNormals();
  piece(wheel.rotateZ(Math.PI/2).translate(0,.0215,-.0305),0x292c2e);
  piece(new THREE.CylinderGeometry(.0026,.0032,.009,10)
    .rotateX(Math.PI/2).translate(0,.0137,-.0555),0x1e2021);
}

export function inputDevices(solid,desk,slab,inset) {
  const {x,z,axis,side:s,top}=desk, yaw=s>0 ? 0 : Math.PI;
  const plastic=0x1e2223;
  const point=(a,b,d)=>[x+s*a,top+b,z+s*d];
  splitTop(slab(.235,.007,.18,.367,.014,.134,plastic,'laminate',.005));
  for (const key of keys) {
    const X=axis+s*(key.x-9.25)*pitch, Z=z+s*(.18+(key.y-3.2)*pitch);
    const width=key.width*pitch, a=width-.0064, b=pitch-.0064;
    const height=.006+.00048*(5.9-key.y);
    solid.add(cap(width,height).translate(X,top+.014,Z),0x242727,'laminate');
    inset(X,top+.01414+height,Z,a,b,...key.uv,yaw,-Math.PI/2,true);
    if (key.legend==='F'||key.legend==='J') {
      solid.add(new THREE.BoxGeometry(.0054,.00045,.00078)
        .translate(X,top+.01436+height,Z+.0049*s),0x434646,'laminate');
    }
  }
  const cable=(pts,r)=>solid.pipe(pts.map(p=>point(...p)),r,0x191c1c,'laminate',6,pts.length*3);
  cable([[.13,.007,.116],[.11,.0025,.074],[.027,.0023,-.029],
    [.014,.0024,-.173],[.032,.006,-.296]],.00215);
  splitTop(slab(.54,.0018,.17,.174,.0036,.216,0x374144,'laminate',.0017));
  const frame=new THREE.Matrix4().makeRotationY(yaw-.087).setPosition(...point(.542,.0036,.18));
  mouse(solid,frame);
  cable([[.546,.014,.132],[.55,.008,.109],[.545,.0055,.071],
    [.537,.0023,.051],[.469,.0021,-.018],[.268,.002,-.044],
    [.077,.0024,-.098],[.032,.006,-.296]],.0019);
}

// Top and rim on a moulded slab meet at the same four vertices. The
// contact atlas projects only planar components. Isolate those corners
// without changing a position, a normal or a single triangle.
function splitTop(g) {
  if (!g?.index) return;
  const p=g.attributes.position, src=g.index, ix=src.clone();
  let y=-Infinity;
  for(let i=0;i<p.count;i++) y=Math.max(y,p.getY(i));
  const split=new Map();
  for(let i=0;i<ix.count;i+=3) {
    const tri=[src.getX(i),src.getX(i+1),src.getX(i+2)];
    if(!tri.every(k=>p.getY(k)===y)) continue;
    tri.forEach((v,j)=>{
      if(!split.has(v)) split.set(v,p.count+split.size);
      ix.setX(i+j,split.get(v));
    });
  }
  for(const [key,a] of Object.entries(g.attributes)) {
    const w=a.itemSize;
    const buf=new a.array.constructor((a.count+split.size)*w);
    buf.set(a.array);
    for (const [i,j] of split) buf.set(a.array.subarray(i*w,i*w+w),j*w);
    g.setAttribute(key,new a.constructor(buf,w,a.normalized));
  }
  g.setIndex(ix);
}
