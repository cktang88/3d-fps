import * as THREE from 'three';
import { drainZ, grateTop, outlet } from './OrchardPress.js';
import { solidParts } from './OrchardCollision.js';
import { pickedBunch } from './OrchardGrapes.js';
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

export function tasting(level,d,contacts,fruit) {
  // Bake contact at the foot of each bottle and the shallow bronze dish
  // into the slab. A bevel catches the light around the broken edge.
  contacts.push([-3.9,18.05,.159]);
  d.box(-4,1.09,18,4,.051,1.36,0xcbb69a,'stone',.006);
  level.box('chalk',-4,1.092,18,3.99,.056,1.35,{render:false,nav:false,map:false});
  const slab=new THREE.PlaneGeometry(3.95,1.31,80,24).rotateX(-pi/2).translate(-4,1.12,18);
  const points=slab.attributes.position, tint=[];
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),z=points.getZ(i);
    let value=.971+.047*Math.cos(i*4.1);
    for(const [u,w,r,strength=.92] of contacts){
      const edge=Math.max(0,Math.hypot(u-x,w-z)-r*.8);
      value*=1-strength*Math.exp(-edge*edge/.0027);
    }
    const rim=Math.min(1.975-Math.abs(x+4),.655-Math.abs(z-18));
    if(rim<.018) {
      points.setY(i,1.111+.0015*Math.cos(i*8.4));
      value*=.71;
    }
    tint.push(value,value,value);
  }
  slab.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  d.add(slab,0xdac39f,'stone');
  // Hammered serving dish and a carved edge on the tasting counter.
  const x=-3.9, z=18.05;
  turned(d,x,1.12,z,[[0,0],[.16,.001],[.211,.028],[.218,.042],[.197,.031],[.16,.014],[0,.014]],0xb6803f,'metal',32);
  hoop(d,x,1.161,z,.216,.005,brass);
  for(const s of sides)pickedBunch(level,d,fruit,x,1.134,z,s);
  for (const s of sides) {
    d.box(-4,1.037,18+s*.627,3.901,.053,.031,oak,'wood',.004);
    d.box(-4,.324,18+s*.648,3.955,.019,.012,0x75624c,'metal');
    d.box(-4+s*1.972,.324,18,.014,.019,1.29,0x75624c,'metal');
    for(let i=0;i<4;i++)d.box(-5.85+i*1.23,.68,18+s*.619,.052,.715,.037,0x50321c,'wood');
  }
}

// A square screw thread has a narrow polished crest and a dull root.
// Sweep the profile into the bearings at both ends of the spindle.
function spindle(d) {
  const pos=[], tint=[], faces=[], turns=50, segments=16, steps=turns*segments;
  const tooth=[[.047,-.011,.24],[.059,-.006,.77],[.059,.006,1.08],[.047,.011,.32]];
  for(let i=0;i<=steps;i++) {
    const a=i*2*pi/segments, y=1.585+i*.036/segments;
    for(let j=0;j<tooth.length;j++) {
      const [r,h,t]=tooth[j], k=pos.length/3, prev=k-tooth.length;
      pos.push(4+r*Math.sin(a),y+h,5+r*Math.cos(a));
      // Spent oil pools in the root. The polished crest darkens where
      // the bearing and the follower shelter the screw from the sky.
      const clear=THREE.MathUtils.smoothstep(Math.min(y-1.57,2.86-y),0,.29);
      const tone=t*(.49+.51*clear)*(.91+.09*Math.sin(a*3+y*11));
      tint.push(tone,tone,tone);
      if(i&&j)faces.push(prev-1,k-1,k,prev-1,k,prev);
    }
  }
  const screw=new THREE.BufferGeometry();
  screw.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  screw.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  screw.setIndex(faces);
  return d.add(screw,0x817565,'metal');
}

// The split in the rolled lip feeds a sloping channel that runs over
// the corner of the press bed toward the grate on the vineyard side.
function juiceTray(d) {
  const yaw=outlet;
  const section=[[.812,.518],[.899,.518],[.909,.562],[.888,.562],[.884,.551],[.812,.546]];
  const tray=new THREE.LatheGeometry(section.map(p=>new THREE.Vector2(...p)),38,yaw+.094,2*pi-.188);
  d.add(tray.translate(4,0,5),0x8a5f3c,'metal');
  const at=(u,h,r)=>[4+r*Math.sin(yaw)+u*Math.cos(yaw),h,5+r*Math.cos(yaw)-u*Math.sin(yaw)];
  const channel=[tray,d.box(...at(0,.542,1.153),.144,.005,.673,0x7c5032,'metal',0,yaw,.022)];
  for(const s of sides)channel.push(d.box(...at(s*.069,.561,1.153),.005,.042,.673,0x967354,'metal',.001,yaw,.022));
  channel.push(d.box(...at(0,.514,1.476),.143,.052,.008,0x986844,'metal',0,yaw,.28));
  return channel;
}

