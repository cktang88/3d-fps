import * as THREE from 'three';
import { oakHead } from './OrchardCask.js';
import { solidParts } from './OrchardCollision.js';

const pi=Math.PI, sides=[-1,1];
const iron=0x4c4038, bright=0xa38057, oak=0x965d31;
const yaw=.24;
const along=(distance,h,side=0)=>[4+distance*Math.sin(yaw)+side*Math.cos(yaw),h,
  5-distance*Math.cos(yaw)+side*Math.sin(yaw)];

// Work in the wheel's XZ plane. The pawl reaches forward from its pin
// to the steep face of a tooth. Seating it in the nearer valley would
// jam the toe against the following tooth on the return stroke.
export function ratchetProfile() {
  const rim=[], count=26, pitch=2*pi/count;
  const radial=(a,r)=>new THREE.Vector2(r*Math.cos(a),r*Math.sin(a));
  for(let i=0;i<count;i++)rim.push(radial(i*pitch,.179),radial(i*pitch+.037,.206));
  const pivot=radial(yaw-pi/2,.235);
  const tooth=Math.ceil((yaw+1.5*pi)/pitch)+1;
  const root=rim[tooth*2], tip=rim[tooth*2+1], face=tip.clone().sub(root);
  const seat=new THREE.Vector2(face.y,-face.x).setLength(.00015);
  const nose=t=>root.clone().lerp(tip,t).add(seat);
  const side=new THREE.Vector2(-.007,.007);
  const pawl=[pivot.clone().add(side),pivot.clone().sub(side),nose(.965),nose(.70)];
  return {rim,pivot,pawl};
}

// A captive lead nut sits at the crossbeam. The operator turns the
// spindle from the paving in front, pumping a short lever between the
// uprights. The toothed ring below the nut takes the pawl on each stroke.
function ratchet(l,d) {
  const h=1.849, {rim,pivot,pawl}=ratchetProfile();
  const plate=(outline,depth,top,color)=>{
    const shape=new THREE.Shape(outline);
    shape.closePath();
    const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false});
    return d.add(g.rotateX(pi/2).translate(4,h+top,5),color,'metal');
  };
  const metal=[plate(rim,.04,.018,0x806950),plate(pawl,.032,.016,bright)];
  metal.push(d.rod([4,1.516,5],[4,3.486,5],.048,iron,'metal',20));
  // A thrust pad closes the open shoulder of the wooden follower.
  metal.push(d.rod([4,1.598,5],[4,1.615,5],.089,iron,'metal',20),
    d.rod([4,1.615,5],[4,1.627,5],.069,bright,'metal',20));
  metal.push(d.rod([4,h-.087,5],[4,h+.089,5],.094,iron,'metal',18));
  for(const y of [h-.051,h+.035]) {
    metal.push(d.rod([4,y,5],[4,y+.016,5],.116,bright,'metal',20));
    metal.push(d.box(...along(.176,y+.008),.076,.013,.178,0x665848,'metal',0,-yaw));
  }
  const pin=t=>[4+pivot.x,h+t,5+pivot.y];
  metal.push(d.rod(pin(-.059),pin(.054),.009,iron,'metal',12),
    d.rod(pin(-.02),pin(.02),.015,bright,'metal',12),
    d.rod(pin(.051),pin(.062),.016,bright,'metal',6));
  // The short forged yoke bends down to the lever. Keep the oak clear
  // of the two pawl cheeks and taper it to fit a 40 mm leather grip.
  metal.push(d.box(...along(.268,h),.054,.1,.028,iron,'metal',0,-yaw),
    d.rod(along(.273,h),along(.388,h),.029,iron,'metal',12,.043));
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
  // A solid core stops a shot inside the loaded basket.
  l.box('wood',4,.961,5,1.046,.905,1.046,{render:false,map:false,nav:false});
  return [arm,grip,basket];
}

// Land the full width of the folded drip edge inside the opening while
// keeping room for the handle to swing up on the operator's side.
export const outlet=-.702, drainZ=6.215, grateTop=.006;

// Straight legs pass outside the rolled rim as the bail swings up. Two
// quarter bends meet a straight section through the drilled oak sleeve.
const halfSpan=.187, gripDrop=.06, gripOffset=.202;
export function bailWire() {
  const reach=Math.hypot(gripDrop,gripOffset);
  const flat=.072, bend=halfSpan-flat, leg=reach-bend;
  const k=4/3*Math.tan(pi/8)*bend;
  const at=(u,r)=>new THREE.Vector3(u,-gripDrop*r/reach,gripOffset*r/reach);
  const curve=new THREE.CurvePath();
  const shoulder=s=>{
    const path=[at(s*halfSpan,leg),at(s*halfSpan,leg+k),at(s*(flat+k),reach),at(s*flat,reach)];
    return new THREE.CubicBezierCurve3(...(s>0?path:path.reverse()));
  };
  curve.add(new THREE.LineCurve3(at(halfSpan,0),at(halfSpan,leg)));
  curve.add(shoulder(1));
  curve.add(new THREE.LineCurve3(at(flat,reach),at(-flat,reach)));
  curve.add(shoulder(-1));
  curve.add(new THREE.LineCurve3(at(-halfSpan,leg),at(-halfSpan,0)));
  return new THREE.TubeGeometry(curve,30,.0035,6);
}

// Set the pail astride the two grate panels. The stone cap projects
// 65 mm past the press bed. Leave 19 mm between that cap and the rim.
function pail(l,d) {
  const x=4+1.47*Math.sin(outlet),z=drainZ;
  const grate=grateTop;
  const section=[[.129,.008],[.14,.02],[.177,.372],[.181,.375],
    [.181,.381],[.173,.381],[.172,.374],[.136,.046],[.055,.043]];
  const shell=new THREE.LatheGeometry(section.map(p=>new THREE.Vector2(...p)),22);
  d.add(shell.translate(x,grate,z),0xa97655,'metal');
  const base=d.rod([x,grate,z],[x,grate+.047,z],.132,0x67402a,'metal',18);
  d.rod([x,grate+.047,z],[x,grate+.067,z],.126,0x532420,'paint',18);
  const parts=[shell,base], pivot=grate+.321;
  for(const k of sides) {
    const axle=t=>[x+t*k,pivot,z];
    parts.push(d.box(x+.173*k,grate+.308,z,.009,.061,.034,iron,'metal',.003),
      d.rod(axle(.168),axle(.188),.008,iron,'metal',10),
      d.rod(axle(.182),axle(.19),.012,0x635746,'metal',10),
      d.rod(axle(.19),axle(.195),.013,bright,'metal',10));
  }
  parts.push(d.add(bailWire().translate(x,pivot,z),0x635746,'metal'));
  const end=s=>[x+s*.062,pivot-gripDrop,z+gripOffset];
  const sleeve=d.rod(end(-1),end(1),.013,oak,'wood',12);
  l.blob(x,z,.555,.555);
  // The rim must stay open. A shot down into the pail reaches the base.
  solidParts(l,'metal',parts);
  return sleeve;
}

export function pressDrive(l,d) {
  const wood=ratchet(l,d);
  wood.push(pail(l,d));
  solidParts(l,'wood',wood,{fixture:'winepress'});
  const lip=new THREE.CylinderGeometry(.766,.766,.031,32,1,true);
  d.add(lip.translate(4,1.457,5),0x583a27,'wood');
  d.add(oakHead(.768,3.774,8).rotateX(-pi/2).translate(4,1.473,5),0x865b36,'wood');
  l.box('wood',4,3.05,5,2.698,.242,.276,{render:false,nav:false,map:false});
}
