// Orchard • slate towers and a working vineyard on a hillside.
import * as THREE from 'three';
import { ageSign, signMaterial, signPanel } from './Signage.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { DetailLayer } from '../DetailLayer.js';
import { windMaterial } from './GardenWind.js';
import { cellarStore, serviceDoor } from './OrchardCellar.js';
import { orchardStairs, terrace } from './OrchardGallery.js';
import { estatePrint, lots } from './OrchardLabels.js';
import { pressDrive } from './OrchardPress.js';
import { wineBottles, setTastingBench } from './OrchardTasting.js';
import { cask } from './OrchardCask.js';
import { oliveBark, oliveTree } from './OrchardOlive.js';
import { berry, fruitGeometry, fruitMaterial } from './OrchardFruit.js';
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
function fallbackBranches() {
  let seed=153;
  const rand=()=>(seed=seed*16807%2147483647)/2147483647;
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
  return map;
}

// Follow the shadow lookup of the directional sun. Local fixtures and
// the sky already contribute to the diffuse shading of these sheets.
function leavesInSun(chunk) {
  const sun=chunk.indexOf('getDirectionalLightInfo(');
  const diffuse=chunk.indexOf('RE_Direct(',sun);
  if(sun<0 || diffuse<0)return chunk;
  return chunk.slice(0,diffuse)+`
    {
      float underside = max(0.,-dot(geometryNormal,directLight.direction));
      float through = max(0.,-dot(geometryViewDir,directLight.direction));
      float glow = .22 * through*through*through*through;
      vec3 backlight = directLight.color * vec3(1.,1.02,.49) * (.44*underside+glow);
      reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseContribution) * backlight;
    }
  `+chunk.slice(diffuse);
}

