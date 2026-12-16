// Orchard • slate towers and a working vineyard on a hillside.
import * as THREE from 'three';
import { ageSign, signMaterial, signPanel } from './Signage.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { DetailLayer } from '../DetailLayer.js';
import { windMaterial } from './GardenWind.js';
import {
  archTrim, cane, cellar, cypressTips, drainage, flowerBox, frame, galleryFloor,
  oliveBranches, press, rootstock, runner, tasting, turret, understory, valley,
} from './OrchardDetail.js';

const v = (x,y,z) => new THREE.Vector3(x,y,z);
const S = [-1,1], P = Math.PI;
const trim = { nav:false, map:false, collide:false, cast:false };

// The four flags have three finishes. Give the cloth, borders and lettering
// matching columns so they bend together without the print cutting through.
const towers = [[13,-5.4,8.4],[8,-20.4,13.6]];
const flagWidth = 1.61, flagRise = 6.13, flagColumns = 14;
function flagWind(l, material) {
  windMaterial(l,material,'estateFlags',`
    float pole = 0.;
    ${towers.map(([x,z,h])=>`
      if (abs(position.y - ${h+flagRise}) < .47 && abs(position.z - (${z})) < .05)
        pole = sign(position.x) * ${x}.;
    `).join('')}
    if (pole != 0.) {
      float u = clamp((position.x - pole - .005) / ${flagWidth}, 0., 1.);
      float phase = 6.4*u - 5.8*breezeTime + pole;
      float flutter = sin(phase) + .23*sin(phase*2.1);
      float yaw = atan(wind.y,wind.x) + .14*sin(breezeTime*2.3-pole);
      vec2 along = vec2(cos(yaw),sin(yaw)), across = vec2(-along.y,along.x);
      // Droop in the lulls. A raised ripple travels away from the mast.
      float reach = u * (1.38 + .12*strength);
      bend.xz = along*reach + across*(.123*u*strength*flutter) - vec2(${flagWidth}*u,0.);
      bend.y = u*u*(.084*strength*flutter - .31 + .19*strength);
      float slope = .123*strength*(flutter+6.4*u*(cos(phase)+.483*cos(phase*2.1)));
      vec2 tangent = normalize(along*(1.38+.12*strength) + across*slope);
      objectNormal.xz = mat2(tangent,vec2(-tangent.y,tangent.x))*objectNormal.xz;
    }
  `);
}

