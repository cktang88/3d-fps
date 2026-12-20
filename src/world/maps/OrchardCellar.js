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
  // The third pair sits at the piers. One of the white-wine casks has
  // come forward on a dolly to clear both ends for sampling.
  x:s*x, z:i===2?-15.24-.026*s:i===1&&s>0?-15.112:-15.55+.083*Math.sin(s*7+i*5.6),
  i,side:s>0?1:0,mobile:i===1&&s>0,
})));

function puncheon(l,d,print,{x,z,i,side,mobile}) {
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
    wood.push(d.box(x,mobile?.173:.101,w,.934,mobile?.058:.202,.148,0x69432c,'wood'));
    for(const t of sides) {
      wood.push(d.box(x+.299*t,.284,w,.257,.115,.142,timber,'wood',0,0,0,t*.66));
      d.bolt(x+.369*t,.171,w+.073,.013,iron);
      if(mobile) {
        const a=x+t*.362;
        bands.push(d.box(a,.135,w,.119,.018,.131,iron,'metal'));
        bands.push(d.rod([a-.024,.054,w],[a+.024,.054,w],.054,0x3b3936,'metal',12));
        for(const k of sides) {
          bands.push(d.box(a+k*.03,.083,w,.009,.092,.051,0x716856,'metal'));
          d.bolt(a+k*.034,.054,w,.013,0xa59174,k,0,0);
        }
      }
    }
    if(mobile)bands.push(d.box(x+.425*s,.157,z,.024,.062,.637,iron,'metal'));
  }
  wood.push(d.rod([x,y+.45,z],[x,y+.468,z],.045,0x5c3e2a,'wood',12));
  wood.push(d.rod([x,y+.467,z],[x,y+.481,z],.035,0x9b784d,'wood',12));
  // A replaceable tag below the bung, independent of the grain on the head.
  const code=lots[side].code+'–0'+(i+1);
  const roll=.077*Math.cos(phase), height=y+.135+.048*Math.sin(phase);
  const u=x+.085*Math.cos(phase*.519);
  wood.push(d.box(u,height,z+.518,.098,.053,.004,0x8c7b60,'wood',0,0,0,roll));
  print(code,u,height,z+.521,.096,0,0,roll);
  d.bolt(u,height+.021,z+.522,.003,brass);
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
  print('case'+side,x,y+.115,z+.141,.109);
}

// Lay bottles in staggered rows on the runners. Offset rows by half a
// diameter. The centres of any three touching bottles form a triangle.
function bottleBin(l,d,glass,side,x,y,z,count) {
  const r=.042, base=y+.024;
  const tint=lots[side].cap;
  for(const dz of [-.134,.032]) {
    d.box(x,base-.012,z+dz,.901,.024,.049,dark,'wood');
    for(const s of sides)d.box(x+s*.409,base+.029,z+dz,.066,.048,.048,timber,'wood',0,0,0,s*.57);
  }
  for(let row=0;row<count;row++) {
    const n=9-row;
    const cy=base+r*(1+Math.sqrt(3)*row);
    for(let j=0;j<n;j++) {
      const cx=x+r*(2*j+1-n), cz=z+.009*Math.sin(cx*83+row*4);
      const bottle=profile([[r,-.179],[r,.061],[.017,.108],[.016,.155]],8);
      l.mesh(glass,bottle.rotateX(pi/2).translate(cx,cy,cz),{cast:false});
      d.rod([cx,cy,cz+.121],[cx,cy,cz+.164],.018,tint,'paint',7);
    }
  }
}