// The four quadrants hold two grape shoots, olive and cypress. Keep the
// branch mesh identical in offline visibility bakes and in the browser.
function foliage(l, detail) {
  const map = l.branchAtlas || fallbackBranches();
  // Store exposure in the integer part of u, one value per spray.
  // The shadow pass uses this same sampler and sees the original cutout.
  map.wrapS=THREE.RepeatWrapping;
  const leaves = new THREE.MeshStandardMaterial({
    map, side:THREE.DoubleSide, alphaTest:.36, roughness:.83,
  });
  leaves.name = 'vineCanopy';
  // Small leaves transmit sunlight even with the waxy front facing away.
  // Use shadowed incident light so the underside still responds to clouds,
  // masonry and other sprays. Vary chlorophyll between adjacent shoots.
  leaves.onBeforeCompile = shader => {
    const lights=leavesInSun(THREE.ShaderChunk.lights_fragment_begin);
    // Shade tight whorls beneath the crown, leaving sunlit fringe leaves
    // silver. Work per vertex and let the folded surfaces interpolate it.
    const canopy='varying vec3 vLeafTint;\n';
    shader.vertexShader=canopy+shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec2 margin=2.*fract(uv*2.)-1.;
      float edgeLight=clamp(.5*dot(margin,margin),0.,1.);
      float shoot=.5+.5*sin(dot(position,vec3(4.61,3.33,1.7)));
      float oldTree=step(uv.y,.5)*step(fract(uv.x),.5);
      float openSky=.44+.54*floor(uv.x)/15.+.09*edgeLight+.11*shoot;
      vec3 green=vec3(1.08,1.18,.79);
      vec3 olive=mix(vec3(.58,.67,.48),vec3(1.06,1.14,.91),shoot*.72+edgeLight*.28);
      vLeafTint=mix(green,olive,oldTree)*openSky;
    `);
    shader.fragmentShader = canopy+shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vLeafTint;')
      .replace('#include <lights_fragment_begin>',lights)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        // Wax on each small blade catches light independently. Keep the
        // glancing highlight of a single folded sheet from reading as foil.
        reflectedLight.directSpecular *= .28 + .56*smoothstep(.04,.63,dot(geometryNormal,geometryViewDir));
      `);
  };
  windMaterial(l,leaves,'vineCanopy',`
    vec2 edge = 2.*fract(uv*2.) - 1.;
    float flex = smoothstep(.3,3.8,position.y)*.6 + .4*dot(edge,edge)*.5;
    float gust = sin(2.35*breezeTime - dot(position.xz,vec2(.94,.39)) + .42*position.y);
    float flutter = sin(6.8*breezeTime - dot(position,vec3(1.73,2.02,1.41)));
    bend.xz = wind*flex*(.028*gust + .009*flutter);
    bend.y = strength*flex*(.043*flutter + .018*gust);
  `);
  return (x,y,z,w,h,i=0, angle=0, cane=false, canopy=false) => {
    const tree = i===2, spire = i===3;
    const close = Math.abs(x)<28 && Math.abs(z)<22.95 && y<9;
    const count = spire ? 8 : tree ? 7 : close ? Math.min(16,Math.ceil(4+w*h*4)) : 7;
    const seed = x*11.17+y*3.39+z*9.19+angle;
    for (let q=0;q<count;q++) {
      // Whorls around the local cane. Grow outward from its centre,
      // with off-axis tips, asymmetric curl and gaps between branches.
      const a = q*2.39996+seed, r = Math.sqrt(q/count);
      const u = Math.cos(a)*r, t = Math.sin(a)*r;
      const phase = seed+q*5.71;
      const size = .93+.17*Math.sin(phase);
      const width = size*(tree ? .476*w : spire ? .66*w : Math.min(close? .83:1.98,w*.66));
      const height = size*(tree ? .55*h : spire ? .72*h : Math.min(close? .89:1.96,h*.91));
      const g = new THREE.PlaneGeometry(width,height, close?2:1, close?2:1);
      const {position:p,uv}=g.attributes;
      const tile = i<2 && Math.sin(a*3.43)>.5 ? 1-i : i;
      // Lower shoots sit behind the outer whorl. At a pergola the
      // sheets are nearly horizontal, so radial distance dominates.
      const air=.07+.66*r+(canopy?.071:.39)*t+(spire?-.08:.049);
      const exposure=Math.round(15*THREE.MathUtils.clamp(air,0,1));
      for (let j=0;j<p.count;j++) {
        const s=uv.getX(j), v=uv.getY(j);
        p.setZ(j,width*(s*(1-s)*(.36+.28*Math.cos(phase+v*4)) + (v-.45)*(s-.48)*.46));
        const tx = Math.sin(phase)>0 ? 1-s : s;
        uv.setXY(j, exposure+(tile%2+.006+.988*tx)*.5, (1-Math.floor(tile/2)+.006+.988*v)*.5);
      }
      g.computeVertexNormals();
      const spin = spire ? -.31*u : tree ? -1.45*u : -1.76*u + (q%3===1 ? P : .54*t);
      const depth = Math.sin(phase*3.43)*(tree ? w*.24 : .17);
      g.rotateZ(spin).rotateX(.14+.67*Math.cos(a*3.76))
        .rotateY(spire ? a : 1.18*Math.sin(phase)+q%2*.6)
        .rotateX(canopy?-1.23:0)
        .translate(w*u*.39,h*t*.37,depth).rotateY(angle).translate(x,y,z);
      if (cane && close) {
        // Sample the folded surface at the base of the photographed stem.
        // Connect that particular shoot to its rail even after mirroring.
        const stem = tile===0 ? .40:.28;
        const col = (Math.sin(phase)>0 ? 1-stem : stem)*2;
        const k = 6 + Math.floor(col);
        const end = v().fromBufferAttribute(p,k).lerp(v().fromBufferAttribute(p,k+1),col%1);
        const start = v(x+(end.x-x)*.78,y,z);
        const axis=end.clone().sub(start);
        if(axis.lengthSq()>.001){
          // Both ends are embedded. Only submit the outside of the stalk.
          const stalk=new THREE.CylinderGeometry(.008,.012,axis.length(),4,1,true);
          stalk.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize()));
          detail.add(stalk.translate(...start.lerp(end,.5).toArray()),0x795532,'wood');
        }
      }
      l.mesh(leaves,g,{cast:canopy || q%3===0});
    }
  };
}

