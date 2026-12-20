import * as THREE from 'three';
const V=(...p)=>new THREE.Vector3(...p);
const plain={map:false,collide:false,nav:false,cast:false};
const grid=.6, drop=.035;

// A flush-fixed grid to the full underside of both slabs. The scan is
// 16 panels square and includes a polished lamp every fourth row. Stay
// one whole tile clear of these in the mips. Keep all three maps in
// register and advance the stock along each cut so marks don't stack.
function lining(l,F,upper) {
  const h=upper?2*F-drop:F-.24-drop;
  const p=[],uv=[],idx=[];
  function strip(row,x0,x1,z0,z1) {
    if(z0>=z1)return;
    const k=p.length/3;
    for(const [x,z] of [[x0,z0],[x1,z0],[x1,z1],[x0,z1]]) {
      p.push(x,h,z);
      uv.push(((x+2)/grid+(row*7)%16)/16,(2+4*(row%4)+(z-32)/grid-row)/16);
    }
    idx.push(k,k+1,k+2,k,k+2,k+3);
  }
  for(let row=0;row<20;row++) {
    const a=Math.max(32+row*grid,32.15),b=Math.min(32+(row+1)*grid,43.85);
    if(upper||b<=33.1||a>=40.2)strip(row,-13.85,9.85,a,b);
    else {
      const c=Math.max(a,33.1),d=Math.min(b,40.2);
      strip(row,-13.85,9.85,a,c);strip(row,-13.85,6.9,c,d);
      strip(row,9.1,9.85,c,d);strip(row,-13.85,9.85,d,b);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);
  g.computeVertexNormals();
  l.mesh('ceilingTile',g,{cast:false});
  // Close the four cut edges to the concrete, with the trim overlapping
  // the panels slightly. The soffit never crosses into the stair flight.
  if(!upper) {
    for(const x of [6.894,9.106])l.box('steel',x,h+.016,36.65,.012,.038,7.1,plain);
    for(const z of [33.094,40.206])l.box('steel',8,h+.016,z,2.224,.038,.012,plain);
  }
}

export function officeSoffits(l,F){
  // This material is confined to the two office soffits. The 1024 px
  // scan gives a texel just over 9 mm across. At full relief the fibre
  // pits become coarse plaster ridges in raking light from a lamp edge.
  const fiber=l.mats.get('ceilingTile');
  fiber.normalScale?.setScalar(.046);
  fiber.color?.setHex(0xe4e0d8);
  lining(l,F,false);
  lining(l,F,true);
}

export function officeLights(l,F) {
  const m=new THREE.MeshStandardMaterial({color:0x222528,emissive:0xeff4ff,emissiveIntensity:2.25,roughness:.77});
  m.name='lightPanel';
  m.userData.noUnify=true;
  l.mats.mats.lightPanel=m;
  const panel=(upper,x,z,intensity,distance,{stair=false,flicker=false}={})=>{
    const y=(upper?2*F:F-.24)-drop;
    // A 1195 x 595 x 10 mm fitting on two grid modules. Put the light
    // inside the case so it grazes the surrounding grid, with the lens
    // in front of it. The old points below the fitting lit the ceiling.
    const [w,d]=upper?[.595,1.195]:[1.195,.595];
    l.box('steel',x,y-.005,z,w,.010,d,plain);
    const g=new THREE.PlaneGeometry(w-.048,d-.048);
    g.rotateX(Math.PI/2).translate(x,y-.011,z);
    l.mesh(m,g,{cast:false});
    l.interiorLight(x,y-.004,z,stair?0xe4f1ff:0xdbe8ff,intensity,distance,flicker);
  };
  // Allow for the longer throw to each desk after lifting the source.
  panel(false,-9.2,34.7,9.1,5.3);
  panel(false,-11,40.7,9.5,5.3);
  panel(false,.4,35.9,9.4,5.3);
  panel(false,-.8,41.3,10,5.3,{flicker:true});
  panel(false,4,41.3,8.5,5.3);
  panel(true,-8.9,35,11.6,5.3);
  panel(true,1.9,35,13.2,6);
  panel(true,1.9,41,9.8,5.3);
  panel(true,7.9,36.8,23.1,7.7,{stair:true});
}

// Set five uprights into real treads, inside the slab cut, and form
// each end post from the rail itself. Dimensions in metres.
export function stairRails(l,F) {
  const tread=7.1/17, rise=F/17, pitch=F/7.1;
  const point=(x,i)=>V(x,(i+1)*rise,33.1+(i+.39)*tread);
  for(const x of [6.99,9.01]) {
    const a=point(x,0), b=point(x,16);
    const rail=p=>p.clone().add(V(0,.93+.39*rise,0));
    const lo=rail(a),hi=rail(b);
    for(let i=0;i<=16;i+=4){
      const p=point(x,i);
      l.box('steel',x,p.y+.006,p.z,.12,.012,.14,plain);
      if(i&&i!==16)l.cyl('steel',V(x,p.y+.012,p.z),rail(p),.0212,10,{open:true});
    }
    l.mesh('steel',bentGrip(lo,hi,a.y+.012,b.y+.012,pitch));
    l.cyl('steel',lo.add(V(0,-.48,0)),hi.add(V(0,-.48,0)),.016,8,{open:true});
  }
}

// Sweep continuous 42.4 mm stock around two 76 mm centreline bends.
// Sample the curved ends more often than the straight span. Accumulate
// real travel to keep the brushed finish at a constant scale.
function bentGrip(a,b,start,end,slope) {
  const radius=.0212, bend=.076, sides=12, angle=Math.atan2(1,slope);
  const p=[],n=[],uv=[],index=[];
  let length=0, lastY=start, lastZ=a.z;
  function ring(y,z,turn) {
    const s=Math.sin(turn), c=Math.cos(turn);
    length+=Math.hypot(y-lastY,z-lastZ);
    lastY=y; lastZ=z;
    const base=p.length/3;
    for(let j=0;j<=sides;j++) {
      const t=j*2*Math.PI/sides, u=Math.sin(t), nx=Math.cos(t), ny=-s*u, nz=c*u;
      p.push(a.x+nx*radius,y+ny*radius,z+nz*radius);
      n.push(nx,ny,nz);
      uv.push(radius*t,length);
      if(base&&j<sides) {
        const i=base+j,k=i-sides-1;
        index.push(k,i,k+1,i,i+1,k+1);
      }
    }
  }
  ring(start,a.z,0);
  function elbow(y,z,from,to,count) {
    for(let j=0;j<=count;j++) {
      const t=from+(to-from)*j/count;
      ring(y+bend*Math.sin(t),z-bend*Math.cos(t),t);
    }
  }
  elbow(a.y-bend*Math.tan(angle/2),a.z+bend,0,angle,5);
  elbow(b.y-bend*Math.tan((Math.PI-angle)/2),b.z-bend,angle,Math.PI,8);
  ring(end,b.z,Math.PI);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  return g;
}