export function press(d) {
  // The basket is assembled from separate staves. Three tension bands sit
  // proud of the wood and carry projecting iron rivets.
  for(let k=0;k<56;k++){
    const a=pi*(k+.5)/28, x=4+.804*Math.sin(a), z=5+.804*Math.cos(a);
    const stave=new THREE.BoxGeometry(.084,.963+.007*Math.cos(3.73*k),.056,1,5,1);
    stave.userData.detailUV=true;
    const {position,uv}=stave.attributes;
    const tones=[];
    for(let i=0;i<position.count;i++) {
      const u=position.getX(i), h=position.getY(i);
      const grain=Math.sin(k*7.197+u*24);
      const dark=THREE.MathUtils.smoothstep(.21-h+grain*.14,.14,.68);
      const red=THREE.MathUtils.smoothstep(h+grain*.076,.23,.49);
      const value=1.04+.11*grain;
      tones.push(value*(1-.49*dark),value*(1-.69*dark-.26*red),value*(1-.41*dark-.06*red));
      uv.setXY(i,uv.getX(i)*.083+k*.231,uv.getY(i)*.84+k*.421);
    }
    stave.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));
    d.add(stave.rotateY(a).translate(x,.956,z),
      [0xaa6340,0xbf7c58,0x9c5138,0xb35c3f,0xc27455][k%5],'wood');
    if(k%2===0)for(const y of [.58,.946,1.32])d.bolt(4+.839*Math.sin(a),y,5+.839*Math.cos(a),.009,0x968365,Math.sin(a),0,Math.cos(a));
  }
  // Both halves of the cage release at the pinned lugs. The flared
  // collecting tray catches seepage between staves before it reaches stone.
  const hardware=[...juiceTray(d),spindle(d)];
  for(const y of [.58,.946,1.32]) {
    // Roll a lip at the outer edges, only a few millimetres beyond
    // the flat band. A real split cage opens at the two pinned lugs.
    const band=new THREE.LatheGeometry([[.823,-.033],[.839,-.033],[.841,-.031],
      [.841,.031],[.839,.033],[.823,.033]].map(p=>new THREE.Vector2(...p)),56);
    hardware.push(d.add(band.translate(4,y,5),0x665543,'metal'));
    for(const s of sides) {
      const z=5+s*.852;
      for(const t of sides)hardware.push(d.box(4+.045*t,y,z,.029,.062,.061,0x674e3e,'metal',.004));
      hardware.push(d.rod([3.912,y,5+s*.865],[4.088,y,5+s*.865],.012,0x987452,'metal',10));
    }
  }
  turned(d,4,1.451,5,[[.419,0],[.416,.049],[.342,.059],[.326,.084],[.111,.105],[.082,.153]],0x644730,'wood',28);
  turned(d,4,2.852,5,[[.063,0],[.082,.023],[.103,.052],[.124,.061],[.124,.091],[.088,.112],
    [.088,.314],[.134,.332],[.134,.354],[.085,.37],[.077,.407],[.056,.414]],0x786148,'metal',24);
  const columns=[];
  for(const s of sides) {
    const x=4+s*1.1;
    const column=d.box(x,1.748,5,.199,2.437,.228,0x875430,'wood',.008);
    columns.push(column);
    const post=column.attributes.position, shade=[];
    for(let i=0;i<post.count;i++) {
      const t=post.getY(i)<1 ? .58 : 1;
      shade.push(t,t,t);
    }
    column.setAttribute('color',new THREE.Float32BufferAttribute(shade,3));
    // Thin, folded steel straps bind the bearing joint. A pair of
    // washers seats each of the long diagonal tension straps.
    for (const t of sides) {
      hardware.push(d.box(x,3.021,5+t*.143,.125,.342,.012,0x615347,'metal'));
      hardware.push(d.box(x,2.857,5+t*.126,.124,.073,.034,0x615347,'metal'));
      for(const h of [2.856,3.057]) {
        hardware.push(d.rod([x,h,5+t*.146],[x,h,5+t*.155],.029,0x4f4538,'metal',12));
        d.bolt(x,h,5+t*.155,.018,0x957858,0,0,t);
      }
      hardware.push(d.box(4+s*.812,2.689,5+t*.145,.061,.887,.013,0x705e50,'metal',0,0,0,s*.707));
      for(const [u,h] of [[.524,3.027],[1.1,2.35]]) {
        const a=4+s*u;
        hardware.push(d.rod([a,h,5+t*.112],[a,h,5+t*.152],.025,0x544437,'metal',12));
        hardware.push(d.rod([a,h,5+t*.151],[a,h,5+t*.157],.035,0x8e785b,'metal',14));
        d.bolt(a,h,5+t*.157,.017,0x987551,0,0,t);
      }
    }
    hardware.push(d.box(x,.546,5,.264,.035,.292,iron,'metal',.005));
    for(const t of sides) {
      hardware.push(d.box(x,.635,5+t*.117,.2,.16,.01,iron,'metal'));
      hardware.push(d.bolt(x,.662,5+t*.122,.014,0x99856d,0,0,t));
    }
  }
  solidParts(d.level,'wood',columns);
  solidParts(d.level,'metal',hardware);
}

