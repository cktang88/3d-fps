import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const pi = Math.PI, sides = [-1,1];
const brass = 0xbb8640, iron = 0x3c3632, oak = 0x824120;

function turned(d, x, y, z, profile, color, kind, n = 16) {
  const section = profile.map(p => new THREE.Vector2(...p));
  d.add(new THREE.LatheGeometry(section,n).translate(x,y,z),color,kind);
}

function hoop(d,x,y,z,r,t,shade) {
  const ring = new THREE.TorusGeometry(r,t,6,32).rotateX(pi/2).translate(x,y,z);
  d.add(ring,shade,'metal');
}

// Lay the bunch on its side. The main stem tapers into a succession of
// smaller whorls, each offset so the berries nest in the preceding row.
function bunch(d,x,y,z,white) {
  const hues = white ? [0x909d46,0xb3b35c,0xd4bc74] : [0x491b3c,0x351835,0x602651];
  d.pipe([[x-.215,y+.12,z-.03],[x-.089,y+.10,z],[x+.072,y+.075,z+.018],[x+.15,y+.039,z]],.008,0x77522b,'wood',5,6);
  for (let row=0;row<6;row++) {
    const count = [6,8,7,5,3,1][row], r = [.064,.081,.067,.044,.027,0][row];
    for(let k=0;k<count;k++) {
      const a = 2*pi*k/count + row*1.397;
      const berry = new THREE.SphereGeometry(.032,8,6)
        .scale(1,1.14,1).rotateZ(Math.sin(a))
        .translate(x-.135+row*.056,y+.037+r*(1+Math.sin(a)),z+r*Math.cos(a));
      d.add(berry,hues[(k+row)%3],'paint');
    }
  }
}

export function tasting(d) {
  // Hammered serving dish and a carved edge on the tasting counter.
  const x=-3.9, z=18.05;
  turned(d,x,1.122,z,[[0,0],[.31,.001],[.38,.04],[.41,.075],[.41,.085],[.39,.087],[.36,.056],[.293,.018],[0,.018]],0xb6803f,'metal',32);
  hoop(d,x,1.205,z,.403,.012,brass);
  bunch(d,x-.067,1.15,z-.115,true);
  bunch(d,x+.057,1.15,z+.12,false);
  for (const s of sides) {
    d.box(-4,1.01,18+s*.641,3.88,.072,.042,oak,'wood',.012);
    d.box(-4,.317,18+s*.639,3.979,.048,.082,brass,'metal');
    d.box(-4+s*1.968,.317,18,.043,.048,1.278,brass,'metal');
    for(let i=0;i<4;i++)d.box(-5.85+i*1.23,.67,18+s*.619,.074,.667,.063,0x50321c,'wood');
  }
}

