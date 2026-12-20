import { PAVING_WIDTH } from '../Paving.js';
// The old cooperage backs onto a lower stretch of the estate wall.
// At the eastern gate, turn west through the vaulted passage to the
// tasting terrace or follow the cart road around the two great tuns.
import * as THREE from 'three';
import { serviceDoor } from './OrchardCellar.js';
import { ironHoop, oakBoard, oakHead, stavedShell } from './OrchardCask.js';
import { solidParts } from './OrchardCollision.js';

const pi=Math.PI, sides=[-1,1];
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const dark='woodDark', stone='chalk', iron='metalDark';

function yard(l,{edge,cypress,leaf,low}) {
  // Extend the ground to the centres of the two splayed retaining walls.
  // The north edge is shared exactly with the old paved apron.
  const outline=new THREE.Shape([ [4.1,-23.5],[6.02,-32.38],[18.28,-32.38],[22.06,-23.5] ]
    .map(p=>new THREE.Vector2(...p)));
  const slab=new THREE.ExtrudeGeometry(outline,{depth:.5,bevelEnabled:false})
    .rotateX(-pi/2).translate(0,-.5,0);
  l.mesh('paving',slab,{worldUV:PAVING_WIDTH});
  l.navGeos.push(slab);
  l.game.physics.addTrimesh(new THREE.Mesh(slab),{surface:'concrete'});
  low(12.15,32.38,12.87,.76,5.89,'concreteDirty',.255);
  for(const [x1,z1,x2,z2,h] of [[4,23,6.02,32.41,5.57],[18.28,32.41,22.84,21.67,5.62]]) {
    const r=Math.atan2(z1-z2,x2-x1), x=(x1+x2)/2, z=(z1+z2)/2;
    const length=Math.hypot(x1-x2,z1-z2)+.15;
    l.box('concreteDirty',x,h/2,z,length,h,.81,{rot:r,uv:2.3});
    edge(stone,x,h,z,length+.145,.17,.94,r);
    for(const y of [.37,4.21])edge(stone,x,y,z,length+.11,.21,.937,r);
    for(let j=0;j<4;j++) {
      const u=(j-1.5)*length/4;
      const a=x+u*Math.cos(r), b=z-u*Math.sin(r);
      edge(stone,a,2.835,b,.348,5.51,1.066,r);
      edge('concreteWall',a,4.02,b,.46,.24,1.13,r);
      leaf(a,5.37,b,3.71,2.14,j%2,r);
      cypress(a+Math.sin(r),b+Math.cos(r),8.5+1.4*Math.cos(a));
    }
  }
}

// A 40 hL round cask spans two metres along the wall return. Both
// ends clear the masonry. The iron shoulders and timber saddles share
// the profile of the 48 oak staves, down to the cut at the inside face.
const axis=1.713, centre=24.215, count=48;
const section=[[.875,-1],[.95,-.615],[.975,0],[.95,.615],[.875,1]];

function saddle(d,x,side) {
  const curve=new THREE.Shape();
  // Saw a cradle into a transverse bearer, between the first two bands.
  const half=.057, at=.866;
  const radius=u=>.875+.075*(1-u)/.385;
  curve.moveTo(-.815,.529);
  curve.lineTo(-.815,1.033);
  for(let j=-6;j<=6;j++) {
    const a=j*2*pi/count;
    curve.lineTo(Math.sin(a),axis-Math.cos(a));
  }
  curve.lineTo(.815,1.033);
  curve.lineTo(.815,.529);
  // A low chase in the front seat clears the transfer line below the
  // belly. Keep solid bearing under both ends of this timber.
  if(side>0) {
    curve.lineTo(.075,.529);
    curve.lineTo(.075,.662);
    curve.lineTo(-.075,.662);
    curve.lineTo(-.075,.529);
  }
  curve.closePath();
  const seat=new THREE.ExtrudeGeometry(curve,{depth:half*2,bevelEnabled:false});
  const {position:p,uv}=seat.attributes;
  for(let i=0;i<p.count;i++) {
    let u=p.getX(i),h=p.getY(i);
    const z=p.getZ(i)-half;
    if(Math.abs(u)<.8&&h>.7) {
      const r=radius(at+side*z);
      u*=r;
      h=axis+(h-axis)*r;
    }
    p.setXYZ(i,u,h,z);
    uv.setXY(i,h*.77+z*.63,u*.89+z*.48+side*x);
  }
  seat.computeVertexNormals();
  seat.userData.detailUV=true;
  return d.add(seat.translate(x,0,centre+at*side),0x765239,'wood');
}