// Painted direction boards and the estate marque share one texture.
function plaques(l) {
  const cv=document.createElement('canvas');
  cv.width=512; cv.height=2048;
  const ctx=cv.getContext('2d');
  const names=['CELLAR','CELLAR','VINES','VINES','ORCHARD','CAVE  •  1896','RÉSERVE','O','FOUDRE'];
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
    if (i===6 || i===7 || i===8) {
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
          letters(lots[lot].name,128,98,20,183,stamp);
          letters('Domaine fondé en 1896',128,113,13,199,ink,'italic');
        } else {
          letters(i===8?label+'   N° '+(lot+1):'O R C H A R D',128,31,18,207,ink);
          letters(lots[lot].name,128,77,48,214,stamp);
          letters(lots[lot].year+'    •    LOT  '+lots[lot].code,128,105,20,207,ink);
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
    const size=73, width=i<4?325:i===4?352:440;
    letters(label,center+1,82,size,width,'#291914');
    letters(label,center,80,size,width,cream);
    if(i===4) for(const x of [54,458]) grapes(x,54,6,gold);
    const subtitle = i<2?'C H A I S':i<4?'V I G N E S':i===4?'É T A B L I   E N   1 8 9 6':'O R C H A R D';
    letters(subtitle,center,102,16,328,'#e0be85');
    ageSign(ctx,0,0,512,128,287+i,'wood');
    ctx.restore();
  });
  const mat=signMaterial(cv,'estate',.12,.76);
  flagWind(l,mat);
  const sign=(id,x,y,z,r=0,w=2,h=w/4,columns=0,lot=Number(Math.sin(x*7.15+z*2.63)>0))=>{
    const small=id===7 || id===6 || id===8;

    const radius=lot?.0415:.0435;
    const g=columns ? new THREE.PlaneGeometry(w,h,columns)
      : id===6 ? new THREE.CylinderGeometry(.487,.506,h,12,1,true,-.415,.83)
      : id===7 ? new THREE.CylinderGeometry(radius,radius,h,12,1,true,-1.33,2.66) : signPanel(w,h);
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      const u=uv.getX(i);
      uv.setXY(i,small?(lot+0.01+u*0.98)/2:u,1-(id+.99-.98*uv.getY(i))*128/cv.height);
    }
    l.mesh(mat,g.rotateY(r).translate(x,y,z),trim);
  };
  return {sign,print:estatePrint(l,mat,ctx,128*names.length)};
}

