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
  const n=26, pitch=2*pi/n;
  for(let i=0;i<n;i++) {
    const a=i*pitch;
    const x=.179*Math.cos(a), y=.179*Math.sin(a);
    if(i===0)ring.moveTo(x,y);
    else ring.lineTo(x,y);
    ring.lineTo(.206*Math.cos(a+.037),.206*Math.sin(a+.037));
  }
  ring.closePath();
  const wheel=new THREE.ExtrudeGeometry(ring,{depth:.04,bevelEnabled:false}).rotateX(pi/2);
  d.add(wheel.translate(4,h+.018,5),0x806950,'metal');
  const metal=[wheel];
  metal.push(d.rod([4,1.516,5],[4,3.491,5],.048,iron,'metal',20));
  metal.push(d.rod([4,h-.087,5],[4,h+.089,5],.094,iron,'metal',18));
  for(const y of [h-.051,h+.035]) {
    metal.push(d.rod([4,y,5],[4,y+.016,5],.116,bright,'metal',20));
    metal.push(d.box(...along(.176,y+.008),.076,.016,.178,0x665848,'metal',0,-yaw));
  }
  metal.push(d.rod(along(.235,h-.062),along(.235,h+.073),.016,iron,'metal',12));
  metal.push(d.rod(along(.235,h+.072),along(.235,h+.085),.024,bright,'metal',6));
  metal.push(d.box(...along(.209,h,.021),.021,.032,.085,bright,'metal',0,-yaw+.479));
  // The short forged yoke bends down to the lever. Keep the oak clear
  // of the two pawl cheeks and taper it to fit a 40 mm leather grip.
  metal.push(d.rod(along(.249,h),along(.388,h),.029,iron,'metal',12,.043));
  const armPoint=t=>along(t,h-(t-.391)*.483);
  metal.push(d.rod(armPoint(.376),armPoint(.592),.049,iron,'metal',16,.039));
  const arm=d.rod(armPoint(.553),armPoint(1.448),.034,oak,'wood',16,.015);
  for(const t of [.539,.581,1.163,1.433]) {
    metal.push(d.rod(armPoint(t),armPoint(t+.016),t<1?.042:.023,bright,'metal',16));
  }
  const grip=d.rod(armPoint(1.177),armPoint(1.436),.0215,0x604531,'wood',16,.019);
  metal.push(d.rod([4,3.406,5],[4,3.454,5],.069,iron,'metal',16));
  metal.push(d.rod([4,3.451,5],[4,3.49,5],.053,bright,'metal',8));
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
  const section=[[.129,.008],[.14,.02],[.177,.372],[.181,.375],
    [.181,.381],[.173,.381],[.172,.374],[.136,.046],[.055,.043]];
  const shell=new THREE.LatheGeometry(section.map(p=>new THREE.Vector2(...p)),22);
  d.add(shell.translate(x,grate,z),0xa97655,'metal');
  const base=d.rod([x,grate,z],[x,grate+.047,z],.132,0x67402a,'metal',18);
  d.rod([x,grate+.047,z],[x,grate+.067,z],.126,0x532420,'paint',18);
  for(const k of sides) {
    d.box(x+.173*k,grate+.308,z,.009,.061,.034,iron,'metal',.003);
    d.bolt(x+.178*k,grate+.321,z,.013,bright,k,0,0);
  }
  const loop=new THREE.TorusGeometry(.187,.0035,6,26,pi);
  d.add(loop.rotateX(1.904).translate(x,grate+.321,z),0x635746,'metal');
  d.rod([x-.062,grate+.261,z+.179],[x+.062,grate+.261,z+.179],.013,oak,'wood',12);
  l.blob(x,z,.555,.555);
  // The rim must stay open. A shot down into the pail reaches the base.
  solidParts(l,'metal',[shell,base,loop]);
}

export function pressDrive(l,d) {
  ratchet(l,d);
  pail(l,d);
  const lip=new THREE.CylinderGeometry(.766,.766,.031,32,1,true);
  d.add(lip.translate(4,1.457,5),0x583a27,'wood');
  d.add(oakHead(.768,3.774,8).rotateX(-pi/2).translate(4,1.473,5),0x865b36,'wood');
  l.box('wood',4,3.05,5,2.698,.242,.276,{render:false,nav:false,map:false});
}