// Recess the inspection panel behind a narrow, flat oval flange.
// A crossbar and its hand screw clamp the panel to a dark seat.
function braceHead(d,x,bands,wood) {
  for(const y of [1.685,1.963]) {
    const half=Math.sqrt(.809**2-(Math.abs(y-axis)+.042)**2);
    wood.push(oakBoard(d,x,y,25.175,2*half,.084,.082,0x89623e,.004));
    for(const side of sides) {
      const a=x+side*(half-.121);
      bands.push(d.box(a,y,25.219,.231,.047,.007,0x4c4541,'metal'));
      for(const k of sides)bands.push(d.bolt(a+k*.069,y,25.222,.012,0xb49365));
    }
  }
  const h=1.291, r=.182, inset=.162;
  const oval=(g,z,c)=>bands.push(d.add(g.scale(1,1.38,1).translate(x,h,z),c,'metal'));
  oval(new THREE.CylinderGeometry(r,r,.022,36,1,true).rotateX(pi/2),25.144,0x665e55);
  oval(new THREE.RingGeometry(inset,r,36),25.155,0xaaa7a1);
  oval(new THREE.CylinderGeometry(inset,inset,.007,36,1,true).rotateX(pi/2),25.1515,0x38322c);
  oval(new THREE.CylinderGeometry(inset,inset,.015,36).rotateX(pi/2),25.14,0x787875);
  for(const side of sides)
    bands.push(d.box(x+.174*side,h,25.179,.026,.042,.052,0x595451,'metal'));
  bands.push(d.box(x,h,25.204,.379,.031,.023,0x8c8072,'metal',.003),
    d.rod([x,h,25.147],[x,h,25.265],.013,0xb49663,'metal',10),
    d.rod([x,h,25.214],[x,h,25.231],.023,0x716454,'metal',6),
    d.rod([x-.05,h-.058,25.256],[x+.05,h+.058,25.256],.0075,0xbba278,'metal',8));
}

// The sampling tap clears the hatch and the rim. The folded tray sits
// on the stone ledge directly under the outlet and lifts out for washing.
function sampleTap(d,tap,bands,wood) {
  const bronze=0x96704a, brass=0xb8915c, h=1.222;
  const axial=(a,b,r,col,n=12)=>bands.push(d.rod([tap,h,a],[tap,h,b],r,col,'metal',n));
  axial(25.132,25.15,.053,bronze,18);
  axial(25.15,25.177,.033,brass,6);
  bands.push(d.pipe([[tap,h,25.17],[tap,h,25.31],[tap,1.185,25.365],[tap,1.103,25.365]],
    .017,0xab8054,'metal',12,9));
  const stem=(y1,y2,r,col,n=12)=>bands.push(d.rod([tap,y1,25.252],[tap,y2,25.252],r,col,'metal',n));
  stem(1.191,1.255,.029,bronze);
  stem(1.255,1.269,.023,brass,6);
  stem(1.269,1.317,.008,bronze);
  wood.push(d.rod([tap-.066,1.317,25.252],[tap+.066,1.317,25.252],.013,0x8d6147,'wood',12));
  const mouth=new THREE.LatheGeometry([[.013,1.111],[.013,1.086],[.021,1.086],
    [.021,1.103],[.018,1.107]].map(p=>new THREE.Vector2(...p)),14);
  bands.push(d.add(mouth.translate(tap,0,25.365),brass,'metal'),
    d.rod([tap,1.107,25.365],[tap,1.11,25.365],.013,0x2a211b,'metal',14));
  for(const s of sides) {
    bands.push(d.box(tap+s*.174,.556,25.365,.006,.054,.27,0x615547,'metal'));
    bands.push(d.box(tap,.556,25.365+s*.132,.344,.054,.006,0x736557,'metal'));
  }
  bands.push(d.box(tap,.534,25.365,.349,.01,.261,0x43352c,'metal'));
  for(let j=-6;j<=6;j++)bands.push(d.box(tap+.026*j,.578,25.365,.012,.012,.262,0x98856a,'metal'));
}