// The west bay is a standing desk. Match the spread to the cellar book
// in OrchardLabels. The back row holds the two comparison wines and a
// wooden carrier keeps the three small sample bottles from rolling.
function samplingBay(d,{print,bottle},x,z,stock) {
  const y=.861;
  const cx=x-.055, cz=z+.134, yaw=.087;
  stock.push(d.box(cx,y+.006,cz,.382,.012,.235,0x4f4032,'wood',0,yaw));
  stock.push(d.box(cx,y+.014,cz,.372,.011,.225,0xbeb295,'paint',0,yaw));
  print('ledger',cx,y+.021,cz,.37,yaw,-pi/2);
  d.rod([x+.205,y+.004,z+.19],[x+.177,y+.004,z+.038],.004,0xa3773e,'wood',6);
  d.rod([x+.177,y+.004,z+.038],[x+.175,y+.004,z+.027],.004,0xd1b480,'wood',6,.001);
  for(const lot of [0,1])bottle(x-.413+lot*.102,z-.048-.071*lot,y,lot);
  const a=x+.31, b=z-.04;
  stock.push(d.box(a,y+.011,b,.298,.022,.102,0x8c603f,'wood'));
  for(const s of sides){
    stock.push(d.box(a+s*.141,y+.072,b,.016,.12,.1,0x70462c,'wood'));
    stock.push(d.box(a,y+.074,b+s*.042,.267,.027,.016,0x865b3b,'wood'));
  }
  for(let j=-1;j<=1;j++) {
    const u=a+j*.088;
    d.rod([u,y+.022,b],[u,y+.149,b],.029,0x4c3726,'metal',10);
    d.rod([u,y+.148,b],[u,y+.16,b],.029,0x3b3026,'metal',10,.017);
    d.rod([u,y+.159,b],[u,y+.18,b],.017,0xa89874,'metal',8);
    d.rod([u,y+.093,b],[u,y+.129,b],.03,0xc9bfaa,'paint',10);
  }
}

// The racking hose lives in a double-height bay at the delivery end.
// One continuous coil rests on a curved hanger and both ends hang clear
// of the shelf, with capped unions to keep dust out of the line.
function transferBay(l,d,x,z) {
  const parts=[];
  const wall=z-.226, high=1.863;
  for(const s of sides) {
    parts.push(d.box(x+s*.094,high-.081,wall+.021,.045,.232,.043,iron,'metal'));
    parts.push(d.rod([x+s*.094,high-.038,wall],[x+s*.094,high-.038,z+.129],.019,iron,'metal',8));
    parts.push(d.rod([x+s*.094,high-.04,z+.129],[x+s*.094,high+.06,z+.129],.019,iron,'metal',8));
  }
  const points=[[x-.405,1.061,z-.102],[x-.365,1.31,z-.102]];
  const steps=56;
  for(let k=0;k<=steps;k++) {
    const t=k/steps, theta=t*7*pi;
    points.push([x-.337*Math.cos(theta),1.502+.372*Math.sin(theta),z-.102+.193*t]);
  }
  points.push([x+.345,1.318,z+.095],[x+.383,1.174,z+.101]);
  parts.push(d.pipe(points,.023,0x6e3f34,'paint',7,90));
  for(const [a,y,b] of [points[0],points.at(-1)]) {
    parts.push(d.rod([a,y+.02,b],[a,y-.055,b],.031,0xa79d8e,'metal',9));
    parts.push(d.rod([a,y-.041,b],[a,y-.063,b],.043,0x94724d,'metal',8));
    parts.push(d.rod([a,y-.062,b],[a,y-.082,b],.039,0x55504b,'metal',9));
  }
  solidParts(l,'metal',parts);
}

