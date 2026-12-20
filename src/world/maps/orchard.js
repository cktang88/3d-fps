import { PAVING_WIDTH } from '../Paving.js';
// Orchard • slate towers and a working vineyard on a hillside.
import * as THREE from 'three';
import { runNow } from '../../core/TaskBudget.js';
import { archBlock } from './OrchardAshlar.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { DetailLayer } from '../DetailLayer.js';
import { foliage } from './OrchardFoliage.js';
import { cellarStore, serviceDoor } from './OrchardCellar.js';
import { orchardStairs, terrace } from './OrchardGallery.js';
import { estatePrint } from './OrchardLabels.js';
import { pressDrive } from './OrchardPress.js';
import { wineBottles, setTastingBench } from './OrchardTasting.js';
import { cask, cooperedOak } from './OrchardCask.js';
import { oliveBark, oliveTree } from './OrchardOlive.js';
import { fruitMaterial } from './OrchardFruit.js';
import { hangingBunch, wineBunch } from './OrchardGrapes.js';
import { cooperage } from './OrchardCooperage.js';
import { estateJoinery, vent } from './OrchardJoinery.js';
import { estate } from './OrchardEstate.js';
import { patina } from './OrchardPatina.js';
import { masonry, glazing } from './OrchardMasonry.js';
import {
  archTrim, cane, cellar, drainage, flowerBox, frame, galleryFloor,
  press, runner, tasting, trellis, turret, understory, valley,
} from './OrchardDetail.js';

const v = (x,y,z) => new THREE.Vector3(x,y,z);
const S = [-1,1], P = Math.PI;
const trim = { nav:false, map:false, collide:false, cast:false };

const towers = [[13,-5.4,8.4],[8,-20.4,13.6]];

export function build(l) {
  runNow(buildSteps(l));
}

