import * as THREE from 'three';
import { oakHead } from './OrchardCask.js';
import { solidParts } from './OrchardCollision.js';

const pi=Math.PI, sides=[-1,1];
const iron=0x4c4038, bright=0xa38057, oak=0x965d31;
const yaw=.24;
const along=(distance,h,side=0)=>[4+distance*Math.sin(yaw)+side*Math.cos(yaw),h,
  5-distance*Math.cos(yaw)+side*Math.sin(yaw)];

// A captive lead nut sits at the crossbeam. The operator turns the
// spindle from the paving in front, pumping a short lever between the
// uprights. The toothed ring below the nut takes the pawl on each stroke.
function ratchet(l,d) {
  const h=1.849, ring=new THREE.Shape();
  const n=22;
  for(let i=0;i<n;i++) {
    const a=i*2*pi/n;
    const x=.265*Math.cos(a), y=.265*Math.sin(a);
    if(i===0)ring.moveTo(x,y);
    else ring.lineTo(x,y);
    ring.lineTo(.311*Math.cos(a+.046),.311*Math.sin(a+.046));
  }
  ring.closePath();
  const wheel=new THREE.ExtrudeGeometry(ring,{depth:.075,bevelEnabled:false}).rotateX(pi/2);
  d.add(wheel.translate(4,h,5),0x806950,'metal');
  const metal=[wheel,new THREE.CylinderGeometry(.14,.14,2.09,12).translate(4,2.505,5)];
  metal.push(d.rod([4,h-.122,5],[4,h+.143,5],.216,iron,'metal',24));
  for(const y of [h-.106,h+.114]) {
    metal.push(d.rod([4,y,5],[4,y+.032,5],.233,bright,'metal',24));
    metal.push(d.box(...along(.281,y+.018),.172,.036,.304,0x5e4432,'metal',0,-yaw));
  }
  metal.push(d.rod(along(.354,h-.128),along(.354,h+.168),.035,iron,'metal',10));
  metal.push(d.rod(along(.354,h+.152),along(.354,h+.177),.05,bright,'metal',6));
  metal.push(d.box(...along(.312,h-.035,.024),.054,.06,.132,bright,'metal',0,-yaw+.479));
  // Ring sockets, an oak extension and an unpainted leather grip.
  metal.push(d.rod(along(.391,h),along(.663,h-.131),.099,iron,'metal',12,.076));
  const arm=d.rod(along(.61,h-.105),along(1.448,h-.51),.068,oak,'wood',14,.041);
  for(const t of [.666,.712,1.173,1.435]) {
    const y=h-(t-.391)*.483;
    metal.push(d.rod(along(t,y),along(t+.026,y-.0126),t<1?.075:.054,bright,'metal',12));
  }
  const grip=d.rod(along(1.176,h-.379),along(1.436,h-.505),.051,0x563622,'wood',14,.046);
  metal.push(d.rod([4,3.405,5],[4,3.496,5],.169,iron,'metal',16));
  metal.push(d.rod([4,3.492,5],[4,3.559,5],.126,bright,'metal',8));
  // The exposed threads, strips either side of the pawl and tapered
  // grip have distinct surfaces. Leave the gap under the handle clear.
  solidParts(l,'metal',metal);
  const basket=new THREE.CylinderGeometry(.831,.831,.999,32).translate(4,.9605,5);
  solidParts(l,'wood',[arm,grip,basket]);
  // A solid core stops a shot inside the loaded basket.
  l.box('wood',4,.961,5,1.046,.905,1.046,{render:false,map:false,nav:false});
}

export const outlet=-.745;

// Guide the juice into a removable pail. When the basket is washed,
// the grate behind the pail takes spill and rinse water.
function pail(l,d) {
  const x=4+1.47*Math.sin(outlet),z=6.17;
  const grate=.0235;
  const section=[[.129,.008],[.14,.02],[.179,.361],[.185,.364],
    [.183,.382],[.171,.387],[.166,.36],[.127,.046],[.055,.043]];
  const shell=new THREE.LatheGeometry(section.map(p=>new THREE.Vector2(...p)),22);
  d.add(shell.translate(x,grate,z),0xa97655,'metal');
  const base=d.rod([x,grate,z],[x,grate+.047,z],.132,0x67402a,'metal',18);
  d.rod([x,grate+.047,z],[x,grate+.067,z],.126,0x532420,'paint',18);
  for(const k of sides) {
    d.box(x+.169*k,grate+.308,z,.022,.105,.056,iron,'metal',.008);
    d.bolt(x+.181*k,grate+.321,z,.027,bright,k,0,0);
  }
  const loop=new THREE.TorusGeometry(.197,.007,5,18,pi);
  d.add(loop.rotateX(1.904).translate(x,grate+.321,z),0x635746,'metal');
  d.rod([x-.062,grate+.26,z+.176],[x+.062,grate+.26,z+.176],.018,oak,'wood',10);
  l.blob(x,z,.555,.555);
  // The rim must stay open. A shot down into the pail reaches the base.
  solidParts(l,'metal',[shell,base,loop]);
}

export function pressDrive(l,d,print) {
  ratchet(l,d);
  pail(l,d);
  // The fixed uprights and bearing cross the player's reach. Keep the
  // space either side of the exposed moving screw clear for shots.
  for(const s of sides) {
    l.box('wood',4+s*1.1,1.775,5,.266,2.453,.351,{render:false,nav:false,map:false});
  }
  const lip=new THREE.CylinderGeometry(.766,.766,.031,32,1,true);
  d.add(lip.translate(4,1.457,5),0x583a27,'wood');
  d.add(oakHead(.768,3.774,8).rotateX(-pi/2).translate(4,1.473,5),0x865b36,'wood');
  l.box('wood',4,3.05,5,2.85,.29,.4,{render:false,nav:false,map:false});
  // A maker's plate attaches to just one half of the split cage.
  // The two latches in its centre line remain free to open.
  const r=-.35;
  const p=(a,h,rad)=>[4+rad*Math.sin(r)+a*Math.cos(r),h,5+rad*Math.cos(r)-a*Math.sin(r)];
  const plate=d.box(...p(0,.94,.827),.474,.18,.047,0x966e39,'metal',.01,r);
  solidParts(l,'metal',[plate]);
  print('press',...p(0,.94,.852),.415,r);
  for(const s of sides)d.bolt(...p(.214*s,.94,.851),.012,iron,Math.sin(r),0,Math.cos(r));
}
