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

// Moulded upper and lower shell in millimetres. Each station describes
// depth, half width, crown, shoulder above the dark parting strip and sole.
export function mouseShell() {
  const stations=[
    [-56.25,7.1,10.2,8.6,6.25],[-55.8,10.8,11.3,8.9,5.1],[-55,15,12.6,9.2,4.4],
    [-53,19.5,14.65,10.4,2.6],[-49,23.55,18,12.8,1.35],[-45.4,25.1,20.66,14.8,.61],
    [-44.4,25.5,21.32,15.32,.52],[-42.8,26,22.36,16.1,.39],[-41.8,26.31,23,16.6,.31],
    [-40,26.82,24.12,17.44,.23],[-38.45,27.22,25,18.2,.16],
    [-32,28.46,28.4,21.19,.02],[-29.55,28.91,29.55,22.23,0],[-26.5,29.4,30.9,23.43,0],
    [-25.1,29.62,31.46,23.95,0],[-23.6,29.84,32.05,24.4,0],[-22.57,29.98,32.44,24.8,0],
    [-20.55,30.21,33.15,25.46,0],[-18,30.44,33.96,26,0],[-9,30.89,36.1,27.5,0],
    [0,31,37.48,27.86,0],[2.68,30.98,37.74,27.68,0],[3.34,30.97,37.8,27.62,0],[3.79,30.97,37.84,27.58,0],
    [8,30.9,38,27.2,0],[13,30.65,37.88,26.8,0],[22,29.45,36.7,24.9,0],
    [31,27.65,34.4,22.4,0],[39,24.58,30.65,19.92,.18],[43,22.3,28.1,18.66,.3],
    [46,20.2,25.85,17.72,.54],[49,17.52,23.1,16.8,.94],[51,15.1,20.95,15.7,1.6],
    [53,12.21,18.35,14,2.58],[54.5,9.34,15.96,12.7,3.92],[55.8,5.4,13.3,10.7,6.2]
  ];
  const pos=[], colors=[], idx=[];
  const plastic=new THREE.Color(0x404244), edge=new THREE.Color(0x26292b);
  const dark=new THREE.Color(0x0b0d0e), lower=new THREE.Color(0x383c3f);
  function vertex(x,y,z,c) {
    colors.push(c.r,c.g,c.b);
    pos.push(.001*x,.001*y,.001*z);
    return pos.length/3-1;
  }
  const smooth=THREE.MathUtils.smoothstep;
  const first=vertex(0,8.4,-56.5,edge);
  let previous=0, count;
  for (const [z,w,h,s,base] of stations) {
    // The slit between the two clickers stops just aft of halfway.
    // Behind it every sample follows a single smooth crown.
    const split=1-smooth(z,2.69,3.34), dz=Math.abs(z+34);
    const round=(r,run)=>Math.sqrt(Math.max(0,r*r-Math.max(0,dz-run)**2));
    const inside=Math.max(.30,round(4.6,z<-34 ? 5.2:4.4)), outside=Math.max(1.26,round(6.8,4.65));
    const collar=smooth(outside,1.26,2.85);
    // Undercut behind the rubber wheel. Its entire sweep is inside
    // the shell, with a narrower opening at finger level.
    const well=smooth(z,-45.4,-42.8)*(1-smooth(z,-20.55,-18));
    const r=.967*w;
    const crown=x=>s+(h-s)*Math.sqrt(Math.max(0,1-(x/r)**2));
    const side=[];
    const add=(x,d,tone)=>side.push([x,crown(x)-d*split,split?tone:plastic]);
    add(.167+3.74*well,1.21+well*(h-9.1),dark);
    add(.213+4.10*well,1.09+well*.25,dark);
    add(inside-.036,.83+collar*.14,dark);
    add(inside+.055,.173+collar*.235,edge);
    add(inside+.295,.027+collar*.146,collar?edge:plastic);
    add(outside-.376,.155*collar,collar?edge:plastic);
    add(outside-.1,.32*collar,collar?dark:plastic);
    add(outside+.224,.015*collar,plastic);
    const angle=Math.asin((outside+.224)/r);
    for (let k=1;k<=6;k++) {
      const t=angle+(Math.PI/2-angle)*k/6;
      side.push([r*Math.sin(t),s+(h-s)*Math.cos(t),plastic]);
    }
    // Rolled edge over a return strip, smooth lower flanks and flat sole.
    const line=s-Math.min(4.45-2.15*smooth(z,-18,12)+1.64*smooth(z,24,46),.38*(s-base));
    for (const [k,y,c] of [[.952,s-.22,dark],[.947,line+.25,dark],[.981,line,edge],
      [1,base+(line-base)*.72,lower],
      [.967,base+(line-base)*.12,lower],[.901,base+.035,edge],[.762,base,dark]])
      side.push([k*w,y,c]);
    const start=pos.length/3;
    for (const [x,y,c] of side) vertex(x,y,z,c);
    for (let i=side.length-1; i>=0; i--) {
      const [x,y,c]=side[i];
      vertex(-x,y,z,c);
    }
    count=side.length*2;
    for (let i=0; i<count; i++) {
      const k=(i+1)%count;
      if (!previous) idx.push(first,start+i,start+k);
      else idx.push(previous+i,start+i,previous+k, previous+k,start+i,start+k);
    }
    previous=start;
  }
  const last=vertex(0,9.4,56.5,edge);
  for (let j=0;j<count;j++) idx.push(last,previous+(j+1)%count,previous+j);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // A very short pair of stations closes the switch gap. Area-weighted
  // triangles there would print a highlight across the whole case.
  // Along the flanks average the two unit tangents of the mould instead.
  const {position,normal}=g.attributes;
  const across=new THREE.Vector3(), along=new THREE.Vector3(), tmp=new THREE.Vector3();
  const delta=(v,a,b)=>v.fromBufferAttribute(position,b).sub(tmp.fromBufferAttribute(position,a));
  const before=new THREE.Vector3();
  for(let i=1;i<stations.length-1;i++) for(let j=8;j<count-8;j++) {
    const k=1+i*count+j;
    delta(across,k-1,k+1);
    delta(before,k-count,k).normalize();
    delta(along,k,k+count).normalize().add(before);
    along.cross(across).normalize();
    normal.setXYZ(k,along.x,along.y,along.z);
  }
  return g;
}