// The sampling tap sits too high to empty the tun. A capped fitting
// under the hatch connects to the transfer hose, with a vent at the crown.
function transferLine(d,x,bands) {
  const grey=0x9d988e, dark=0x514e48;
  const part=(a,b,r,colour)=>bands.push(d.rod([x,.602,a],[x,.602,b],r,colour,'metal',12));
  bands.push(d.pipe([[x,.764,centre],[x,.647,centre],[x,.602,centre+.056],[x,.602,centre+.164]],
    .023,grey,'metal',10,9));
  part(centre+.16,25.358,.023,grey);
  part(25.334,25.424,.038,dark);
  part(25.423,25.512,.025,grey);
  part(25.505,25.523,.035,grey);
  part(25.522,25.539,.032,dark);
  bands.push(d.rod([x,.63,25.38],[x,.679,25.38],.009,grey,'metal',7),
    d.box(x+.051,.679,25.38,.13,.011,.021,0x594740,'metal'));
  for(const [a,b,r,colour] of [[2.67,2.708,.061,dark],[2.708,2.759,.03,grey],[2.758,2.782,.049,dark]])
    bands.push(d.rod([x,a,centre],[x,b,centre],r,colour,'metal',12));
}

function tun(l,d,x,lot,{print}) {
  const body=stavedShell(section,count,x*9.41,.06,.09);
  d.add(body.rotateX(pi/2).translate(x,axis,centre),lot?0xad865e:0x956e4c,'wood');
  const bands=[], wood=[body];
  for(const s of sides) {
    const head=oakHead(.819,x*9.41+s,10).rotateZ(lot?-.063:.117);
    wood.push(d.add(head.rotateY(s<0?pi:0).translate(x,axis,centre+s*.919),
      lot?0xac855f:0x9f7653,'wood'));
    for(const p of [.959,.764,.559,.283]) {
      const hoop=ironHoop(section,count,s*p,p>.9?.069:.056,x,.005);
      bands.push(d.add(hoop.rotateX(pi/2).translate(x,axis,centre),0x60584e,'metal'));
    }
    wood.push(saddle(d,x,s));
  }
  braceHead(d,x,bands,wood);
  print('tun'+lot,x,1.963,25.2175,.134);
  sampleTap(d,x+.43,bands,wood);
  transferLine(d,x,bands);
  solidParts(l,'metal',bands);
  solidParts(l,'wood',wood);
  l.box('wood',x,axis,centre,1.12,1.12,1.79,{render:false,map:false,nav:false});
}