export function press(d) {
  // The basket is assembled from separate staves. Two tension bands sit
  // proud of the wood and carry projecting iron rivets.
  for(let k=0;k<32;k++){
    const a=pi*k/16, x=4+.804*Math.sin(a), z=5+.804*Math.cos(a);
    d.box(x,.946,z,.144,.967,.056,[oak,0x7d452d,0x643621,0xa26138,0x915035][k%5],'wood',0,a);
    if(k%2===0) for(const y of [.58,1.32])d.bolt(4+.84*Math.sin(a),y,5+.84*Math.cos(a),.022,brass,Math.sin(a),0,Math.cos(a));
  }
  for(const y of [.527,.636,1.269,1.377])hoop(d,4,y,5,.842,.013,iron);
  hoop(d,4,1.433,5,.802,.032,oak);
  turned(d,4,1.451,5,[[.528,0],[.524,.061],[.441,.073],[.41,.105],[.22,.13],[.17,.18]],0x533522,'wood',28);
  turned(d,4,2.805,5,[[.18,0],[.257,.033],[.26,.061],[.215,.089],[.21,.371],[.268,.401],[.269,.462],[.18,.534]],0x8e5b2b,'metal',24);
  for (const s of sides) {
    d.box(4+s*1.1,3.058,5,.331,.39,.445,iron,'metal',.018);
    for (const t of sides) {
      d.bolt(4+s*1.1,3.05,5+t*.224,.052,brass,0,0,t);
      d.bolt(4+s*1.1,2.35,5+t*.19,.043,brass,0,0,t);
      d.rod([4+s*1.1,2.35,5+t*.178],[4+s*.524,2.96,5+t*.178],.045,iron,'metal');
      d.box(4+s*1.1,.793,5+t*.194,.18,.136,.033,0x613113,'wood',.008);
    }
    d.box(4+s*1.1,.535,5,.406,.193,.48,iron,'metal',.018);
    // Ribbed wooden handles on the turning bar.
    const end=Math.cos(.21)*s;
    d.rod([4+end*.76,3.455,5-s*.158],[4+end*1.35,3.455,5-s*.281],.087,oak,'wood',16,.067);
    for(let j=0;j<5;j++){
      const r=1.01+.057*j;
      d.rod([4+end*r,3.455,5-s*r*.208],[4+end*(r+.016),3.455,5-s*(r+.016)*.208],.084,brass,'metal');
    }
  }
  // Copper runoff pipe, tap and hand wheel.
  d.pipe([[4.71,.72,5.24],[4.96,.72,5.34],[5.06,.65,5.37],[5.06,.46,5.37]],.064,0xba6536,'metal',10,9);
  d.rod([4.919,.725,5.321],[4.919,.913,5.321],.024,brass);
  hoop(d,4.919,.919,5.321,.114,.018,0x862b28);
  for(const s of sides)d.rod([4.849,.919,5.321+.079*s],[4.989,.919,5.321-.079*s],.012,iron);
}

export function archTrim(d,x,z,y) {
  // A pair of stepped archivolts frame the voussoirs on each face.
  for (const s of sides) {
    for(const [r,depth,t,col] of [[1.92,.38,.055,0xdbbb86],[2.352,.33,.059,0xe2caa8]]) {
      d.add(new THREE.TorusGeometry(r,t,5,32,pi).translate(x,y+2.67,z+depth*s),col,'stone');
    }
    d.box(x,y+4.765,z+.398*s,.389,.636,.156,0xe7cc96,'stone',.029);
    d.box(x,y+5.077,z+.411*s,.492,.107,.181,0xd8be88,'stone');
    for(const k of sides) {
      d.box(x+k*2.13,y+2.403,z+.362*s,.628,.094,.118,0xc4a679,'stone');
      d.box(x+k*2.13,y+.446,z+.362*s,.655,.104,.116,0xba9861,'stone');
      for(const t of sides)d.rod([x+k*2.13+.19*t,y+.46,z+.328*s],[x+k*2.13+.19*t,y+2.4,z+.328*s],.073,0xd9bb8c,'stone',8);
    }
  }
}

// The outer rings twist around each branch as it grows. Fluting is
// strongest in the old trunk, fading toward each thin terminal.
function oliveWood(d, path, base, end, seed, sides, steps) {
  const curve = new THREE.CatmullRomCurve3(path.map(a=>new THREE.Vector3(...a)));
  const tube = new THREE.TubeGeometry(curve,steps,1,sides,false);
  const p=tube.attributes.position, tint=[], centre=new THREE.Vector3();
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    curve.getPointAt(t,centre);
    for(let j=0;j<=sides;j++){
      const k=i*(sides+1)+j, a=j*2*pi/sides;
      const ripple=Math.sin(a*3+seed+4.5*t)*.11+Math.cos(a*7+5*t)*.12;
      const root=base>.25 ? .56*Math.exp(-12*t) : 0;
      const r=(end+(base-end)*(1-t))*(1+ripple+root);
      p.setXYZ(k,centre.x+r*(p.getX(k)-centre.x),centre.y+r*(p.getY(k)-centre.y),centre.z+r*(p.getZ(k)-centre.z));
      const value=.93+1.8*ripple+.17*Math.cos(a*9+seed+2*t);
      tint.push(value,value,value*.93);
    }
  }
  tube.computeVertexNormals();
  tube.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  d.add(tube,0x877059,'wood');
}

