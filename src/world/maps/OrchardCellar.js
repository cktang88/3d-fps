import * as THREE from 'three';
import { lots } from './OrchardLabels.js';
import { oakBoard, oakHead } from './OrchardCask.js';
import { solidParts } from './OrchardCollision.js';

const pi=Math.PI, sides=[-1,1];
const dark=0x4a3122, timber=0x85573b, iron=0x493f36, brass=0xb28953;
const profile=(section,n)=>new THREE.LatheGeometry(section.map(p=>new THREE.Vector2(...p)),n);

// The footprint of each horizontal puncheon includes two low sleepers.
// The bunghole must be on top, the number towards the handling aisle.
export const puncheons = [-1,1].flatMap(s=>[1.5,4,7.4].map((x,i)=>({
  // The last pair sits in front of the moulding at the foot of the pier.
  x:s*x, z:i===2?-15.24-.026*s:-15.55+.083*Math.sin(s*7+i*5.6), i, side:s>0?1:0,
})));

function puncheon(l,d,print,{x,z,i,side}) {
  const y=.666, phase=x*17.7+z*9.39;
  const oak=[0xca9666,0xa76e47,0xb58356,0xd2a977][(i+side)%4];
  // The same volume and handling height, but a different cooper's
  // shoulder and opening. Keep the hoops seated on that exact profile.
  const rim=.374+.019*Math.sin(phase*.53), inner=rim-.032;
  const section=[[inner,-.509],[inner,-.552],[rim,-.552],[.42,-.361],
    [.456,0],[.42,.361],[rim,.552],[inner,.552],[inner,.509]];
  const body=profile(section,48);
  const {position,uv}=body.attributes, tones=[];
  // The middle vertex is proud of the two seams at the side of each stave.
  for(let j=0;j<position.count;j++) {
    const k=Math.floor(j/section.length)%48, u=k%2?1:.986;
    position.setXYZ(j,u*position.getX(j),position.getY(j),u*position.getZ(j));
    const value=(k%2?1.13+.21*Math.sin(phase+7*k):.48)*(.92-.17*position.getZ(j));
    tones.push(value,value*.973,value*.91);
    uv.setXY(j,phase+uv.getX(j)*2.64,phase*.63+uv.getY(j)*.97);
  }
  body.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));
  body.userData.detailUV=true;
  d.add(body.rotateX(pi/2).translate(x,y,z),oak,'wood');
  const wood=[body], bands=[];
  for(const s of sides) {
    // The heads are recessed within the croze on both sides of the aisle.
    const a=.95*Math.sin(phase*1.79+s);
    const head=oakHead(inner+.004,phase+s,7+side).rotateZ(a);
    d.add(head.rotateY(s<0?pi:0).translate(x,y,z+s*.516),i===2?0xaf8255:0xd1a676,'wood');
    wood.push(head);
    // A head batten runs across the grain on older casks. Retain the
    // clear, numbered face on the side used for stocktaking.
    if(s<0 && i!==2) {
      const reach=inner-.026;
      wood.push(oakBoard(d,x,y,z-.529,2*reach,.117,.025,0xc59763,0,-a));
      for(const t of sides)for(const b of sides) {
        const u=t*(reach-.028), v=b*.036;
        d.bolt(x+u*Math.cos(a)+v*Math.sin(a),y-u*Math.sin(a)+v*Math.cos(a),z-.542,.008,iron,0,0,-1);
      }
    }
    const rings=i===1?[.518,.441,.293,.124]:[.491,.35,.144];
    for(const p of rings) {
      const w=(rings.length===4?.017:.022)+.002*Math.cos(phase+11*p);
      const slope=p>.361?(.42-rim)/.191:.036/.361;
      const r=.429+(.361-p)*slope, dr=w*slope;
      const band=profile([[r-.019-dr,-w],[r-dr,-w],[r+dr,w],[r-.019+dr,w]],24);
      // Form a lip at each edge. The band must sit outside the stave corners.
      band.rotateX(-s*pi/2).translate(x,y,z+s*p);
      d.add(band,i===2?0x8c8375:i?0x79766f:0x6a6256,'metal');
      bands.push(band);
      const lap=phase+s*p*7;
      for(const k of sides) {
        const angle=lap+k*.052, u=Math.cos(angle),v=Math.sin(angle);
        d.bolt(x+u*(r-.001),y+v*(r-.001),z+s*p,.01,0x8e806b,u,v,0);
      }
    }
    // Two short dunnage timbers, with opposed chocks bearing on the belly.
    const w=z+s*.235;
    wood.push(d.box(x,.101,w,.934,.202,.148,0x69432c,'wood'));
    for(const t of sides) {
      wood.push(d.box(x+.299*t,.284,w,.257,.115,.142,timber,'wood',0,0,0,t*.66));
      d.bolt(x+.369*t,.154,w+.073,.019,iron);
    }
  }
  wood.push(d.rod([x,y+.45,z],[x,y+.468,z],.045,0x5c3e2a,'wood',12));
  wood.push(d.rod([x,y+.467,z],[x,y+.481,z],.035,0x9b784d,'wood',12));
  // A replaceable tag below the bung, independent of the grain on the head.
  const code=lots[side].code+'–0'+(i+1);
  const roll=.056*Math.cos(phase), height=y+.043+.031*Math.sin(phase);
  wood.push(d.box(x,height,z+.526,.277,.158,.017,dark,'wood',0,0,0,roll));
  print(code,x,height,z+.536,.26,0,0,roll);
  for(const s of sides)d.bolt(x+s*.13,height+s*.13*Math.sin(roll),z+.535,.006,brass);
  solidParts(l,'wood',wood);
  solidParts(l,'metal',bands);
  // A climb probes the shoulder and lands a quarter metre farther
  // forward, over the raised bung. Bridge that small rise for the feet
  // only. Shots still find the exact hoop and shoulder below the plug.
  l.box('wood',x,1.092,z,.3,.076,.603,{render:false,map:false,nav:false,clip:true});
  // The shell sets the impact point. A solid core inside it stops a
  // round passing through a full vessel as if it were two thin sheets.
  l.box('wood',x,y,z,.5,.5,.95,{render:false,map:false,nav:false});
  // The nav proxy also covers the low space between the sleepers.
  l.navGeos.push(new THREE.BoxGeometry(.934,1.13,1.1).translate(x,.565,z));
  l.blob(x,z,1.58,1.83);
}

