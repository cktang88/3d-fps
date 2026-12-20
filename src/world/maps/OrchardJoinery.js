// Surface work on the gatehouse and pergola walls. All the stone, wood
// and hardware go through the estate's existing detail batches.
import * as THREE from 'three';
import { geranium } from './OrchardDetail.js';

const sides = [-1, 1];
const oak = 0x71482e, dark = 0x492e22, iron = 0x41332c, brass = 0xb08b52;
const stone = 0xc9a779, light = 0xe1c697, shade = 0x9c7a55;

// A relieving arch over the existing oak lintel. The radial cuts between
// the blocks follow a circular segment with a 3.48 m chord. Its underside
// stays above the clear opening all the way to the timber shoulders.
function carriageGate(d, side, end) {
  const x = side*26.66, z = end*5.41;
  for (const hand of sides) {
    const jamb = z+hand*1.79;
    for (let row=0; row<8; row++) {
      const long = (row+end*hand)%2 === 0;
      d.box(x,.49+row*.345,jamb+hand*(long?.062:.025),
        long?.922:.886,.337,long?.436:.365,row%3 ? stone : light,'stone');
    }
    d.box(x,3.028,jamb,.96,.122,.426,shade,'stone');
    d.box(x,.354,jamb,1.01,.093,.478,stone,'stone');
  }
  const radius = 4.76, span = Math.asin(1.74/radius);
  for (let j=-5; j<=5; j++) {
    const key = j===0;
    const block = new THREE.BoxGeometry(key?1.038:.948,1,1);
    const p = block.attributes.position;
    for (let i=0; i<p.count; i++) {
      const a = (j+.967*p.getZ(i))*2*span/11;
      const r = radius+(p.getY(i)>0 ? key?.354:.22 : key?-.057:0);
      p.setXYZ(i,x+p.getX(i),3.278+radius*(1-Math.cos(span))+r*Math.cos(a)-radius,z+r*Math.sin(a));
    }
    block.computeVertexNormals();
    d.add(block,key?light:j%2?stone:0xd9b88a,'stone');
  }
  for (const t of sides) {
    d.rod([x+t*.51,3.689,z],[x+t*.545,3.689,z],.113,shade,'stone',12);
    d.bolt(x+t*.54,3.689,z,.072,brass,t,0,0);
    for (const k of sides) {
      const u = z+k*1.458;
      d.box(x+.384*t,3.375,u,.072,.184,.116,iron,'metal');
      d.bolt(x+.418*t,3.321,u,.027,brass,t,0,0);
    }
  }
}

// Shuttered cellar vents raised above the plinth. Each one has a deep
// shadow reveal, tilted timber blades and a pair of pegged stone jambs.
export function vent(d, x, z, yaw, width, height, paint) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u,y,v) => [x+u*c+v*s, y, z+v*c-u*s];
  const part = (u,y,v,w,h,depth,color,kind,tilt=0) =>
    d.box(...at(u,y,v),w,h,depth,color,kind,0,yaw,tilt);
  part(0,height,.027,width,.994,.068,0x372821,'wood');
  for (const k of sides) {
    part(k*(width/2+.06),height,.048,.135,1.062,.107,stone,'stone');
    part(0,height+k*.548,.077,width+.393,.138,.197,k>0?light:stone,'stone');
    part(k*(width/2-.046),height,.091,.09,.973,.117,dark,'wood');
    for (const t of sides) d.bolt(...at(k*(width/2-.046),height+t*.344,.147),.021,brass,s,0,c);
  }
  for (let i=-3; i<=3; i++) {
    part(0,height+i*.134,.097,width-.181,.116,.052,paint,'wood',-.31);
  }
}