export function* buildSteps(l) {
  const detail=new DetailLayer(l);
  const glass=glazing(l,true);
  glass.name='shutter';
  const pane=glazing(l);
  let seed=338390679; // Estate layout seed after the legacy canvas atlas.
  const rand = () => (seed=seed*16807%2147483647)/2147483647;
  const leaf=foliage(l,detail), print=estatePrint(l);
  const b=l.box.bind(l), c=l.cyl.bind(l);
  const edge=(m,x,y,z,w,h,d,r=0)=>b(m,x,y,z,w,h,d,{...trim,rot:r});
  // Weld the unit templates before projection replaces their seam UVs.
  const units = [0,1,2].map(i=>mergeVertices(new THREE.IcosahedronGeometry(1,i).deleteAttribute('uv')));
  const sphere=(mat,x,y,z,w,h=w,d=w,n=0)=>l.mesh(mat,units[n].clone().scale(w,h,d).translate(x,y,z),{worldUV:1,cast:false});
  const stone='chalk', slate='slate', wood='woodDark', metal='metalDark', green='ivy';
  for (const [name,base,col] of [
    [stone,'concrete',0xffe1ab],[slate,'tiles',0x395068],[green,'wornPlaster',0x386322],
    ['moss','ground',0x829449],['shutter','wood',0x738775],
  ]) {
    const src=l.mats.get(base), mat=src.clone();
    mat.name=name; mat.color.setHex(col); delete mat.userData.unify;
    l.mats.mats[name]=mat; l.mats.surfaceOf.set(mat,l.mats.surface(src));
    l.mats.applyUnify(mat,{wet:0.1,grime:0.27,sat:1,contact:0.71,streaks:0.23});
  }
  masonry(l);
  if(l.timberColor) {
    const timber=l.mats.get('wood');
    timber.map=l.timberColor;
    timber.normalMap=l.timberNormal;
    timber.roughnessMap=l.timberRoughness;
  }
  l.mats.get('planks').color.setHex(0xf7dfbe);
  function low(x,z,w,d,h,m='concreteDirty',plinth=.32,{solidTrim=false,planted=false}={}) {
    b(m,x,h/2,z,w,h,d,{uv:2.2});
    const finish=solidTrim?{...trim,collide:true}:trim;
    const earth=h+.04;
    if(planted) {
      // Return the coping around the earth. The original outside bounds,
      // curb height, movement box and navigation footprint stay fixed.
      const lip=.136, clear=d+.13-2*lip;
      for(const side of S){
        b(stone,x,h,z+side*(d+.13-lip)/2,w+.13,.16,lip,finish);
        b(stone,x+side*(w+.13-lip)/2,h,z,lip,.16,clear,finish);
      }
      const soil=new THREE.PlaneGeometry(w+.134-2*lip,clear+.004)
        .rotateX(-P/2).translate(x,earth,z);
      l.mesh('ground',soil,{worldUV:1.65,cast:false});
    } else b(stone,x,h,z,w+0.13,0.16,d+0.13,finish);
    b('concreteWall',x,plinth/2,z,w+0.07,plinth,d+0.07,finish);
    l.blob(x,z,w+1.35,d+1.35);
    if(planted)return earth;
  }
  function lantern(x,y,z) {
    // Frosted panes reflect the sky. Exterior lamps stay unlit in daylight.
    const glass=new THREE.BoxGeometry(.148,.25,.148,2,4,2);
    const p=glass.attributes.position, tint=[];
    for(let i=0;i<p.count;i++) {
      const h=p.getY(i), radius=Math.hypot(p.getX(i),p.getZ(i));
      const haze=.61+.29*Math.exp(-55*(radius-.074)-146*(h+.021)**2)+.57*h;
      tint.push(haze,haze*.935,haze*.823);
    }
    glass.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
    detail.add(glass.translate(x,y,z),0xffffff,'paint');
    for(const s of S){
      edge(metal,x,y+s*.131,z,.181,.014,.181);
      for(const t of S)edge(metal,x+s*.076,y,z+t*.076,.008,.256,.008);
      const hood=new THREE.CylinderGeometry(s>0?.033:.135,s>0?.138:.042,.096,4).rotateY(P/4);
      detail.add(hood.translate(x,y+s*.19,z),0x635342,'metal');
    }
    detail.rod([x,y+.23,z],[x,y+.27,z],.009,0x423c37,'metal',8);
  }
  function cypress(x,z,h,base=0,potted=base>0) {
    const phase=x*3.83+z*1.37;
    h*=1+.033*Math.sin(phase*1.83);
    if(potted) {
      // Compact potted trees stand on the broad gate piers. Only the
      // tall cypresses outside the wall are planted in open ground.
      const pot=new THREE.LatheGeometry([[.27,0],[.295,.03],[.34,.444],
        [.388,.461],[.388,.523],[.336,.525],[.336,.468]]
        .map(p=>new THREE.Vector2(...p)),14);
      detail.add(pot.translate(x,base-.009,z),0x985436,'stone');
      detail.rod([x,base+.441,z],[x,base+.469,z],.34,0x4a3522,'stone',14);
      base+=.432;
    }
    const girth=Math.min(.15,(potted ? .0094 : .015)*h);
    const trunk=c(wood,v(x,base,z),v(x,base+h*.92,z),girth,8,{r2:girth*.16});
    trunk.userData.cypressTop=base+h;
    leaf.cypress(x,z,h,base,phase,potted);
  }
  const bark=oliveBark(l);
  function olive(x,z) {
    const soil=low(x,z,2.25,2.25,.76,'concreteDirty',.32,{planted:true});
    l.game.physics.addStaticBox(v(x+0.08,1.6,z),v(0.17,0.85,0.17),null,{surface:'wood'});
    const tips=[];
    for(let j=0;j<10;j++) {
      const a=j*2.4, r=0.55+rand()*1.26;
      const p=v(x+Math.sin(a)*r,4.44-r*0.5+rand(),z+Math.cos(a)*r);
      tips.push(p);
    }
    oliveTree(l,bark,x,z,tips,leaf.olive);
    for(let j=0;j<6;j++) leaf(x+0.66*Math.sin(j),0.9,z+0.66*Math.cos(j),0.9,0.68,1,j,false,false,soil);
    l.blob(x,z,6,6);
  }
  function barrel(x,z,y=0) {
    cask(detail,x,y,z);
    // Keep the original standing and navigation envelope. Firing through
    // it tests the narrower shoulders and the metal hoops separately.
    const body=new THREE.CylinderGeometry(.46,.46,1.13,10).translate(x,y+.565,z);
    l.game.physics.addTrimesh(new THREE.Mesh(body),{surface:'wood',clip:true});
    l.navGeos.push(body);
    l.blob(x,z,1.75,1.75,0,y+0.01);
  }
  const counter=[];
  const bottle=wineBottles(l,detail,glass,print,counter);
  yield;
  // A little of the powdery blue bloom rubs off the ripe skins. Project
  // each berry onto a 32 px swatch, darkening the side against the stalk.
  const pigment=[
    [58,53,76],[72,61,83],[66,63,88],[94,71,83],
    [65,59,79],[90,53,73],[83,72,94],[110,64,78],
    [84,51,70],[113,62,68],[90,48,65],[134,75,77],
    [144,149,70],[165,164,75],[128,145,64],[171,164,97],
  ];
  const skin=new Uint8ClampedArray(128*128*4);
  for(let i=0;i<skin.length/4;i++){
    const x=i%128,y=i>>7,u=x%32,v=y%32;
    const tile=(x>>5)+4*(y>>5), rgb=pigment[tile];
    const noise=Math.sin(i*31.713)*43758.545;
    const grain=noise-Math.floor(noise);
    const bloom=6+28*grain*grain+7*Math.cos(y*.32+2*Math.sin(.37*x))*Math.sin(.4*y-.29*x);
    // Tiny brown blossom scars at different positions on the outer skins.
    const scar=(u-16-6*Math.sin(tile*9))**2+(v-20-4*Math.cos(tile*7))**2;
    const light=.56+.023*v-.001*(u-16)**2;
    for(let k=0;k<3;k++)skin[4*i+k]=scar<1.4 ? 59-11*k :
      rgb[k]*light+(1+.11*k)*bloom+(scar<3.5?28:0);
    // Store rubbed patches in the otherwise unused alpha channel. The
    // lobes survive minification while the finest specks average away.
    const rubbed=Math.sin(x*.31+y*.43+tile)+.62*Math.sin(y*.23-x*.51);
    skin[4*i+3]=scar<3.5 ? 0 : 107+78*rubbed+97*(grain-.42);
  }
  const skins=new THREE.DataTexture(new Uint8Array(skin.buffer),128,128);
  skins.colorSpace=THREE.SRGBColorSpace;
  skins.minFilter=THREE.LinearMipmapLinearFilter;
  skins.magFilter=THREE.LinearFilter;
  skins.generateMipmaps=true;
  skins.needsUpdate=true;
  const fruit=fruitMaterial(skins);
  function vine(x,z,n,height=2.24,white=false) {
    const soil=low(x,z,n,1.02,.65,'concreteDirty',.32,{planted:true});
    understory(detail,x,z,n);
    trellis(detail,x,z,n,height);
    for(let j=0;j<n;j++){
      const xx=x-n/2+j+0.5;
      const sway=Math.sin(xx*9.1+z*1.1);
      leaf(xx,height-.045,z,1.42,.94-.21*sway,j%2,.2+.43*sway,true);
      leaf(xx,.65,z,1.23,.65,0,.5,false,false,soil);
      for (const s of S) {
        // The same cultivar grows on both sides of a trained cane.
        const bunch=wineBunch(xx*4.51+z*3.04+s*1.25,white);
        const stem=cane(detail,xx,z,height,s,rand(),bunch.mass,leaf.spur);
        hangingBunch(l,detail,fruit,bunch,stem);
      }
    }
  }
  function window(x,y,z,rot=0) {
    const part=(m,u,h,t,w,a,d)=>edge(m,x+u*Math.cos(rot)+t*Math.sin(rot),y+h,z+t*Math.cos(rot)-u*Math.sin(rot),w,a,d,rot);
    // The glass sits behind the edges of the stone jamb and the timber
    // lining. The back of the reveal stays dark if the pane is broken.
    part(wood,0,0,.021,1.209,1.886,.046);
    const stayed=frame(detail,x,y,z,rot,edge);
    if (!stayed && y>3 && y<6 && Math.sin(x*2.71+z*1.23)>.05) flowerBox(detail,x,y,z,rot);
    // Keep local coordinates for the slight warp of each pane.
    const glazing=part(pane,0,0,.058,1.2,1.87,.024);
    // The timber hides all four edges. Leave the two parallel faces so
    // both break together and the narrow ends cannot be targeted.
    glazing.setIndex(new THREE.BufferAttribute(glazing.index.array.subarray(24),1));
    const {uv,position}=glazing.attributes;
    for(let i=0;i<uv.count;i++) {
      const u=(position.getX(i)-x)*Math.cos(rot)-(position.getZ(i)-z)*Math.sin(rot);
      uv.setXY(i,u,position.getY(i)-y);
    }
    for(let k=-1;k<=1;k++)part(wood,0,k*.468,.075,1.2,.018,.022);
    // The vertical mullion projects beyond the crossing glazing bars.
    part(wood,0,0,.078,.036,1.87,.039);
    for(const s of S){
      part(stone,s*.666,0,.047,.092,2.096,.139);
      part(stone,0,s*1.101,s>0?.079:.145,1.498,.106,s>0?.197:.317);
    }
  }
  function tower(x,z,h) {
    low(x,z,5,5,h,'plasterWhite');
    turret(detail,x,z,h);
    for(const s of S) {
      for(const y of [2.35,5.55,8.75,11.95]) if(y<h-1.2){
        // Keep shutters clear of the chateau and the west court return.
        if(z>-18 || s>0 || y>9.2) {
          const shift=z>-18 && x<0 && s>0 && y<3 ? .93 : 0;
          // The bridge pier blocks the lower bay of the two rear towers.
          // A shuttered air inlet, offset into the open return, serves
          // the store without swinging a full pair of shutters into it.
          if(z<-18&&s>0&&y<3) vent(detail,x+Math.sign(x)*1.329,z+2.51,0,.846,1.765,0x375347);
          else window(x+shift,y,z+s*2.51,s>0?0:P);
        }
        if(x*s>0 || y>9.2) window(x+s*2.51,y,z,P*s/2);
      }
    }
    edge(stone,x,h-0.32,z,5.65,0.27,5.65);
    const roof=new THREE.CylinderGeometry(0.64,4.21,4.96,4).rotateY(P/4).translate(x,h+2.48,z);
    l.mesh(slate,roof,{worldUV:1.88});
    // A rolled zinc cap seals the four hip joints at the summit.
    detail.add(new THREE.CylinderGeometry(.074,.742,.167,4).rotateY(P/4).translate(x,h+5.003,z),0x655e55,'metal');
    detail.rod([x,h+5.077,z],[x,h+5.487,z],.042,0x6b6255,'metal',8,.014);
    detail.add(new THREE.IcosahedronGeometry(.073,1).translate(x,h+5.203,z),0x776650,'metal');
  }
  function arch(x,z,y=0,open=true,facing=0) {
    if(!open) archTrim(detail,x,z,facing);
    for(const s of S) {
      // The upper piers start inside their plinths above the parapet.
      b(stone,x+s*2.13,y+1.38,z,0.58,2.76,0.72,{render:y===0});
      if(y>0) b(stone,x+s*2.13,y+1.44,z,.58,2.64,.72,{...trim,cast:true});
      for(const h of [.21,2.62])edge(h<1?'concreteWall':'chalk',x+s*2.13,y+h,z,.687,h<1?.288:.145,.828);
    }
    for(let i=0;i<15;i++){
      // Adjacent stones share a radial joint. Keep the original rectangular
      // collision proxy, including the deeper central keystone.
      const proxy=new THREE.BoxGeometry(i===7?.78:.58,.44,.78)
        .translate(2.13,0,0).rotateZ((i+.5)*P/15).translate(x,y+2.67,z);
      const g=archBlock(detail,{x,spring:y+2.67,z,i,facing});
      l.mesh('chalk',g,{worldUV:1.1});
      l.game.physics.addTrimesh(new THREE.Mesh(proxy),{surface:'concrete'});
    }
    if (y===0 && open) l.doors.push({name:'Orchard arch',x,z,nx:0,nz:1,w:3.68,y0:y,top:2.67});
  }
  l.bounds=34;
  l.indoorVolumes=[]; l.doors=[];
  yield;
  // One continuous collider under two adjoining surfaces. The soil
  // and the opening in the paving use the exact same boundary.
  b('paving',0,-0.25,0,67,0.5,47,{map:false,baseGround:true,render:false});
  const patch=(x,z0,z1)=>new THREE.Shape([
    new THREE.Vector2(-x,-z0),new THREE.Vector2(x,-z0),
    new THREE.Vector2(x,-z1),new THREE.Vector2(-x,-z1),
  ]);
  const paving=patch(33.5,-23.5,23.5), vineyard=patch(22.5,7.3,22.7);
  paving.holes.push(vineyard);
  l.mesh('paving',new THREE.ShapeGeometry(paving).rotateX(-P/2),{worldUV:PAVING_WIDTH});
  l.mesh('ground',new THREE.ShapeGeometry(vineyard).rotateX(-P/2),{worldUV:2,cast:false});
  for(const s of S){
    yield;
    low(s*33.35,0,0.7,46,5.8,'concreteDirty',.30);
    if(s<0)low(0,-23.35,66,.7,7.8,'concreteDirty',.28);
    else low(-14.42,23.35,37.16,.7,5.6,'concreteDirty',.28);
    // The cut corners are planted above the retaining walls.
    for(const t of S) {
      b('concreteDirty',30.44*s,3,20.44*t,17.2,6,10.28,{rot:s*t*P/4});
      const angle=s*t*P/4;
      for(const h of [0.43,4.29,5.78])edge(stone,s*26.78,h,t*16.78,17.14,0.21,0.22,angle);
      for(let i=-3;i<=3;i++){
        const x=s*(26.76+1.81*i), z=t*(16.76-1.81*i);
        edge(stone,x,3,z,0.34,6.08,0.29,angle);
        edge('concreteWall',x,4.05,z,0.52,0.28,0.36,angle);
        leaf(x,5.4,z,3.92,2.31,(i+3)%2,angle);
        leaf(x,4.22,z,1.09,1.74,0,angle);
      }
      // The lower ranges occupy the old corner planting line. Keep
      // their slate clear and root these trees in the raised earthwork.
      for(const [x,z] of [[23,23],[26.34,20.89],[30.05,21.57],[35.41,16.71]])
        cypress(s*x,t*z,2.44+rand()*2.56,5.982,false);
    }
    // Rear wall of the old cellar buildings visible from the stair landings.
    edge(stone,s*15.72,2.94,-22.98,10.28,0.28,0.51);
    edge(stone,s*15.72,6.58,-22.98,10.28,0.27,0.37);
    for(let i=0;i<3;i++){
      const x=s*(12.3+i*3.42);
      window(x,4.75,-22.97);
      leaf(x,7.63,-22.99,3.91,1.86,0);
    }
    // Everyone starts under one timber roof, with a clear floor between
    // the two rows. Aim each start through the nearer carriage entrance.
    for(const z of [-2.55,-.85,.85,2.55]) {
      for(const x of [31.78,30.04]) {
        const yaw=Math.atan2(s*(x-26.66), z-Math.sign(z)*5.37);
        l.spawns[s<0?0:1].push({pos:v(s*x,0,z), yaw, jitter:.15});
      }
    }
    // The eave stops short of the garden wall. Daylight falls across
    // the openings at either end, leaving the rear in shade.
    const roof=b('planks',30.79*s,4.36,0,4.51,.18,17.78,{nav:false,map:false});
    l.rainShelter(roof);
    edge(slate,30.79*s,4.53,0,4.73,.17,17.82);
    yield;
    for(const x of [28.81,32.83])edge(wood,s*x,3.947,0,.216,.312,17.74);
    for(let k=-4;k<=4;k++){
      edge(wood,s*30.726,4.16,k*2.01,4.64,.244,.203);
      l.beam(wood,v(s*32.94,3.12,k*2.01),v(s*31.86,4.13,k*2.01),.154,.17);
      if(k%2===0)leaf(s*28.524,4.55,k*2.01,4.56,1.82,0,1.34);
    }
    serviceDoor(l,detail,print,s<0?'welcome':'office',s*33,0,-s*P/2,1.06,2.25);
    for(const k of S) {
      const z=k*5.27;
      window(s*32.992,1.97,z,-s*P/2);
      leaf(s*32.72,3.622,z+1.47,2.22,1.47,0,1.51);
    }
    // Two tie beams span the slot between canopy and carriage screen.
    for(const k of S) {
      edge(wood,s*27.874,3.947,k*2.01,2.103,.223,.182);
      l.beam(wood,v(s*27.04,3.29,k*2.01),v(s*27.81,3.941,k*2.01),.11,.128);
    }
    low(26.66*s,0,.67,7.4,4.19,'plaster');
    yield;
    for(const t of S) {
      // The return projects toward the lane to screen even a diagonal
      // from the opposite outermost start. The second turn opens onto
      // the cellar stairs or vineyard and the shared central passage.
      low(s*23.45,t*7.765,.67,11.03,3.7);
      low(s*26.47,t*9.735,1.05,5.23,4.19,'plaster');
      low(s*29.968,t*13.44,6.084,9.28,5.35,'plasterWhite',.361);
      window(s*30.1,2.13,t*8.791,t>0?P:0);
      b(wood,s*26.66,3.526,t*5.41,.728,.532,3.42,{nav:false,map:false});
      l.doors.push({name:'Carriage entrance',x:s*26.66,z:t*5.41,nx:s,nz:0,w:3.42,y0:0,top:3.26});
      edge(stone,s*26.66,3.91,t*5.41,.872,.249,3.536);
      for(const z of [3.62,7.2]) {
        edge(stone,s*26.66,1.73,t*z,.736,3.46,.274);
        for(const h of [.183,3.23])edge('concreteWall',s*26.66,h,t*z,.859,.229,.357);
      }
      for(const x of [28.81,32.83]) {
        yield;
        l.beam(wood,v(s*x,3.022,t*8.85),v(s*x,3.933,t*7.853),.202,.222);
      }
      for(const z of [1.78,8.76])edge(wood,s*26.66,3.81,t*z,1.083,.32,.27);
      cypress(s*26.66,8.82*t,3.18+.14*t,4.27);
      for(let k=0;k<3;k++)leaf(s*26.95,4.15,t*(3.65+k*.75),1.96,1.17,0,1.47);
    }
    yield;
    for(const z of [-6.6,6.6]) {
      // A shallow vine awning hangs from the lantern piers. Stagger the
      // sprays so gaps in the leaves break the shadow across the stone.
      for(const side of S) {
        const u=z+side*1.98;
        l.beam(wood,v(s*23.68,3.51,u),v(s*25.25,3.51,u),.107,.121);
        l.beam(wood,v(s*23.82,2.83,u),v(s*24.79,3.51,u),.091,.089);
      }
      l.beam(wood,v(s*25.1,3.605,z-2.14),v(s*25.1,3.605,z+2.14),.086,.105);
      for(let j=-2;j<=2;j++) {
        const u=z+.799*j;
        const turn=Math.sin(7.2*z+j*4.41);
        l.beam('cable',v(s*23.7,3.69,u),v(s*25.11,3.663,u),.005,.005);
        detail.rod([s*23.73,3.75,u],[s*25.18,3.68,u+.16*turn],.021,0x795538,'wood',5,.008);
        leaf(24.84*s,3.714,u+.16*turn,1.25+.29*turn,.93+.21*turn,j%2===0?0:1,1.38+turn*.23,false,true);
      }
      for(const k of S){
        edge(stone,s*23.79,1.85,z+k*1.98,0.19,3.62,0.38);
        if(k*z<0){
          edge(metal,s*24,2.453,z+k*1.98,.396,.023,.029);
          lantern(s*24.14,2.19,z+k*1.98);
        }
      }
      edge('shutter',s*23.84,0.76,z,0.14,0.79,3.68);
      edge(stone,s*23.84,1.18,z,0.32,0.096,3.84);
      for(let j=-3;j<=3;j++)leaf(s*23.99,1.26,z+j*0.49,0.78,0.47,j%2,0.65);
      for(let k=-3;k<=3;k++){
        const shift=Math.sin(9*k+z);
        leaf(s*23.45,3.85+.162*shift,z+k*1.206,1.92+.23*shift,1.5+.46*shift,k%2?0:1,1.38+.47*shift);
      }
    }
    for (const [x,z,h] of towers) tower(x*s,z,h);

    olive(s<0?-16.96:17.835,s<0?4.34:4.085);
    barrel(s*9.37,s<0?-.16:-1.38);
    yield;
    if(s<0) {
      vine(-16.78,19,4,2.24,true);
      vine(-9,13.23,6,2.43);
      olive(-15,14);
      barrel(-14.15,18.5);
      barrel(-14.15,19.59);
    } else {
      vine(15.91,30.21,4,2.24,true);
      vine(8.925,30.17,5,2.43);
      olive(22.074,17.66);
      barrel(16.942,18.14);
      barrel(16.942,19.29);
    }
    yield;
    vine(3*s,20,5,2.24,s>0);
    olive(s<0?-4.32:3.991,s<0?2.38:-2.044);
    yield;
    // Two flights and a bridge above a ground-level route to the cellars.
    orchardStairs(l,detail,s);
    yield;
    for(const z of [-16.48,-9.52]){
      low(s*7.8,z,1.13,1,2.75);
      b(stone,s*5.5,3.43,z,11,0.86,0.32);
    }
    barrel(s*4.3,-14.53,3);
    barrel(s*5.32,-14.61,3);
    barrel(s*4.61,-11.1,3);
    for(const x of [1.37,4.11]) window(s*x,5.46,-17.97);
    l.patrolPoints.push(v(17*s,0,-1),v(21*s,0,-13),v(21*s,0,12),v(6*s,3,-13),v(11*s,0,s<0?16:11.656));
  }
  yield;
  // Keep the central approach to the press clear on both sides.
  low(4,5,2.8,1.9,.45,'brick',.32,{solidTrim:true});
  c('planks',v(4,0.45,5),v(4,1.45,5),0.81,24);
  // Quarter-turn the grain across the head of the press.
  const beam=new THREE.BoxGeometry(2.698,.242,.276);
  const {normal,position,uv}=beam.attributes;
  for(let i=0;i<position.count;i++) {
    const u=normal.getY(i) ? position.getZ(i) : position.getY(i);
    const v=normal.getX(i) ? position.getZ(i) : position.getX(i);
    uv.setXY(i,u*.57,v*.46);
  }
  beam.userData.detailUV=true;
  detail.add(beam.translate(4,3.05,5),0x8c6346,'wood');
  b('wood',-4,.533,18,3.87,1.066,1.23,{uv:2.2});
  edge('concreteWall',-4,.16,18,3.94,.32,1.30);
  l.blob(-4,18,5.22,2.58);
  yield;
  setTastingBench(l,detail,print,bottle,counter);
  // Extend vines on tensioned wires from the existing wall posts. The
  // sprays cast into the cached shadow map, so gaps follow the actual sun.
  for(const u of [-6.79,-3.87,-.95]) {
    l.beam(wood,v(u,3.81,22.87),v(u,3.81,17.79),.14,.16);
    l.beam(metal,v(u,5.35,22.87),v(u,3.81,17.96),.007,.007);
    detail.box(u,3.8,22.71,.225,.339,.2,0x504032,'metal');
  }
  for(let k=0;k<5;k++) {
    const z=18.08+k*.96;
    l.beam(k===0?wood:metal,v(-6.94,3.92,z),v(-.80,3.92,z),k===0?.084:.004,k===0?.096:.004);
    for(let j=0;j<6;j++) {
      if(Math.sin(k*3.4+j*1.7)<-.48)continue;
      const u=-6.35+j*.982;
      leaf(u,3.963,z,1.42,1.02,(j+k)%2,.33*Math.sin(u+k),false,true);
      detail.rod([u-.522,3.929,z],[u+.55,3.96,z+.035],.014,0x836339,'wood',4,.009);
    }
  }
  yield;
  tasting(l,detail,counter,fruit);
  press(detail);
  yield;
  pressDrive(l,detail);
  drainage(detail);
  barrel(-1.39,18);
  const railHeights=[1.82,3.51,5.16];
  for(const s of S) {
    yield;
    for(const h of railHeights) {
      if(s<0)edge(wood,-10.24,h,22.91,20.48,.126,.114);
      else {
        edge(wood,2.01,h,22.91,4.02,.126,.114);
        edge(wood,12.15,h,31.91,12.21,.126,.114);
      }
    }
    for(let j=0;j<7;j++) {
      const yard=s>0 && j>=2;
      const x=yard ? 6.78+2.65*(j-2) : s*(.95+j*(s>0?2.517:2.92));
      const z=yard ? 31.87 : 22.87;
      edge(wood,x,2.81,z,0.22,5.62,0.21);
      runner(detail,x,5.29,z-.01,.23*s,2.58+.92*Math.cos(x),-.29,.209);
      for(const h of railHeights) {
        const turn=Math.cos(h*7+x*3.7);
        leaf(x+.38*s,h+.113+turn*.37,z+.04,3.36+.51*turn,2.15-.18*turn,(j+Math.floor(h))%2,.16+.19*turn);
        leaf(x-.69*s,h-.17-turn*.32,z-.742,1.98,1.73,(j+1)%2,.47+turn);
        detail.rod([x,h-.88,z-.05],[x-.66*s,h-.221,z-.706],.055,0x725336,'wood',5,.024);
      }
      cypress(x,z+1.37+rand()*1.2,7.5+rand()*5);
    }
    for(let j=1;j<=4;j++) {
      const hill=units[2].clone().scale(37,18+j*1.9,27)
        .translate(s*(j*17-11),-11+s*.45,56+j*4);
      l.mesh(j%2?'moss':green,hill,{worldUV:7,cast:false});
    }
    for(let j=0;j<5;j++) {
      edge(wood,s*(1+j*2.04),8.56,-9.54,0.13,0.17,2.78);
      leaf(s*(1+j*2.04),8.67,-9.52,2.94,1.15,j%2);
    }
    // Bear the end of the pergola on the outer capital above the stairs.
    const brace=new THREE.CatmullRomCurve3([v(7.13*s,5.57,-9.53),v(7.23*s,7.0,-9.53),v(8.84*s,8.2,-9.53)]);
    detail.add(new THREE.TubeGeometry(brace,10,.146,6),0x795136,'wood');
    detail.box(7.13*s,5.87,-9.53,.44,.49,.39,0x7b5640,'wood',.021);
    for(const h of [5.74,6.02])detail.box(7.13*s,h,-9.53,.47,.062,.415,0x624735,'metal');
  }
  yield;
  edge(wood,0,8.31,-9.53,18.38,0.34,0.41);
  for(const z of [-16.48,-9.52]){
    edge('concreteWall',0,3.91,z,22.08,0.16,0.46);
    edge('wood',0,2.61,z,22.08,0.2,0.47);
  }
  l.rainShelter(b('wood',0,2.84,-13,22,.32,7));
  low(0,-20.5,11,5,8.79,'plasterWhite',.36);
  edge(slate,0,8.9,-20.5,11.78,0.58,5.7);
  for(const x of [-5,0,5])arch(x,-9.53,3);
  const masonryParts={edge,window,lantern,print,arch,low,leaf,cypress};
  yield;
  estate(l,detail,masonryParts);
  yield;
  yield* cooperage(l,detail,masonryParts);
  estateJoinery(detail,leaf);
  cellar(detail);
  yield;
  yield* cellarStore(l,detail,{print,bottle,glass});
  yield;
  terrace(l,detail,{bottle});
  galleryFloor(detail);
  yield;
  valley(l);
  yield;
  patina(l,detail,leaf);
  yield;
  detail.finish();
  cooperedOak(l.group.getObjectByName('detail-wood').material);
  l.patrolPoints.push(v(0,0,0),v(0,0,15),v(0,3,-13));
}
