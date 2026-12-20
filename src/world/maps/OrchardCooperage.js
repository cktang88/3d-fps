// The old cooperage backs onto a lower stretch of the estate wall.
// At the eastern gate, turn west through the vaulted passage to the
// tasting terrace or follow the cart road around the two great tuns.
import * as THREE from 'three';
import { serviceDoor } from './OrchardCellar.js';
import { oakBoard, oakHead } from './OrchardCask.js';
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
  l.mesh('paving',slab,{worldUV:3});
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

// The head of a large cask needs bracing across the grain. Its low
// inspection door has a removable yoke and a hand-tightened screw.
function braceHead(d,x,bands,wood) {
  for (const y of [1.787,2.46]) {
    // Fit both corners of the batten inside the circular lip.
    const half=Math.sqrt(1.105**2-(Math.abs(y-1.91)+.056)**2);
    wood.push(oakBoard(d,x,y,25.174,2*half,.112,.084,0x855631,.008));
    for (const s of sides) {
      const a=x+s*(half-.166);
      bands.push(d.box(a,y,25.219,.317,.072,.013,0x4c4541,'metal'));
      for (const u of sides) bands.push(d.bolt(a+.105*u,y,25.225,.022,0xb49365));
    }
  }
  const h=1.291;
  const surround=new THREE.LatheGeometry([[.21,25.129],[.21,25.16],[.204,25.179],
    [.184,25.184],[.17,25.173],[.164,25.157]].map(p=>new THREE.Vector2(...p)),24);
  const lid=new THREE.CylinderGeometry(.171,.171,.035,24);
  bands.push(d.add(surround.rotateX(pi/2).scale(1,1.36,1).translate(x,h,0),0xa39b8e,'metal'),
    d.add(lid.rotateX(pi/2).scale(1,1.36,1).translate(x,h,25.144),0x696d6b,'metal'));
  for (const s of sides) bands.push(d.box(x+.19*s,h,25.193,.037,.054,.067,0x595451,'metal'));
  bands.push(d.box(x,h,25.232,.419,.042,.036,0x8c8072,'metal',.005),
    d.rod([x,h,25.158],[x,h,25.302],.022,0xbe8f49,'metal',9),
    d.rod([x-.055,h-.064,25.298],[x+.055,h+.064,25.298],.012,0xb58b55,'metal',8));
}

// A full-size oak tun rests on two chocks. The side tap and drip tray
// leave the hatch accessible for washing out the lees.
function tun(l,d,x,lot,{print}) {
  const body=new THREE.LatheGeometry([[1.23,22.96],[1.317,23.53],[1.361,24.08],
    [1.311,24.71],[1.228,25.215],[1.109,25.215],[1.109,25.125]]
    .map(p=>new THREE.Vector2(...p)),36).rotateX(pi/2).translate(x,1.91,0);
  l.mesh('wood',body,{worldUV:1.45});
  const head=d.add(oakHead(1.118,x*9.41,10).rotateZ(lot?-.063:.117)
    .translate(x,1.91,25.134),lot?0xae885e:0x9c7147,'wood');
  const bands=[], wood=[body,head];
  for(const [z,r] of [[23.26,1.302],[24.08,1.39],[24.94,1.315],[25.164,1.26]]) {
    const band=new THREE.CylinderGeometry(r,r,.124,32,1,true);
    d.add(band.rotateX(pi/2).translate(x,1.91,z),0x544a40,'metal');
    bands.push(band);
  }
  for(const s of sides) {
    wood.push(d.box(x+s*.87,.673,24.164,.327,.704,2.204,0x613919,'wood',.023,0,0,-s*.47));
    bands.push(d.box(x+s*.919,.533,25.285,.27,.13,.067,0x4d443e,'metal'));
  }
  braceHead(d,x,bands,wood);
  // Stamp the serial and lot into the existing head batten.
  print('tun'+lot,x,2.46,25.2175,.134);
  const tap=x+.43;
  bands.push(d.rod([tap,1.222,25.13],[tap,1.222,25.179],.076,0x614537,'metal',12));
  bands.push(d.pipe([[tap,1.222,25.166],[tap,1.222,25.34],[tap,1.166,25.397],[tap,1.086,25.397]],.026,0xac7e4e,'metal',9,9));
  bands.push(d.rod([tap,1.168,25.278],[tap,1.27,25.278],.043,0x8e673f,'metal',8));
  bands.push(d.rod([tap,1.261,25.278],[tap,1.362,25.278],.013,0x956b36,'metal',8));
  wood.push(d.rod([tap-.082,1.362,25.278],[tap+.082,1.362,25.278],.018,0x8d6147,'wood',9));
  // A slotted drip tray just under the draw tap. The projecting brass
  // brackets anchor in the plinth, clear of the removable stave head.
  for(const s of sides){
    bands.push(d.box(tap+s*.176,.511,25.352,.032,.031,.416,0x483831,'metal'));
    bands.push(d.box(tap+s*.176,.479,25.44,.041,.148,.031,0x483831,'metal'));
  }
  bands.push(d.box(tap,.548,25.39,.47,.049,.337,0x554538,'metal'));
  for(let j=-6;j<=6;j++)bands.push(d.box(tap+.034*j,.578,25.39,.019,.012,.329,0x8c7356,'metal'));
  solidParts(l,'metal',bands);
  solidParts(l,'wood',wood);
  l.box('wood',x,1.91,24.08,1.68,1.68,2.07,{render:false,map:false,nav:false});
}

export function cooperage(l,d,parts) {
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
  window(16.31,2.18,20.8,pi/2);
  serviceDoor(l,d,parts.print,'workshop',16.3,16.2,pi/2,2.65,2.86);

  // The ridge runs along the cart road. Extrude both slopes together
  // so the end faces meet on a single seam above the overhanging gable.
  const section=new THREE.Shape([new THREE.Vector2(-4.24,5.31),
    new THREE.Vector2(0,7.657),new THREE.Vector2(4.24,5.31)]);
  const gable=new THREE.ExtrudeGeometry(section,{depth:11.976,bevelEnabled:false}).translate(12.52,0,13.712);
  l.mesh('brick',gable,{worldUV:2.5});
  l.game.physics.addTrimesh(new THREE.Mesh(gable),{surface:'concrete'});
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
  low(12.52,24.238,7.436,2.43,.449,'brick',.247);
  edge(dark,12.52,5.203,25.719,8.6,.261,.227);
  edge(stone,12.52,6.151,25.73,2.584,.162,.169);
  edge('shutter',12.52,5.811,25.707,2.27,.553,.082);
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