function caseBox(d,print,side,x,y,z,stock) {
  const tint=side?0xbd925c:0xad7a49;
  stock.push(d.box(x,y+.102,z,.333,.204,.281,tint,'wood'));
  stock.push(d.box(x,y+.213,z,.337,.018,.285,0xd0a575,'wood'));
  for(const k of sides) {
    d.box(x+k*.148,y+.102,z+.146,.026,.201,.014,0x8d6040,'wood');
    for(const j of [.021,.182]) d.bolt(x+k*.148,y+j,z+.153,.0046,iron);
  }
  print('case'+side,x,y+.115,z+.141,.172);
}

// Lay bottles in staggered rows on the runners. Offset rows by half a
// diameter. The centres of any three touching bottles form a triangle.
function bottleBin(l,d,glass,side,x,y,z,count) {
  const r=.042, base=y+.024;
  const tint=lots[side].cap;
  for(const dz of [-.134,.032]) {
    d.box(x,base-.012,z+dz,.75,.024,.049,dark,'wood');
    for(const s of sides)d.box(x+s*.325,base+.029,z+dz,.066,.048,.048,timber,'wood',0,0,0,s*.57);
  }
  for(let row=0;row<count;row++) {
    const n=7-row;
    const cy=base+r*(1+Math.sqrt(3)*row);
    for(let j=0;j<n;j++) {
      const cx=x+r*(2*j+1-n), cz=z+.009*Math.sin(cx*83+row*4);
      const bottle=profile([[r,-.179],[r,.061],[.017,.108],[.016,.155]],8);
      l.mesh(glass,bottle.rotateX(pi/2).translate(cx,cy,cz),{cast:false});
      d.rod([cx,cy,cz+.121],[cx,cy,cz+.164],.018,tint,'paint',7);
    }
  }
}

// The upper board stops below the joists. The rear panel sits against
// the estate wall. A solid lower bank of cupboards protects reserve stock.
function rack(l,d,parts,s) {
  const {print,glass,bottle}=parts, side=s>0?1:0;
  const x=s*3.09, z=-17.684, pitch=1.1, width=4*pitch+.078;
  const stock=[];
  d.box(x,1.21,z-.256,width-.018,2.29,.062,0x3c2416,'wood');
  for(const y of [.117,.825,1.513,2.201]) {
    stock.push(d.box(x,y,z,width+.042,.071,.612,timber,'wood'));
    stock.push(d.box(x,y,z+.311,width+.032,.054,.019,0x926744,'wood'));
  }
  for(let k=-2;k<=2;k++) {
    const u=x+pitch*k;
    stock.push(d.box(u,1.161,z,.073,2.322,.569,0x583522,'wood'));
    d.box(u,.124,z,.089,.235,.589,dark,'wood');
  }
  for(let col=0;col<4;col++) {
    const u=x+(col-1.5)*pitch;
    const door=col%2===side?0x74452d:0x6b402c;
    for(const t of sides) {
      const a=u+t*.249;
      stock.push(d.box(a,.471,z+.248,.489,.621,.053,door,'wood'));
      for(const j of sides)stock.push(d.box(a,.471+j*.267,z+.279,.48,.07,.016,timber,'wood'));
      d.bolt(a-t*.156,.523,z+.287,.023,brass);
    }
    const packed=(col+side)%3===0;
    if(packed) {
      bottleBin(l,d,glass,side,u,.861,z+.123,3+side);
    } else {
      for(let k=0;k<5-(col%3);k++) {
        const a=u+(k%3-1)*.339;
        caseBox(d,print,side,a,.861+.222*Math.floor(k/3),z+.069+.05*Math.sin(a*11+k),stock);
      }
    }
    if((col+side)%4===1) {
      bottleBin(l,d,glass,side,u,1.549,z+.123,2);
    } else if(col===side*3) {
      for(const k of sides) caseBox(d,print,side,u+k*.187,1.549,z+.055-.043*k,stock);
    } else {
      for(let k=0;k<4+side;k++) {
        const a=u+(k-1.89)*.131;
        bottle(a,z+.043+.101*Math.cos(k*14.1+u),1.549,side);
      }
    }
  }
  // Actual collision for cupboard and backing. The open upper bays use
  // a clip face so bullets still pass through an empty shelf.
  solidParts(l,'wood',stock);
  l.box('wood',x,.431,z-.042,width,.862,.526,{render:false,map:false,nav:false});
  l.box('wood',x,1.583,z-.256,width,1.462,.062,{render:false,map:false,nav:false});
  l.box('wood',x,1.16,z,width,2.32,.61,{render:false,map:false,clip:true});
  l.blob(x,z,5.13,1.18);
}