// Thin garden walls have open paths on both sides. Train the vines on
// wires held off the sunny face by short pins set into the masonry.
export function wallVine(d,leaf,x,z,yaw,span,phase) {
  const s=Math.sin(yaw), c=Math.cos(yaw);
  const at=(u,h,w=.092)=>[x+u*c+w*s,h,z-u*s+w*c];
  const start=.17*span*Math.sin(phase*2.1);
  const trunk=[[start+.11,0,.112],[start+.067,.38,.098],[start,.86,.089],
    [start-.08,1.23,.092],[start,1.68,.087],[start+.11,2.08,.094],
    [start+.06,2.58,.096],[start-.06,3.18,.099],[start-.25,4.016,.069]];
  d.pipe(trunk.map(p=>at(...p)),.039,oak,'wood',6,11);
  for(const i of [0,1,2]) {
    const h=1.34+i*.82;
    const half=span/2-.059;
    d.rod(at(-half,h,.047),at(half,h,.047),.006,iron,'metal',4);
    for(const t of sides){
      d.rod(at(half*t,h,0),at(half*t,h,.061),.017,iron,'metal',5);
      const a=trunk[i*2+3];
      const b=(t*half+a[0])*.5;
      const end=t*half*(.78+.143*Math.cos(phase+i*3+t));
      const tip=at(end,h+.163+.146*Math.sin(phase*4+i*t),.116);
      d.pipe([at(...a),at(b-.06,h+.027,.089),at(b,h,.08),tip],.014,oak,'wood',4,5);
      d.rod(at(b,h-.019,.054),at(b,h+.016,.096),.015,0x604e30,'metal',5);
      if(i===0&&t*Math.sin(phase)<0)continue;
      leaf(...tip,.81+.21*Math.cos(phase+t),.721+.15*i,i===1?1:0,yaw);
    }
  }
}

// Supply riser and short loop of hose under the crossbeam. Both ends
// of the loop meet the rack, with the lower tail returning to the bib.
function waterPoint(d,x,z,s) {
  const at=(a,y,w)=>[x+s*w,y,z-s*a];
  d.rod(at(-.389,0,.075),at(-.389,1.046,.075),.021,0x836342,'metal',8);
  for(const h of [.26,.85]){
    d.box(...at(-.389,h,.052),.1,.064,.079,iron,'metal');
    d.rod(at(-.389,h-.013,.076),at(-.389,h+.013,.076),.032,0x73644e,'metal',8);
  }
  d.rod(at(-.389,1.04,.073),at(-.389,1.04,.173),.031,brass,'metal',8);
  d.rod(at(-.389,1.065,.115),at(-.389,1.136,.115),.014,brass,'metal',6);
  d.rod(at(-.451,1.136,.115),at(-.327,1.136,.115),.016,0x62452c,'wood',7);
  d.box(...at(.066,1.37,.094),.192,.049,.266,iron,'metal');
  d.box(...at(.066,1.39,.182),.031,.102,.245,iron,'metal');
  const hose=[at(-.389,1.04,.175),at(-.371,.91,.175),at(-.206,.77,.156)];
  for(let j=0;j<=53;j++) {
    const a=-2.28+Math.PI*j/8;
    hose.push(at(.062+.26*Math.cos(a),1.07+.339*Math.sin(a),.156-.0019*j));
  }
  hose.push(at(.356,.929,.072),at(.391,.743,.065));
  d.pipe(hose,.014,0x304835,'paint',5,64);
  d.rod(hose.at(-2),hose.at(-1),.021,brass,'metal',7);
}