// Layer leafy cutouts in the trellises and olive trees. A single local
// atlas avoids a mesh per leaf and keeps the branches visible at arm's length.
function foliage(l, rand) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d');
  c.scale(2,2);
  for (let i=0; i<4; i++) {
    c.save(); c.translate(128+256*(i%2),128+256*Math.floor(i/2));
    const autumn = i===1;
    for (let j=0; j<380; j++) {
      // A torn crown edge leaves gaps between radial sprays even when
      // three folded cutouts overlap. Preserve the atlas gutter at mip zero.
      const a=j*2.39996;
      const radius = i<2 ? 84+13*Math.sin(7*a+i)+10*Math.sin(3*a-i)+6*Math.cos(14*a) : 103;
      const r=radius*Math.sqrt(rand());
      const x=r*Math.cos(a), y=r*Math.sin(a);
      // Tie the fringe to interior shoots. Draw under the blades so a
      // narrow stem survives gaps in the alpha mask at grazing angles.
      if (i<2 && r>49) {
        c.save(); c.globalCompositeOperation='destination-over';
        c.strokeStyle=autumn?'#72512a':'#535221'; c.lineWidth=1.14;
        c.beginPath(); c.moveTo(x*.41-y*.09,y*.41+x*.09);
        c.quadraticCurveTo(x*.83,y*.75,x,y); c.stroke(); c.restore();
      }
      c.save(); c.translate(x,y); c.rotate(a+rand());
      const hue = autumn ? 39+rand()*40 : (i===3?93:72)+rand()*30;
      const light = 13+rand()*11+16*j/380-y*.079;
      const w=(i<2?5.3:10)+rand()*(i<2?6.3:9), t=i===2?3:(i<2?3.4:6)+rand()*4;
      c.scale(w/18,t/9);
      const color=(bias)=>'hsl('+hue+','+(i===2?24:47)+'%,'+(light+bias)+'%)';
      for(const s of S){
        c.fillStyle=color(s*3);
        c.beginPath(); c.moveTo(-16,0);
        if(i===2) c.bezierCurveTo(-4,s*10,5,s*9,19,0);
        else if(i===3) {
          for(let j=0;j<7;j++){
            c.lineTo(j*4-14,0); c.lineTo(j*4-5,s*(10-j)); c.lineTo(j*4-7,s*1.1);
          }
          c.lineTo(20,0);
        } else {
          for(const [u,v] of [[-16,8],[-10,7],[-12,12],[-4,10],[0,15],[4,9],[9,11],[8,6],[14,6],[13,3],[21,0]]) c.lineTo(u,s*v);
        }
        c.closePath(); c.fill();
      }
      c.strokeStyle='#d9e79840'; c.lineWidth=.47;
      c.beginPath();c.moveTo(-19,0);c.lineTo(15,0);
      if(i<2)for(const s of S)for(let k=0;k<3;k++){
        c.moveTo(-12+7*k,0); c.lineTo(-6+8*k,s*(9-2*k));
      }
      c.stroke();
      c.restore();
    }
    c.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy=4;
  const leaves = new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide,alphaTest:0.39,roughness:0.9});
  leaves.name = 'vineCanopy';
  windMaterial(l,leaves,'vineCanopy',`
    // The middle of each atlas cell sits on the branch. Give the outer
    // blades a quicker flutter on top of the wind crossing the whole row.
    vec2 edge = 2.*fract(uv*2.) - 1.;
    float flex = smoothstep(.3,3.8,position.y)*.6 + .4*dot(edge,edge)*.5;
    float gust = sin(2.35*breezeTime - dot(position.xz,vec2(.94,.39)) + .42*position.y);
    float flutter = sin(6.8*breezeTime - dot(position,vec3(1.73,2.02,1.41)));
    bend.xz = wind*flex*(.028*gust + .009*flutter);
    bend.y = strength*flex*(.043*flutter + .018*gust);
  `);
  return (x,y,z,w,h,i=0, angle=0) => {
    for (let q=0;q<(i===3?2:3);q++){
      // Keep the outer corners for the same baked silhouette. Offset the
      // midrib on nearby clusters so leaves catch light from the sides.
      const close=Math.abs(x)<28 && Math.abs(z)<22.95 && y<9;
      const subdivide=close && i!==3;
      const g = new THREE.PlaneGeometry(w,h,subdivide ? 3:1,subdivide ? 2:1);
      const p=g.attributes.position;
      const phase=x*11.17+y*3.39+z*9.19+q*.86;
      if(subdivide) {
        for(let j=0;j<p.count;j++) {
          const u=p.getX(j)/w, t=p.getY(j)/h;
          p.setZ(j,(1-4*u*u)*w*(.114+.096*Math.cos(phase+t*5+u*2)));
        }
        g.computeVertexNormals();
      }
      const uv=g.attributes.uv;
      for (let j=0;j<uv.count;j++) uv.setXY(j,(i%2+(Math.sin(phase)>0?1-uv.getX(j):uv.getX(j)))/2,(1-Math.floor(i/2)+uv.getY(j))/2);
      // Vary the third card's slope with the local branch. Horizontal
      // undersides read as straight shelves when seen from the path.
      const tilt=close ? .24+.19*Math.sin(x*.37+z+y):1.24;
      const twist = subdivide ? .82*Math.sin(phase) : 0;
      g.rotateZ(twist*.5).rotateX(q===2?tilt:.1+twist*.38).rotateY(angle+q*P/2+(close && q===2 ? .72:0)+twist).translate(x,y,z);
      l.mesh(leaves,g,{cast:q===0});
    }
  };
}