// Doors are closed. Use a timber face for bullet impacts, backed by
// the solid room. The two office doors open inward off the carriage way.
export function serviceDoor(l,d,print,id,x,z,yaw,width,top=2.22) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const pos=(u,y,w)=>[x+c*u+s*w,y,z-s*u+c*w];
  const box=(u,y,w,a,b,depth,color,kind='wood')=>
    d.box(...pos(u,y,w),a,b,depth,color,kind,0,yaw);
  const pair=width>1.6;
  const inward=id==='office'||id==='welcome';
  box(0,top/2,.024,width,top,.057,0x30251e);
  l.box('wood',...pos(0,top/2,.04),width,top,.082,
    {rot:yaw,nav:false,map:false,render:false});
  const count=pair?14:8;
  for(let i=0;i<count;i++) {
    const u=(i+.5-count*.5)*width/count;
    box(u,top/2,.061,width/count-.005,top-.028,.041,
      [0x6b4433,0x69422a,0x7f583d,0x73492c][i%4]);
  }
  for(const k of sides) {
    const a=k*(width/2+.07);
    box(a,top/2,.067,.14,top,.153,0xb19978,'stone');
    box(a,.15,.075,.163,.3,.175,0x866950,'stone');
    if(inward || (k>0&&!pair)) continue;
    for(const h of [.32,top-.39]) {
      box(k*width*.342,h,.097,width*.335,.055,.028,iron,'metal');
      for(let i=0;i<3;i++)d.bolt(...pos(k*width*(.209+i*.13),h,.109),.012,brass,s,0,c);
      const pivot=k*(width/2+.011);
      box(pivot+k*.04,h-.065,.122,.093,.034,.094,iron,'metal');
      box(pivot-k*.023,h,.126,.052,.055,.067,iron,'metal');
      d.rod(pos(pivot,h-.083,.158),pos(pivot,h+.064,.158),.023,iron,'metal',7);
      d.rod(pos(pivot,h+.063,.158),pos(pivot,h+.079,.158),.027,brass,'metal',7);
    }
  }
  box(0,top+.09,.074,width+.41,.18,.192,0xc5a77f,'stone');
  box(0,.021,.087,width+.04,.042,.182,0x846957,'stone');
  if(pair) box(0,top/2,.1,.057,top,.026,dark);
  if(inward) {
    // Push side of the door. The lock is away from the hinges and
    // the low scuff plate stays inside the stop all the way round.
    box(0,.207,.085,width-.081,.294,.012,0x786245,'metal');
    for(const k of sides)for(const h of [.087,.326])
      d.bolt(...pos(k*(width/2-.062),h,.092),.009,brass,s,0,c);
  }
  const lock=pair?.162:width/2-.106;
  box(lock,1.003,.098,.107,.206,.031,iron,'metal');
  box(lock+(pair?.066:-.066),1.051,.14,.163,.033,.031,brass,'metal');
  d.rod(pos(lock,1.051,.111),pos(lock,1.051,.148),.019,brass);
  // The workshop sign rides on the active leaf, clear of the joint.
  const y=pair?top-.659:1.567, w=pair?.973:.424, u=pair?width*.25:0;
  const plate=box(u,y,.099,w+.036,w*(inward?.392:pair?.271:.348)+.03,.036,dark);
  solidParts(l,'wood',[plate]);
  print(id,...pos(u,y,.119),w,yaw);
}

export function cellarStore(l,d,parts) {
  for(const cask of puncheons)puncheon(l,d,parts.print,cask);
  serviceDoor(l,d,parts.print,'private',0,-18,0,1.17);
  // Close the strip between the parapet and the north store. Neither
  // the cabinets nor their wine should sit in the rain.
  const lip=l.box('planks',0,2.807,-17.25,11,.189,1.52,{nav:false,map:false});
  l.rainShelter(lip);
  for(const s of sides) {
    rack(l,d,parts,s);
    const x=s*3.78;
    d.box(x,2.656,-14,.198,.052,.198,iron,'metal');
    d.rod([x,2.65,-14],[x,2.493,-14],.019,iron);
    d.rod([x,2.653,-14],[x,2.653,-17.982],.014,0x53402f);
    parts.lantern(x,2.31,-14,true);
    l.interiorLight(x,2.04,-14,0xffca91,16,8);
  }
}