// The two parallel garden walls carry a narrow grape arbour. Mortised
// braces meet the crossbeams directly over the limestone end piers.
function courtArbour(d,s,leaf) {
  const cross = 16.8365*s;
  const timber = (x,y,z,w,h,b,col=oak,angle=0) => d.box(x*s,y,z*s,w,h,b,col,'wood',0,0,0,s*angle);
  for (const [x,z,width,depth] of [[14.143,1.223,1.297,4.32],[19.53,3.715,1.22,6.28]]) {
    for (const end of sides) {
      const u = z+end*(depth/2-.194);
      d.box(x*s,2.112,u*s,width+.102,3.448,.486,stone,'stone');
      d.box(x*s,.415,u*s,width+.205,.223,.574,shade,'stone');
      d.box(x*s,.566,u*s,width+.173,.087,.534,light,'stone');
      d.box(x*s,3.618,u*s,width+.17,.136,.558,shade,'stone');
      d.box(x*s,3.784,u*s,width+.225,.231,.61,light,'stone');
      const face=s*(z+end*(depth/2+.054));
      d.box(x*s,3.28,face,.398,.072,.019,iron,'metal');
      d.box(x*s,3.28,face,.073,.383,.025,iron,'metal');
      d.bolt(x*s,3.28,face+s*end*.019,.048,brass,0,0,s*end);
    }
    // The longer wall faces the planting beds. A working tap on the
    // opposite side of the masonry stays in the shade of the arbour.
    const outward=s*(x<15?-1:1);
    wallVine(d,leaf,s*x+outward*width/2,s*z,outward*Math.PI/2,depth-1.138,x*s);
    if(x>15)waterPoint(d,s*x-outward*width/2,s*2.015,-outward);
  }
  for (const k of sides) {
    const z = 1.98+k*.99;
    timber(16.8365,4.146,z,6.995,.283,.213,dark);
    for (const t of sides) {
      timber(16.8365+t*2.1,3.489,z,.195,1.221,.244);
      timber(16.8365+t*1.696,3.648,z,1.25,.154,.173,oak,-t*.784);
      for (const y of [3.059,3.916]) {
        d.box(s*(16.8365+t*2.1),y,s*z,.223,.109,.269,iron,'metal');
        d.bolt(s*(16.8365+t*2.1),y,s*(z+k*.131),.031,brass,0,0,k*s);
      }
    }
  }
  for (let i=-4; i<=4; i++) {
    timber(16.8365+i*.718,4.363,1.98,.098,.171,3.068,i%2?dark:oak);
    if (i%2===0) leaf(cross+i*.718*s,4.514,1.98*s,1.74,1.58,0,i*.37,false,true);
  }
}