// Painted direction boards and the estate marque share one texture.
function plaques(l) {
  const cv=document.createElement('canvas');
  cv.width=512; cv.height=1280;
  const ctx=cv.getContext('2d');
  const names=['CELLAR','CELLAR','VINES','VINES','ORCHARD','CAVE  •  1896','RÉSERVE','O','CUVÉE  •  12','DÉGUSTATION'];
  const gold='#cb9f60', cream='#f6e8be', ink='#432722';
  const letters=(label,x,y,size,w,color,style='bold')=>{
    ctx.fillStyle=color; ctx.textAlign='center'; ctx.font=style+' '+size+'px Georgia, serif';
    ctx.fillText(label,x,y,w);
  };
  const grapes=(x,y,r,color)=>{
    ctx.fillStyle=color;
    for(let j=0;j<3;j++) for(let i=0;i<3-j;i++) {
      ctx.beginPath(); ctx.arc(x+(i-1+j/2)*r*2.25,y+r*2*j,r,0,Math.PI*2); ctx.fill();
    }
    for(const side of [-1,1]) {
      ctx.beginPath(); ctx.ellipse(x+side*r*1.7,y-r*1.96,r*1.92,r*.79,side*.41,0,Math.PI*2); ctx.fill();
    }
  };
  names.forEach((label,i)=>{
    ctx.save(); ctx.translate(0,128*i);
    if (i===6 || i===7) {
      // Use both halves of each small label cell for different bottlings.
      // The barrel cards sit on wood. Only the bottle stamps wrap around glass.
      for(let lot=0;lot<2;lot++) {
        ctx.save(); ctx.translate(lot*256,0);
        const stamp=lot?'#355441':'#773a2a';
        ctx.fillStyle=lot?'#d1b785':'#e7d9b6'; ctx.fillRect(0,0,256,128);
        ctx.strokeStyle=stamp; ctx.lineWidth=2; ctx.strokeRect(9,8,238,111);
        if(i===7) {
          letters('O R C H A R D',128,36,25,212,ink);
          grapes(128,58,5,stamp);
          letters(lot?'BLANC':'RÉSERVE',128,98,20,183,stamp);
          letters('Domaine fondé en 1896',128,113,13,199,ink,'italic');
        } else {
          letters('O R C H A R D',128,31,18,207,ink);
          letters(label,128,77,48,214,stamp);
          letters(lot?'2019    •    LOT  21':'2017    •    LOT  08',128,105,20,207,ink);
        }
        ageSign(ctx,0,0,256,128,717+4*i+lot,i===7?'paper':'wood');
        ctx.restore();
      }
      ctx.restore(); return;
    }
    ctx.fillStyle=i<2?'#2b5545':'#742d38'; ctx.fillRect(0,0,512,128);
    ctx.strokeStyle=gold; ctx.lineWidth=2.6; ctx.strokeRect(13,13,486,102);
    ctx.lineWidth=0.85; ctx.strokeRect(18,18,476,92);
    const center=i<4 ? (i%2 ? 212 : 300) : 256;
    if(i<4) {
      // Draw the arrow explicitly so the direction and stroke survive
      // font substitution. The longer tail points towards the caption.
      ctx.save(); ctx.translate(i%2?438:74,64); ctx.scale(i%2?1:-1,1);
      ctx.fillStyle=cream; ctx.beginPath(); ctx.moveTo(-42,-5);
      for(const [u,v] of [[11,-5],[0,-28],[42,0],[0,28],[11,5],[-42,5]]) ctx.lineTo(u,v);
      ctx.fill(); ctx.restore();
    }
    const wide=i===9, size=wide?63:73, width=i<4?325:i===4?352:440;
    letters(label,center+1,82,size,width,'#291914');
    letters(label,center,80,size,width,cream);
    if(i===4) for(const x of [54,458]) grapes(x,54,6,gold);
    const subtitle = i<2?'C H A I S':i<4?'V I G N E S':i===4?'É T A B L I   E N   1 8 9 6':
      i===9?'V I N S   D U   D O M A I N E':'O R C H A R D';
    letters(subtitle,center,102,16,328,'#e0be85');
    ageSign(ctx,0,0,512,128,287+i,'wood');
    ctx.restore();
  });
  const mat=signMaterial(cv,'estate',0.18,0.76);
  flagWind(l,mat);
  return (id,x,y,z,r=0,w=2,h=w/4,columns=0)=>{
    const small=id===7 || id===6;
    const centerZ=id===6 ? z-Math.cos(r)*0.492 : z;
    const lot=Number(Math.sin(x*7.15+centerZ*2.63)>0);
    const g=columns ? new THREE.PlaneGeometry(w,h,columns)
      : id===7 ? new THREE.CylinderGeometry(.066,.066,.121,9,1,true,-1.35,2.7) : signPanel(w,h);
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      const u=uv.getX(i);
      uv.setXY(i,small?(lot+0.01+u*0.98)/2:u,1-(id+0.99-0.98*uv.getY(i))/names.length);
    }
    l.mesh(mat,g.rotateY(r).translate(x,y,z),trim);
  };
}