// Broad centre on a small rubber tyre. A rounded shoulder falls away
// on each side. Only the arc under the fingertip needs moulded lands.
function scrollWheel() {
  const p=[],col=[],index=[];
  const tyre=new THREE.Color(0x35393b);
  const pitch=2*Math.PI/32, ridges=12, hidden=10, rings=ridges*3+hidden;
  const profile=[[-3.65,-1.27],[-3.47,-.58],[-2.61,-.15],[0,0],[2.61,-.15],[3.47,-.58],[3.65,-1.27]];
  function section(angle,cut) {
    const tint=tyre.clone().multiplyScalar(cut ? .32 : 1), row=p.length/3;
    for(const [dx,dy] of profile) {
      const r=10.7+dy-cut*.27;
      p.push(dx*.001,(20.52+r*Math.cos(angle))*.001,(-31.45+r*Math.sin(angle))*.001);
      col.push(tint.r,tint.g,tint.b);
    }
    for(let i=0;i<profile.length-1;i++) {
      const j=row+i, k=(row+profile.length)%(profile.length*rings)+i;
      index.push(j,k,j+1,j+1,k,k+1);
    }
  }
  for(let i=-8;i<ridges-8;i++) {
    section((i-.16)*pitch,0);
    section(i*pitch,1);
    section((i+.16)*pitch,0);
  }
  for(let i=0;i<hidden;i++) section((ridges-8+i*(32-ridges)/hidden)*pitch,0);
  for (const k of [0,profile.length-1]) {
    const hub=p.length/3;
    p.push((k===0 ? -1:1)*.00365,.02052,-.03145);
    col.push(.015,.017,.018);
    for (let i=0;i<rings;i++) {
      const a=i*profile.length+k, b=(i+1)%rings*profile.length+k;
      if(k===0) index.push(hub,b,a);
      else index.push(hub,a,b);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function mouse(solid, frame) {
  const piece=(g,col)=>solid.add(g.applyMatrix4(frame),col,'laminate');
  piece(mouseShell(),0xffffff);
  piece(scrollWheel(),0xffffff);
  piece(new THREE.CylinderGeometry(.00284,.0023,.008,12)
    .rotateX(Math.PI/2).translate(0,.0068,-.0568),0x222526);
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
  const frame=new THREE.Matrix4().makeRotationY(yaw-.087).setPosition(...point(.542,.002,.18));
  pad(solid,point);
  mouse(solid,frame);
  mouseLead(solid,point,frame);
}

function mouseLead(solid,point,frame) {
  const local=(y,z)=>new THREE.Vector3(0,y,z).applyMatrix4(frame);
  const path=new THREE.CatmullRomCurve3([local(.0068,-.0598),local(.0067,-.065),local(.0058,-.072),
    local(.0033,-.082), local(.002,-.092),
    ...[[.55,.0039,.078],[.546,.00238,.059],[.53,.00185,.023],
      [.491,.00175,-.017],[.429,.00175,-.034],[.273,.00174,-.049],
      [.126,.00175,-.071],[.073,.00184,-.113],[.053,.00219,-.205],
      [.05,.0056,-.257],[.049,.0072,-.273],[.045,.00285,-.285]]
      .map(p=>new THREE.Vector3(...point(...p)))]);
  // Allocate rings by curvature. Keep the deviation of the chords below
  // 0.18 mm near the relief, around the stand and down into the grommet.
  const cuts=[1,1,1,1,2,2,4,6,6,6,10,6,9,4,3,3], samples=[0];
  for(const [i,n] of cuts.entries()) {
    for(let k=1;k<=n;k++) samples.push((i+k/n)/cuts.length);
  }
  const segments=samples.length-1;
  path.getUtoTmapping=t=>{
    const u=t*segments;
    return THREE.MathUtils.lerp(samples[Math.floor(u)],samples[Math.ceil(u)],u%1);
  };
  const lead=new THREE.TubeGeometry(path,segments,.00168,8);
  solid.add(lead,0x1a1e20,'laminate');
}

// A 230 x 200 mm low-profile office mat. The rounded binding and
// rubber backing meet the flat textile face around the entire edge.
function pad(solid,point) {
  const pos=[],col=[],idx=[],uv=[];
  const profile=[[.007,0,0x1d2325],[.007,.00135,0x23292c],
    [.0065,.00197,0x2d3438],[.0059,.00215,0x354043],[.0054,.002,0x242c2e]];
  const count=24, last=profile.length-1;
  for (const [j,[r,y,hex]] of profile.entries()) {
    const tint=new THREE.Color(hex);
    for (let i=0;i<count;i++) {
      const q=Math.floor(i/6), a=(q+(i%6)/5)*Math.PI/2;
      const u=(q===0||q===3 ? .108:-.108)+r*Math.cos(a);
      const v=(q<2 ? .093:-.093)+r*Math.sin(a);
      pos.push(...point(.551+u,y,.18+v));
      col.push(tint.r,tint.g,tint.b);
      if (j<last) {
        const k=j*count+i, n=j*count+(i+1)%count;
        idx.push(k,k+count,n,n,k+count,n+count);
      } else uv.push(.5+u/.2268,.5-v/.1968);
    }
  }
  const edge=new THREE.BufferGeometry();
  edge.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  edge.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  edge.setIndex(idx);
  edge.computeVertexNormals();
  solid.add(edge,0xffffff,'laminate');
  const top=new THREE.BufferGeometry(),face=[];
  const plane=pos.slice(-count*3);
  plane.push(...point(.551,.002,.18));
  uv.push(.5,.5);
  for(let i=0;i<count;i++) face.push(count,i,(i+count-1)%count);
  top.setAttribute('position',new THREE.Float32BufferAttribute(plane,3));
  top.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  top.setIndex(face);
  top.computeVertexNormals();
  const {level}=solid;
  if(!level) return solid.add(top,0x394144,'laminate');
  const cloth=level.mouseFabric??=matMaterial(level);
  level.mesh(cloth,top,{cast:false});
}

// Fine cloth at approximately 0.34 mm between threads. Mips average
// below a pixel. Share the texture and finish across the four desks.
function matMaterial(level) {
  const n=128, data=new Uint8Array(n*n*4);
  let state=71027;
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const warp=((x>>1)+(y>>1))%2, high=warp ? x%2:y%2;
    const fibre=177+high*31+((state>>>24)-127)*.29;
    const i=4*(x+y*n);
    data[i]=data[i+1]=data[i+2]=fibre;
    data[i+3]=255;
  }
  const map=new THREE.DataTexture(data,n,n);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.repeat.set(10.5,9.125);
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.anisotropy=4;
  map.needsUpdate=true;
  const m=new THREE.MeshStandardMaterial({name:'depot-office-fabric',map,color:0x414c50,roughness:.89});
  level.mats.surfaceOf.set(m,'rubber');
  level.mats.applyUnify(m,{grime:0,wet:0,rmin:.77,sat:1,contact:.35,streaks:0});
  // A contact sample spans several pixels at wrist distance. Average
  // the shadow between texels, tapering off before the atlas boundary.
  const apply=m.onBeforeCompile, key=m.customProgramCacheKey.bind(m);
  m.onBeforeCompile=(sh,renderer)=>{
    apply.call(m,sh,renderer);
    sh.fragmentShader=sh.fragmentShader.replace('vec2 localBlock = texture2D(uContactMap, vContact).rg', `
      vec2 uvMat = abs(vMapUv / vec2(10.5,9.125) - .5);
      vec2 padStep = (.61 * (1. - smoothstep(.418,.465,max(uvMat.x,uvMat.y)))) / vec2(textureSize(uContactMap,0));
      vec2 localBlock = .25 * (texture2D(uContactMap, vContact+padStep).rg +
        texture2D(uContactMap, vContact-padStep).rg +
        texture2D(uContactMap, vContact+vec2(padStep.x,-padStep.y)).rg +
        texture2D(uContactMap, vContact+vec2(-padStep.x,padStep.y)).rg)`);
  };
  m.customProgramCacheKey=()=>key()+'|mat-area';
  return m;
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