// The old wash fountain is fed from the court wall. Its stone back and
// catch trough project only a hand's breadth into the vineyard passage.
function washFountain(d, leaf) {
  const x = 3.678, z = 11.48;
  for (const s of sides) {
    const face = x+s*.652;
    const at = (height,offset=0) => [face+s*offset,height,z];
    // Kept clear of the dark brick by a pale, semicircular niche.
    const arch = new THREE.Shape();
    arch.absarc(0,2.136,.876,0,Math.PI);
    arch.lineTo(-.876,.349);
    arch.lineTo(.876,.349);
    arch.closePath();
    d.add(new THREE.ExtrudeGeometry(arch,{depth:.062,bevelEnabled:false})
      .rotateY(s*Math.PI/2).translate(...at(0,-.016)),0xb09069,'stone');
    const rim = new THREE.TorusGeometry(.91,.079,6,18,Math.PI);
    d.add(rim.rotateY(Math.PI/2).translate(...at(2.136,.056)),light,'stone');
    for (const t of sides) {
      d.box(face+.047*s,1.257,z+t*.913,.14,1.762,.168,light,'stone');
      d.box(face+.065*s,2.108,z+t*.913,.18,.134,.24,stone,'stone');
      d.box(face+.062*s,.55,z+.535*t,.192,.28,.166,shade,'stone',0,0,0,-s*.323);
    }
    // A turned brass spout and a narrow grate seated inside the rim.
    d.rod(at(1.604,.04),at(1.604,.092),.22,0x615039,'metal',18);
    d.rod(at(1.604,.083),at(1.604,.124),.146,brass,'metal',12);
    d.pipe([at(1.604,.11),at(1.604,.192),at(1.546,.228),at(1.465,.228)],.053,0x986531,'metal',9,7);
    d.rod(at(1.516,.228),at(1.46,.228),.062,brass,'metal',10);
    d.box(...at(.715,.098),.32,.189,1.676,stone,'stone',.035);
    d.box(...at(.81,.118),.223,.03,1.422,iron,'metal');
    d.box(...at(.811,.256),.058,.091,1.621,light,'stone');
    for(let j=-4;j<=4;j++)d.box(face+s*.137,.828,z+j*.149,.196,.023,.026,0x8f795b,'metal');
    for(const y of [.365,3.327])d.box(face+s*.062,y,z,.138,.114,2.73,stone,'stone');
  }
  // The estate crest faces the vines. A raised bunch of grapes sits
  // inside an iron hoop on the end block of the stonework.
  for(const y of [.39,2.859,3.247])d.box(x,y,13.284,1.539,.134,.132,stone,'stone');
  d.rod([x,1.995,13.233],[x,1.995,13.28],.575,shade,'stone',28);
  d.add(new THREE.TorusGeometry(.558,.052,6,24).translate(x,1.995,13.296),iron,'metal');
  for(let j=0;j<3;j++)for(let i=0;i<=j;i++) {
    d.add(new THREE.IcosahedronGeometry(.11,1).scale(1,1,.63)
      .translate(x+(i-j/2)*.214,1.71+j*.189,13.291),brass,'metal');
  }
  d.pipe([[x,2.171,13.296],[x+.048,2.345,13.296],[x+.203,2.386,13.296]],.031,iron,'metal',5,6);
  d.box(x,3.791,11.53,.252,.223,4.077,dark,'wood');
  for(let i=0;i<5;i++) {
    const u = 10.079+i*.797;
    d.box(x,3.942,u,2.574,.134,.148,oak,'wood');
    leaf(x+.496*(i%2?-1:1),4.062,u,1.83,1.33,i%2,.31*i,false,true);
  }
  for(const t of sides) {
    d.box(x+t*1.103,4.037,11.598,.067,.084,3.86,dark,'wood');
    d.box(x+t*.8,3.757,13.265,.897,.115,.128,oak,'wood',0,0,0,.448*t);
  }
}

// Two shallow troughs tucked under the brick returns. The pots sit
// against the plinth, with cream and rose clusters above the foliage.
function gateTrough(d,leaf,x,width) {
  const z=8.318;
  d.box(x,.183,z,width,.364,.276,0xac6445,'stone',.027);
  d.box(x,.352,z,width+.059,.092,.318,0xd08056,'stone',.016);
  d.box(x,.397,z,width-.052,.014,.243,0x493526,'stone');
  for(const t of sides) {
    const u=x+width*.21*t;
    leaf(u,.527,z-.023,width*.72,.533,t>0?0:1,.14*t);
    for(let j=0;j<3;j++) {
      const cx=u+.124*(j-1), y=.699+.107*Math.cos(cx*12.89);
      geranium(d,[u,.39,z],[cx,y,z-.104],x>0?0xffefcc:0xf35269,Math.PI);
    }
  }
}

export function estateJoinery(d, leaf) {
  for (const s of sides) {
    for (const end of sides) carriageGate(d,s,end);
    courtArbour(d,s,leaf);
    // The press gate has a stepped brick return capped by clay tiles.
    // The two openings differ in width with the angle of the wings.
    const center=s<0?-3.092:3.605;
    vent(d,center,8.5,Math.PI,s<0?.395:1.02,1.974,0x56805d);
    gateTrough(d,leaf,center,s<0?.676:1.123);
    d.box(2.569*s,1.895,8.52,.217,3.121,.301,stone,'stone');
    d.box(2.569*s,3.344,8.52,.303,.17,.355,light,'stone');
    d.box(4.586*s,3.681,8.541,4.314,.124,.391,dark,'wood');
    for (let j=0;j<14;j++) {
      const x = s*(2.646+j*.301);
      d.box(x,3.771,8.636,.292,.093,.728,j%2?0xa05531:0x8c432b,'stone',0,0,-.278);
    }
  }
  washFountain(d,leaf);
}