export function* cooperage(l,d,parts) {
  const {low,window,edge,lantern,leaf}=parts;
  yard(l,parts);
  // A solid elbow joins the east carriage arch to the drying shed.
  // Its door looks into a pocket with only one exit towards the arbour.
  low(14.68,11.725,3.14,4.87,5.12,'plaster',.411);
  low(12.52,18.615,7.56,9.11,5.21,'plasterWhite',.428);
  // Staff enter from the pocket beside the loggia return. Its corner
  // takes the downpipe from the gable, beside the hinge side of the door.
  serviceDoor(l,d,parts.print,'private',10.92,14.06,pi,1.14);
  for(let i=0;i<11;i++) {
    const wide=i%2===0;
    d.box(wide?13.266:13.357,.646+i*.416,wide?13.914:13.993,
      wide?.404:.556,.407,wide?.471:.268,i%3?0xccad82:0xdab98d,'stone');
  }
  const outlet=[[13.174,5.112,13.536],[13.023,4.93,13.515],[12.987,4.63,13.566]];
  d.pipe(outlet,.043,0x614436,'metal',8,5);
  d.rod(outlet[2],[12.987,.358,13.566],.043,0x70503a,'metal',9);
  d.pipe([[12.987,.39,13.566],[12.955,.264,13.566],[12.832,.165,13.566]],.049,0x4f3728,'metal',8,5);
  for (const y of [.55,2.41,4.33]) {
    d.box(13.06,y,13.64,.095,.026,.174,0x433729,'metal');
    d.rod([12.987,y-.016,13.566],[12.987,y+.016,13.566],.048,0x403730,'metal',9);
  }
  for(const z of [16.52,20.79])window(8.731,2.14,z,-pi/2);
  // A pair of outward-facing loading doors opens onto the cart road.
  // The canopy posts leave room for both leaves to swing.
  window(16.26,2.18,11.89,pi/2);
  yield;
  window(16.31,2.18,20.8,pi/2);
  serviceDoor(l,d,parts.print,'workshop',16.3,16.2,pi/2,2.65,2.86);

  // The ridge runs along the cart road. Extrude both slopes together
  // so the end faces meet on a single seam above the overhanging gable.
  const section=new THREE.Shape([new THREE.Vector2(-4.24,5.31),
    new THREE.Vector2(0,7.657),new THREE.Vector2(4.24,5.31)]);
  const gable=new THREE.ExtrudeGeometry(section,{depth:11.976,bevelEnabled:false}).translate(12.52,0,13.712);
  l.mesh('brick',gable,{worldUV:2.5});
  l.game.physics.addTrimesh(new THREE.Mesh(gable),{surface:'concrete'});
  yield;
  for(const [material,w,eave,peak,thick,z,depth] of [
    ['slate',4.51,5.269,7.785,.168,13.451,12.478],
    [dark,4.27,5.349,7.719,.232,25.604,.234],
  ]) {
    const profile=new THREE.Shape([[-w,eave],[0,peak],[w,eave],[w,eave-thick],
      [0,peak-thick],[-w,eave-thick]].map(p=>new THREE.Vector2(...p)));
    const shell=new THREE.ExtrudeGeometry(profile,{depth,bevelEnabled:false});
    l.mesh(material,shell.translate(12.52,0,z),{worldUV:1.86});
  }
  for(const s of sides)edge(dark,12.52+s*4.078,5.234,19.7,.184,.226,12.19);
  // At shin height the projecting coping blocks the outside of the
  // cart turn. Shots from above must also find the stone beneath the tray.
  low(12.52,24.238,7.436,2.43,.449,'brick',.247,{solidTrim:true});
  edge(dark,12.52,5.203,25.719,8.6,.261,.227);
  edge(stone,12.52,6.151,25.73,2.584,.162,.169);
  edge('shutter',12.52,5.811,25.707,2.27,.553,.082);
  yield;
  for(let k=-1;k<=1;k++) {
    const x=12.52+k*3.422;
    l.box(dark,x,2.821,25.21,.224,4.816,.246);
    edge(iron,x,.864,25.21,.28,.336,.292);
    edge(dark,x,5.081,24.36,.249,.278,2.82);
    l.beam(dark,v(x,4.171,25.23),v(x,5.09,24.271),.175,.195);
    // One task lamp between the taps. The covered loading side has
    // separate light along the path to the doors.
    if(k===0) {
      edge(iron,x,4.22,25.492,.037,.032,.566);
      lantern(x,3.956,25.728);
    }
    leaf(x,5.169,25.747,2.371,1.473,Math.abs(k));
  }
  tun(l,d,10.842,0,parts);
  tun(l,d,14.198,1,parts);

  // A vine-covered loggia along the loading side provides a shaded
  // approach with views into the sunlit yard between the posts.
  for(const z of [11.24,15.71,20.18]) {
    l.box(stone,20.295,1.98,z,.536,3.96,.536);
    for(const h of [.216,3.681])edge('concreteWall',20.295,h,z,.771,.39,.757);
    edge(dark,18.37,4.018,z,4.737,.242,.224);
    l.beam(dark,v(20.28,3.1,z),v(19.27,4.037,z),.154,.166);
    edge(iron,19.63,3.829,z,.023,.289,.023);
    lantern(19.63,3.464,z);
  }
  for(let i=0;i<6;i++) {
    const x=16.411+i*.79;
    edge(dark,x,4.226,15.71,.123,.195,11.186);
    for(let k=0;k<5;k++) {
      const z=11.23+k*2.18+.23*Math.sin(5*x+k);
      leaf(x,4.394+.183*Math.sin(5*z+x),z,2.63,1.644,(k+i)%2,pi/2+.27*Math.sin(x*z));
    }
  }
  l.blob(12.52,24.235,9.13,5.34);
  l.patrolPoints.push(v(6.634,0,18.13),v(12,0,28),v(18.6,0,17));
}