// Three asymmetric primary limbs carry the crown. The smaller branches
// fork from the elbows of those limbs, rather than all meeting at the cut.
export function rootstock(d,x,z) {
  const fork=[x+.12,1.99,z+.015];
  oliveWood(d,[[x,.78,z],[x+.11,1.17,z-.04],[x+.008,1.57,z+.044],fork,[x+.16,2.14,z]],.292,.151,x,24,13);
  const elbows=[];
  for(let j=0;j<3;j++){
    const a=j*2*pi/3, u=Math.sin(a), w=Math.cos(a);
    const elbow=[x+.09+u*.76,2.62+.23*Math.sin(a+x),z+w*.76];
    oliveWood(d,[fork,[x+.16+u*.25-w*.075,2.23,z+w*.25+u*.075],
      [elbow[0]-.12*u,elbow[1]-.28,elbow[2]-.12*w],elbow],.158,.102,j+z,13,8);
    elbows.push(elbow);
  }
  for(let i=0;i<6;i++){
    const a=i*pi/3+x, u=Math.cos(a), w=Math.sin(a);
    d.rod([x+.11*u,1.051,z+.11*w],[x+.67*u,.82,z+.67*w],.126,0x7a624d,'wood',6,.024);
  }
  return elbows;
}

export function oliveBranches(d,elbows,tip,j) {
  const a=elbows[Math.round(j*2.4*3/(2*pi))%3];
  const b=[a[0]*.53+tip.x*.47+.16*Math.sin(j),a[1]*.63+tip.y*.37,a[2]*.63+tip.z*.37];
  const end=[tip.x,tip.y,tip.z];
  oliveWood(d,[a,b,[tip.x-.11*Math.cos(j),tip.y-.31,tip.z-.15*Math.sin(j)],end],.096,.021,j,7,6);
  for(const s of sides){
    const vx=tip.x+.72*Math.sin(j*2.44)*s, vz=tip.z+.72*Math.cos(j*2.44)*s;
    const joint=[b[0]*.4+vx*.6,tip.y-.49,b[2]*.4+vz*.6];
    d.rod(b,joint,.044,0x765236,'wood',5,.028);
    d.rod(joint,[vx,tip.y-.15,vz],.028,0x795131,'wood',5,.011);
  }
}

// A split rail is pinned to each upright. Chamfered edges catch light
// above the rows, with checks along the grain on both exposed faces.
export function trellis(d,x,z,n,height) {
  for(const s of sides) {
    const end=x+s*(n/2-.17);
    d.box(end,(height+.66)/2,z,.156,height-.62,.162,0x846340,'wood',.012);
    const y=height-.42+s*.36, len=n+.28;
    // Project the same wood scan lengthwise. A pine rail cut across
    // the grain would show vertical fibres all along its front face.
    const rail=new RoundedBoxGeometry(len,.114,.188,1,.011);
    const {position,normal,uv}=rail.attributes;
    for(let i=0;i<position.count;i++){
      const top=Math.abs(normal.getY(i))>.7, end=Math.abs(normal.getX(i))>.7;
      const across=top?position.getZ(i):position.getY(i);
      const along=end?position.getZ(i):position.getX(i);
      uv.setXY(i,across/.37+s*z,along/1.82+x);
    }
    d.level.mesh('wood',rail.translate(x,y,z),{cast:false});
    for(const side of sides) {
      const face=z+side*.094;
      for(const t of sides){
        const pin=x+t*(n/2-.17);
        d.bolt(pin,y,face,.023,0x49301f,0,0,side);
        d.bolt(pin,y,face+.014*side,.012,0xba8458,0,0,side);
      }
      // Tapered patches follow the long grain, with pale edge wear.
      const checks=[], tints=[];
      for(let i=0;i<n*7;i++){
        const a=i*3.47+x+z*s, k=.063+.045*Math.cos(a*1.19);
        const ox=x+(i+.5)/7-n*.5, oy=y+(i%3?.036*Math.sin(a):.044);
        const tint=new THREE.Color(i%3?0x452e1a:0xbf9f76);
        const depth=face+side*.0008;
        checks.push(ox+k*side,oy,depth,ox,oy+.0027,depth,ox-k*side,oy+.002*Math.sin(7*a),depth);
        for(let j=0;j<3;j++)tints.push(tint.r,tint.g,tint.b);
      }
      const wear=new THREE.BufferGeometry();
      wear.setAttribute('position',new THREE.Float32BufferAttribute(checks,3));
      wear.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
      d.add(wear,0xffffff,'wood');
    }
  }
}

