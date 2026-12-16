// The old cooperage backs onto a lower stretch of the estate wall.
// At the eastern gate, turn west through the vaulted passage to the
// tasting terrace or follow the cart road around the two great tuns.
import * as THREE from 'three';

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

// A full-size oak tun rests on two chocks. The body, inset stave ends,
// forged iron hoops and draw tap all share the same horizontal axis.
function tun(l,d,x,label,{edge,sign}) {
  const body=new THREE.LatheGeometry([[1.23,22.96],[1.317,23.53],[1.361,24.08],
    [1.311,24.71],[1.228,25.215],[1.109,25.215],[1.109,25.125]]
    .map(p=>new THREE.Vector2(...p)),36).rotateX(pi/2).translate(x,1.91,0);
  l.mesh('wood',body,{worldUV:1.45});
  const solid=new THREE.CylinderGeometry(1.239,1.355,2.18,24).rotateX(pi/2).translate(x,1.91,24.125);
  l.game.physics.addTrimesh(new THREE.Mesh(solid),{surface:'wood'});
  l.mesh('planks',new THREE.CircleGeometry(1.118,36).translate(x,1.91,25.134),{worldUV:1.94});
  for(let j=-4;j<=4;j++){
    const u=j*.231;
    edge(dark,x+u,1.91,25.138,.011,2*Math.sqrt(1.1**2-u*u),.005);
  }
  for(const [z,r] of [[23.26,1.302],[24.08,1.39],[24.94,1.315],[25.164,1.26]]) {
    const band=new THREE.CylinderGeometry(r,r,.124,32,1,true);
    d.add(band.rotateX(pi/2).translate(x,1.91,z),0x544a40,'metal');
  }
  for(const s of sides) {
    d.box(x+s*.87,.673,24.164,.327,.704,2.204,0x613919,'wood',.023,0,0,-s*.47);
    d.box(x+s*.919,.533,25.285,.27,.13,.067,0x4d443e,'metal');
  }
  edge(dark,x,2.214,25.162,1.64,.512,.052);
  sign(label,x,2.214,25.196,0,1.55,.417);
  d.rod([x,1.222,25.138],[x,1.222,25.216],.137,0x563329,'metal',12);
  d.pipe([[x,1.222,25.204],[x,1.222,25.34],[x,1.166,25.397],[x,1.086,25.397]],.054,0xcc904e,'metal',8,7);
  d.rod([x,1.224,25.278],[x,1.476,25.278],.027,0xad7335,'metal',8);
  d.rod([x-.131,1.476,25.278],[x+.131,1.476,25.278],.032,0x92512b,'wood',9);
}

export function cooperage(l,d,parts) {
  const {low,window,edge,lantern,leaf}=parts;
  yard(l,parts);
  // A solid elbow joins the east carriage arch to the drying shed.
  // Its door looks into a pocket with only one exit towards the arbour.
  low(14.68,11.725,3.14,4.87,5.12,'plaster',.411);
  low(12.52,18.615,7.56,9.11,5.21,'plasterWhite',.428);
  // The loggia return covers the eastern bay. Its corner takes the
  // downpipe from the gable, leaving one full shuttered opening.
  window(10.92,2.16,14.052,pi);
  for(let i=0;i<11;i++) {
    const wide=i%2===0;
    d.box(wide?13.266:13.357,.646+i*.416,wide?13.914:13.993,
      wide?.404:.556,.407,wide?.471:.268,i%3?0xccad82:0xdab98d,'stone');
  }
  const outlet=[[13.174,5.112,13.536],[13.023,4.93,13.515],[12.987,4.63,13.566]];
  d.pipe(outlet,.064,0x614436,'metal',8,5);
  d.rod(outlet[2],[12.987,.358,13.566],.065,0x70503a,'metal',9);
  d.pipe([[12.987,.39,13.566],[12.955,.264,13.566],[12.832,.165,13.566]],.073,0x4f3728,'metal',8,5);
  for (const y of [.55,2.41,4.33]) {
    d.box(13.076,y,13.566,.114,.067,.097,0x433729,'metal');
    d.rod([12.987,y-.046,13.566],[12.987,y+.046,13.566],.079,0x403730,'metal',9);
  }
  for(const z of [16.52,20.79])window(8.731,2.14,z,-pi/2);
  for(const z of [11.89,16.4,20.8])window(16.31,2.18,z,pi/2);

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
    edge(iron,x,4.226,25.492,.103,.087,.614);
    lantern(x,3.956,25.728);
    leaf(x,5.169,25.747,2.371,1.473,Math.abs(k));
  }
  tun(l,d,10.842,5,parts);
  tun(l,d,14.198,8,parts);

  // A vine-covered loggia along the loading side provides a shaded
  // approach with views into the sunlit yard between the posts.
  for(const z of [11.24,15.71,20.18]) {
    l.box(stone,20.295,1.98,z,.536,3.96,.536);
    for(const h of [.216,3.681])edge('concreteWall',20.295,h,z,.771,.39,.757);
    edge(dark,18.37,4.018,z,4.737,.242,.224);
    l.beam(dark,v(20.28,3.1,z),v(19.27,4.037,z),.154,.166);
    edge(iron,19.63,3.829,z,.051,.411,.056);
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
