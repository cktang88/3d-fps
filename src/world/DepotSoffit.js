import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bentStock } from './BentStock.js';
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
  const tread=7.1/17, rise=F/17;
  const point=(x,i)=>V(x,(i+1)*rise,33.1+(i+.39)*tread);
  for(const x of [6.99,8.93]) {
    const a=point(x,0), b=point(x,16);
    const rail=p=>p.clone().add(V(0,.93+.39*rise,0));
    const lo=rail(a),hi=rail(b);
    for(let i=0;i<=16;i+=4){
      const p=point(x,i);
      l.box('steel',x,p.y+.006,p.z,.12,.012,.14,plain);
      if(i&&i!==16)l.cyl('steel',V(x,p.y+.012,p.z),rail(p),.0212,10,{open:true});
    }
    const line=[V(x,a.y+.012,a.z),lo,hi,V(x,b.y+.012,b.z)];
    l.mesh('steel',bentStock(line,.0212,{bend:.076}));
    l.cyl('steel',lo.add(V(0,-.48,0)),hi.add(V(0,-.48,0)),.016,8,{open:true});
  }
  galleryGuard(l,F);
}

// The 750 mm strip beside the window has no room for a surface
// baseplate. Mount the east and north returns on the concrete fascia.
// The west gallery still has space for its original deck plates.
function galleryGuard(l,F) {
  const west=6.78, east=9.05, north=33.15, end=40.16;
  const height=1.0502, top=F+height-.0212, foot=F-.176;
  const pieces=[];
  function rod(a,b,r,open=true) {
    pieces.push(l.cyl('steel',V(...a),V(...b),r,10,{open}));
  }
  function bend(line,r) {
    pieces.push(l.mesh('steel',bentStock(line,r,{bend:.076,sides:10,quarter:5})));
  }
  function plate(x,y,z,w,h,d) {
    const g=l.box('steel',x,y,z,w,h,d,{map:false,nav:false,collide:false,uv:1});
    g.deleteAttribute('uv1'); // same attributes as the tubes for merging
    pieces.push(g);
  }

  // Both top rails turn down into the last upright. Close the north
  // connection to the gallery, with a continuous grip around the corner.
  const last=40.115, stop=40.14;
  bend([[west,top,north],[east,top,north],[east,top,last],[east,foot,last]],.0212);
  bend([[west,F+.55,north],[east,F+.55,north],[east,F+.55,last]],.016);
  bend([[west,top,32.15],[west,top,stop],[west,F+.012,stop]],.0212);
  rod([west,F+.55,32.15],[west,F+.55,stop],.016);
  for(let i=0;i<=6;i++){
    const z=32.25+i*1.315;
    plate(west,F+.006,z,.104,.012,.12);
    if(i!==6)rod([west,F+.012,z],[west,top,z],.0212);
  }

  // Six-millimetre toe boards sit 3 mm above the walking surface.
  const corner=east+.024, start=west+.023;
  plate(west+.021,F+.078,36.2,.006,.15,8);
  plate((start+corner)/2,F+.066,north-.021,corner-start,.126,.006);
  plate(east+.021,F+.066,(north-.018+end)/2,.006,.126,end-north+.018);

  // The tubular socket connects to a 100 x 173 mm plate via a short web.
  function upright(x,z,side,terminal=false) {
    if(!terminal)rod([x,foot,z],[x,top,z],.0212);
    rod([x,foot-.002,z],[x,F-.028,z],.029,false);
    const a=F-.108;
    if(side){
      plate(9.096,a,z,.008,.173,.100);
      plate(9.083,a,z,.03,.123,.016);
    }else{
      plate(x,a,33.104,.100,.173,.008);
      plate(x,a,33.117,.016,.123,.03);
    }
  }
  for(let i=0;i<=5;i++)upright(east,last-(5-i)*1.365,true,i===5);
  for(const x of [7.024,8.038])upright(x,north,false);

  // Shots and the player see exactly the steel. Only the navmesh
  // generator uses simple closed strips to steer around the ends.
  const collider=new THREE.Mesh(mergeGeometries(pieces));
  l.game.physics.addTrimesh(collider,{surface:'metal',guard:true});
  const mid=(north+end)/2, span=end-north;
  l.navGeos.push(new THREE.BoxGeometry(.12,height,8).translate(west,F+height/2,36.2));
  l.navGeos.push(new THREE.BoxGeometry(.045,height,span).translate(east,F+height/2,mid));
  l.navGeos.push(new THREE.BoxGeometry(east-west,height,.045).translate((east+west)/2,F+height/2,north));

  // The exit speed across the narrow flight leaves space to land on
  // the steps before reaching the opposite guard. The reverse crossing
  // from the top three treads has just 10 mm of spare runout at the wall.
  const drop={vaultable:true,only:1,y0:F,sill:height,thick:.044,snap:true,endMargin:.19};
  l.railVaults=[
    {...drop,x:west,z:mid,w:span,nx:1,nz:0,exitCap:2.8,runout:.21},
    {...drop,x:east,z:mid,w:span,nx:-1,nz:0,exitCap:2.8},
    {...drop,x:(6.9+east)/2,z:north,w:east-6.9,nx:0,nz:1},
    {...drop,x:east,z:end-.58,w:1.16,nx:1,nz:0,y0:F-.6,sill:height+.6,endMargin:.08,exitCap:2.8,runout:.01},
  ];
}