export function cane(d,x,z,height,s,h) {
  const a=Math.sin(x*7+z*.9), joint=[x+.16,height-.15,z];
  if(s<0) {
    const trunk=[[x,.64,z],[x+.085*a,.93,z+.046],[x+.13,height-.63,z-.044*a],
      [x+.08,height-.31,z+.036],joint,[x+.21,height-.06,z]];
    // Cut shallow, twisting furrows directly into the stock.
    const bark=d.pipe(trunk,.061,0x855d39,'wood',9,8);
    const {position,normal,uv}=bark.attributes;
    for(let i=0;i<position.count;i++) {
      const ridge=.011*Math.cos(6*pi*uv.getY(i)+4*uv.getX(i)+a);
      position.setXYZ(i,position.getX(i)+normal.getX(i)*ridge,
        position.getY(i)+normal.getY(i)*ridge,position.getZ(i)+normal.getZ(i)*ridge);
    }
    bark.computeVertexNormals();
  }
  const elbow=[x+.11*a,height-.13,z+s*.294];
  const fork=[x+.08,height-.195+.032*a,z+s*.448];
  const peduncle=[x+.047,h+.02,z+s*.476];
  d.rod(joint,elbow,.023,0x765131,'wood',5,.017);
  d.rod(elbow,fork,.018,0x805636,'wood',5,.014);
  const bud=[x+.22*s,height-.13+.11*a,z+.51*s];
  d.rod(fork,bud,.014,0x926f3e,'wood',5,.008);
  d.rod(bud,[x+s*.32,height+.026+.12*a,z+.46*s],.008,0xa6833a,'wood',4,.002);
  d.pipe([fork,[x+.043-.034*a,(h+fork[1])*.5,z+s*.452],peduncle],.0095,0xa98c3d,'wood',4,3);
  d.rod(elbow,[x+.29*s,height+.106,z+s*.31],.014,0x8f7036,'wood',4,.003);
  // A thin, tapering coil starts at the live spur, clear of the fruit.
  const curl=[elbow];
  for(let j=0;j<11;j++){
    const angle=j*1.06+a, radius=.047-.003*j;
    curl.push([elbow[0]-.033*s*j+radius*Math.sin(angle),
      elbow[1]-.014*j+radius*Math.cos(angle),elbow[2]+.018*j*s]);
  }
  d.pipe(curl,.0033,0xae933e,'leaf',3,10);
}

export function frame(d,x,y,z,rot) {
  const timber=(u,h,t,w,a,b,col,surface='wood')=>d.box(x+u*Math.cos(rot)+t*Math.sin(rot),y+h,z+t*Math.cos(rot)-u*Math.sin(rot),w,a,b,col,surface,0,rot);
  for(const s of sides){
    timber(s*.634,0,.174,.061,1.976,.13,0x714930);
    timber(0,s*.956,.174,1.29,.073,.12,0x714930);
    for(const t of sides) {
      timber(s*1.058,t*.62,.187,.55,.068,.045,0x2b332a,'metal');
      timber(s*(1.058+t*.261),0,.158,.047,1.896,.064,0x235137);
    }
  }
  timber(0,1.235,.182,1.91,.092,.474,0xe1c796,'stone');
  timber(0,-1.216,.164,1.58,.118,.288,0xc19d68,'stone');
}