export function archTrim(d,x,z,face) {
  // A fine raised bead identifies the press gate. The service vaults
  // and the open gallery have plain joints between the dressed stones.
  d.add(new THREE.TorusGeometry(2.365,.023,6,36,pi).translate(x,2.67,z+.397*face),0xc5ad89,'stone');
  d.box(x,4.803,z+.401*face,.33,.539,.066,0xd8c4a5,'stone',.009);
  d.box(x,5.053,z+.412*face,.403,.076,.088,0xc7b191,'stone');
  for(const k of sides)
    d.box(x+k*2.13,.431,z+.351*face,.627,.072,.091,0xb69672,'stone');
}

// A split rail is pinned to each upright. Chamfered edges catch light
// above the rows, with checks along the grain on both exposed faces.
export function trellis(d,x,z,n,height) {
  const near=x-n/2+.17, far=x+n/2-.17;
  for(const end of [near,far])
    d.box(end,(height+.66)/2,z,.098,height-.62,.104,0x846340,'wood',.005);
  // One slim crosspiece resists tension in the wires. Each wire is
  // pinned to the face of both end posts, clear of the trunk.
  for(const wireY of [height-.724,height-.415]){
    d.level.beam('cable',new THREE.Vector3(near,wireY,z+.055),
      new THREE.Vector3(far,wireY,z+.055),.003,.003,{cast:false});
    for(const end of [near,far])
      d.rod([end-.042,wireY,z+.055],[end+.042,wireY,z+.055],.006,iron,'metal',6);
  }
  const y=height-.045, len=n+.024;
  // Project the same wood scan lengthwise. A pine rail cut across
  // the grain would show vertical fibres all along its front face.
  const rail=new RoundedBoxGeometry(len,.054,.111,1,.005);
  const {position,normal,uv}=rail.attributes;
  for(let i=0;i<position.count;i++){
    const top=Math.abs(normal.getY(i))>.7, end=Math.abs(normal.getX(i))>.7;
    const across=top?position.getZ(i):position.getY(i);
    const along=end?position.getZ(i):position.getX(i);
    uv.setXY(i,across/.37+z,along/1.82+x);
  }
  d.level.mesh('wood',rail.translate(x,y,z),{cast:false});
  for(const side of sides) {
    const face=z+side*.0555;
    for(const t of sides){
      const pin=x+t*(n/2-.17);
      d.bolt(pin,y,face,.013,0x49301f,0,0,side);
      d.bolt(pin,y,face+.008*side,.007,0xba8458,0,0,side);
    }
    // Tapered patches follow the long grain, with pale edge wear.
    const checks=[], tints=[];
    for(let i=0;i<n*7;i++){
      const a=i*3.47+x+z, k=.063+.045*Math.cos(a*1.19);
      const ox=x+(i+.5)/7-n*.5, oy=y+(i%3?.016*Math.sin(a):.019);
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

export function cane(d,x,z,height,s,hang,grams,sprout) {
  const a=Math.sin(x*7+z*.9), joint=[x+.08,height-.31,z+.036];
  if(s<0) {
    const trunk=[[x,.64,z],[x+.085*a,.93,z+.046],[x+.13,height-.63,z-.044*a],
      joint,[x+.16,height-.15,z],[x+.21,height-.06,z]];
    // Cut shallow, twisting furrows directly into the stock.
    const bark=d.pipe(trunk,.041,0x855d39,'wood',9,8);
    const {position,normal,uv}=bark.attributes;
    for(let i=0;i<position.count;i++) {
      const ridge=.006*Math.cos(6*pi*uv.getY(i)+4*uv.getX(i)+a);
      position.setXYZ(i,position.getX(i)+normal.getX(i)*ridge,
        position.getY(i)+normal.getY(i)*ridge,position.getZ(i)+normal.getZ(i)*ridge);
    }
    bark.computeVertexNormals();
    d.pipe([[x+.109,height-.688,z-.044*a],[x+.087,height-.724,z+.052],
      [x+.126,height-.729,z+.061],[x+.157,height-.724,z+.043],
      [x+.144,height-.694,z-.044*a]],.0026,0x69512f,'wood',4,5);
  }
  // Static bend at build time. Give this trained shoot 9.5 mm of
  // deflection per newton at the fork, about half that at the elbow.
  const sag=.0095*9.81*grams/1000;
  const elbow=[x+.11*a,height-.24-.053*hang-.5*sag,z+s*.294];
  const fork=[x+.08,height-.288-.16*hang+.009*a-sag,z+s*.448];
  const peduncle=[x+.047,fork[1]-.052-.014*hang,z+s*.476];
  d.rod(joint,elbow,.009,0x765131,'wood',6,.007);
  d.rod(elbow,fork,.007,0x805636,'wood',6,.0055);
  const bud=[x+.22*s,height-.13+.11*a,z+.51*s];
  d.rod(fork,bud,.0055,0x926f3e,'wood',5,.004);
  const tip=[x+s*.32,height+.026+.12*a,z+.46*s];
  d.rod(bud,tip,.004,0xa6833a,'wood',4,.002);
  d.pipe([fork,[x+.054-.006*a,(peduncle[1]+fork[1])*.5,z+s*.468],peduncle],.0029,0xa98c3d,'wood',5,3);
  const spur=[x+.29*s,height+.106,z+s*.31];
  d.rod(elbow,spur,.006,0x8f7036,'wood',4,.003);
  sprout?.(bud,tip,spur,s);
  // A thin, tapering coil starts at the live spur, clear of the fruit.
  const curl=[elbow];
  for(let j=0;j<11;j++){
    const angle=j*1.06+a, radius=.047-.003*j;
    curl.push([elbow[0]-.033*s*j+radius*Math.sin(angle),
      elbow[1]-.014*j+radius*Math.cos(angle),elbow[2]+.018*j*s]);
  }
  d.pipe(curl,.0017,0xae933e,'leaf',3,10);
  return peduncle;
}

export function frame(d,x,y,z,rot,edge) {
  const c=Math.cos(rot),sn=Math.sin(rot);
  const at=(u,h,t)=>[x+u*c+t*sn,y+h,z+t*c-u*sn];
  const timber=(u,h,t,w,a,b,col,surface='wood')=>d.box(...at(u,h,t),w,a,b,col,surface,0,rot);
  // Use short stays to angle the sunward shutter of each upper stair
  // room. The taller house has a deeper pair above the gallery.
  const stair=y===5.55 && Math.abs(z+7.91)<.01;
  const upper=y===8.75 && Math.abs(z+17.89)<.01;
  for(const s of sides){
    timber(s*.625,0,.089,.051,2.096,.126,0x73543a);
    timber(0,s*.991,.089,1.2,.115,.126,0x73543a);
    const turn=stair && s<0?.47:upper?(s<0?.83:.32):0;
    const yaw=rot-s*turn, cs=Math.cos(turn), ss=s*Math.sin(turn);
    // Pin 8 mm proud of the casing. Closed, the stiles clear it by
    // 10.5 mm and the two leaves have a 2 mm meeting joint.
    const pin=.16;
    const point=(u,h,t)=>{
      const a=u-s*.632,b=t-pin;
      return at(s*.632+cs*a-ss*b,h,pin+ss*a+cs*b);
    };
    const leaf=(u,h,t,w,a,b,col,surface='metal')=>d.box(...point(u,h,t),w,a,b,col,surface,0,yaw);
    // Each 602 mm leaf has a boarded field between two full-height
    // stiles. Butt the edges together so each end has one exposed face.
    const width=.602, stile=.037, field=width-2*stile;
    edge('shutter',...point(s*.962,0,.138),field,1.892,.031,yaw);
    for(let k=-2;k<=2;k++) {
      const color=Math.sin(x+2*z+3.71*k+s)>0 ? 0x657462 : 0x556456;
      const board=new THREE.PlaneGeometry(.103,1.89).rotateY(yaw);
      // Saw a separate strip for each board. A world projection repeated
      // a pale diagonal check at eye level on neighbouring shutters.
      const start=13.57*x+7.07*y+11.33*z+s*3.17+k*1.517;
      const u=.46+.41*Math.sin(start), v=.49+.413*Math.sin(start*2.73);
      const uv=board.attributes.uv;
      for(let j=0;j<uv.count;j++)
        uv.setXY(j,u+(uv.getX(j)-.5)*.103/1.72,v+(uv.getY(j)-.5)*1.89/2.24);
      board.userData.detailUV=true;
      d.add(board.translate(...point(s*.962+k*.106,0,.155)),color,'wood');
    }
    for(const t of sides) {
      // A 4 mm strap bears on both stiles and runs back to the pintle.
      leaf(s*.939,t*.62,.1595,.614,.028,.004,0x34332d);
      leaf(s*(.962+t*(field+stile)/2),0,.14,stile,1.892,.035,0x475645,'wood');
      timber(s*.632,t*.62,.15,.035,.056,.014,0x34332d,'metal');
      timber(s*.632,t*.62,pin,.018,.067,.022,0x34332d,'metal');
    }
    if(turn) {
      d.rod(at(s*.943,-.917,-.005),point(s*1.192,-.917,.128),.007,0x403b35,'metal',6);
    } else {
      // Turn the bottom stay over the shutter to keep it open in wind.
      timber(s*1.178,-.954,.086,.012,.014,.184,0x4b392c,'metal');
      timber(s*1.178,-.929,.174,.017,.072,.008,0x4b392c,'metal');
    }
  }
  timber(0,1.175,.102,1.543,.045,.229,0xe1c796,'stone');
  timber(0,-1.178,.119,1.446,.051,.243,0xc19d68,'stone');
  return stair || upper;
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

const joistPitch=2.44;

export function cellar(d) {
  // Regularly spaced joists, with corbels beneath the bearing points.
  // Tops of the lamps and the clearance between the exits stay visible.
  for(let i=-4;i<=4;i++) {
    const x=i*joistPitch;
    d.box(x,2.582,-13,.224,.205,6.94,0x68432b,'wood');
    for(const s of sides){
      const z=-13+s*3.29;
      d.box(x,2.54,z,.246,.238,.099,iron,'metal');
      d.box(x,2.428,z,.191,.035,.202,brass,'metal');
    }
  }
  for(const s of sides){
    const x=s*7.8;
    for(const z of [-9.52,-16.48]) {
      for(const [h,w] of [[.14,1.28],[.32,1.25],[2.24,1.23],[2.41,1.38]])
        d.box(x,h,z,w,.122,w-.13,0xa09170,'stone');
      for(const t of sides)
        d.box(x+t*.443,1.29,z,.16,1.81,1.065,0xc4b089,'stone');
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
    d.pipe([[u,2.85,-17.89],[u,7.59,-17.89],[u,8.29,-17.549],[u,8.78,-17.549]],.047,0x855231,'metal',8,11);
    for(let j=0;j<4;j++) d.rod([u,3.25+j*1.44,-17.89],[u,3.283+j*1.44,-17.89],.053,brass,'metal',8);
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

// Rounded pelargonium leaves and cupped florets on a common stalk.
// The existing two-sided leaf batch also catches the underside of each
// head as a player passes below the sill.
export function geranium(d,root,tip,tint,yaw) {
  d.rod(root,tip,.006,0x61702a,'leaf',4,.003);
  const [x,y,z]=tip, seed=x*7.39+z*27.61+y*17;
  const xyz=[], rgb=[], indices=[];
  const point=(x,y,z,c,s)=>{
    xyz.push(x,y,z);
    rgb.push(c.r*s,c.g*s,c.b*s);
  };
  // Each fan starts at the stalk. Lift alternate blades and let the
  // long outer ones turn down over the lip of the planter.
  for(let j=0;j<6;j++){
    const a=seed+2.4*j, t=.14+j*.091, c=Math.cos(a), s=Math.sin(a);
    const p=root.map((v,i)=>v+(tip[i]-v)*t);
    const k=xyz.length/3, size=.13+.031*Math.sin(a*3.72);
    const leaf=new THREE.Color([0x405820,0x63702a,0x466322,0x718138][j%4]);
    const lift=(j%2?.05:-.006)+.04*Math.sin(j*seed);
    point(...p,leaf,.39);
    point(p[0]+c*size*.54,p[1]+lift,p[2]+s*size*.54,leaf,.9);
    for(let i=0;i<7;i++) {
      const turn=(i-3)*.81;
      const u=size*(.52+.51*Math.cos(turn)), w=.431*size*Math.sin(turn);
      point(p[0]+c*u+w*s,p[1]+lift-.021-.063*u+.019*(i%2),p[2]+s*u-c*w,leaf,i%2?1.07:.73);
    }
    for(let i=0;i<8;i++)indices.push(k+1,k+(i?1+i:0),k+(i===7?0:2+i));
  }
  const petal=new THREE.Color(tint), throat=petal.clone().lerp(new THREE.Color(0xffefbb),.41);
  for(let j=0;j<5;j++) {
    const a=seed+2.41*j;
    const u=.039*Math.cos(a), v=.039*Math.sin(a);
    const size=.026+.007*Math.sin(51*a);
    const k=xyz.length/3, face=yaw+.53*Math.cos(a), tilt=.73+.61*Math.sin(a);
    const c=Math.cos(face),s=Math.sin(face),b=-Math.sin(tilt),h=Math.cos(tilt);
    // The pale centre of each little flower faces a different direction.
    const cx=x+u*c+v*s*b,cy=y+v*h,cz=z-u*s+v*c*b;
    point(cx,cy,cz,throat,.98);
    for(let i=0;i<15;i++) {
      const t=i*pi*2/15+a;
      const r=i%3?size:.49*size;
      const m=r*Math.cos(t), n=r*Math.sin(t);
      const ahead=.006+.14*n;
      point(cx+m*c+(n*b+ahead*h)*s,cy+n*h-ahead*b,cz-m*s+(n*b+ahead*h)*c,
        petal,.82+.19*Math.sin(a+i*.53));
      indices.push(k,k+i+1,k+(i+1)%15+1);
    }
    // Join the five heads with split green bracts. Their tips tuck
    // directly inside the pale centre, including on the reverse side.
    const green=new THREE.Color(0x667632);
    point(x-.004*c,y,z+.004*s,green,.42);
    point(x+.004*c,y,z-.004*s,green,.76);
    point(cx,cy,cz,green,.87);
    indices.push(k+16,k+17,k+18);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  d.add(g,0xffffff,'leaf');
}

export function flowerBox(d,x,y,z,rot) {
  const sn=Math.sin(rot), cs=Math.cos(rot);
  const xyz=(u,h,t)=>[x+u*cs+t*sn,y+h,z+t*cs-u*sn];
  const scarlet=Math.sin(x*4+z)>0;
  // Lift-out trough. Leave both ends inside the hinge line so the
  // gardener can lift it out of the brackets for winter storage.
  d.box(...xyz(0,-.946,.304),1.202,.206,.27,0x98472b,'stone',0,rot);
  d.box(...xyz(0,-.85,.304),1.238,.064,.289,0xca6636,'stone',0,rot);
  d.box(...xyz(0,-.817,.304),1.175,.006,.231,0x4d3922,'stone',0,rot);
  for(const s of sides) {
    // A 5 mm strap lands in the sill and turns up at the outer edge.
    // Leave 2 mm in front of the pot and finish 7 mm below its lip.
    d.box(...xyz(s*.511,-1.0515,.3665),.032,.005,.159,iron,'metal',0,rot);
    d.box(...xyz(s*.511,-.969,.4435),.032,.16,.005,iron,'metal',0,rot);
  }
  const k=x*3+y+z*4;
  for(let i=0;i<7;i++) {
    const u=(i-3)*.172;
    const h=-.574+.074*Math.sin(k+2.341*i);
    const bloom=i%3===0 ? 0xffdcaa : scarlet?0xdf2831:0xff6c95;
    const stem=xyz(u+.044*Math.sin(u*39+k),h,.39+.073*Math.cos(k*9+i*14));
    geranium(d,xyz(u,-.82,.295),stem,bloom,rot);
  }
}

// The tall house has shallow dressed corners in the limework. Each
// bed wraps the arris and the longer tail changes sides every course.
// The shorter towers flanking the press have plain rendered returns.
function cornerBeds(d,x,z,h) {
  const count=46, pitch=(h-.455-.32)/count;
  for(const s of sides)for(const t of sides) {
    for(let j=0;j<count;j++) {
      const y=.32+(j+.5)*pitch;
      if(t<0 && y<7.88) continue; // Hidden by the rear retaining wall.
      const phase=3.455*j+s*2.1+1.38*t+x;
      const reach=(j%2?.464:.288)+.026*Math.cos(phase);
      const tail=(j%2?.288:.464)+.021*Math.sin(phase);
      const colour=[0xcab89c,0xc5b295,0xd1c1a9,0xc6b79e][j%4];
      const depth=.018+.002*Math.sin(phase);
      d.box(x+s*(2.5+depth-reach/2),y,z+t*(2.5+depth/2),reach,pitch-.008,depth,colour,'stone');
      if(x*s>0 || y>9.19) {
        const run=tail-depth;
        d.box(x+s*(2.5+depth/2),y,z+t*(2.5-run/2),depth,pitch-.008,run,colour,'stone');
      }
    }
  }
}

// A folded zinc gutter turns the four hips with mitred corners. Both
// halves fall 1 in 500 from the far side to one pipe beside the shutters.
function towerGutter(d,x,z,h) {
  const rear=z < -18;
  const face=rear?1:-1, outlet=Math.sign(x)*(rear?-1.63:1.637);
  const half=3.009;
  const rim=[[outlet,half],[half,half],[half,-half],[-outlet,-half],
    [-half,-half],[-half,half],[outlet,half]];
  // Outer shell only. All playable eyes are below the eave.
  const profile=[[-.061,0],[-.061,-.039],[-.042,-.078],[0,-.092],
    [.041,-.078],[.061,-.041],[.061,-.01],[.067,-.009],[.067,0]];
  const pos=[],indices=[], m=profile.length;
  let travelled=0;
  for(let i=0;i<rim.length;i++) {
    const [u,v]=rim[i];
    if(i) travelled+=Math.hypot(u-rim[i-1][0],v-rim[i-1][1]);
    const height=h-.044+.002*Math.min(travelled,8*half-travelled);
    for(let j=0;j<m;j++) {
      const [r,a]=profile[j];
      pos.push(x+u+(Math.abs(u)===half?Math.sign(u)*r:0),height+a,z+face*(v+Math.sign(v)*r));
      if(i && j) {
        const k=i*m+j;
        if(face<0) indices.push(k-m-1,k-m,k,k-m-1,k,k-1);
        else indices.push(k-m-1,k,k-m,k-m-1,k-1,k);
      }
    }
  }
  const trough=new THREE.BufferGeometry();
  trough.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  trough.setIndex(indices);
  trough.computeVertexNormals();
  d.add(trough,0x625951,'metal');
  // Turn in below the cornice, then descend through a cast iron shoe
  // into the paving. Clips meet the wall and the back of the pipe.
  const at=(y,r=2.584)=>[x+outlet,y,z+face*r];
  const metal=[d.rod(at(h-.106,half),at(h-.216,half),.066,0x675849,'metal',10,.046),
    d.pipe([at(h-.199,half),at(h-.51,half),at(h-.57,half-.047),
      at(h-.861,2.62),at(h-.931),at(h-1.02)],.042,0x695749,'metal',8,10),
    d.rod(at(h-1.006),at(.431),.042,0x72604c,'metal',10),
    d.rod(at(.486),at(0),.052,0x4a403b,'metal',10),
    d.rod(at(.522),at(.432),.059,0x51473e,'metal',10)];
  const clips=Math.ceil((h-1.89)/1.92);
  for(let i=0;i<=clips;i++) {
    const y=.756+i*(h-1.89)/clips;
    d.rod(at(y,2.49),at(y,2.546),.01,0x493e36,'metal',5);
    d.rod(at(y-.012),at(y+.012),.047,0x473f36,'metal',8);
  }
  solidParts(d.level,'metal',metal);
}

export function turret(d,x,z,h) {
  if(z < -18)cornerBeds(d,x,z,h);
  towerGutter(d,x,z,h);
  // The pitched margins of the roof flashings follow the four hips.
  for(const s of sides)for(const t of sides) {
    d.rod([x+s*3,h,z+t*3],[x+s*.451,h+4.96,z+t*.451],.068,0x635339,'metal',6,.041);
  }
  // One set of brackets per face, independent of the corner stones.
  for(const s of sides) for(const u of [-1.8,-.9,0,.9,1.8]) {
    d.box(x+s*2.661,h-.58,z+u,.371,.284,.154,0xab773e,'wood',0,0,0,s*.35);
    d.box(x+u,h-.58,z+s*2.661,.154,.284,.371,0xab773e,'wood',0,0,-s*.35);
  }
  d.box(x,h-.088,z,5.913,.114,5.913,0x694835,'wood');
  d.box(x,h+4.925,z,.962,.19,.962,0xb88846,'metal');
}

export function galleryFloor(d) {
  // Alternate two-bay lengths over the cellar joists. End joints and
  // both pairs of fixing heads sit over the same timber below the deck.
  const pitch=.278;
  for(let j=0;j<24;j++) {
    const z=-13+(j-12)*pitch;
    const edges=[-10.98];
    for(let k=-4+j%2;k<=4;k+=2)edges.push(k*joistPitch);
    edges.push(10.98);
    const rows=[z,z+.0035,z+pitch-.0035,z+pitch];
    for(let k=1;k<edges.length;k++) {
      const a=edges[k-1], b=edges[k], cols=[a,a+.004,b-.004,b];
      const age=.72+.21*Math.sin(k*12.37+j*23.24);
      // A shallow eased edge meets the next board. Exposed slivers
      // of dark subfloor used to flicker at oblique viewing angles.
      const plank=new THREE.PlaneGeometry(1,1,3,3);
      const {position,uv}=plank.attributes, tint=[];
      plank.userData.detailUV=true;
      for(let n=0;n<16;n++) {
        const u=n%4,v=Math.floor(n/4),edge=u===0||u===3||v===0||v===3;
        position.setXYZ(n,cols[u],edge?3.0038:3.0045,rows[v]);
        uv.setXY(n,j*.233+(rows[v]-z)*.75,(cols[u]-a)/1.65+.31*k);
        const wear=age*(edge?.32:.94)*(.91+.09*Math.cos(n+j));
        tint.push(wear,wear,wear);
      }
      plank.computeVertexNormals();
      plank.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
      d.add(plank,0xba9170,'wood');
      if(k>1) for(const s of sides) for(const t of sides) {
        const cap=new THREE.ConeGeometry(.0048,.0014,7,1,true);
        d.add(cap.translate(a+.058*s,3.00505,z+pitch*.5+t*.082),iron,'metal');
      }
    }
  }
  for(const s of sides){
    d.box(10.82*s,3.009,-13,.28,.018,6.64,0x916138,'wood');
    d.box(10.671*s,3.016,-13,.032,.013,6.64,brass,'metal');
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

// Removable 475 mm panels across the wash channel. The pail rests on
// the transverse ribs. The long slots lie across the cart's travel.
export function drainage(d) {
  const pitch=.475/15;
  for(const s of sides){
    for(let i=0;i<(s<0?7:5);i++) {
      const x=4+s*(i+.5)*.475;
      d.add(new THREE.PlaneGeometry(.475,.247).rotateX(-pi/2).translate(x,.001,drainZ),0x221d19,'metal');
      for(const a of sides)
        d.box(x,grateTop/2,drainZ+.116*a,.473,grateTop,.015,0x897f72,'metal');
      for(let j=-7;j<=7;j++){
        const bar=d.box(x+j*pitch,grateTop/2,drainZ,.02,grateTop,.217,
          j%2?0x786c61:0x82776b,'metal');
        // Keep the two sides and top. The rails enclose both ends and
        // the paving hides the underside. Leave the shared box intact.
        bar.setIndex(new THREE.BufferAttribute(bar.index.array.subarray(0,18),1));
      }
    }
  }
}

// The skyline is beyond all playable ground. Keep the village on the
// eastern hillside, varying the scale and depth of the other terraces.
// World space gives the near walls and trees parallax against the ridge.
export function valley(level) {
  const xyz=[], uv=[], indices=[];
  const count=128, map=level.valleyAtlas;
  for(let i=0;i<=count;i++){
    const t=i/count, a=(t-.5)*2*pi-.13;
    // A constant radius and height keep the horizon, roofs and window
    // courses straight as the camera turns. The western crop uses the
    // upper mountains only, above the village on the return.
    const x=94*Math.cos(a), z=94*Math.sin(a);
    const u=t<.3125 ? .5-1.6*t : t>.6875 ? .5+1.6*(1-t) : (t-.3125)/.375;
    const west=THREE.MathUtils.smoothstep(Math.abs(t-.5),.21,.39);
    const bottom=map ? .435*west:0;
    const top=map ? .70:1;
    xyz.push(x,-5,z, x,map ? 40.5-18*west : 21+Math.cos(a*33),z);
    uv.push(u,bottom,u,top);
    if(i) {
      const k=i*2;
      indices.push(k-2,k,k-1,k-1,k,k+1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({map:map ?? null, alphaTest:.43,side:THREE.FrontSide});
  if(!map) mat.color.setHex(0x657451);
  const horizon=new THREE.Mesh(g,mat);
  horizon.name='estateHorizon';
  horizon.matrixAutoUpdate=false;
  horizon.renderOrder=5; // Let the opaque courtyard reject hidden sky pixels.
  level.valleyLight = map ? mat.color : null;
  level.group.add(horizon);
}