// The upper board stops below the joists. The rear panel sits against
// the estate wall. A solid lower bank of cupboards protects reserve stock.
function rack(l,d,parts,s) {
  const {print,glass,bottle}=parts, side=s>0?1:0;
  const x=s*3.09, z=-17.684, pitch=1.1, width=4*pitch+.078;
  const stock=[];
  d.box(x,1.21,z-.256,width-.018,2.29,.062,0x3c2416,'wood');
  for(const y of [.117,.825,1.513,2.201]) {
    const cut=side&&y===1.513?pitch:0;
    stock.push(d.box(x-cut/2,y+.015,z,width+.042-cut,.041,.612,timber,'wood'));
    stock.push(d.box(x-cut/2,y+.015,z+.31,width+.032-cut,.036,.014,0x926744,'wood'));
  }
  for(let k=-2;k<=2;k++) {
    const u=x+pitch*k;
    stock.push(d.box(u,1.161,z,.052,2.322,.569,0x583522,'wood'));
    d.box(u,.124,z,.089,.235,.589,dark,'wood');
  }
  for(let col=0;col<4;col++) {
    const u=x+(col-1.5)*pitch;
    const door=col%2===side?0x74452d:0x6b402c;
    for(const t of sides) {
      const a=u+t*.249;
      stock.push(d.box(a,.486,z+.26,.489,.65,.029,door,'wood'));
      for(const j of sides)stock.push(d.box(a,.486+j*.267,z+.279,.48,.047,.011,timber,'wood'));
      d.bolt(a-t*.156,.543,z+.284,.013,0x9a7b52);
    }
    if(side&&col===3) {
      transferBay(l,d,u,z);
      continue;
    }
    if(!side&&col===2) {
      samplingBay(d,parts,u,z,stock);
    } else if((col+side)%3===0) {
      bottleBin(l,d,glass,side,u,.861,z+.123,5+side);
    } else {
      for(let k=0;k<5-(col%3);k++) {
        const a=u+(k%3-1)*.339;
        caseBox(d,print,side,a,.861+.222*Math.floor(k/3),z+.069+.05*Math.sin(a*11+k),stock);
      }
    }
    if((col+side)%4===1) {
      bottleBin(l,d,glass,side,u,1.549,z+.123,4);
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
    const a=k*(width/2+.052);
    box(a,top/2,.055,.104,top,.121,0xb19978,'stone');
    box(a,.129,.061,.119,.258,.136,0x866950,'stone');
    if(inward || (k>0&&!pair)) continue;
    for(const h of [.32,top-.39]) {
      box(k*width*.342,h,.086,width*.335,.043,.01,iron,'metal');
      for(let i=0;i<3;i++)d.bolt(...pos(k*width*(.209+i*.13),h,.091),.008,brass,s,0,c);
      const pivot=k*(width/2+.011);
      box(pivot+k*.028,h-.05,.122,.068,.025,.06,iron,'metal');
      box(pivot-k*.016,h,.109,.034,.043,.054,iron,'metal');
      d.rod(pos(pivot,h-.062,.134),pos(pivot,h+.049,.134),.015,iron,'metal',7);
      d.rod(pos(pivot,h+.048,.134),pos(pivot,h+.059,.134),.017,brass,'metal',7);
    }
  }
  box(0,top+.065,.064,width+.276,.13,.146,0xc5a77f,'stone');
  box(0,.021,.087,width+.04,.042,.182,0x846957,'stone');
  if(pair) box(0,top/2,.1,.057,top,.026,dark);
  if(inward) {
    // Push side of the door. The lock is away from the hinges and
    // the low scuff plate stays inside the stop all the way round.
    box(0,.153,.085,width-.081,.176,.008,0x786245,'metal');
    for(const k of sides)for(const h of [.078,.229])
      d.bolt(...pos(k*(width/2-.062),h,.09),.005,brass,s,0,c);
  }
  const lock=pair?.162:width/2-.106;
  box(lock,1.003,.089,.055,.154,.015,iron,'metal');
  box(lock+(pair?.055:-.055),1.051,.142,.132,.02,.022,brass,'metal');
  d.rod(pos(lock,1.051,.094),pos(lock,1.051,.148),.012,brass);
  // Only the two public offices and the doors keeping visitors out
  // of the stock rooms need a small nameplate. The loading pair is bare.
  if(pair)return;
  const w=inward?.16:.125, y=1.564;
  const plate=box(0,y,.084,w+.006,w*(inward?.395:.34)+.006,.006,dark);
  solidParts(l,'wood',[plate]);
  print(id,...pos(0,y,.088),w,yaw);
}

// The pendants follow the handling gaps, away from the raised bungs. The
// reflector throws the work light down. A shallow opal lens is the only
// emissive surface, so the metal hood and joists above stay in shade.
function workLight(l,d,x) {
  const z=-14.241;
  d.rod([x,2.642,z],[x,2.681,z],.062,iron,'metal',12);
  d.rod([x,2.655,z],[x,2.466,z],.011,iron,'metal',7);
  d.rod([x,2.652,z],[x,2.652,-18.012],.009,0x51483c,'metal',6);
  d.box(x,2.593,-17.976,.112,.131,.05,iron,'metal');
  const hood=profile([[.131,2.327],[.174,2.318],[.182,2.323],[.182,2.337],
    [.079,2.422],[.055,2.431],[.048,2.481],[.013,2.492]],16);
  d.add(hood.translate(x,0,z),0x52514a,'metal');
  const lens=profile([[0,2.291],[.089,2.295],[.12,2.309],[.133,2.329]],16);
  d.add(lens.translate(x,0,z),new THREE.Color(3.35,2.64,1.72),'light');
  l.interiorLight(x,2.277,z,0xffe2bd,7.1,6).userData.down=true;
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
    workLight(l,d,s*2.841);
  }
}