// A cordon and a row of opposite blades. The wood sags at the free end,
// with blade area tapering on the newest growth. Each half curves about a
// raised central vein, so the back and edges also read from the lower court.
export function runner(d, x, y, z, dx, drop, dz, size=.14) {
  const axis=[], pos=[], index=[], tint=[];
  const seed=19.84*x+4.126*y+z;
  const n=Math.max(5,Math.ceil(Math.hypot(dx,drop,dz)/(size*1.04)));
  const point=(x,y,z,c,m)=>{
    pos.push(x,y,z);
    tint.push(c.r*m,c.g*m,c.b*m);
  };
  for(let i=0;i<=n;i++) {
    const t=i/n, b=Math.sin(t*pi);
    const a=x+t*dx+b*(.11*Math.sin(t*7+seed)-.071);
    const h=y-drop*t*t-.13*b;
    const f=z+t*dz+.098*b*Math.cos(seed+t*7);
    axis.push([a,h,f]);
    const bud=size*(1-.4*t*t)*(.95+.29*Math.cos(seed+i*8));
    for(const s of sides){
      const ang=seed+t*3.6+i*1.419+(s<0?pi:0);
      const u=bud*Math.cos(ang), w=bud*Math.sin(ang);
      const c = new THREE.Color([0x36501d,0x708032,0x658d39,0x879937,0x8e7133][(i+(s+1)*2)%5]);
      const k=pos.length/3;
      point(a,h,f,c,.37);
      point(a+u*.76,h-.14*bud,f+w*.76,c,.92);
      point(a+u*1.22,h-.81*bud,f+w*1.22,c,1.23);
      for(const side of sides){
        point(a+u*.44+w*.61*side,h-.21*bud+side*.17*bud,f+w*.44-u*.61*side,c,.64);
        point(a+u*.94+w*.46*side,h-.59*bud+side*.18*bud,f+w*.94-u*.46*side,c,1.13);
      }
      index.push(k,k+3,k+1, k+1,k+3,k+4, k+1,k+4,k+2,
        k,k+1,k+5, k+1,k+6,k+5, k+1,k+2,k+6);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  g.setIndex(index);
  g.computeVertexNormals();
  d.add(g,0xffffff,'leaf');
  d.pipe(axis,size*.082,0x594222,'wood',4,n);
}

export function cellar(d) {
  // Regularly spaced joists, with corbels beneath the bearing points.
  // Tops of the lamps and the clearance between the exits stay visible.
  for(let i=-4;i<=4;i++) {
    const x=i*2.44;
    d.box(x,2.582,-13,.224,.205,6.94,0x68432b,'wood');
    for(const s of sides){
      const z=-13+s*3.29;
      d.box(x,2.54,z,.246,.238,.099,iron,'metal');
      d.box(x,2.428,z,.191,.035,.202,brass,'metal');
    }
  }
  for(const s of sides){
    const x=s*7.81;
    for(const z of [-9.52,-16.48]) {
      for(const [h,w] of [[.14,1.28],[.32,1.22],[2.24,1.23],[2.41,1.38]])
        d.box(x,h,z,w,.122,w-.13,0xa09170,'stone');
      for(const t of sides)
        d.box(x+t*.443,1.29,z,.16,1.81,1.065,0xc4b089,'stone');
    }
    // Diagonal bottle bins under the two long shelves. Solid backing
    // separates the bright room from the darker recessed cubbies.
    d.box(3*s,1.261,-17.891,4.6,2.395,.128,0x311809,'wood');
    for(let j=0;j<7;j++){
      const u=s*(1.064+j*.635);
      for(const k of sides) d.box(u,.68,-17.59,.051,.807,.52,0x876042,'wood',0,0,0,k*.792);
      if(j===2 || j===5)continue;
      for(const k of sides){
        const xx=u+.181*k;
        d.rod([xx,.672,-17.76],[xx,.672,-17.334],.074,0x2a4322,'paint',8);
        d.rod([xx,.672,-17.337],[xx,.672,-17.244],.071,0x294222,'paint',8,.032);
        d.rod([xx,.672,-17.253],[xx,.672,-17.194],.034,j%3 ? brass : 0x832433,'metal',7);
      }
    }
    // The step fronts are narrow limestone inserts set into the risers.
    for(let j=0;j<15;j++) {
      const u=s*(18-j*7/15);
      const h=(j+1)*.2;
      d.box(u,h-.025,-13,.057,.052,3.99,0xd9b77e,'stone');
      d.box(u,h-.083,-13,.017,.047,3.94,0x745443,'stone');
      for(const k of sides)d.box(u-s*.218,h+.004,-13+k*1.887,.446,.012,.139,0x82765b,'stone');
    }
    // Jointed front fascia, with brackets projecting from the wall where
    // the parapet meets the lower beam.
    for(let j=0;j<9;j++) {
      const u=(j+.5)*1.216*s;
      d.box(u,3.41,-9.341,1.201,.631,.071,j%3?0xc4a87c:0xcead81,'stone');
      d.box(u,2.863,-9.284,.151,.342,.298,0xb99a6b,'stone');
      d.box(u,2.984,-9.244,.217,.132,.362,0xd0b786,'stone');
      d.box(u,2.79,-9.177,.162,.258,.143,0xc9b787,'stone',0,0,-.42);
    }
    // Rain spouts, lead collars, and projecting eaves above the loft.
    const u=s*5.599;
    d.pipe([[u,2.85,-17.89],[u,7.59,-17.89],[u,8.29,-17.549],[u,8.78,-17.549]],.069,0x855231,'metal',8,11);
    for(let j=0;j<4;j++) d.rod([u,3.25+j*1.44,-17.89],[u,3.346+j*1.44,-17.89],.094,brass,'metal',8);
    for(let j=0;j<5;j++){
      const a=1+j*2.04;
      d.box(a*s,8.185,-9.46,.26,.107,1.031,0x643721,'wood');
      d.box(a*s,8.564,-8.143,.16,.211,.072,iron,'metal');
      const fall=1.11+.46*Math.sin(j*5+s);
      runner(d,a*s,8.619,-8.23,.503*s,fall,.12,.158);
      runner(d,a*s,8.619,-8.89,-.714*s,fall*.49,.31,.168);
    }
  }
  d.box(0,8.711,-17.531,11.46,.192,.301,0x503727,'wood');
  for(let i=-8;i<=8;i++)d.box(i*.672,8.45,-17.711,.18,.44,.648,0x78452b,'wood',0,0,-.32);
}

export function flowerBox(d,x,y,z,rot) {
  const sn=Math.sin(rot), cs=Math.cos(rot);
  const xyz=(u,h,t)=>[x+u*cs+t*sn,y+h,z+t*cs-u*sn];
  const scarlet=Math.sin(x*4+z)>0;
  d.box(...xyz(0,-.946,.293),1.28,.206,.27,0x98472b,'stone',0,rot);
  d.box(...xyz(0,-.85,.293),1.338,.064,.289,0xca6636,'stone',0,rot);
  for(const s of sides) {
    d.box(...xyz(s*.511,-.983,.429),.057,.279,.052,iron,'metal',0,rot);
    d.box(...xyz(s*.511,-1.118,.296),.057,.052,.312,iron,'metal',0,rot);
  }
  const k=x*3+y+z*4;
  for(let i=0;i<8;i++) {
    const u=(i-3.5)*.152;
    const h=-.671+.098*Math.sin(k+2.341*i);
    const g=new THREE.IcosahedronGeometry(.155,0).scale(1,.85,1).rotateY(i*3).translate(...xyz(u,-.771,.305));
    d.add(g,i%2?0x486528:0x60792a,'leaf');
    const head=new THREE.IcosahedronGeometry(.076+.023*Math.sin(k+i*1.831),0).translate(...xyz(u,h,.398));
    d.add(head,i%3===0 ? 0xfabf81 : scarlet?0xd62b2e:0xfa7792,'leaf');
  }
}

export function turret(d,x,z,h) {
  // Alternate projecting stone lengths along the arris. The pitched
  // margins of the roof flashings follow the four corners of the slate.
  for(const s of sides)for(const t of sides) {
    for(let i=0;i<(h-.95)/.72;i++) {
      const w=i%2 ? .682 : .433, a=1.115-w*.22;
      d.box(x+s*(2.616-w*.5),.52+i*.72,z+t*(2.606-a*.5),w,.315,a, i%3?0xc49260:0xe4bd7a,'stone');
    }
    d.rod([x+s*3,h,z+t*3],[x+s*.451,h+4.96,z+t*.451],.068,0x635339,'metal',6,.041);
    for(const u of [-1.8,-.9,0,.9,1.8]) {
      d.box(x+s*2.661,h-.58,z+u,.371,.284,.154,0xab773e,'wood',0,0,0,s*.35);
      d.box(x+u,h-.58,z+t*2.661,.154,.284,.371,0xab773e,'wood',0,0,-t*.35);
    }
  }
  d.box(x,h-.088,z,5.913,.114,5.913,0x694835,'wood');
  d.box(x,h+4.925,z,.962,.19,.962,0xb88846,'metal');
}

export function galleryFloor(d) {
  // Individual plank joints and staggered end grain visible on approach.
  for(let j=0;j<24;j++) {
    const z=-16.27+j*.284;
    d.box(0,3.003,z,21.96,.012,.009,0x462112,'wood');
    for(let k=-2;k<=1;k++) d.box(k*4.3+1.68*Math.sin(5.1*j),3.004,z+.14,.009,.01,.271,0x402919,'wood');
  }
  for(const s of sides){
    d.box(10.82*s,3.009,-13,.28,.018,6.71,0x916138,'wood');
    d.box(10.671*s,3.016,-13,.032,.013,6.71,brass,'metal');
  }
}

// Autumn litter gathers against the bed edges. Keep a few individual
// stems on the path, and curl the tips clear of the ground at grazing angles.
export function understory(d,x,z,n) {
  let seed=1+Math.floor(Math.abs(731*x+317*z));
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const colors=[0x765622,0xc78528,0xa98c34,0x777322,0xa34c1e,0xcdb972].map(k=>new THREE.Color(k));
  const pos=[], index=[], tint=[];
  for(const s of sides) {
    const run=Math.floor(n*1.72);
    for(let j=0;j<run;j++){
      const w=n/run;
      d.box(x-n*.5+(j+.5)*w,.032,z+.587*s,w-.009,.054,.104,
        j%2?0x9f7a49:0x8f7f67,'stone',0,(rand()-.5)*.042);
    }
    for(let i=0;i<Math.floor(n*7);i++) {
      const a=2*pi*rand(), r=.039+rand()*.079, u=r*Math.sin(a), w=r*Math.cos(a);
      const tx=x+n*(rand()-.5), tz=z+s*(.726+r+1.41*rand()**4);
      const c=colors[Math.floor(rand()*colors.length)];
      const k=pos.length/3, h=.011+rand()*.003;
      pos.push(tx-u*.68,h,tz-w*.68,
        tx,h+.009,tz,
        tx+w*.66,h+.004,tz-u*.66,
        tx-w*.61,h+.007,tz+u*.61,
        tx+u,h+rand()*.046,tz+w);
      for(const value of [.38,.66,.81,.73,1]) tint.push(c.r*value,c.g*value,c.b*value);
      index.push(k,k+1,k+2,k,k+3,k+1,k+1,k+4,k+2,k+1,k+3,k+4);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  g.setIndex(index);
  g.computeVertexNormals();
  d.add(g,0xffffff,'leaf');
}

// A narrow runoff channel leads out from under the press. Only the
// cast top sits above the paving, so feet do not step through a grate.
export function drainage(d) {
  for(const s of sides){
    for(let i=0;i<7;i++) {
      const x=4+s*(i+.5)*.475;
      d.box(x,.006,6.215,.472,.009,.247,0x322b25,'metal');
      for(const a of sides) d.box(x,.012,6.215+.118*a,.466,.018,.02,0x665443,'metal');
      for(let j=-3;j<=3;j++)
        d.box(x+j*.066,.012,6.215,.032,.023,.219,j%2?0x564332:0x675445,'metal',0,.14*s);
    }
  }
}

// The playable yard hides the foot of the valley. Two separate ridgelines
// give low and high views a different parallax against the distant sky.
// Keep the visible mesh in short arcs for the existing tile culling.
export function valley(d) {
  const crest=(a,far)=>far
    ? 43+9*Math.sin(4*a+.63)+5*Math.sin(11*a+1.39)+3*Math.sin(27*a)+1.49*Math.cos(74*a)
    : 13+3.72*Math.cos(5*a-.62)+1.65*Math.sin(11*a-.33)+.66*Math.cos(23*a);
  const radius=(a,far)=>far ? 176+16*Math.cos(5*a) : 76+7*Math.sin(4*a);
  for(const far of [true,false]) {
    const layers=far ? [0,.22,.41,.72,.91,1] : [0,.24,.58,.78,1];
    const dark=new THREE.Color(far?0x526776:0x405531);
    const pale=new THREE.Color(far?0x9fa494:0xa4a453);
    const c=new THREE.Color();
    for(let sector=0;sector<12;sector++){
      const g=new THREE.BufferGeometry(), xyz=[], tint=[], faces=[];
      for(let j=0;j<=16;j++){
        const a=(sector+j/16)*pi/6;
        const high=crest(a,far);
        for(const [k,t] of layers.entries()) {
          const u=Math.sin(t*pi);
          const ridge=Math.sin(19*a+7*t)+.45*Math.cos(39*a+t*15);
          const r=radius(a,far)-(far?56:25)*(1-t)+u*3*ridge;
          const h=-4+(high+4)*t+u*ridge*(far?4.72:1.93);
          xyz.push(Math.cos(a)*r,h,Math.sin(a)*r);
          c.copy(dark).lerp(pale,THREE.MathUtils.clamp(.36*t+.25*ridge+.14*Math.sin(39*a),0,1));
          tint.push(c.r,c.g,c.b);
          if(j && k) {
            const p=xyz.length/3-1, q=p-layers.length;
            faces.push(q-1,p-1,q, q,p-1,p);
          }
        }
      }
      g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      g.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
      g.setIndex(faces);
      g.computeVertexNormals();
      d.add(g,0xffffff,'stone');
    }
  }
  // Slender windbreaks on the near ridge. Tree roots and farmhouse
  // foundations share the height function, with room for slope variation.
  for(let i=0;i<38;i++) {
    const a=i*2.4;
    for(let j=0;j<3+i%4;j++){
      const u=a+j*.026+.005*Math.cos(i+j*8);
      const r=radius(u,false)-1.3+1.5*Math.cos(i+j*1.64);
      const h=4.92+1.46*Math.sin(i*7+j*1.2)+j*.32;
      const y=crest(u,false)-2.6;
      const tree=new THREE.SphereGeometry(1,5,4);
      const p=tree.attributes.position;
      for(let k=0;k<p.count;k++){
        const t=p.getY(k);
        const w=(.74+.19*Math.cos(u+j))*(1-.33*t);
        p.setXYZ(k,p.getX(k)*w+.135*t,y+(t+1)*h*.5-.46*Math.max(0,-t),p.getZ(k)*w);
      }
      tree.computeVertexNormals();
      tree.translate(r*Math.cos(u),0,r*Math.sin(u));
      d.add(tree,j%2 ? 0x3b592b : 0x263e23,'stone');
    }
  }
  // Red tiled roofs and a square campanile in the eastern saddle.
  const a=.067;
  for(let i=-4;i<=4;i++){
    const u=a+i*.068, r=radius(u,false)-3.1-2*Math.sin(4*i);
    const x=r*Math.cos(u), z=r*Math.sin(u), y=crest(u,false)+1.4+.63*Math.cos(i*5);
    const w=3.66+.72*Math.cos(i);
    d.box(x,y-6,z,5.21,12,w,i%2 ? 0xc8a677 : 0xf0d6a3,'stone');
    for(const s of sides) {
      d.box(x+1.37*s,y+.54,z,3.09,.21,w+.41,0x94482e,'paint',0,0,-s*.39);
      d.box(x-2.615,y-.946,z+.23*s*w,.067,1.31,.67,0x4b423a,'paint');
    }
    d.box(x+1.24,y+1.158,z-.84,.53,1.37,.48,0xba8259,'stone');
    if(i!==0)continue;
    const f=x-2.85;
    d.box(f,y-1.25,z,2.838,15.38,2.838,0xdbc090,'stone');
    for(const h of [3.67,6.21,8.8]) d.box(f,y+h,z,3.36,.25,3.36,0x8d623e,'paint');
    for(const sx of sides)for(const sz of sides)
      d.box(f+sx*1.24,y+7.56,z+sz*1.24,.39,2.41,.39,0xd9be88,'stone');
    d.add(new THREE.ConeGeometry(2.63,3.54,4).rotateY(pi/4).translate(f,y+10.7,z),0x6e3421,'paint');
    d.rod([f,y+12.31,z],[f,y+13.48,z],.074,brass,'metal',5);
  }
}