export function build(l) {
  const detail=new DetailLayer(l);
  const glass=new THREE.MeshStandardMaterial({color:0x193b29,roughness:.145,metalness:.31});
  glass.name='shutter';
  const pane=new THREE.MeshStandardMaterial({color:0x354552,roughness:.225,metalness:.67});
  pane.name='mat';
  let seed=153;
  const rand = () => (seed=seed*16807%2147483647)/2147483647;
  const leaf=foliage(l,rand), sign=plaques(l);
  const b=l.box.bind(l), c=l.cyl.bind(l);
  const edge=(m,x,y,z,w,h,d,r=0)=>b(m,x,y,z,w,h,d,{...trim,rot:r});
  // The vineyard has 720 grapes alone. Weld the unit templates once,
  // before projection replaces their seam UVs, then copy the indexed mesh.
  const units = [0,1,2].map(i=>mergeVertices(new THREE.IcosahedronGeometry(1,i).deleteAttribute('uv')));
  const sphere=(mat,x,y,z,w,h=w,d=w,n=0)=>l.mesh(mat,units[n].clone().scale(w,h,d).translate(x,y,z),{worldUV:1,cast:false});
  const stone='chalk', slate='slate', wood='woodDark', metal='metalDark', green='ivy';
  for (const [name,base,col] of [
    [stone,'concrete',0xffe1ab],[slate,'tiles',0x395068],[green,'wornPlaster',0x386322],
    ['moss','ground',0x88ac3b],['berry','plasterWhite',0x681e53],['shutter','wood',0x337660],
    ['burgundy','plasterWhite',0xa42a42],['brass','metalPainted',0xe9aa36],
  ]) {
    const src=l.mats.get(base), mat=src.clone();
    mat.name=name; mat.color.setHex(col); delete mat.userData.unify;
    l.mats.mats[name]=mat; l.mats.surfaceOf.set(mat,l.mats.surface(src));
    l.mats.applyUnify(mat,{wet:0.1,grime:0.27,sat:1,contact:0.71,streaks:0.23});
  }
  flagWind(l,l.mats.get('burgundy'));
  flagWind(l,l.mats.get('brass'));
  function low(x,z,w,d,h,m='concreteDirty') {
    b(m,x,h/2,z,w,h,d,{uv:2.2});
    edge(stone,x,h,z,w+0.13,0.16,d+0.13);
    edge('concreteWall',x,0.16,z,w+0.07,0.32,d+0.07);
    l.blob(x,z,w+1.35,d+1.35);
  }
  function lantern(x,y,z) {
    edge('light',x,y,z,0.18,0.33,0.18);
    for(const s of S){
      edge(metal,x,y+s*0.194,z,0.32,0.065,0.32);
      for(const t of S)edge(metal,x+s*0.1,y,z+t*0.1,0.024,0.36,0.024);
    }
  }
  function cypress(x,z,h,base=0) {
    cypressTips(detail,x,z,h,base);
    c(wood,v(x,base,z),v(x,base+h*0.65,z),0.15,7,{r2:0.07});
    sphere(green,x,base+0.53*h,z,0.081*h,0.425*h,0.075*h,1);
    for(let j=0;j<7;j++) {
      const w=(0.33-0.024*j)*h;
      leaf(x+0.17*Math.sin(j),base+(0.22+0.109*j)*h,z+0.12*Math.cos(2*j),w,w*1.37,3,j*0.85);
    }
  }
  function olive(x,z) {
    low(x,z,2.25,2.25,0.76);
    l.game.physics.addStaticBox(v(x+0.08,1.6,z),v(0.17,0.85,0.17),null,{surface:'wood'});
    rootstock(detail,x,z);
    c(wood,v(x,0.76,z),v(x+0.17,2.5,z),0.26,9,{r2:0.13});
    for(let j=0;j<10;j++) {
      const a=j*2.4, r=0.55+rand()*1.26;
      const p=v(x+Math.sin(a)*r,4.44-r*0.5+rand(),z+Math.cos(a)*r);
      c(wood,v(x+0.13,1.92,z),p,0.11,6,{r2:0.036});
      oliveBranches(detail,x,z,p,j);
      leaf(p.x,p.y,p.z,2.67,1.92,2,a);
      for(const s of S)leaf(p.x+.64*s*Math.sin(j*2.44),p.y-.17,p.z+.64*s*Math.cos(j*2.44),1.74,1.32,2,a+s);
    }
    for(let j=0;j<6;j++) leaf(x+0.66*Math.sin(j),0.9,z+0.66*Math.cos(j),0.9,0.68,1,j);
    l.blob(x,z,6,6);
  }
  function barrel(x,z,y=0,solid=true) {
    const points=[[0.4,0],[0.44,0.08],[0.504,0.57],[0.44,1.08],[0.4,1.14]];
    const g=new THREE.LatheGeometry(points.map(([u,h])=>new THREE.Vector2(u,h)),16).translate(x,y,z);
    l.mesh('planks',g,{worldUV:1.3});
    c('wood',v(x,y+1.076,z),v(x,y+1.135,z),0.424,16);
    for(const [r,h] of points.slice(1,4)) c(metal,v(x,y+h-0.036,z),v(x,y+h+0.036,z),r+0.02,16,trim);
    if(z!==-15.55 || Math.abs(x)===4) for(const s of S){
      edge(wood,x,y+0.837,z+s*0.43,0.433,0.169,0.12);
      sign(6,x,y+0.837,z+s*0.492,s>0?0:P,0.4,0.148);
    }
    if (solid) {
      const body=new THREE.CylinderGeometry(0.46,0.46,1.13,10).translate(x,y+0.565,z);
      l.game.physics.addTrimesh(new THREE.Mesh(body),{surface:'wood'}); l.navGeos.push(body);
    }
    l.blob(x,z,1.75,1.75,0,y+0.01);
  }
  function bottle(x,z,y) {
    const profile=[[.046,0],[.06,.003],[.064,.014],[.064,.263],[.061,.283],[.05,.298],[.032,.311],[.023,.331],[.022,.395],[.027,.4],[.027,.415],[.019,.422],[0,.422]];
    const bottle=new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),14);
    l.mesh(glass,bottle.translate(x,y,z));
    const color= Math.sin(9*x)>0 ? 0xf4d09b : 0xf5e7be;
    detail.rod([x,y+.083,z],[x,y+.212,z],.065,color,'paint',16);
    for(const s of S){
      sign(7,x,y+.146,z,s>0?0:P);
      const h=y+.146+s*.057;
      detail.rod([x,h,z],[x,h+.004,z],.066,0xb5883a,'metal',16);
    }
    detail.rod([x,y+.353,z],[x,y+.403,z],.024,Math.cos(x*29)>0?0x701e2e:0xc69942,'metal');
    c('burgundy',v(x,y+.402,z),v(x,y+.455,z),.028,12,trim);
  }
  // All bunches share one small skin atlas. Select ripeness for the
  // whole shoot and a neighbouring tint for each individual berry.
  const skins=new THREE.DataTexture(new Uint8Array([
    53,31,56,255, 70,39,67,255, 88,45,79,255, 110,55,76,255,
    100,68,83,255, 136,86,89,255, 137,146,63,255, 172,169,87,255
  ]),1,8);
  skins.colorSpace=THREE.SRGBColorSpace;
  skins.needsUpdate=true;
  const fruit=l.mats.get('berry');
  fruit.color.setHex(0xffffff);
  fruit.map=skins;
  fruit.roughness=.59;
  fruit.normalScale.set(.078,.078);
  function vine(x,z,n,height=2.24) {
    low(x,z,n,1.02,0.65);
    understory(detail,x,z,n);
    for(const s of S) {
      edge(wood,x+s*(n/2-0.17),height/2,z,0.17,height,0.17);
      edge('wood',x,height-0.42+s*0.36,z,n+0.28,0.088,0.12);
    }
    for(let j=0;j<n;j++){
      const xx=x-n/2+j+0.5;
      c(wood,v(xx,0.61,z),v(xx+0.26,height-0.12,z),0.046,5);
      const sway=Math.sin(xx*9.1+z*1.1);
      leaf(xx,height-.14+.16*sway,z,1.86+.34*sway,1.05-.21*sway,j%2,.2+.43*sway);
      leaf(xx,0.98,z,1.54,0.84,0,0.5);
      for (const s of S) {
        runner(detail,xx+.17,height-.116,z,.39*s,.114+.21*Math.cos(xx*5),.49*s,.135);
        const h=height-0.39-rand()*0.2;
        cane(detail,xx,z,height,s,h);
        const seed=xx*4.51+z*3.04+s*1.25;
        const lean=Math.sin(seed), ramp=Math.cos(seed);
        const pigment=ramp>.74 ? 6 : 1+Math.round(1.53*(1+ramp));
        const count=13+Math.round(2*lean);
        // The core follows the lean of the bunch. Give each berry its
        // own petiole even where the adjacent skins do not touch.
        const core=[[xx,h+.004,z+.414*s]], stems=[], faces=[];
        for(let k=0;k<count;k++) {
          const t=k/(count-1);
          const r=.091*(1-t*t), a=k*2.4+seed;
          const radius=.052+.007*(Math.sin(k*7.636+seed)+lean);
          const ax=xx+.02+lean*t*t*.084+.035*t, az=z+s*(.44+t*.028);
          const bx=ax+r*Math.cos(a), by=h-t*(.276+.046*ramp), bz=az+r*Math.sin(a);
          const ay=by+.023;
          core.push([ax,ay,az]);
          if(r>radius*.68) {
            const u=.006*Math.sin(a), w=.006*Math.cos(a), i=stems.length/3;
            stems.push(ax-u,ay,az+w, ax+u,ay,az-w, bx,by,bz,
              ax,ay-.006,az, ax,ay+.006,az, bx,by,bz);
            faces.push(i,i+1,i+2, i+3,i+4,i+5);
          }
          // The pale skin catches the sky along its entire outline.
          // Give these berries a finer silhouette while sharing the batch.
          const g=units[pigment===6 ? 2 : 1].clone().scale(radius,1.09*radius,radius).translate(bx,by,bz);
          const row=pigment+(Math.sin(5*k+seed)>.12?1:0);
          const uv=new Float32Array(2*g.attributes.position.count);
          for(let m=0;m<uv.length;m+=2){
            uv[m]=g.attributes.position.getX(m/2);
            uv[m+1]=(row+.5+g.attributes.position.getY(m/2)-by)/8;
          }
          g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
          l.mesh('berry',g,{cast:false});
        }
        const stem=new THREE.BufferGeometry();
        stem.setAttribute('position',new THREE.Float32BufferAttribute(stems,3));
        stem.setIndex(faces);
        detail.add(stem,0x67592c,'leaf');
        detail.pipe(core,.009,0x594522,'leaf',3,5);
      }
    }
  }
  function window(x,y,z,rot=0) {
    const part=(m,u,h,t,w,a,d)=>edge(m,x+u*Math.cos(rot)+t*Math.sin(rot),y+h,z+t*Math.cos(rot)-u*Math.sin(rot),w,a,d,rot);
    part(stone,0,0,0.02,1.54,2.14,0.18);
    frame(detail,x,y,z,rot);
    if (y>3 && y<6 && Math.sin(x*2.71+z*1.23)>.05) flowerBox(detail,x,y,z,rot);
    part(pane,0,0,0.132,1.2,1.87,0.08);
    for(let k=-1;k<=1;k++)part(stone,0,k*0.52,0.18,1.23,0.05,0.065);
    part(stone,0,0,0.18,0.05,1.86,0.065);
    for(const s of S){
      part(stone,0,s*1.12,0.17,1.73,0.16,0.41);
      part('shutter',s*1.058,0,0.065,0.55,1.9,0.11);
      for(let k=-3;k<=3;k++)part(green,s*1.058,k*0.25,0.14,0.48,0.092,0.073);
    }
  }
  function tower(x,z,h) {
    low(x,z,5,5,h,'plasterWhite');
    turret(detail,x,z,h);
    for(const s of S) {
      for(const y of [2.35,5.55,8.75,11.95]) if(y<h-1.2){
        window(x,y,z+s*2.51,s>0?0:P);
        window(x+s*2.51,y,z,P*s/2);
      }
      for(const k of S) edge(stone,x+s*2.34,h/2,z+k*2.34,0.49,h,0.49);
    }
    edge(stone,x,h-0.32,z,5.65,0.27,5.65);
    const roof=new THREE.CylinderGeometry(0.64,4.21,4.96,4).rotateY(P/4).translate(x,h+2.48,z);
    l.mesh(slate,roof,{worldUV:1.88});
    c('brass',v(x,h+4.9,z),v(x,h+6.64,z),0.055,8);
    sphere('brass',x,h+5.26,z,0.29);
    const panel=(mat,dy,height,depth)=>l.mesh(mat,
      new THREE.BoxGeometry(flagWidth,height,depth,flagColumns).translate(x+.81,h+flagRise+dy,z),trim);
    panel('burgundy',0,.92,.048);
    for(const s of S) {
      panel('brass',s*.354,.063,.064);
      sign(4,x+.81,h+flagRise,z+s*.035,s>0?0:P,flagWidth*(1-2/flagColumns),.42,flagColumns-2);
    }
  }
  function arch(x,z,y=0) {
    archTrim(detail,x,z,y);
    for(const s of S) {
      b(stone,x+s*2.13,y+1.38,z,0.58,2.76,0.72);
      for(const h of [0.21,2.62])edge('concreteWall',x+s*2.13,y+h,z,0.72,0.29,0.86);
    }
    for(let i=0;i<15;i++){
      const a=(i+0.5)*P/15;
      const g=new THREE.BoxGeometry(i===7?0.78:0.58,0.44,0.78)
        .translate(2.13,0,0).rotateZ(a).translate(x,y+2.67,z);
      l.mesh(i%2?stone:'plasterWhite',g,{worldUV:1.1});
      l.game.physics.addTrimesh(new THREE.Mesh(g),{surface:'concrete'});
    }
    if (y===0) l.doors.push({name:'Orchard arch',x,z,nx:0,nz:1,w:3.68,y0:y,top:2.67});
  }
  l.bounds=34;
  l.indoorVolumes=[]; l.doors=[];
  b('paving',0,-0.25,0,67,0.5,47,{map:false,baseGround:true,uv:3});
  edge('ground',0,0.003,15,45,0.005,15.4);
  for(const s of S){
    low(s*33.35,0,0.7,46,5.8);
    low(0,23.35*s,66,0.7,s>0?5.6:7.8);
    // The cut corners are planted above the retaining walls.
    for(const t of S) {
      b('concreteDirty',30.44*s,3,20.44*t,17.2,6,10.28,{rot:s*t*P/4});
      const angle=s*t*P/4;
      for(const h of [0.43,4.29,5.78])edge(stone,s*26.78,h,t*16.78,17.2,0.21,0.22,angle);
      for(let i=-3;i<=3;i++){
        const x=s*(26.76+1.81*i), z=t*(16.76-1.81*i);
        edge(stone,x,3,z,0.34,6.08,0.29,angle);
        edge('concreteWall',x,4.05,z,0.52,0.28,0.36,angle);
        leaf(x,5.4,z,3.92,2.31,(i+3)%2,angle);
        leaf(x,4.22,z,1.09,1.74,0,angle);
      }
      for(let i=0;i<4;i++)cypress(s*(23+3*i),t*(23-3*i),6.5+rand()*4);
    }
    // Rear wall of the old cellar buildings visible from the stair landings.
    for(let i=0;i<3;i++){
      const x=s*(12.3+i*3.42);
      window(x,4.75,-22.97);
      edge(stone,x,2.94,-22.98,3.44,0.28,0.51);
      edge(stone,x,6.58,-22.98,3.44,0.27,0.37);
      leaf(x,7.63,-22.99,3.91,1.86,0);
    }
    // Entry courts under the tall hedges.
    for(const z of [-8.4,-5.6,-2.8,0,2.8,5.6,8.4]) {
      low(s*30.98,z,4.04,0.5,3.42,'plaster');
      edge('wood',30.98*s,0.56,z,4.11,1.1,0.532);
      edge(wood,30.98*s,1.13,z,4.13,0.129,0.59);
      for(let k=0;k<3;k++)edge(stone,(29.17+k*1.6)*s,1.79,z,0.23,3.25,0.65);
      edge(wood,30.98*s,2.87,z,4.12,0.19,0.625);
      for(let k=0;k<3;k++)leaf(s*(29.51+k*1.23),3.45,z,1.86,1.28,k%2,0.21);
      const k=z>0?1:-1;
      sign(4,30*s,2.02,z+k*.319,k>0?0:P,1.167,.46);
      detail.box(30*s,2.02,z+k*.268,1.254,.545,.097,0x76442d,'wood',.021);
      for(const a of S)detail.bolt(30*s+.601*a,2.022,z+k*.319,.015,0xbe9540,0,0,k);
      detail.box(30*s,2.583,z-k*.41,.075,.088,.336,0x403532,'metal');
      detail.box(30*s,2.316,z-k*.532,.152,.36,.173,0xffce81,'light');
      for(const a of S){
        detail.box(30*s,2.316+.192*a,z-k*.532,.252,.061,.224,0x463835,'metal',.015);
        for(const t of S)detail.box(30*s+.083*a,2.316,z-k*.532+.091*t,.018,.36,.018,0x463835,'metal');
      }
    }
    for(const z of [-9.8,-7,-4.2,-1.4,1.4,4.2,7,9.8]) {
      const pos=v(31.48*s,0,z), yaw=s*P/2;
      l.spawns[s<0?0:1].push({pos,yaw});
      l.spawns.ffa.push({pos:pos.clone(),yaw});
    }
    for(const z of [-11.19,11.19])low(s*30.4,z,3.66,0.29,3.69);
    for(const z of [-7.92,-4,0,4,7.92]) {
      for(const h of [2.5,3.54])leaf(s*32.8,h,z,4.94,2.64,0,1.3);
      edge('wood',31.68*s,3.27,z,3.82,0.19,0.22);
    }
    low(26.66*s,0,0.67,8,4.19,'plaster');
    low(23.45*s,-6.6,0.67,8.7,3.7);
    low(23.45*s,6.6,0.67,8.7,3.7);
    for(const z of [-10,10])low(26.66*s,z,0.67,4.7,4.19,'plaster');
    for(const z of [-6,6,0]){
      cypress(s*26.66,z===0?0:z*1.47,5.4,4.15);
      for(const k of S) edge(wood,26.66*s,3.81,z+k*(z===0?1.78:2.24),0.86,0.32,0.27);
    }
    window(s*27,2.08,0,s*P/2);
    for(const z of [-6.6,6.6]) {
      const north=z<0;
      sign((north?0:2)+(north!==(s<0)?1:0),s*23.827,1.95,z,s*P/2,3.1);
      edge(wood,s*23.78,1.95,z,0.076,0.91,3.26);
      for(const k of S){
        edge(stone,s*23.79,1.87,z+k*1.98,0.19,3.66,0.38);
        edge(metal,s*24,2.44,z+k*1.98,0.52,0.12,0.155);
        lantern(s*24.14,2.19,z+k*1.98);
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
    olive(16.7*s,4.3);
    low(8*s,1.8*s,4,1.28,1.32,'brick');
    barrel(s*9.37,s*0.5);
    low(18*s,9.5,6,1.22,3.92,'plaster');
    window(18*s,1.91,10.12);
    arch(12.25*s,9.5);
    low(6.72*s,9.5,6.18,1.15,2.3,'brick');
    for(const t of S) cypress(6.72*s+t*1.74,9.5,4.66,2.35);
    vine(16.78*s,19,4);
    vine(9*s,15+1.77*s,6,2.43);
    vine(3*s,20,5);
    olive(15*s,14);
    barrel(14.15*s,18.5);
    barrel(14.15*s,19.59);
    olive(4.77*s,-2.78*s);
    // Two flights and a bridge above a ground-level route to the cellars.
    l.stairs(stone,18*s,-13,-s*P/2,4,3,7);
    for(const z of [-16.48,-9.52]){
      low(s*7.8,z,1.13,1,2.75);
      b(stone,s*5.5,3.43,z,11,0.86,0.32);
      edge('concreteWall',s*5.5,3.91,z,11,0.16,0.46);
      edge('wood',s*5.5,2.61,z,11,0.2,0.47);
    }
    barrel(s*4.3,-14.53,3);
    barrel(s*5.32,-14.61,3);
    barrel(s*4.61,-11.1,3);
    for(const x of [1.37,4.11]) window(s*x,5.46,-17.97);
    for(const x of [1.5,4,7.4])barrel(s*x,-15.55);
    for(const h of [0.36,1,1.64])edge(wood,s*3,h,-17.62,4.74,0.108,0.74);
    for(const x of [0.68,3,5.35])edge(wood,s*x,1.35,-17.64,0.17,2.64,0.64);
    for(let j=0;j<15;j++){
      if(s<0 ? j===3 || j===4 || j===10 : j>7 && j<12) continue;
      bottle(s*(.98+.288*j),-17.51+.047*Math.sin(j*9),1.69);
    }
    sign(s<0?5:8,s*3,1.292,-17.31,0,2.07,0.426);
    edge(wood,s*3,1.292,-17.47,2.24,0.54,0.29);
    l.decalA('leak1',v(s*2.7,1.44,-17.99),v(0,0,1),5.24,2.56);
    edge(metal,s*3.78,2.61,-14,0.045,0.31,0.045);
    lantern(s*3.78,2.31,-14);
    l.interiorLight(s*3.78,2.04,-14,0xffb467,18,8);
    l.patrolPoints.push(v(17*s,0,-1),v(21*s,0,-13),v(21*s,0,12),v(6*s,3,-13),v(11*s,0,16));
  }
  l.spawns.ffa[2]={pos:v(-17,0,-6),yaw:-P/2};
  l.spawns.ffa[10]={pos:v(17,0,-6),yaw:P/2};
  l.spawns.ffa[5]={pos:v(0,0,7),yaw:P};
  // The old hand press and the tasting counter are sheltered by a
  // canopy of vines. Keep the central flag approach clear on both sides.
  low(4,5,2.8,1.9,0.45,'brick');
  l.game.physics.addStaticBox(v(4,0.98,5),v(0.66,0.48,0.66),null,{surface:'wood'});
  c('planks',v(4,0.45,5),v(4,1.45,5),0.81,24);
  // Keep the flats between vertices clear of the outer stave corners at r=.835.
  for(const y of [0.54,1.28]) c(metal,v(4,y,5),v(4,y+0.084,5),0.843,48);
  c(metal,v(4,1.42,5),v(4,3.47,5),0.14,12);
  // One continuous helical thread above the basket.
  const thread=Array.from({length:157},(_,j)=>v(4+.163*Math.sin(j*P/6),1.59+j*.0104,5+.163*Math.cos(j*P/6)));
  l.mesh('brass',new THREE.TubeGeometry(new THREE.CatmullRomCurve3(thread),208,.023,5));
  for(const s of S) {
    edge(wood,4+s*1.1,1.58,5,0.25,2.94,0.34);
    edge(metal,4+s*1.1,2.35,5,0.28,0.23,0.37);
    edge('brass',4+s*1.1,0.79,5,0.27,0.24,0.37);
  }
  for(const s of S){
    sign(4,4,0.944,5+0.908*s,s>0?0:P,0.96,0.329);
    edge(wood,4,0.944,5+0.85*s,1.064,0.408,0.108);
    edge(wood,-4,.742,18+.649*s,2.36,.451,.087);
    sign(9,-4,.742,18+.697*s,s>0?0:P,2.27,.394);
  }
  edge(wood,4,3.05,5,2.85,0.29,0.4);
  edge(wood,4,3.45,5,1.89,0.1,0.12,0.21);
  low(-4,18,3.87,1.23,1.04,'wood');
  for(let j=0;j<12;j++){
    const oldZ=18+rand()*.66-.33;
    const x=j<6?-5.31+j*.159:-3.34+(j-6)*.112;
    bottle(x,j<6?Math.max(17.666,Math.min(18.30,oldZ)):18+(j%2?.296:-.16),1.12);
  }
  tasting(detail);
  press(detail);
  drainage(detail);
  barrel(-1.39,18);
  for(const s of S) {
    for(let j=0;j<7;j++) {
      const x=s*(0.95+j*2.92);
      edge(wood,x,2.81,22.87,0.22,5.62,0.21);
      runner(detail,x,5.29,22.86,.23*s,2.58+.92*Math.cos(x),-.29,.209);
      for(const h of [1.82,3.51,5.16]) {
        edge('wood',x+0.52*s,h,22.91,2.98,0.126,0.114);
        const turn=Math.cos(h*7+x*3.7);
        leaf(x+.38*s,h+.113+turn*.37,22.91,3.36+.51*turn,2.15-.18*turn,(j+Math.floor(h))%2,.16+.19*turn);
        leaf(x-.69*s,h-.17-turn*.32,22.128,1.98,1.73,(j+1)%2,.47+turn);
        detail.rod([x,h-.88,22.82],[x-.66*s,h-.221,22.164],.055,0x725336,'wood',5,.024);
      }
      cypress(x,24.24+rand()*1.2,7.5+rand()*5);
    }
    for(let j=1;j<=4;j++) {
      const hill=units[2].clone().scale(37,18+j*1.9,27)
        .translate(s*(j*17-11),-11,56+j*4);
      l.mesh(j%2?'moss':green,hill,{worldUV:7,cast:false});
    }
    for(let j=0;j<5;j++) {
      edge(wood,s*(1+j*2.04),8.56,-9.54,0.13,0.17,2.78);
      leaf(s*(1+j*2.04),8.67,-9.52,2.94,1.15,j%2);
    }
    edge(wood,s*4.58,8.31,-9.53,9.22,0.32,0.41);
  }
  b('wood',0,2.84,-13,22,0.32,7);
  low(0,-20.5,11,5,8.79,'plasterWhite');
  edge(slate,0,8.9,-20.5,11.78,0.58,5.7);
  for(const x of [-5,0,5])arch(x,-9.53,3);
  arch(0,8.32);
  cellar(detail);
  galleryFloor(detail);
  valley(detail);
  detail.finish();
  l.patrolPoints.push(v(0,0,0),v(0,0,15),v(0,3,-13));
}
