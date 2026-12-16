import * as THREE from 'three';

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
    d.box(-4,.325,18+s*.632,3.8,.038,.046,brass,'metal');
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

// Branch tips fork at different heights. Each side limb starts on the main
// axis and ends in the existing cutout crown, so the bark meets the leaves.
export function oliveBranches(d,x,z,tip,j) {
  const dx=tip.x-x, dz=tip.z-z;
  const a=[x+.1,1.91,z], b=[x+.16+dx*.49,tip.y*.705,z+dz*.44];
  const end=[tip.x,tip.y,tip.z];
  d.pipe([a,b,[x+dx*.9,tip.y-.65,z+dz*.71],end],.064,0x5c4935,'wood',5,5);
  for(const s of sides){
    const vx=tip.x+.72*Math.sin(j*2.44)*s, vz=tip.z+.72*Math.cos(j*2.44)*s;
    d.rod(b,[vx,tip.y-.15,vz],.035,0x795131,'wood',5,.011);
  }
}

export function cane(d,x,z,height,s) {
  // The curling tendril and the fruit stem meet beneath the top rail.
  const curl=[];
  for(let j=0;j<13;j++){
    const a=j*.91;
    curl.push([x+.13+.088*Math.sin(a),height-.028*j,z+s*(.076+.026*j+.063*Math.cos(a))]);
  }
  d.pipe(curl,.0065,0x705d24,'wood',4,14);
  d.pipe([[x+.14,height,z],[x+.022,height-.216,z+.397*s],[x,height-.36,z+.44*s]],.016,0x55431e,'wood',5,5);
}

// Each cypress carries a variable set of bent sprays rather than a smooth
// cone. No transparent sorting or per-needle meshes on the horizon.
export function cypressTips(d,x,z,h,y) {
  const p=[], colors=[];
  const seed=x*31+z*3;
  for(let j=0;j<110;j++){
    const a=j*2.4+seed,t=.08+.85*j/110, r=h*(.142-.087*t)*(.9+.16*Math.sin(j*4+seed));
    const vx=Math.cos(a),vz=Math.sin(a);
    const xx=x+r*vx,zz=z+r*vz,yy=y+t*h;
    const tint=new THREE.Color([0x4c6125,0x657533,0x334f24,0x466126][j%4]).multiplyScalar(.67+.44*t);
    const w=.19*r;
    for(const side of sides){
      p.push(x+.5*r*vx,yy,z+.5*r*vz,xx-w*side*vz,yy+.044*h,zz+w*side*vx,xx+.18*vx,yy+.097*h,zz+.18*vz);
      for(const m of [.35,.78,1.3])colors.push(tint.r*m,tint.g*m,tint.b*m);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(g,0xffffff,'leaf');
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