export function build(l) {
  const detail=new DetailLayer(l);
  const glass=glazing(l,true);
  glass.name='shutter';
  const pane=glazing(l);
  let seed=338390679; // Estate layout seed after the legacy canvas atlas.
  const rand = () => (seed=seed*16807%2147483647)/2147483647;
  const leaf=foliage(l,detail), {sign,print}=plaques(l);
  const b=l.box.bind(l), c=l.cyl.bind(l);
  const edge=(m,x,y,z,w,h,d,r=0)=>b(m,x,y,z,w,h,d,{...trim,rot:r});
  // Weld the unit templates before projection replaces their seam UVs.
  const units = [0,1,2].map(i=>mergeVertices(new THREE.IcosahedronGeometry(1,i).deleteAttribute('uv')));
  const sphere=(mat,x,y,z,w,h=w,d=w,n=0)=>l.mesh(mat,units[n].clone().scale(w,h,d).translate(x,y,z),{worldUV:1,cast:false});
  const stone='chalk', slate='slate', wood='woodDark', metal='metalDark', green='ivy';
  for (const [name,base,col] of [
    [stone,'concrete',0xffe1ab],[slate,'tiles',0x395068],[green,'wornPlaster',0x386322],
    ['moss','ground',0x88ac3b],['shutter','wood',0x689378],
    ['burgundy','plasterWhite',0xa42a42],['brass','metalPainted',0xe9aa36],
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
  flagWind(l,l.mats.get('burgundy'));
  flagWind(l,l.mats.get('brass'));
  function low(x,z,w,d,h,m='concreteDirty',plinth=.32) {
    b(m,x,h/2,z,w,h,d,{uv:2.2});
    edge(stone,x,h,z,w+0.13,0.16,d+0.13);
    edge('concreteWall',x,plinth/2,z,w+0.07,plinth,d+0.07);
    l.blob(x,z,w+1.35,d+1.35);
  }
  function lantern(x,y,z,lit=false) {
    // Four glazed lights are brightest just below centre. The top
    // cap pitches out over the glass and sits on the corner posts.
    const glass=new THREE.BoxGeometry(.204,.35,.204,2,4,2);
    const p=glass.attributes.position, tint=[];
    for(let i=0;i<p.count;i++) {
      const h=p.getY(i), radius=Math.hypot(p.getX(i),p.getZ(i));
      const fire=Math.exp(-42*(radius-.102)-90*(h+.029)**2);
      if(lit)tint.push(.83+3*fire,.32+2.1*fire,.073+1.3*fire);
      else {
        // Frosted panes in daylight reflect the sky. Only the working
        // cellar pendants are switched on beneath the gallery.
        const haze=.61+.29*Math.max(0,fire)+.45*h;
        tint.push(haze,haze*.911,haze*.757);
      }
    }
    glass.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
    detail.add(glass.translate(x,y,z),0xffffff,lit?'light':'paint');
    for(const s of S){
      edge(metal,x,y+s*.191,z,.289,.047,.289);
      for(const t of S)edge(metal,x+s*.108,y,z+t*.108,.023,.36,.023);
      const hood=new THREE.CylinderGeometry(s>0?.056:.207,s>0?.222:.08,.119,4).rotateY(P/4);
      detail.add(hood.translate(x,y+s*.269,z),0x635342,'metal');
    }
  }
  function cypress(x,z,h,base=0,potted=base>0) {
    const phase=x*3.83+z*1.37;
    if(potted) {
      // Compact potted trees stand on the broad gate piers. Only the
      // tall cypresses outside the wall are planted in open ground.
      const pot=new THREE.LatheGeometry([[.27,0],[.295,.03],[.34,.444],
        [.388,.461],[.388,.523],[.336,.525],[.336,.468]]
        .map(p=>new THREE.Vector2(...p)),14);
      detail.add(pot.translate(x,base-.009,z),0x985436,'stone');
      detail.rod([x,base+.441,z],[x,base+.469,z],.34,0x4a3522,'stone',14);
      base+=.454;
    }
    const girth=Math.min(.15,.021*h);
    const trunk=c(wood,v(x,base,z),v(x,base+h*0.65,z),girth,7,{r2:girth*.45});
    trunk.userData.cypressTop=base+h;
    sphere(green,x,base+0.53*h,z,0.061*h,0.395*h,0.06*h,1);
    for(let j=0;j<7;j++) {
      const w=(.33-.024*j+.018*Math.sin(phase+1.31*j))*h;
      leaf(x+.019*h*Math.sin(j+phase),base+(.22+.109*j)*h,z+.015*h*Math.cos(2*j+phase),w,w*1.37,3,phase+j*.85);
    }
  }
  const bark=oliveBark(l);
  function olive(x,z) {
    low(x,z,2.25,2.25,0.76);
    l.game.physics.addStaticBox(v(x+0.08,1.6,z),v(0.17,0.85,0.17),null,{surface:'wood'});
    const tips=[];
    for(let j=0;j<10;j++) {
      const a=j*2.4, r=0.55+rand()*1.26;
      const p=v(x+Math.sin(a)*r,4.44-r*0.5+rand(),z+Math.cos(a)*r);
      tips.push(p);
      leaf(p.x,p.y,p.z,2.67,1.92,2,a);
      for(const s of S)leaf(p.x+.64*s*Math.sin(j*2.44),p.y-.17,p.z+.64*s*Math.cos(j*2.44),1.74,1.32,2,a+s);
    }
    oliveTree(l,bark,x,z,tips);
    for(let j=0;j<6;j++) leaf(x+0.66*Math.sin(j),0.9,z+0.66*Math.cos(j),0.9,0.68,1,j);
    l.blob(x,z,6,6);
  }
  function barrel(x,z,y=0,solid=true) {
    cask(detail,x,y,z);
    if(!y) for(const s of S){
      const yaw=s>0?0:P;
      const plaque=new THREE.CylinderGeometry(.482,.504,.171,12,1,true,-.445,.89);
      detail.add(plaque.rotateY(yaw).translate(x,y+.837,z),0x502718,'wood');
      sign(6,x,y+.837,z,yaw,.4,.148);
    }
    if (solid) {
      const body=new THREE.CylinderGeometry(0.46,0.46,1.13,10).translate(x,y+0.565,z);
      l.game.physics.addTrimesh(new THREE.Mesh(body),{surface:'wood'}); l.navGeos.push(body);
    }
    l.blob(x,z,1.75,1.75,0,y+0.01);
  }
  const counter=[];
  const bottle=wineBottles(l,detail,glass,sign,counter);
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
  function cluster(x,h,z,s,phase,spur,white) {
    // Grow several overlapping lobes off a curved rachis. Use a separate
    // sequence here so berry count never changes the rest of the vineyard.
    const lean=Math.sin(phase), size=.93+.13*lean;
    const variety=white?3:Number(Math.cos(phase*2.7)>0);
    const pos=[],normals=[],uv=[],indices=[],stems=[],petioles=[];
    let seed=1+Math.floor(Math.abs(phase)*61307);
    const jitter=()=>(seed=seed*16807%2147483647)/2147483647-.5;
    const anchor=[x+.047,h+.02,z+s*.476];
    const drop=.189+.031*Math.sin(phase*7.5);
    const core=[anchor,[anchor[0]+lean*.013,h-.059,anchor[2]+.006*s],
      [anchor[0]+lean*.024,h-.126,anchor[2]],[anchor[0]+lean*.028,h-drop,anchor[2]+.009*s]];
    function lobe(start,end,width,count,angle) {
      const root=stems.length/3;
      for(let j=0;j<4;j++) {
        const t=j*.25, y=start[1]+(end[1]-start[1])*t;
        const u=start[0]+(end[0]-start[0])*t, v=start[2]+(end[2]-start[2])*t;
        stems.push(u,y,v,u,y+.005,v);
      }
      for(let i=0;i<count;i++) {
        const t=(i+.5)/count;
        const a=angle+i*2.3999632+.37*jitter()+.53*Math.sin(t*9+phase);
        const r=width*Math.sqrt(4*t*(1-t))*(1.23-.48*t+.16*jitter());
        const bx=start[0]+(end[0]-start[0])*t+Math.cos(a)*r;
        const by=start[1]+(end[1]-start[1])*t+.012*jitter();
        const bz=start[2]+(end[2]-start[2])*t+Math.sin(a)*r;
        const radius=(.01155+.0034*jitter())*(.62+.38*size);
        const tone=variety<2 && jitter()>.41 ? 2 : variety;
        const tile=tone*4+Math.floor(2+4*jitter());
        berry(pos,normals,uv,indices,bx,by,bz,radius,tile);
        // A fine tapered side stalk, each base just inside the bunch.
        // Stalks in the dense centre are hidden by the inner fruit.
        if(i%3!==0 && t>.14 && t<.92)continue;
        const base=root+2*Math.floor(t*4);
        petioles.push(base,base+1,stems.length/3);
        stems.push(bx,by,bz);
      }
    }
    lobe([anchor[0],h+.021,anchor[2]],core[3],.033*size,83,phase);
    // Inner berries fill the rachis between the shoulders. Their stems
    // would be completely occluded so keep these in the analytic batch.
    for(let i=0;i<18;i++){
      const t=(i+.5)/18;
      berry(pos,normals,uv,indices,anchor[0]+.014*Math.cos(i*2.4)+lean*t*.025,
        h-drop*.83*t,anchor[2]+.016*Math.sin(i*2.4),.0114,variety*4+i%4);
    }
    const shoulders=lean<-.44 ? 2 : 3;
    for(let i=0;i<shoulders;i++) {
      const a=phase*.19+i*P*2/shoulders+.26*jitter();
      const dx=Math.cos(a)*size,dz=Math.sin(a)*size;
      const fork=[anchor[0]+.048*dx,h+.004+.036*jitter(),anchor[2]+.048*dz];
      const end=[anchor[0]+.04*dx,h-.081+.044*jitter(),anchor[2]+.04*dz];
      detail.pipe([spur,fork,end],.0033,0x957638,'leaf',3,3);
      lobe(fork,end,.021*size,20,a);
    }
    l.mesh(fruit,fruitGeometry(pos,normals,uv,indices),{cast:false});
    const stem=new THREE.BufferGeometry();
    stem.setAttribute('position',new THREE.Float32BufferAttribute(stems,3));
    stem.setIndex(petioles);
    detail.add(stem,0xa4883e,'leaf');
    detail.pipe(core,.004,0x886f2d,'leaf',3,6);
  }
  function vine(x,z,n,height=2.24,white=false) {
    low(x,z,n,1.02,0.65);
    understory(detail,x,z,n);
    trellis(detail,x,z,n,height);
    for(let j=0;j<n;j++){
      const xx=x-n/2+j+0.5;
      const sway=Math.sin(xx*9.1+z*1.1);
      leaf(xx,height-.10+.16*sway,z,1.86+.34*sway,.94-.21*sway,j%2,.2+.43*sway,true);
      leaf(xx,0.94,z,1.54,0.65,0,0.5,true);
      for (const s of S) {
        const h=height-0.39-rand()*0.2;
        const spur=cane(detail,xx,z,height,s,h);
        // The same cultivar grows on both sides of a trained cane.
        cluster(xx,h,z,s,xx*4.51+z*3.04+s*1.25,spur,white);
      }
    }
  }
  function window(x,y,z,rot=0) {
    const part=(m,u,h,t,w,a,d)=>edge(m,x+u*Math.cos(rot)+t*Math.sin(rot),y+h,z+t*Math.cos(rot)-u*Math.sin(rot),w,a,d,rot);
    part(stone,0,0,0.02,1.54,2.14,0.18);
    frame(detail,x,y,z,rot);
    if (y>3 && y<6 && Math.sin(x*2.71+z*1.23)>.05) flowerBox(detail,x,y,z,rot);
    // Keep local coordinates for the slight warp of each pane.
    const glazing=part(pane,0,0,0.132,1.2,1.87,0.08);
    const {uv,position}=glazing.attributes;
    for(let i=0;i<uv.count;i++) {
      const u=(position.getX(i)-x)*Math.cos(rot)-(position.getZ(i)-z)*Math.sin(rot);
      uv.setXY(i,u,position.getY(i)-y);
    }
    for(let k=-1;k<=1;k++)part(stone,0,k*0.52,0.18,1.23,0.05,0.065);
    // The vertical mullion projects beyond the crossing glazing bars.
    part(stone,0,0,0.18,0.05,1.86,0.09);
    for(const s of S){
      part(stone,0,s*1.12,0.17,1.73,0.16,0.41);
      part('shutter',s*1.058,0,.083,.55,1.9,.151);
      // A shutter is five vertical tongue-and-groove boards between
      // two edge stiles, held open on a pair of iron strap hinges.
      for(let k=-2;k<=2;k++) {
        const color=Math.sin(x+2*z+3.71*k+s)>0 ? 0x51755a : 0x42634d;
        const u=s*1.058+k*.094;
        const board=new THREE.PlaneGeometry(.09,1.894).rotateY(rot);
        board.translate(x+u*Math.cos(rot)+.162*Math.sin(rot),y,z+.162*Math.cos(rot)-u*Math.sin(rot));
        detail.add(board,color,'wood');
      }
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
      for(const k of S) edge(stone,x+s*2.34,(h-.32)/2,z+k*2.34,0.49,h-.32,0.49);
    }
    edge(stone,x,h-0.32,z,5.65,0.27,5.65);
    const roof=new THREE.CylinderGeometry(0.64,4.21,4.96,4).rotateY(P/4).translate(x,h+2.48,z);
    l.mesh(slate,roof,{worldUV:1.88});
    c('brass',v(x,h+4.9,z),v(x,h+6.64,z),0.055,8);
    sphere('brass',x,h+5.26,z,0.29);
    l.mesh('burgundy',new THREE.BoxGeometry(flagWidth,.92,.048,flagColumns)
      .translate(x+.81,h+flagRise,z),trim);
    for(const s of S) {
      // Stitch the trim to the two faces without duplicate end caps.
      for(const t of S) l.mesh('brass',new THREE.PlaneGeometry(flagWidth,.063,flagColumns)
        .rotateY(t>0?0:P).translate(x+.81,h+flagRise+s*.354,z+t*.032),trim);
      sign(4,x+.81,h+flagRise,z+s*.035,s>0?0:P,flagWidth*(1-2/flagColumns),.42,flagColumns-2);
    }
  }
  function arch(x,z,y=0,open=true,facing=0) {
    archTrim(detail,x,z,y);
    for(const s of S) {
      // The upper piers start inside their plinths above the parapet.
      b(stone,x+s*2.13,y+1.38,z,0.58,2.76,0.72,{render:y===0});
      if(y>0) b(stone,x+s*2.13,y+1.44,z,.58,2.64,.72,{...trim,cast:true});
      for(const h of [0.21,2.62])edge('concreteWall',x+s*2.13,y+h,z,0.72,0.29,0.86);
    }
    for(let i=0;i<15;i++){
      // Adjacent stones share a radial joint. Keep the original rectangular
      // collision proxy, including the deeper central keystone.
      const g=new THREE.BoxGeometry(i===7?0.78:0.58,0.44,0.78);
      const proxy=g.clone().translate(2.13,0,0).rotateZ((i+.5)*P/15).translate(x,y+2.67,z);
      const p=g.attributes.position;
      for(let j=0;j<p.count;j++) {
        const a=(i+(p.getY(j)>0?1:0))*P/15;
        const r=(2.13+p.getX(j))/Math.cos(P/30);
        p.setXYZ(j,x+r*Math.cos(a),y+2.67+r*Math.sin(a),z+p.getZ(j));
      }
      g.computeVertexNormals();
      // A pale dressed face stands proud of the rough bedding. Incise
      // the radial joints and alternate the projection of each stone.
      l.mesh('concreteWall',g,{worldUV:1.1});
      for(const face of facing ? [facing] : S) {
        const cap=new THREE.BoxGeometry(1,1,.046);
        const q=cap.attributes.position;
        for(let k=0;k<q.count;k++) {
          const a=(i+.5+q.getY(k)*.971)*P/15;
          const r=2.137+q.getX(k)*(i===7?.741:.542);
          const depth=.398+.008*Math.sin(5*i+x);
          q.setXYZ(k,x+r*Math.cos(a),y+2.67+r*Math.sin(a),z+face*depth+q.getZ(k));
        }
        cap.computeVertexNormals();
        detail.add(cap,[0xe1c89d,0xcba977,0xdec098,0xd5b68b][i%4],'stone');
      }
      l.game.physics.addTrimesh(new THREE.Mesh(proxy),{surface:'concrete'});
    }
    if (y===0 && open) l.doors.push({name:'Orchard arch',x,z,nx:0,nz:1,w:3.68,y0:y,top:2.67});
  }
  l.bounds=34;
  l.indoorVolumes=[]; l.doors=[];
  // One continuous collider under two adjoining surfaces. The soil
  // and the opening in the paving use the exact same boundary.
  b('paving',0,-0.25,0,67,0.5,47,{map:false,baseGround:true,render:false});
  const patch=(x,z0,z1)=>new THREE.Shape([
    new THREE.Vector2(-x,-z0),new THREE.Vector2(x,-z0),
    new THREE.Vector2(x,-z1),new THREE.Vector2(-x,-z1),
  ]);
  const paving=patch(33.5,-23.5,23.5), vineyard=patch(22.5,7.3,22.7);
  paving.holes.push(vineyard);
  l.mesh('paving',new THREE.ShapeGeometry(paving).rotateX(-P/2),{worldUV:3});
  l.mesh('ground',new THREE.ShapeGeometry(vineyard).rotateX(-P/2),{worldUV:2,cast:false});
  for(const s of S){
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
    // both exits and their route boards, leaving the rear in shade.
    const roof=b('planks',30.79*s,4.36,0,4.51,.18,17.78,{nav:false,map:false});
    l.rainShelter(roof);
    edge(slate,30.79*s,4.53,0,4.73,.17,17.82);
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
    // Frame the estate name above the visitor map between their braces.
    for(const k of S) {
      edge(wood,s*27.874,3.947,k*2.01,2.103,.223,.182);
      l.beam(wood,v(s*27.04,3.29,k*2.01),v(s*27.81,3.941,k*2.01),.11,.128);
    }
    low(26.66*s,0,.67,7.4,4.19,'plaster');
    // A garden screen has no room behind it. Orient the vineyard plan
    // to the actual view from this gate, under an eave over the print.
    b(wood,27.035*s,2.014,0,.083,1.943,1.943,{...trim,collide:true});
    edge(stone,27.131*s,3.042,0,.412,.118,2.21);
    print(s<0?'west':'east',27.081*s,2.014,0,1.814,s*P/2);
    for(const t of S){
      edge('shutter',27.081*s,2.014,t*.927,.076,1.937,.057);
      for(const h of [1.118,2.904])detail.bolt(27.119*s,h,t*.927,.022,0xac8957,s,0,0);
    }
    edge(wood,s*27.057,3.67,0,.144,.607,2.36);
    sign(4,s*27.136,3.67,0,s*P/2,2.24,.534);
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
        edge(stone,s*26.66,1.73,t*z,.817,3.46,.274);
        for(const h of [.183,3.23])edge('concreteWall',s*26.66,h,t*z,.969,.263,.379);
      }
      for(const x of [28.81,32.83]) {
        l.beam(wood,v(s*x,3.022,t*8.85),v(s*x,3.933,t*7.853),.202,.222);
      }
      for(const z of [1.78,8.76])edge(wood,s*26.66,3.81,t*z,1.083,.32,.27);
      cypress(s*26.66,8.82*t,3.18+.14*t,4.27);
      for(let k=0;k<3;k++)leaf(s*26.95,4.15,t*(3.65+k*.75),1.96,1.17,0,1.47);
    }
    for(const z of [-6.6,6.6]) {
      const north=z<0;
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
        l.beam('cable',v(s*23.7,3.69,u),v(s*25.11,3.663,u),.014,.014);
        detail.rod([s*23.73,3.75,u],[s*25.18,3.68,u+.16*turn],.021,0x795538,'wood',5,.008);
        leaf(24.84*s,3.714,u+.16*turn,1.25+.29*turn,.93+.21*turn,j%2===0?0:1,1.38+turn*.23,false,true);
      }
      sign((north?0:2)+(north!==(s<0)?1:0),s*23.827,2.053,z,s*P/2,2.25);
      edge(wood,s*23.78,2.053,z,.076,.656,2.362);
      for(const k of S){
        edge(stone,s*23.79,1.85,z+k*1.98,0.19,3.62,0.38);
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

    olive(s<0?-16.96:17.835,s<0?4.34:4.085);
    barrel(s*9.37,s<0?-.16:-1.38);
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
    vine(3*s,20,5,2.24,s>0);
    olive(s<0?-4.32:3.991,s<0?2.38:-2.044);
    // Two flights and a bridge above a ground-level route to the cellars.
    orchardStairs(l,detail,s);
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
  // Keep the central approach to the press clear on both sides.
  low(4,5,2.8,1.9,0.45,'brick');
  c('planks',v(4,0.45,5),v(4,1.45,5),0.81,24);
  // Keep the flats between vertices clear of the outer stave corners at r=.835.
  for(const y of [0.54,1.28]) c(metal,v(4,y,5),v(4,y+0.084,5),0.843,48);
  c(metal,v(4,1.42,5),v(4,3.47,5),0.14,12);
  for(const s of S) {
    edge(metal,4+s*1.1,2.35,5,0.28,0.23,0.37);
    edge('brass',4+s*1.1,0.79,5,0.27,0.24,0.37);
  }
  edge(wood,-4,.742,17.351,1.391,.411,.087);
  print('counter',-4,.742,17.303,1.307,P);
  // Quarter-turn the grain across the head of the press.
  const beam=new THREE.BoxGeometry(2.85,.29,.4);
  const {normal,position,uv}=beam.attributes;
  for(let i=0;i<position.count;i++) {
    const u=normal.getY(i) ? position.getZ(i) : position.getY(i);
    const v=normal.getX(i) ? position.getZ(i) : position.getX(i);
    uv.setXY(i,u*.57,v*.46);
  }
  beam.userData.detailUV=true;
  detail.add(beam.translate(4,3.05,5),0x8c6346,'wood');
  b('wood',-4,.52,18,3.87,1.04,1.23,{uv:2.2});
  edge('concreteWall',-4,.16,18,3.94,.32,1.30);
  l.blob(-4,18,5.22,2.58);
  setTastingBench(l,detail,print,bottle,counter);
  // Extend vines on tensioned wires from the existing wall posts. The
  // sprays cast into the cached shadow map, so gaps follow the actual sun.
  for(const u of [-6.79,-3.87,-.95]) {
    l.beam(wood,v(u,3.81,22.87),v(u,3.81,17.79),.14,.16);
    l.beam(metal,v(u,5.35,22.87),v(u,3.81,17.96),.017,.017);
    detail.box(u,3.8,22.71,.225,.339,.2,0x504032,'metal');
  }
  for(let k=0;k<5;k++) {
    const z=18.08+k*.96;
    l.beam(k===0?wood:metal,v(-6.94,3.92,z),v(-.80,3.92,z),k===0?.119:.015,k===0?.119:.015);
    for(let j=0;j<6;j++) {
      if(Math.sin(k*3.4+j*1.7)<-.48)continue;
      const u=-6.35+j*.982;
      leaf(u,3.963,z,1.42,1.02,(j+k)%2,.33*Math.sin(u+k),false,true);
      detail.rod([u-.522,3.929,z],[u+.55,3.96,z+.035],.014,0x836339,'wood',4,.009);
    }
  }
  tasting(l,detail,counter,fruit);
  press(detail);
  pressDrive(l,detail,print);
  drainage(detail);
  barrel(-1.39,18);
  const railHeights=[1.82,3.51,5.16];
  for(const s of S) {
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
  edge(wood,0,8.31,-9.53,18.38,0.34,0.41);
  for(const z of [-16.48,-9.52]){
    edge('concreteWall',0,3.91,z,22.08,0.16,0.46);
    edge('wood',0,2.61,z,22.08,0.2,0.47);
  }
  l.rainShelter(b('wood',0,2.84,-13,22,.32,7));
  low(0,-20.5,11,5,8.79,'plasterWhite',.36);
  edge(slate,0,8.9,-20.5,11.78,0.58,5.7);
  for(const x of [-5,0,5])arch(x,-9.53,3);
  const masonryParts={edge,window,lantern,sign,print,arch,low,leaf,cypress};
  estate(l,detail,masonryParts);
  cooperage(l,detail,masonryParts);
  estateJoinery(detail,leaf);
  cellar(detail);
  cellarStore(l,detail,{print,bottle,glass,lantern});
  terrace(l,detail,{print,bottle});
  galleryFloor(detail);
  valley(l);
  patina(l,detail,leaf);
  detail.finish();
  l.patrolPoints.push(v(0,0,0),v(0,0,15),v(0,3,-13));
}
