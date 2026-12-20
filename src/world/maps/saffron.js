import * as THREE from 'three';
import { plank, soukZ, citrus, exposedStone, lanePlaques, eaves, runoff, roofBeams,
  belfry, campanileDoor, fallbackPalm, palmCrown, petals, sconce } from './SaffronMarket.js';
import { marketPrint } from './SaffronPrint.js';
import { fruitStand, preserveGlass } from './SaffronProduce.js';
import { bellVent, cisternTap, citrusFront, entrance, potteryRack, shadeStays, streetPlan } from './SaffronFronts.js';
import { oldTown } from './SaffronQuarter.js';
import { ageSign, signPanel } from './Signage.js';
import { Materials } from '../Materials.js';
import { DetailLayer } from '../DetailLayer.js';
import { windMaterial } from './GardenWind.js';
import { bellTower, carvedArch, counter, fanlight, flowers, fountain, fronds, piazzaPiers, town, vine, lanternCage, water } from './SaffronDetail.js';

// A hillside market town. North is the raised cistern walk, south the covered silk souk.
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const PI = Math.PI, sides = [-1, 1], trim = { collide: false, nav: false, map: false, cast: false };
const detail = { ...trim, cast: true }, above = { nav: false, map: false };
const main = ['ochre', 'plasterWhite', 'rose', 'plaster', 'plasterGreen'];
// Stand the drying lines off the headers. The northern one passes in
// front of the bell shaft, clear of both the rose and the flower boxes.
const rugLines = [-6.94, 7.08], lineSpan = 13.42;
const lineHeight = x => 7.05 - 5 * (Math.abs(x)/lineSpan) * (1-Math.abs(x)/lineSpan);

// Wall-mounted window trim has its local -Z face buried in the render or
// shutter. Three's BoxGeometry puts that quad and its four vertices last.
function omitBacking(g) {
  const back = g.groups.at(-1), count = g.index.getX(back.start);
  g.setIndex(new THREE.BufferAttribute(g.index.array.subarray(0, back.start), 1));
  for (const [key, a] of Object.entries(g.attributes)) {
    g.setAttribute(key, new THREE.BufferAttribute(a.array.subarray(0, count * a.itemSize), a.itemSize));
  }
  g.clearGroups();
}

// A shared fabric atlas for hanging rugs, merchants' boards and stretched shade cloth.
function textiles(level) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d');
  const ochre = '#e7981f', wine = '#b82535', ivory = '#fff0b1', sea = '#097783', ink = '#152c42';
  const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  function jewel(x, y, r, col) {
    c.fillStyle = col;
    c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.fill();
  }
  function star(x,y,r,col) {
    c.fillStyle=col; c.beginPath();
    for(let k=0;k<16;k++) {
      const a=k*PI/8, radius=k%2?r*.56:r;
      c.lineTo(x+Math.cos(a)*radius,y+Math.sin(a)*radius);
    }
    c.closePath(); c.fill();
  }
  for (let n = 0; n < 4; n++) {
    const x = n * 256, hue = [wine, sea, ochre, ink][n];
    rect(x, 0, 256, 512, hue);
    for (let k = 0; k < 10; k++) rect(x + k * 26, 0, 3, 512, '#00000014');
    for (const sign of sides) {
      for (let k = 0; k < 3; k++) {
        rect(x + 128 + sign * (121 - 12 * k), 0, k + 1, 512, ivory);
        rect(x, 256 + sign * (247 - k * 12), 256, k + 1, ivory);
      }
      for (let k = 0; k < 18; k++) jewel(x + 128 + sign * 108, 52 + k * 24, 6, ivory);
    }
    const centers=[[114,256,398],[108,256,404],[76,165,255,345,436],[112,256,400]][n];
    for(const y of centers) {
      const motif=n===0 || n===1 && y===256?star:jewel;
      const r=n===2?45:n===1 && y!==256?45:84;
      motif(x+128,y,r,ivory); motif(x+128,y,r*.92,ink);
      motif(x+128,y,r*.74,ochre); motif(x+128,y,r*.55,n===1?wine:sea);
      jewel(x+128,y,r*.28,ivory); jewel(x+128,y,r*.15,ink);
      if(n===2) for(const s of sides) {
        jewel(x+128+s*61,y,18,wine); jewel(x+128+s*61,y,9,ivory);
      }
    }
    rect(x, 512, 256, 256, hue);
    for (let k = 0; k < 4; k++) rect(x + 64 * k + 4, 512, 22, 256, ivory);
    rect(x, 740, 256, 6, hue);
    rect(x, 750, 256, 3, hue);
    for (let j = 0; j < 768; j += 4) rect(x, j, 256, 1, '#00000022');
    // Alternating selvedge stitches and small linked knots give the woven
    // panels their own patterns in addition to the large diamonds.
    for (let i=0;i<18;i++) {
      const y = 34+26*i;
      for (const side of sides) {
        const u = x+128+side*80;
        jewel(u,y,8,i%2?ivory:ochre);
        jewel(u,y,4,n===0?wine:ink);
      }
    }
    for (let y=0;y<765;y+=3) {
      const u=x+((y*23+n*13)%249);
      rect(u,y,7,1,'#fff7b72f');
      if (y%2===0) rect(x+((y*43)%237),y,19,1,'#00081c28');
    }
    for (let i=0;i<64;i++) {
      rect(x+i*4,0,1,766,i%2?'#ffffe818':'#30151814');
      if (i%8===0) rect(x+i*4,513,2,243,'#36160035');
    }
    // Sun bleaching, thread wear and a different medallion on each loom.
    const bleach=c.createLinearGradient(0,0,0,768);
    bleach.addColorStop(0,'#15141845'); bleach.addColorStop(.72,'#e9c89736');
    bleach.addColorStop(.98,'#e6d2a54b'); bleach.addColorStop(1,'#512b173a');
    rect(x,0,256,768,bleach);
    ageSign(c,x,0,256,768,443+n,'fabric');

    const u=n%2*512, y=768+Math.floor(n/2)*128;
    const color=[wine,sea,'#f5c978',ink][n], paint=n===2?ink:'#fff3cf';
    c.save(); c.translate(u,y);
    rect(0,0,512,128,'#4e3829'); rect(5,5,502,118,paint);
    rect(8,8,496,112,color); rect(17,15,478,98,paint); rect(18,16,476,96,color);
    for(const side of sides) {
      c.save(); c.translate(256+side*204,64);
      if(n===2) {
        // Glazed citrus rounds with individually painted pips and two leaves.
        c.fillStyle='#405337';
        for(const s of sides) {
          c.beginPath(); c.ellipse(10*s,-24,14,5,-s*.48,0,PI*2); c.fill();
        }
        c.fillStyle=ivory; c.beginPath(); c.arc(0,6,24,0,PI*2); c.fill();
        c.strokeStyle='#9d4a1a'; c.lineWidth=2; c.stroke();
        c.fillStyle='#d5671b';
        for(let i=0;i<8;i++) {
          c.beginPath(); c.moveTo(0,6);
          c.arc(0,6,20,i*PI/4+.07,(i+1)*PI/4-.07); c.fill();
        }
      } else {
        // Eight-point enamel rosettes repeat the motifs of the tile bands.
        star(0,0,27,paint); star(0,0,23,color); star(0,0,17,paint);
        jewel(0,0,11,n===1?ink:ochre);
      }
      c.restore();
    }
    c.font='bold 67px Georgia, serif'; c.textAlign='center';
    const title=['MERCATO','CISTERNA','AGRUMI','SETERIA'][n];
    c.fillStyle='#30170d98'; c.fillText(title,257,82,336);
    c.fillStyle=paint; c.fillText(title,256,80,336);
    c.font='bold 16px Georgia, serif';
    c.fillText(['FRUTTA E VERDURA','RISERVA D’ACQUA','LIMONI   •   ARANCE','SETA E TESSUTI'][n],256,103,254);
    for(const dx of [85,357]) rect(dx,96,70,1.5,paint);
    ageSign(c,0,0,512,128,405+n);
    c.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const cloth = new THREE.MeshStandardMaterial({ map, roughness: 0.92, side: THREE.DoubleSide });
  cloth.name = 'saffronSilk';
  // Sample a single ivory thread on the bottom row for the tiny tassels.
  // Both ends receive the same motion as the fabric, even when tilted.
  const tasselU=15/1024, tasselV=258/1024;
  windMaterial(level,cloth,'marketFabric',`
    // Atlas rows separate boards, awnings and rugs. Only the rugs over the
    // square hang free. Leave the rugs mounted against solid walls alone.
    bool shade = uv.y > .25 && uv.y < .5;
    // Include the full folded edge (.018 m offset plus .037 m amplitude).
    bool hanging = uv.y > .5 && abs(position.x) < 13. &&
      (abs(position.z - (${rugLines[0]})) < .06 || abs(position.z - ${rugLines[1]}) < .06);
    // Dye loss reflects past exposure. Cloth under the weaving halls
    // and recently unrolled stock hold their color through the season.
    bool indoors = position.y < 4.78 && (
      (position.x > 4. && position.x < 11.58 && position.z > 16. && position.z < 26.) ||
      (position.x < -4. && position.x > -11.58 && position.z > 19. && position.z < 29.) ||
      (position.x > -6.02 && position.x < 2.36 && position.z > 8. && position.z < 16.));
    float exposure = shade ? .58 + .42 * abs(normal.y)
      : hanging ? .76 : .16 + .54*smoothstep(2.7,5.9,position.y);
    vMarketWear = uv.y > .25 ? (indoors?.09:exposure) : 0.;
    if (shade || hanging) {
      float drop = hanging ? (1022. - 1024.*uv.y)/508. : (510. - 1024.*uv.y)/252.;
      float wave = 5.1*breezeTime - 2.8*position.x - 1.17*position.z - 2.4*drop;
      float ripple = sin(wave) + .31*sin(wave*1.83 + position.y);
      if (abs(normal.y) > .7 && uv != vec2(${tasselU},${tasselV})) {
        // A light lift between the two fixed edges of the stretched roof.
        bend.y = .029*strength*sin(3.141593*drop)*ripple;
      } else {
        float swing = sin(3.1*breezeTime - .92*position.x - position.z);
        float flex = strength*drop*(hanging ? 1. : .53);
        bend.x = .031*flex*swing;
        bend.z = flex*(.075*wind.y + .084*swing + .071*drop*ripple);
        bend.y = bend.z*bend.z*(hanging ? .42 : 1.35);
        objectNormal.y += normal.z*bend.z*(hanging ? .85 : 3.);
      }
    }
  `);
  const wind = cloth.onBeforeCompile;
  const key = cloth.customProgramCacheKey()+'|marketDye';
  cloth.customProgramCacheKey = () => key;
  cloth.onBeforeCompile = (shader,renderer) => {
    wind.call(cloth,shader,renderer);
    const varying = 'varying float vMarketWear;\n';
    shader.vertexShader = varying+shader.vertexShader;
    shader.fragmentShader = varying+shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      #ifdef USE_MAP
        if (vMarketWear > 0.) {
          // The overlap under a rail and the folded hems protect the
          // original dye. The live shadow is handled by normal lighting.
          vec2 panel = fract(vMapUv * vec2(4., vMapUv.y>.5 ? 2. : 4.));
          float hem = min(panel.x,1.-panel.x);
          float exposed = smoothstep(.027,.085,hem)*smoothstep(.049,.133,1.-panel.y);
          vec3 pigment = diffuseColor.rgb;
          float value = dot(pigment,vec3(.213,.715,.072));
          vec3 unbleached = vec3(.86,.734,.578)*mix(.26,1.,value);
          diffuseColor.rgb = mix(pigment,unbleached,.164*exposed*vMarketWear);
        }
      #endif
    `);
  };
  return function fabric(kind, n, x, y, z, w, h, yaw = 0, pitch = 0) {
    const [u, t, width, height] = kind === 'board' ? [(n % 2) * 512, 768 + Math.floor(n / 2) * 128, 512, 128]
      : kind === 'rug' ? [n * 256, 0, 256, 512] : [n * 256, 512, 256, 256];
    const phase=x*2.63+z*.91+n*1.347;
    const scallops=7+Math.floor(1.45*(1+Math.sin(phase)));
    const cols = kind === 'rug' ? 9 : kind === 'shade' ? h<0.36 ? 4*scallops : 9 : 1;
    const onLine = kind==='rug' && rugLines.includes(z);
    const rows = kind==='shade' ? (h>0.36 ? 6 : 2) : onLine ? 5 : kind==='rug' ? 3 : 1;
    const g = kind==='board' ? signPanel(w,h) : new THREE.PlaneGeometry(w,h,cols,rows);
    const { uv, position } = g.attributes;
    for (let i = 0; i < uv.count; i++) {
      const a = uv.getX(i), b = uv.getY(i);
      if (kind === 'shade') {
        if (h>.36) {
          // Stall canopies span two battens, while wall shades return
          // straight into the masonry. Pin the cloth over both battens.
          const between = pitch===-PI/2 ? Math.sin(a*PI) : 1;
          const sag = .144+.029*Math.sin(phase+a*PI*6)-.018*Math.sin(a*PI*9);
          position.setZ(i,-sag*Math.sin(b*PI)*between);
        }
        else {
          // Uneven gathered seams. Pin the upper hem to the roof and
          // let the lower edge sag a little more between the supports.
          const fold=a*scallops, wave=Math.sin(phase+fold*2.6);
          const depth=.074+.033*wave+.016*Math.sin(fold*4.13+phase);
          const drape=.035*Math.sin(PI*a)+.022*Math.sin(phase+fold*1.28);
          position.setX(i,position.getX(i)+.089*(1-b)*Math.sin(PI*a)*wave);
          position.setZ(i,(1-b)*(.033*Math.sin(fold*PI*2+phase)+.028*wave));
          position.setY(i,position.getY(i)-(1-b)*(drape+depth*Math.abs(Math.sin(PI*fold))));
        }
      } else if(kind === 'rug') {
        const roll=.034*Math.cos(a*PI*6+.96*b+n+x)+.029*Math.sin(a*PI*3+phase+b*.7);
        position.setZ(i,.018+(1-b)*roll);
        position.setY(i,position.getY(i)+0.013*(1-b)*Math.sin(a*PI*6+n));
        if (onLine) {
          position.setY(i,position.getY(i)+b*(lineHeight(x+position.getX(i))-y-h/2));
        }
      }
      uv.setXY(i, (u + 2 + uv.getX(i) * (width - 4)) / 1024, 1 - (t + 2 + (1 - uv.getY(i)) * (height - 4)) / 1024);
    }
    g.computeVertexNormals();
    g.rotateX(pitch).rotateY(yaw).translate(x, y, z);
    // Stop falling rain under canvas roofs. The vertical valance and
    // hanging stock leave the adjacent lane open to the weather.
    if (kind==='shade' && pitch!==0) level.rainShelter(g);
    level.mesh(cloth, g);
    // Split warp ends hang from the actual folded bottom edge. Keep them
    // out of the free-swinging cables and align both sides of each rack.
    if(kind==='rug' && !onLine) {
      const points=[],coords=[],idx=[];
      const threads=23+Math.floor(3.75*(1+Math.sin(phase)));
      for(let j=0;j<threads;j++) {
        const knot=phase+j*2.413;
        const at=(j+.5+.22*Math.sin(knot))*cols/threads;
        const k=(cols+1)*rows+Math.floor(at);
        const t=at-Math.floor(at);
        const u=position.getX(k)*(1-t)+position.getX(k+1)*t;
        const v=position.getY(k)*(1-t)+position.getY(k+1)*t;
        const r=position.getZ(k)*(1-t)+position.getZ(k+1)*t;
        const drift=.016*Math.cos(knot*.34)+.008*Math.cos(knot);
        const len=.09+.02*Math.sin(knot)+.026*Math.sin(knot*.37)+.018*Math.cos(phase);
        const thick=.009+.003*Math.sin(knot*1.48);
        for(const [offset,down] of [[-thick,0],[thick,0],[drift-.005,1],[drift+.005,1]]) {
          points.push(u+Math.cos(yaw)*offset,v-down*len,r-Math.sin(yaw)*offset);
          coords.push(.013,.064);
        }
        const i=4*j;
        idx.push(i,i+2,i+1,i+1,i+2,i+3);
      }
      const fringe=new THREE.BufferGeometry();
      fringe.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      fringe.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
      fringe.setIndex(idx);
      fringe.computeVertexNormals();
      level.mesh(cloth,fringe,{cast:false});
    }
    if (kind==='shade' && h<.36) {
      // Loose cords fall in small bunches from the gathered seams.
      // Share the valance's wind anchor. Open ends save the unseen caps.
      for(let j=1;j<scallops;j++) {
        const knot=phase+j*2.41;
        const count=1+Math.floor(1.49*(1+Math.sin(knot)));
        const i=rows*(cols+1)+4*j;
        for(let k=0;k<count;k++) {
          const length=.079+.025*Math.sin(knot+k*1.83)+.018*Math.cos(j*3.27);
          const lean=.19*Math.sin(knot*.7)+.265*(k-(count-1)/2);
          const cord=new THREE.CylinderGeometry(.005,.013,length,4,1,true);
          cord.translate(0,-length*.5,0).rotateZ(lean);
          cord.translate(position.getX(i),position.getY(i),position.getZ(i));
          const tex=cord.attributes.uv;
          for(let p=0;p<tex.count;p++) tex.setXY(p,tasselU,tasselV);
          level.mesh(cloth,cord);
        }
      }
    }
  };
}

// A fine, gently mottled cuticle for plant surfaces. Reserve the sharp
// mineral flecks of the plaster scan for the architecture.
function cuticle() {
  const texels = new Uint8Array(128 * 128 * 4);
  let seed = 73913;
  for(let i=0;i<128;i++) for(let j=0;j<128;j++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const u=2*PI*i/128,v=2*PI*j/128, k=(j*128+i)*4;
    const wax=208+4*Math.cos(u*3+Math.sin(v)*2)+6*Math.sin(v*2+u);
    const spot=(seed>>>24)/255;
    const tone=wax+11*(spot-0.5)-(spot>0.973 ? 23 : 0);
    texels[k]=tone; texels[k+1]=tone; texels[k+2]=tone; texels[k+3]=255;
  }
  const texture=new THREE.DataTexture(texels,128,128);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export function build(level) {
  const { box, window, finish } = streetPlan(level);
  const cyl = level.cyl.bind(level);
  const fabric = textiles(level);
  const ornaments = new DetailLayer(level);
  const peel = cuticle();
  for (const [name, parent, color] of [
    ['ochre', 'wornPlaster', 0xffc77f], ['rose', 'wornPlaster', 0xf39d7b], ['limestone', 'concrete', 0xffecb4],
    ['azure', 'wood', 0x268691], ['terracotta', 'plaster', 0xc35734], ['celadon', 'tiles', 0x22a6ab],
    ['olive', 'plaster', 0x628535], ['orange', 'plasterWhite', 0xff9400],
  ]) {
    const m = level.mats.get(parent).clone();
    m.name = name;
    delete m.userData.unify;
    m.color.setHex(color);
    level.mats.mats[name] = m;
    level.mats.surfaceOf.set(m, level.mats.surface(level.mats.get(parent)));
    const wall = name === 'ochre' || name === 'rose';
    level.mats.applyUnify(m, { grime: wall?0.91:0.25, wet: wall?0.5:0.16, sat: 1, contact: wall?1:0.7, streaks: wall?1:0.25 });
    // Apply the softer rind after applyUnify has normalized the shared scan.
    if (name==='olive' || name==='orange' || name==='terracotta') {
      if(name!=='terracotta') m.map=peel;
      m.normalScale?.set(0.044,0.044);
      m.roughness=0.71;
    }
  }
  // These exterior batches span unrelated streets. Sampling the combined
  // bounds missed entire walls at the pottery and rug market turns.
  for (const name of main) level.mats.get(name).userData.pvsGlobal = true;
  if (level.saffronTimber) {
    const timber=level.mats.get('wood');
    timber.map=level.saffronTimber;
    timber.color.setHex(0xf3e3d2);
    timber.normalMap=level.saffronTimberNormal ?? null;
    timber.roughnessMap=level.saffronTimberRoughness ?? null;
    timber.normalScale.set(.88,.88);
  }
  if (level.saffronPlaster) {
    for (const [key,tint] of [['ochre',0xd99c5e],['rose',0xd76d52]]) {
      const m=level.mats.get(key);
      m.map=level.saffronPlaster;
      m.color.setHex(tint);
      m.normalMap=level.saffronPlasterNormal ?? null;
      m.roughnessMap=level.saffronPlasterRoughness ?? null;
      m.normalScale.set(1,1);
    }
  }
  const palmMap=level.saffronPalm ?? fallbackPalm();
  const palm=new THREE.MeshStandardMaterial({
    name:'datePalm',map:palmMap,alphaTest:.42,side:THREE.DoubleSide,roughness:.86,
    emissive:0x354328,emissiveMap:palmMap,emissiveIntensity:1.4,
  });
  windMaterial(level,palm,'palmFronds',`
    // Bend the cutout along its midrib, keeping the stem pinned.
    if (position.y > 1.95) {
      float flex = uv.x*uv.x;
      float gust = sin(2.55*breezeTime - dot(position.xz,vec2(.92,.41)));
      float flutter = sin(6.4*breezeTime - 4.*uv.x + 5.*uv.y + position.z);
      bend.xz = flex*wind*(.039*gust + .014*flutter);
      bend.y = strength*flex*(.094*gust + .043*flutter);
    }
  `);
  const deco = (m, x, y, z, w, h, d) => box(m, x, y, z, w, h, d, trim);
  const ball = (m, x, y, z, a, b, c, seed = 1) => level.mesh(m, new THREE.IcosahedronGeometry(1, seed)
    .scale(a, b, c).translate(x, y, z), { worldUV: 1.3, cast: seed > 0 });
  const plinth = (m, x, z, w, d, h, planted = false) => {
    // Keep the full solid for navigation. Only the middle course is visible
    // between the footing and cap, including when seen from the high walk.
    box(m, x, h / 2, z, w, h, d, { render: false });
    box(m, x, h / 2 + 0.04, z, w, h - 0.34, d, detail);
    if (planted) {
      // Return the coping around the bed. The soil sits below the lip,
      // so neither its edges nor a horizontal slab project above the stone.
      for (const s of sides) {
        box('limestone',x,h-.065,z+s*(d/2-.025),w+.12,.14,.17,detail);
        box('limestone',x+s*(w/2-.025),h-.065,z,.17,.14,d-.22,detail);
      }
    } else box('limestone', x, h - 0.065, z, w + 0.12, 0.14, d + 0.12, detail);
    deco('concreteDirty', x, 0.10, z, w + 0.06, 0.24, d + 0.06);
    level.blob(x, z, w + 1, d + 1);
  };

  // Water from the jets wets the mosaic and the porous flagstones beyond.
  // Reuse the weather noise, keeping the dry joints broken up across tiles.
  function splashZone(mat) {
    const prior = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey()+'|saffronSpray';
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (shader,renderer)=>{
      prior.call(mat,shader,renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        vec2 basinOffset = vUWP.xz - vec2(-2.6,-1.0);
        float basinR2 = dot(basinOffset, basinOffset);
        if (basinR2 < 21.0 && vUWP.y < .06 && uUnifyMode < .5) {
          vec4 spray = texture2D(uNoise, basinOffset*.16);
          float moisture = 1.0 - smoothstep(2.0,4.52,sqrt(basinR2));
          // Six setts per two metre repeat. Water wicks along the joints
          // in the paving outside the raised mosaic.
          vec2 joint = abs(fract(vUWP.xz*3.+.5)-.5);
          float wick = vUWP.y < .01 ? 1.-smoothstep(.02,.13,min(joint.x,joint.y)) : 0.;
          float pool = smoothstep(.59,.81,.52*spray.g+.33*spray.r+.15*spray.a+.46*moisture+.13*wick);
          pool *= smoothstep(0.0,.16,moisture);
          float damp = max(pool,moisture*.58);
          diffuseColor.rgb *= 1.0 - (.45+.17*wick)*damp;
          roughnessFactor = min(roughnessFactor,mix(1.0,.093,damp));
          vec3 flatWater = (viewMatrix * vec4(0.,1.,0.,0.)).xyz;
          normal = normalize(mix(normal,flatWater,pool*.76));
        }
        #include <emissivemap_fragment>
      `);
    };
  }

  // Oriented facade details. Shutters are recessed against a dark reveal, with raised louvres.
  function fitWindow(x, y, z, yaw, balcony, n, planterFits) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    if (Math.abs(x)>33 && y<3) fanlight(ornaments,x,y,z,yaw);
    function part(mat, u, h, r, w, a, d, cast = false) {
      return box(mat, x + cos * u + sin * r, y + h, z + cos * r - sin * u, w, a, d, { ...trim, rot: yaw, cast });
    }
    const inset = (...args) => omitBacking(part(...args));
    const paint = n % 3 === 1 ? 'woodDark' : 'azure';
    const street = y<3.5 || (Math.abs(x)<14 && Math.abs(z)<9);
    const detailed = street || (Math.abs(x)<36 && Math.abs(z)<30);
    inset('limestone', 0, 0, 0.04, 1.48, 2.12, 0.12);
    // Balcony leaves close at ankle height above the landing. Ordinary
    // windows retain a deep sill for the shutter catches and flower box.
    const drop = balcony ? .132 : 0;
    inset('black', 0, -drop/2, 0.115, 1.21, 1.93+drop, 0.05);
    inset(paint, 0, -drop/2, 0.15, 1.14, 1.82+drop, 0.06);
    if (!street) {
      part('woodDark', 0, 0, 0.176, 0.06, 1.89, 0.05);
      for (let j = -3; j <= 3; j++) inset(paint, 0, j * 0.24, 0.196, 1.138, 0.07, 0.05);
    }
    inset('limestone', 0, 1.06, 0.15, 1.67, 0.13, 0.33, true);
    if (balcony) inset('limestone', 0, -1.078, .13, 1.43, .086, .318, true);
    else inset(Math.abs(x)===35.8?'limestone':'terracotta', 0, -1.02, 0.13, 1.62, 0.14, 0.35, true);
    // Break up the identical shutters with angled slats, a weathered
    // keeper and a cast iron balcony box anchored to the lower rail.
    const side=(n%2===0)?1:-1;
    if (detailed) {
      const edge=(u,t,a,b,h,depth,material,kind='metal',tilt=0)=>
        ornaments.box(x+cos*u+sin*a,y+t,z+cos*a-sin*u,b,h,depth,material,kind,0,yaw,tilt);
      if (street) {
        // The pottery lane workshops close with solid timber leaves.
        // Use louvres for the ventilated market and the flats above.
        const boarded = Math.abs(x)>30 && Math.abs(z)<9;
        const painted = n%3===1 ? 0x8d5b3b : n%2 ? 0x688583 : 0x538273;
        for (const u of [-.545,0,.545]) edge(u,-drop/2,.228,u ? .102 : .073,1.858+drop,.115,painted,'wood');
        for (const t of [-.872-drop,0,.872]) edge(0,t,.227,1.057,.095,.102,painted,'wood');
        if (boarded) {
          for (const f of sides) {
            for(let j=0; j<4; j++) {
              const u = f*(.091+j*.117);
              const board = new THREE.BoxGeometry(.111,1.72,.067);
              const uv = board.attributes.uv;
              // The long axis of the chestnut scan follows the boards.
              for(let i=0; i<uv.count; i++) {
                uv.setXY(i,uv.getY(i)*1.21+.19*j,uv.getX(i)*.15+u+.47*f);
              }
              board.userData.detailUV = true;
              const shade = new THREE.Color(painted).multiplyScalar(.74+.093*Math.sin(x+5*u+2*j));
              ornaments.add(board.translate(u,0,.211).rotateY(yaw).translate(x,y,z),shade,'wood');
            }
            for (const t of [-.725,.725]) {
              edge(f*.372,t,.262,.312,.049,.041,0x453128);
              ornaments.bolt(x+cos*f*.242+sin*.282,y+t,z+cos*.282-sin*f*.242,.014,0xb38753,sin,0,cos);
            }
          }
        } else for (let j=0; j<12; j++) {
          const v = -.751+j*.128+(j>=6 ? .094 : 0);
          const blade = new THREE.PlaneGeometry(1.032,.13,1,2);
          const p = blade.attributes.position;
          for (let i=0; i<6; i++) {
            const k = i>>1;
            p.setY(i,v+[.062,-.041,-.062][k]);
            p.setZ(i,[.207,.25,.246][k]);
          }
          blade.computeVertexNormals();
          const tone = new THREE.Color(painted).multiplyScalar(.86+.14*Math.cos(j*8.19+x));
          ornaments.add(blade.rotateY(yaw).translate(x,y,z),tone,'wood');
        }
        edge(0,-.002,.29,.182,.053,.029,0xb28356);
        if(y<3.5) for(const f of sides) for(const v of [-.725,.725])
          edge(.573*f,v,.28,.102,.068,.052,0x433328);
      } else {
        for (const v of [-0.67,0.67]) edge(0,v,0.222,1.13,0.069,0.046,0x573825);
        edge(.076*side,-.09,.247,.193,.111,.061,0xb78343);
        if (n%3===1) {
          for(let j=-2;j<=2;j++) edge(0,j*.238+.086,.216,1.079,.125,.038,0x74503b,'wood',-.46);
        }
      }
      if(planterFits && !balcony && y>3.6 && n%3!==1 && Math.abs(x)>4) {
        edge(0,-0.93,0.446,1.32,0.312,0.32,0xa85131,'stone');
        edge(0,-0.78,0.446,1.36,0.05,0.36,0xbd7241,'stone');
        for(const v of [-0.43,0.43]) edge(v,-1.13,0.374,0.071,0.087,0.46,0x513a31);
        vine(ornaments,x+sin*0.61,y-0.68,z+cos*0.61,yaw,1.21,0.79,x-z);
      }
    }
    if (!balcony) return;
    part('limestone', 0, -1.23, 0.58, 2.46, 0.23, 1.17, true);
    for (const side of sides) {
      part('woodDark', side * 1.12, -0.18, 0.62, 0.09, 0.085, 1.08);
      part('woodDark', side * 0.86, -1.46, 0.34, 0.18, 0.34, 0.76);
      if (!detailed) continue;
      const rail = (u,h,r) => [x+cos*u+sin*r,y+h,z+cos*r-sin*u];
      for (const r of [.21,.43,.65,.87]) {
        ornaments.rod(rail(side*1.12,-1.12,r),rail(side*1.12,-.219,r),.021,0x524638,'metal',4);
      }
      ornaments.rod(rail(side*.86,-1.94,.03),rail(side*.86,-1.33,.9),.127,0xd7b288,'stone',5);
    }
    for (let k = -5; k <= 5; k++) part('metalDark', k * 0.22, -0.66, 1.1, 0.052, 0.96, 0.052);
    part('woodDark', 0, -0.18, 1.1, 2.36, 0.095, 0.105);
    if (detailed) {
      vine(ornaments,x+sin*1.143+cos*side*0.868,y-0.105,z+cos*1.143-sin*side*0.868,yaw,0.53,1.15,x+z);
    }
    fabric('rug', n % 4, x + sin * 1.21, y - 1.05, z + cos * 1.21, 1.06, 1.84, yaw);
  }

  function skirting(x, z, w, d, base = 0) {
    const bottom = base ? 0.02 : -0.03;
    deco('concreteDirty', x, base + (0.7 + bottom) / 2, z, w + 0.055, 0.7 - bottom, d + 0.055);
    deco('limestone', x, base + 0.75, z, w + 0.08, 0.11, d + 0.08);
  }
  function house(x, z, w, d, h, n, front = 1, side = 1, base = 0, tower = false) {
    const mat = main[n % main.length];
    box(mat, x, base + h / 2, z, w, h, d, { uv: 3.3 });
    // A zero facing denotes a party wall. The row shares one skirting
    // course, and fittings stay clear of the adjoining house.
    if (front && side) skirting(x, z, w, d, base);
    for (const s of sides) for (const f of sides) {
      deco('limestone', x + (w / 2 - (side ? 0.15 : 0.225)) * s, base + h / 2 + 0.24,
        z + (d / 2 - (front ? 0.15 : 0.2)) * f, 0.37, h - 0.96, 0.37);
    }
    deco('limestone', x, base + h - 0.31, z, w + 0.24, 0.3, d + 0.24);
    box('terracotta', x, base + h, z, w + 0.6, 0.19, d + 0.6, detail);
    if(Math.abs(x)===19 || Math.abs(x)===35) {
      eaves(ornaments,x,base+h,z+front*d/2,w,front===1?0:PI);
      // Butt the side course against the back edge of the front course.
      eaves(ornaments,x+side*w/2,base+h,z-front*.125,d-.25,side*PI/2);
    }
    if (tower) {
      bellVent(ornaments,x,z+d/2,0);
      bellVent(ornaments,x,z-d/2,PI);
      return;
    }
    const nx = front ? Math.floor(w / 3) : 0, nz = side ? Math.floor(d / 3.5) : 0;
    for (let i = 0; i < nx; i++) {
      window(x + w * ((i + 0.5) / nx - 0.5), base + h - 2.12, z + front * d / 2, front > 0 ? 0 : PI, (n + i) % 3 === 0 && h + base > 7, n + i);
    }
    for (let i = 0; i < nz; i++) {
      window(x + side * w / 2, base + h - 2.12, z + d * ((i + 0.5) / nz - 0.5), side * PI / 2, i === 1 && h + base > 7, n + i + 2);
    }
    if (h > 7 && x!==0) {
      const cx = x + 0.23 * w, cz = z + 0.15 * d;
      deco('plasterWhite', cx, base + h + 0.7, cz, 0.8, 1.4, 0.86);
      deco('terracotta', cx, base + h + 1.42, cz, 1, 0.14, 1.06);
    }
  }

  // The curved spandrel is one solid mesh. Its opening has no hidden rectangular collision.
  function arch(x, z, width, axis, name, wall = 'plasterWhite', floor = 0) {
    const top = 4.8, spring = 2.57, r = width / 2;
    const angle = axis ? PI / 2 : 0;
    carvedArch(ornaments,x,z,r,angle);
    const shape = new THREE.Shape();
    shape.moveTo(-r, spring); shape.absarc(0, spring, r, PI, 0, true);
    shape.lineTo(r, top); shape.lineTo(-r, top); shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.54, bevelEnabled: false, curveSegments: 10 });
    g.translate(0, floor, -0.27).rotateY(angle).translate(x, 0, z);
    level.mesh(wall, g, { worldUV: 2.6 });
    level.game.physics.addTrimesh(new THREE.Mesh(g), { surface: 'concrete' });
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = PI * (i + 0.5) / n, t = i === 6 ? 0.42 : 0.27;
      // Wedge-shaped stones meet along radial joints. Rectangular blocks
      // crossed on the inner curve, putting both colours on the same face.
      const b = new THREE.BoxGeometry(t, 1, 0.7);
      const p = b.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const radius = r + t / 2 + p.getX(j);
        p.setXY(j, radius, Math.sign(p.getY(j)) * (radius * Math.tan(PI / (2 * n)) - 0.005));
      }
      b.computeVertexNormals();
      b.rotateZ(a).translate(0, spring + floor, 0).rotateY(angle).translate(x, 0, z);
      level.mesh(i % 2 === 0 ? 'limestone' : 'plaster', b, { worldUV: 1 });
    }
    for (const s of sides) {
      const offset = s * (r + 0.33), cx = x + (axis ? 0 : offset), cz = z + (axis ? offset : 0);
      box(wall, cx, floor + top / 2, cz, axis ? 0.55 : 0.66, top, axis ? 0.66 : 0.55);
      for (const y of [0.21, spring]) deco('limestone', cx, floor + y, cz, 0.83, 0.22, 0.83);
    }
    (level.doors ||= []).push({ name, x, z, nx: axis ? 1 : 0, nz: axis ? 0 : 1, y0: floor, top: spring, w: width });
  }

  function lantern(x, y, z, reach, lit = true) {
    lanternCage(ornaments,x,y,z);
    cyl('metalDark', v(x, y, z), v(x, y + reach, z), 0.021, 6);
    cyl('metalDark', v(x, y - 0.13, z), v(x, y + 0.08, z), 0.28, 8, { r2: 0.08 });
    if (lit) cyl('light', v(x, y - 0.5, z), v(x, y - 0.13, z), 0.13, 8, { r2: 0.19, cast: false });
    else ornaments.rod([x,y-.499,z],[x,y-.131,z],.13,0xd6b786,'glass',8,.19);
    cyl('metalDark', v(x, y - 0.64, z), v(x, y - 0.5, z), 0.04, 8, { r2: 0.18 });
  }
  function planter(x, z, wide = false) {
    const w = wide ? 3.5 : 1.56;
    plinth('celadon', x, z, w, 1.42, .82, true);
    const soil = .806;
    box('ground',x,soil-.06,z,w-.218,.12,1.202,{...trim,uv:.94});
    const h = wide ? 4.2 : 2.9;
    fronds(ornaments,x,z,h);
    cyl('woodDark', v(x, 0.8, z), v(x, h, z), 0.18, 9, { r2: 0.12 });
    box('woodDark', x, (0.83 + h) / 2, z, 0.26, h - 0.83, 0.26, { render: false, nav: false, map: false });
    palmCrown(level,palm,x,h,z,wide);
    for (let i = 0; i < (wide ? 7 : 3); i++) {
      const u = x + (i - (wide ? 3 : 1)) * .5;
      for (const s of sides) {
        const phase = u*3.74+z*5.13+s*1.93;
        flowers(ornaments,u+.068*Math.sin(phase),z+s*(.356+.073*Math.cos(phase)),s,soil);
      }
    }
  }

  const print=marketPrint(level), rind=citrus(level), jars=preserveGlass();
  function stall(x, z, n, { fruit = false, face = 1, rear = 1.28, width = 3.96 } = {}) {
    const w = 3.45;
    counter(ornaments,x,z,fruit);
    box('woodDark', x, 0.5, z, w, 1, 1.54, { uv: 1.3, render: !fruit });
    if (fruit) {
      // Keep the full collision body. A close-boarded timber worktop
      // carries the crates at 1 m, with dark backing visible at its joints.
      box('woodDark',x,.487,z,w,.974,1.54,detail);
      for (let i=0;i<8;i++) plank(level,x,.984,z+(i-3.5)*.1925,w+.016,.032,.191);
    }
    level.blob(x, z, 4.45, 2.56);
    const front = 1.28;
    for (const s of sides) {
      if (fruit) for (const f of sides) {
        plank(level, x + 1.64 * s, 1.97, z + 0.68 * f, 0.11, 1.98, 0.11);
      }
      plank(level,x+s*1.798,2.97,z+(rear-front)/2,.086,.092,rear+front-.018);
      deco('wood', x, 2.87, z + 0.68 * s, 3.74, 0.14, 0.14);
      deco('wood', x, 0.32 + (s + 1) * 0.27, z, 3.56, 0.13, 1.65);
    }
    // Keep the overhang over the open aisle. Beside masonry, shorten the
    // opposite edge so the loose hem and tassels can move in a gust.
    fabric('shade', n, x, 3.02, z + (rear - front) / 2, width, rear + front, 0, -PI / 2);
    fabric('shade', n, x, 2.87, z - front, width, 0.31, PI);
    fabric('shade', n, x, 2.87, z + rear, width, 0.31);
    if (fruit) {
      fruitStand(level,ornaments,print,rind,x,z,face,jars);
      ornaments.box(x,.601,z+.817*face,1.364,.372,.052,0x693923,'wood');
      fabric('board', 2, x, .601, z+.845*face, 1.32, .33, face<0?PI:0);
    } else {
      box('wood', x, 1.7, z, w - 0.15, 1.4, 1.26);
      for (let j = -1; j <= 1; j++) {
        for (const s of sides) fabric('rug', (j + n + 4) % 4, x + j, 1.55, z + s * 0.866, 0.96, 2.18, s < 0 ? PI : 0);
        for (let k = 0; k < 3; k++) cyl(['rose', 'azure', 'ochre'][k], v(x + j + (k - 1) * 0.24, 2.47, z - 0.76), v(x + j + (k - 1) * 0.24, 2.47, z + 0.76), 0.112, 9, { cast: false });
      }
    }
  }

  // Lay the court and its borders edge to edge on the same ground plane.
  // The original uninterrupted slab still provides collision and navigation.
  box('paving', 0, -0.25, 0, 120, 0.5, 120, { baseGround: true, map: false, render: false });
  function paving(mat, x, z, w, d) {
    const g = new THREE.PlaneGeometry(w, d).rotateX(-PI / 2).translate(x, 0, z);
    level.mesh(mat, g, { worldUV: mat === 'paving' ? 2.8 : 2, cast: false });
  }
  function border(mat, w, d, innerW, innerD) {
    for (const s of sides) {
      paving(mat, s * (w + innerW) / 4, 0, (w - innerW) / 2, d);
      paving(mat, 0, s * (d + innerD) / 4, innerW, (d - innerD) / 2);
    }
  }
  border('paving', 120, 120, 24, 16);
  border('limestone', 24, 16, 23, 15);
  border('tiles', 23, 15, 22.18, 14.18);
  border('celadon', 22.18, 14.18, 21.82, 13.82);
  paving('tiles', 0, 0, 21.82, 13.82);
  for (const s of sides) {
    // Row houses form a solid boundary, with setback skyline beyond them.
    skirting(0, 34 * s, 83.76, 6);
    skirting(45 * s, 0, 6, 63);
    for (let i = 0; i < 8; i++) {
      const x = -36.75 + 10.5 * i, h = 7.2 + (i * 7 + s + 2) % 5;
      house(x, 34 * s, 10.5, 6, h, i + s + 1, -s, 0);
      // Only these two plots face the open street. The other entrances
      // are on the inner rows and in the weavers' delivery court.
      if (Math.abs(x)===26.25) entrance(ornaments,print,x,31*s,-s,x<0?8:10,s<0?'home':'shop');
      deco(main[(i + 3) % 5], x + s, h / 2 + 1, 42 * s, 10.5, h + 6, 8);
    }
    for (let i = 0; i < 6; i++) {
      const h = 7 + (i + 3) % 4;
      house(45 * s, (i - 2.5) * 10.5, 6, 10.5, h, i + 2, 0, -s);
    }
    // Both teams gather under a timber loggia. No columns divide the
    // standing area. The centre door opens onto the pottery lane, while
    // the two side gates turn behind the houses on the outer streets.
    for (const f of sides) {
      house(35 * s, f * 11, 1.6, 18, 7.6, f + 2, f, -s);
      plinth('plaster', 38.1 * s, f * 28, 7.8, 6, 4.8);
      entrance(ornaments,print,38.1*s,25*f,-f,6+f,s===f?'goods':'home');
      entrance(ornaments,print,42*s,5.28*f,-s,2+f,'home',true);
      plinth('rose', 30.5 * s, f * 24, 1.3, 13.97, 3.75);
      planter(30.5 * s, 13 * f);
      const gate = 9.2 * f, yaw = f < 0 ? 0 : PI;
      arch(39.9 * s, gate, 2.88, false, f < 0 ? 'Cistern gate' : 'Market gate');
      box('ochre', 36.8 * s, 2.4, gate, 2, 4.8, .64);
      box('plasterWhite', 38.9 * s, 5.52, gate, 6.2, 1.44, .62, above);
      deco('terracotta', 38.9 * s, 6.27, gate, 6.27, .16, 1.15);
      eaves(ornaments, 38.9 * s, 6.25, gate - f * .43, 6.19, yaw);
      exposedStone(ornaments, 36.78 * s, gate - f * .325, yaw, 1.52, .14, f * 1.53);
      window(36.79 * s, 2.33, gate - f * .32, yaw, false, f + 1);
      const z = 15.25 * f;
      box('rose', 40.16 * s, 2.85, z, 3.68, 5.7, 4.5);
      deco('terracotta', 40.16 * s, 5.73, z, 3.88, .16, 4.87);
      window(40.16 * s, 2.51, 13 * f, yaw, false, f + 2);
      window(38.32 * s, 2.25, z, -s * PI / 2, false, f + 2);
      deco('terracotta', 40.16 * s, 1.37, 12.8 * f, 1.89, .32, .37);
      vine(ornaments, 40.16 * s, 1.69, 12.6 * f, yaw, 1.8, .94, f * s);
    }
    arch(35.5 * s, 0, 2.68, true, 'Pottery gate', 'ochre');
    box('ochre', 35 * s, 5.89, 0, 1.6, 2.18, 4, above);
    deco('terracotta', 35 * s, 7.02, 0, 2.1, .18, 4);
    level.rainShelter(box('wood', 38.9 * s, 5.12, 0, 6.2, .23, 10, above));
    for (let i = -2; i <= 2; i++) plank(level, 38.9 * s, 4.91, 2.37 * i, 6.22, .26, .195);
    for (const f of sides) {
      const z = 4.74 * f;
      lantern(39.5 * s, 3.84, z, 1.15);
      level.interiorLight(39.5 * s, 3.1, z, 0xffd9a9, 13, 9);
    }
    plinth('plasterWhite', 30.5 * s, 0, 1.3, 14.2, 3.65);
    const houseYaw=s*PI/2;
    const wall=s*35.8;
    exposedStone(ornaments,wall+s*.005,-s*7.449,houseYaw,2.67,.766,s*2.41);
    level.decalA('leak2',v(wall,1.23,-s*7.64),v(s,0,0),1.69,.498);
    for(const dz of [3.32,7.64]) window(wall,2.53,-s*dz,houseYaw,false,s>0?0:1);
    const pipe=wall+.117*s,pz=-s*6.211;
    ornaments.rod([pipe,.38,pz],[pipe,7.1,pz],.064,0x976041,'metal',10);
    ornaments.pipe([[pipe,7.082,pz],[pipe,7.21,pz],[wall,7.36,pz]],.064,0x976041,'metal',10,5);
    ornaments.pipe([[pipe,.398,pz],[pipe,.297,pz],[pipe+.086*s,.208,pz],[pipe+.193*s,.181,pz]],
      .064,0x976041,'metal',10,7);
    ornaments.rod([pipe+.177*s,.185,pz],[pipe+.201*s,.179,pz],.074,0xc48b5c,'metal',10);
    ornaments.rod([pipe+.199*s,.179,pz],[pipe+.207*s,.177,pz],.055,0x2f2519,'metal',10);
    level.blob(pipe+.197*s,pz,.76,.48);
    for(const y of [.57,1.413,3.16,5.85,7]) {
      ornaments.rod([pipe,y,pz],[pipe,y+.058,pz],.081,0xc58b53,'metal',9);
      ornaments.box(pipe-s*.075,y+.029,pz,.113,.056,.177,0x765842,'metal');
    }
    const hookZ=-s*5.33;
    sconce(ornaments,wall,hookZ,s);
    petals(ornaments,s);
    plank(level,wall+s*.316,3.533,hookZ,.72,.087,.089);
    ornaments.rod([wall,3.021,hookZ],[wall+s*.416,3.523,hookZ],.033,0x40342e,'metal',5);
    lantern(wall+s*.587,3.216,hookZ,.326,false);
    ornaments.box(wall+s*.197,4.265,-s*5.85,.389,.276,1.924,0x99482b,'stone');
    ornaments.box(wall+s*.197,4.419,-s*5.85,.424,.063,1.976,0xc9653a,'stone');
    vine(ornaments,wall+s*.407,4.527,-s*5.85,houseYaw,1.836,2.31,s*1.21);
    // Twin merchant houses face the fruit market. Each doorway leads to a recessed shop.
    house(s * 19, -12, 11, 11, s > 0 ? 9 : 11.3, s + 1, 1, -s);
    house(s * 19, 12, 11, 10, 5.4, s + 3, -1, -s, 4.8);
    for (const j of sides) {
      box(s > 0 ? 'plasterGreen' : 'rose', s * 19 + j * 3.93, 2.4, 12, 3.14, 4.8, 10);
    }
    for (const z of [7.28, 16.72]) arch(19 * s, z, 3.4, false, 'Spice shop', 'plaster');
    // The shop loft bridges both recessed storefronts.
    level.rainShelter(box('plaster', 19 * s, 4.84, 12, 10.93, 0.12, 10, { ...above, render: false }));
    deco('plaster', 19 * s, 4.84, 12, 4.76, 0.12, 8.94);
    box('plaster', 19 * s, 2.39, 12, 4.72, 4.78, 3.5);
    // Hand-painted shop fronts at the two doorways.
    for (const f of sides) {
      for (const j of sides) deco('limestone', s * 19 + j * 3.95, 0.36, 12 + f * 5.03, 3.14, 0.76, 0.12);
      const z = 12 + 3.25 * f;
      lantern(s * 19, 3.64, z, 1.14);
      level.interiorLight(s * 19, 3, z, 0xffcba1, 9, 4);
      entrance(ornaments, print, s * 19, 12 + f * 1.75, f, (s<0?4:8)+f, f<0?'shop':'goods');
      // Keep plaster trim out of the open centre of the portal.
      const signWidth = f<0 ? 2.22 : 1.62;
      deco('woodDark', s * 19, 5.43, 12 + f * 5.065, signWidth+.09, signWidth/4+.09, .12);
      print(f<0?'Spezie':'Consegne', s * 19, 5.43, 12 + f * 5.13, signWidth, signWidth/4, f < 0 ? PI : 0);
      for (const j of sides) {
        // The projecting houses at the bend cover one window bay.
        if ((f < 0 && j === 1) || (f > 0 && s < 0 && j > 0)) continue;
        const x = s * 19 + j * 3.95;
        window(x, 2.6, 12 + f * 5, f > 0 ? 0 : PI, false, j + 1);
      }
    }
    // Stock beside the outer gates stays clear of the passage through the houses.
    for (const f of sides) {
      level.prop('aircon2', s * 24.6, -10.75 + f * 2.75, s * PI / 2, { mount: true, y: 3.88 });
      level.prop('woodCrate', s * 25.2, f * 14, 0, { scale: 0.85 });
      level.prop('trashCan', s * 25.24, f * 16);
    }
    for (const z of [-3.6, 3.6]) {
      arch(12.1 * s, z, 3.6, true, 'Piazza arcade', 'plasterWhite');
      piazzaPiers(ornaments,12.1*s,z,1.8);
      box('terracotta', 12.1 * s, 4.86, z, 1.05, 0.12, 5, above);
    }
    deco('terracotta', 12.1 * s, 4.86, 0, 1.05, 0.12, 2.2);
    fabric('rug', s + 1, s * 11.77, 3, 0, 1.5, 3.16, -s * PI / 2);
    deco('woodDark', s * 11.77, 4.58, 0, 0.22, 0.16, 1.82);
    plinth('plasterWhite', 12.1 * s, 0, 0.57, 2.28, 4.81);
    fabric('board', 0, s * 12.405, 2.15, 0, 1.95, 0.49, s * PI / 2);
    planter(s * 18.72, -3.56, true);
    stall(s * 18.55, s * .35, s < 0 ? 0 : 1);
    planter(s * 21.18, 4.83);
    for (const z of rugLines) {
      level.wire(v(lineSpan*s, 7.05, z), v(0, 7.05, z), 1.25);
      ornaments.rod([13.54*s,7.05,z],[lineSpan*s,7.05,z],.046,0x514236,'metal',8);
      ornaments.bolt(13.489*s,7.05,z,.096,0x836344,-s,0,0);
      // Leave the ends of each wire bare beside the upper flats and
      // window boxes. Each textile still hangs from the curve of its wire.
      const offsets = z < 0 ? [3.35, 7, 9.6] : [3, 6.35, 9.6];
      for (const [i, k] of offsets.entries()) {
        fabric('rug', (i + (s > 0 ? 2 : 1)) % 4, s * k, lineHeight(k)-.59, z, .73, 1.18);
        for (const hand of sides) {
          const peg = s*k+.274*hand, h = lineHeight(peg);
          ornaments.rod([peg,h-.055,z+.026],[peg,h+.04,z+.011],.016,0xb58755,'wood',4);
        }
      }
    }
  }

  // A tiled octagonal fountain, flanked by fruit and silk traders. The center remains walkable.
  for (const [y, radius, r2, h, mat] of [
    [0, 1.62, 1.62, 0.18, 'limestone'], [0.18, 1.42, 1.52, 0.65, 'celadon'],
    [0.83, 1.58, 1.58, 0.14, 'limestone'], [0.97, 1.36, 1.36, 0.03, 'celadon'],
    [1, 0.48, 0.19, 0.72, 'limestone'], [1.72, 0.28, 0.89, 0.33, 'celadon'],
    [2.05, 0.91, 0.91, 0.10, 'limestone'], [2.15, 0.26, 0.1, 0.43, 'limestone'],
  ]) {
    const g = cyl(mat, v(-2.6, y, -1), v(-2.6, y + h, -1), radius, 8, { r2, uv: 1.45 });
    level.game.physics.addTrimesh(new THREE.Mesh(g), { surface: 'concrete' });
    level.navGeos.push(g);
  }
  ball('celadon', -2.6, 2.68, -1, 0.2, 0.2, 0.2);
  level.blob(-2.6, -1, 4.8, 4.8);
  stall(6, -3.6, 2, { fruit: true });
  stall(-6.6, 4.8, 1, { fruit: true, face: -1 });
  stall(-7, -5.85, 0);
  stall(6.5, 5.3, 3);
  planter(1.2, 6.4);
  planter(3.5, -6.6);
  // The clockless campanile marks the stairs from every approach.
  house(0, -9.7, 5.2, 5, 10.8, 0, 1, 1, 0, true);
  ornaments.bolt(0,7.05,-7.204,.122,0x926931);
  ornaments.rod([0,7.05,-7.16],[0,7.05,rugLines[0]],.042,0x514236,'metal',8);
  ornaments.rod([0,6.81,-7.2],[0,7.05,rugLines[0]],.029,0x514236,'metal',6);
  for (const s of sides) for (const j of sides) {
    deco('plasterWhite', s * 1.92, 12.64, -9.7 + j * 1.92, 0.61, 3.68, 0.61);
    deco('limestone', s * 1.92, 13.87, -9.7 + j * 1.92, 0.85, 0.32, 0.85);
  }
  deco('woodDark', 0, 14.38, -9.7, 4.55, 0.46, 4.55);
  deco('limestone', 0, 14.75, -9.7, 5.1, 0.31, 5.1);
  deco('woodDark',0,1.29,-7.16,1.7,2.56,.13);
  lanePlaques(level,ornaments);
  runoff(level);
  belfry(ornaments);
  campanileDoor(level,ornaments);
  level.mesh('celadon', new THREE.SphereGeometry(2.24, 22, 10, 0, 2 * PI, 0, PI / 2)
    .scale(1, 1.32, 1).translate(0, 14.86, -9.7), { worldUV: 3 });
  cyl('orange', v(0, 17.8, -9.7), v(0, 19.14, -9.7), 0.11, 8, { r2: 0.03 });
  ball('orange', 0, 18.29, -9.7, 0.28, 0.28, 0.28);

  // Cistern walk. A stair at either end and a third descending to the tower.
  box('brick', 0, 1.4, -22, 20, 2.8, 5);
  // A continuous rear parapet cap and tile band wrap over both end faces.
  deco('celadon', 0, 3.46, -24.28, 20.06, 0.21, 0.47);
  deco('limestone', 0, 3.69, -24.28, 20.09, 0.09, 0.51);
  for (const s of sides) {
    level.stairs('limestone', s * 17, -22, -s * PI / 2, 5, 2.8, 7, 0, { name: 'Cistern' });
    box('plaster', 6 * s, 3.27, -19.72, 8, 0.94, 0.42);
    deco('terracotta', 6 * s, 3.74, -19.72, 8.09, 0.11, 0.49);
    box('plaster', 5 * s, 3.26, -24.28, 10, 0.92, 0.42);
    box('plaster', 2.2 * s, 3.91, -22, 0.7, 2.22, 1.26);
    deco('limestone', 2.2 * s, 5.06, -22, 0.89, 0.19, 1.38);
    // The cistern parapets carry a continuous tile course and a pair of
    // shaded recesses around the central descent.
    deco('celadon', s * 6, 3.46, -19.72, 8.06, 0.21, 0.47);
    const px = s * 2.2;
    deco('celadon', px, 3.05, -22, 0.79, 0.49, 1.36);
    deco('celadon', px, 4.92, -22, 0.79, 0.15, 1.36);
    for (const j of sides) fabric('rug', s + 1, px + j * 0.372, 4.2, -22, 0.8, 1.53, j * PI / 2);
    for (const j of sides) {
      deco('woodDark', px, 5.98, -22 + 0.53 * j, 0.21, 1.82, 0.21);
      deco('limestone', px, 5.25, -22 + 0.53 * j, 0.31, 0.33, 0.31);
    }

    if (s > 0) for (const j of sides) {
      if (j > 0) window(s * 19 + 2.68 * j, 4.3, -17.5, PI, false, 0);
      window(s * 19 + 2.68 * j, 7.38, -17.5, PI, j === s, 3);
      deco('woodDark', s * 19 + j * 5.19, 3.79, -17.54, 0.18, 7.62, 0.2);
    }

    planter(s < 0 ? -21.45 : 22.4, -26.2, true);

    level.prop('car', s < 0 ? -26.75 : 25.5, s < 0 ? -27.72 : -25, 0.25 * s, { scale: 0.84 });
  }
  for (const s of sides) {
    deco('woodDark', 0, 6.82, -22 + s * 0.53, 5.18, 0.17, 0.2);
    // Carry the outer edges of the shade on the two crossbeams.
    plank(level,s*2.577,6.978,-22,.146,.168,2.716);
    deco('woodDark', 0, 6.55, -22 + s * 0.596, 3.01, 0.85, 0.14);
    fabric('board', 1, 0, 6.55, -22 + s * 0.68, 2.86, 0.72, s < 0 ? PI : 0);
  }
  // The rail over the foot of the stairs clears the rear tower vent.
  fabric('rug', 0, 0, 3.8, -12.38, 1.75, 3.48, PI);
  deco('woodDark', 0, 5.55, -12.33, 2.16, 0.15, 0.32);
  fabric('shade', 1, 0, 7.06, -22, 5.3, 2.69, 0, -PI / 2);
  plank(level,0,6.836,-22,.132,.105,1.224);
  lantern(0,5.87,-22,.967,false);
  level.stairs('limestone', 0, -13.86, PI, 3.65, 2.8, 5.64, 0, { name: 'Bell stair' });
  cisternTap(ornaments,print);
  // Two weaving halls meet across an offset palm court.
  for (const s of sides) {
    const lane = soukZ(s);
    for (const x of [s * 4.3, s * 11.3]) {
      arch(x, lane, 3.8, true, 'Silk souk', 'ochre');
      for (const f of sides) box('ochre', x, 2.4, lane + f * 3.78, 0.56, 4.8, 2.44);
      deco('terracotta', x, 4.85, lane, 0.96, 0.23, 10.26);
    }
    for (const f of sides) {
      exposedStone(ornaments,s*4.583,lane+f*2.231,s*PI/2,.492,.497,s*f);
      exposedStone(ornaments,s*11.017,lane+f*2.231,-s*PI/2,.492,.497,1.3+s*f);
    }
    roofBeams(level,s*7.8);
    level.rainShelter(box('woodDark', 7.8 * s, 4.77, lane, 6.98, 0.15, 9.85, above));
    lantern(7.8 * s, 3.99, lane, 0.72);
    level.interiorLight(7.8 * s, 3.07, lane, 0xffbd77, 24, 10);
    for (const f of sides) {
      stall(7.8 * s, lane + f * 3.5, (f + s + 2) % 4, {
        fruit: f === s, face: -f, rear: f > 0 ? 1.1 : 1.28,
      });
      plank(level, 7.8 * s, 4.52, lane + f * 2.31, 7, 0.35, 0.28);
    }

    stall(23.84 * s, 22.66, s + 1, { width: s > 0 ? 3.78 : 3.96 });
    if (s > 0) stall(14.7, 20, 3);
    else stall(-14.5, 27.16, 0, { rear: .9 });
    planter(s * 1.81, s < 0 ? 20 : 23.71);
  }
  deco('woodDark', 0, 5.65, 7.69, 18.28, 0.14, 0.17);
  arch(0, 26.8, 4, false, 'Weavers');
  box('plasterWhite', 5.4, 2.4, 26.8, 5.48, 4.8, .54);
  box('plasterWhite', -3.34, 2.4, 26.8, 1.36, 4.8, .54);
  // Extend the sign above the palms on two posts seated in the arch cap.
  for(const s of sides) plank(level,s*1.43,5.398,26.8,.246,1.662,.28);
  deco('woodDark', 0, 6.01, 26.8, 3.58, 0.99, 0.365);
  plank(level,0,6.55,26.8,3.81,.135,.56);
  fabric('board', 3, 0, 6.01, 26.602, 3.42, .86, PI);
  for (const s of sides) for (const f of sides) {
    for (const [x, z, y = 0] of [[28.15, 5.4], [18, 5.4], [10.1, 5], [4.85, 1.4]]) {
      level.patrolPoints.push(v(s * x, y, f * z));
    }
  }
  for (const s of sides) {
    for (const [x, z, y = 0] of [[21, -2.4*s], [19, 9], [19, 15], [20, 21], [8, soukZ(s)], [17, -22], [6.4, -22, 2.8], [22, s < 0 ? -23 : -19], [1, 14]]) {
      level.patrolPoints.push(v(x * s, y, z));
    }
    // The outside pairs look through the side arches. The middle pairs
    // share a view into the covered pottery lane, including Explore.
    for (const x of [40.5, 38.8]) for (const z of [-2.46, 2.46, -.82, .82]) {
      const side = Math.abs(z) > 2;
      const tx = side ? 39.9 : 35.5, tz = side ? Math.sign(z) * 9.2 : 0;
      level.spawns[s < 0 ? 0 : 1].push({
        pos: v(s * x, 0, z), yaw: Math.atan2(s * (x - tx), z - tz), jitter: .16,
      });
    }
  }
  // Four districts use the same ceramic material. The fountain keeps
  // the citrus star, textile shops have a shuttle motif, the northern
  // cistern has wave bands and the pottery lane carries olive sprigs.
  const panel=document.createElement('canvas');
  panel.width=384;
  panel.height=768;
  const brush=panel.getContext('2d');
  const disk=(x,y,r,c)=>{
    brush.fillStyle=c;
    brush.beginPath(); brush.arc(x,y,r,0,2*PI); brush.fill();
  };
  for(let j=0;j<4;j++) for(let i=0;i<2;i++) {
    brush.save();
    brush.scale(0.75,0.75);
    brush.translate(i*256,j*256);
    brush.fillStyle='#47382f';
    brush.fillRect(0,0,256,256);
    brush.fillStyle='#e8cd97';
    brush.fillRect(4,4,248,248);
    brush.fillStyle=[['#125c6c','#d4b17a'],['#9e4930','#7b402c'],
      ['#254566','#375774'],['#c3b484','#d4bd8e']][j][i];
    brush.fillRect(12,12,232,232);
    brush.translate(128,128);
    if (j===0) {
      for (let k=0;k<(i?4:8);k++) {
        brush.rotate(i?PI/2:PI/4);
        for (const [radius,col] of [[1,'#ffeab5'],[0.73,'#15394a'],[0.45,i?'#1c6d74':'#ed9526']]) {
          brush.fillStyle=col;
          brush.beginPath();
          brush.moveTo(0,-70-39*radius);
          brush.lineTo(23*radius,-66);
          brush.lineTo(0,-66+46*radius);
          brush.lineTo(-23*radius,-66);
          brush.fill();
        }
      }
      disk(0,0,32,'#fff4c7');
      disk(0,0,26,'#15394a');
      disk(0,0,18,'#f6ae24');
      if(i) for(let k=0;k<4;k++) {
        brush.rotate(PI/2);
        for(const [radius,color] of [[82,'#2b5260'],[72,'#36817c']]) {
          brush.fillStyle=color;
          brush.beginPath(); brush.arc(114,114,radius,PI,1.5*PI); brush.lineTo(114,114); brush.fill();
        }
      }
    } else if (j===1) {
      brush.rotate(PI/4);
      for(const [r,color] of [[78,'#deb97b'],[68,'#914630'],[42,'#d18644'],[30,'#f0d39a']]) {
        brush.fillStyle=color;
        brush.fillRect(-r,-r,2*r,2*r);
      }
      for(let k=0;k<4;k++) {
        brush.rotate(PI/2);
        brush.fillStyle='#c19362';
        brush.fillRect(-105,30,210,6);
        disk(105,30,7,'#f8e2a4');
      }
    } else if (j===2) {
      for(let k=-1;k<=1;k++) {
        brush.strokeStyle=k?'#b3c4b6':'#d9af65';
        brush.lineWidth=k?7:11;
        brush.beginPath();
        brush.moveTo(-115,42*k);
        brush.bezierCurveTo(-42,108+42*k,42,-108+42*k,115,42*k);
        brush.stroke();
      }
      disk(-54,-46,19,'#d5b06c');
      disk(54,46,19,'#acc0ac');
    } else {
      brush.rotate(i?PI:0);
      brush.strokeStyle='#6a5d38';
      brush.lineWidth=6;
      brush.beginPath(); brush.moveTo(-71,94); brush.lineTo(65,-79); brush.stroke();
      for(let k=-2;k<3;k++) {
        const sign=k%2?1:-1;
        brush.fillStyle=sign===1?'#4a6240':'#728047';
        brush.beginPath();
        brush.ellipse(27*k+27*sign,-33*k+21*sign,45,14,sign===1?0.1:1.34,0,2*PI);
        brush.fill();
      }
      disk(-47,-48,13,'#764628');
      disk(62,49,14,'#805434');
    }
    brush.restore();
  }
  // Relief and roughness use one repeat per painted tile.
  const texels=new Uint8Array(128*128*4);
  const gloss=new Uint8Array(128*128*4);
  const lip=t=>t*0.12+Math.sign(t)*Math.max(0,1-Math.abs(Math.abs(t)-60)/3.5)*53;
  for(let i=0;i<128;i++) for(let j=0;j<128;j++) {
    const a=i-63.5,b=j-63.5,o=4*(j*128+i);
    texels[o]=128+lip(a)+Math.sin(0.3*i+0.6*j)*3;
    texels[o+1]=128+lip(b)+Math.sin(0.69*j+0.22*i)*4;
    texels[o+2]=255;
    texels[o+3]=255;
    // A rough grout joint surrounds every glazed tile. Three.js samples
    // the green channel of the untagged (linear) roughness texture.
    gloss[o+1]=Math.max(Math.abs(a),Math.abs(b))>60 ? 217 : 87 + 11*Math.sin(i+j*0.71);
  }
  const relief=new THREE.DataTexture(texels,128,128);
  const roughness=new THREE.DataTexture(gloss,128,128);
  for(const texture of [relief,roughness]) {
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.repeat.set(2,4);
    texture.generateMipmaps=true;
    texture.minFilter=THREE.LinearMipmapLinearFilter;
    texture.magFilter=THREE.LinearFilter;
    texture.needsUpdate=true;
  }
  const map = new THREE.CanvasTexture(panel);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const ceramic = new THREE.MeshStandardMaterial({ name: 'maiolica', map, normalMap:relief, roughnessMap:roughness });
  ceramic.userData.pvsGlobal = true;
  level.mats.applyUnify(ceramic, { grime: 0.34, wet: 0.82, rmin: 0.22, sat: 0.96, contact: 0.66, streaks: 0.32 });
  function mosaic(x, y, z, w, h, yaw, unit = h) {
    const pattern=Math.abs(x)>25 ? (x>0?3:1) : z<=-12 ? 2 : z>10 ? 1 : 0;
    const rows=Math.max(1,Math.round(h/unit)),cols=Math.max(1,Math.round(w/unit));
    for(let row=0;row<rows;row++) {
      const g = new THREE.PlaneGeometry(w,h/rows);
      const {uv}=g.attributes;
      for(let i=0;i<uv.count;i++) {
        // Two inset texels prevent neighboring patterns bleeding at grazing angles.
        uv.setXY(i,(uv.getX(i)*cols+row%2)/2,1-(pattern+0.99-0.98*uv.getY(i))/4);
      }
      g.translate(0,h*((row+0.5)/rows-0.5),0);
      if (yaw===null) g.rotateX(-PI/2);
      else g.rotateY(yaw);
      level.mesh(ceramic,g.translate(x,y,z),trim);
    }
  }

  for (const s of sides) {
    // Back lanes double as a pottery quarter. Recessed shutters sit
    // above the tiled skirt. Lamps on timber brackets mark each bend.
    const yaw = -s * PI / 2;
    for (const f of sides) {
      for (const dz of [3.45, 8.69, 18.08]) {
        window(34.2*s, 2.17, f*dz, yaw, false, Math.floor(dz));
      }
      entrance(ornaments,print,34.2*s,13.94*f,-s,6+f,'goods',true);
      mosaic(s*34.149, 0.65, f*11, 17.62, 0.48, yaw);
      // Only one end remains exposed after the pottery houses turn
      // the corner. The opposite end meets a full-depth party wall.
      if (f === s) {
        const end = f * 7.1;
        mosaic(s*30.5, 0.85, end+f*0.041, 1.22, 0.79, f>0?0:PI, 0.41);
        fabric('rug', s+1, s*30.5, 2.35, end+f*0.056, 0.84, 1.87, f>0?0:PI);
        deco('woodDark', s*30.5, 3.28, end+f*0.065, 1.12, 0.112, 0.16);
      }
      const face = 29.85*s;
      mosaic(face-s*0.063, 0.66, f*24, 13.75, 0.56, yaw);
      deco('terracotta', face, 3.68, f*24, 0.28, 0.16, 13.98);
      for (let i=0; i<4; i++) {
        const a=f*(18.85+i*3.36);
        if(i%2===0) potteryRack(level,ornaments,ceramic,s,a,f<0?2:i/2);
        else {
          deco('woodDark', face, 3.18, a, 0.24, 0.17, 1.38);
          fabric('rug', (i+s+1)%4, face-0.12*s, 2.1, a, 1.22, 2.13, yaw);
        }
        if(i!==3) {
          const u = a+1.66*f;
          deco('limestone', face, 1.82, u, 0.21, 3.47, 0.24);
          if (i===0) {
            deco('woodDark', face-0.34*s, 3.23, u, 0.86, 0.1, 0.11);
            ornaments.rod([face,2.79,u],[face-.46*s,3.23,u],.034,0x6e503a,'wood',6);
            lantern(face-0.66*s, 2.86, u, 0.36,false);
          }
        }
      }
    }
    mosaic(29.825*s, 0.86, 0, 14.13, 0.59, yaw);
    // Narrow stone screens separate the two pedestrian lanes. Put
    // glazed samples beside the turn where the seller can reach them.
    for (const a of [-1.66,1.37]) potteryRack(level,ornaments,ceramic,s,s*a,a<0?3:0);
    ornaments.box(29.827*s,2.194,4.69*s,.129,.433,1.464,0xd1a571,'stone');
    print('Vicolo',29.756*s,2.194,4.69*s,1.371,.343,yaw);
    for (let i=0;i<14;i++) {
      const z=-13.86-(i+0.5)*5.64/14;
      deco('terracotta', 1.73*s, (i+1)*0.2+0.005, z, 0.153, 0.014, 0.394);
    }
    mosaic(s * 5.07, 2.81, -20.32, 9.81, 0.44, null);
    mosaic(s * 5.07, 2.81, -23.62, 9.81, 0.44, null);
    mosaic(s * 6, 3.39, -19.968, 7.93, 0.42, PI);
    mosaic(s * 5, 3.39, -24.03, 9.98, 0.42, 0);
    mosaic(0, 0.021, s * 6.41, 21.76, 0.42, null);
    for (const j of sides) {
      const x = s * 4.3, z = soukZ(s) + j * 3.78;
      mosaic(x - s * 0.298, 0.89, z, 2.33, 0.83, -s * PI / 2, 0.4);
      deco('limestone', x - s * 0.31, 1.37, z, 0.11, 0.13, 2.31);
      fabric('rug', (s + j + 2) % 4, x - s * 0.36, 2.94, z, 1.03, 2.18, -s * PI / 2);
      deco('woodDark', x - s * 0.36, 4.04, z, 0.13, 0.12, 1.36);
    }
    // Terracotta balconies and canvas over the shops facing the fountain court.
    const {center:shopFront, windows} = citrusFront(s);
    entrance(ornaments, print, shopFront, -6.5, 1, s<0?8:10, 'shop');
    for (const [i,x] of windows.entries()) {
      window(x, 2.51, -6.5, 0, false, 2*i);
      deco('terracotta', x, 1.47, -6.11, 1.48, 0.32, 0.32);
      for (const side of sides) {
        const u = x+side*.54;
        ornaments.rod([u,1.076,-6.5],[u,1.34,-6.038],.031,0x55432c,'metal',6);
      }
      vine(ornaments,x,1.762,-5.924,0,1.391,.71,x);
    }
    fabric('shade', s > 0 ? 0 : 2, shopFront, 3.71, -5.77, 6.83, 1.6, 0, -PI / 2 + 0.36);
    deco('woodDark', shopFront, 3.975, -6.46, 7.03, .117, .135);
    deco('woodDark', shopFront, 3.42, -5.03, 7.03, .12, .12);
    shadeStays(ornaments,shopFront,-6.5,1,7.03,3.42,1.47);
    deco('woodDark', shopFront, 3.2, -4.954, 2.17, .591, .059);
    fabric('board', 2, shopFront, 3.2, -4.918, 2.08, .52);
    // Outside of the row houses. All stock and ornament stay on the wall.
    for (const f of sides) {
      const face = s * 24.5;
      // The cross street meets these walls at 11.98 m. Keep the rail,
      // fringe and tile course on the exposed side of that corner.
      mosaic(face + .055 * s, .96, f * 14.4, 4.72, .59, s * PI / 2);
      if (s === f) mosaic(face + .055 * s, .96, f * 8.53, 2.58, .59, s * PI / 2);
      for (const [k, offset] of [8.58, 13.05, 15.24].entries()) {
        if (k === 0 && s !== f) continue;
        const u = f * offset;
        // The northern storefront has two air conditioners over its rails.
        const rail = f < 0 && k < 2 ? 3.52 : 3.94;
        fabric('rug', (k + 1 + s) % 4, face + 0.1 * s, (rail + 1.54) / 2, u, 1.16, rail - 1.55, s * PI / 2);
        deco('woodDark', face + 0.1 * s, rail, u, 0.15, 0.14, 1.51);
      }
    }
    const rear = s < 0 ? -21.42 : -17.5;
    mosaic(s * 19, 1.06, rear - .05, s < 0 ? 2.5 : 10.32, .42, PI);
    fabric('board', 1, 19 * s, 2.62, rear - .149, 2.64, .66, PI);
    deco('woodDark', 19 * s, 2.62, rear - .07, 2.74, .75, .14);
  }
  oldTown(level, ornaments, { arch, box, fabric, lantern, mosaic, print, window });
  finish(fitWindow);
  // The gilded lip catches highlights above the overflow.
  water(level,Materials.unify.uTime);
  for(let i=0;i<14;i++) {
    const z=-13.86-i*5.64/14, top=(i+1)*0.2;
    // Dark band across the riser, with worn ceramic insets at both returns.
    ornaments.box(0,top-0.043,z,3.648,0.056,0.043,0x975337,'stone');
    for(const side of sides) {
      ornaments.box(side*1.826,top-0.091,z-0.197,0.041,0.16,0.392,0xc67947,'stone');
      if(i>=2) mosaic(side*1.834,top-0.316,z-0.197,0.378,0.227,side*PI/2,0.205);
    }
  }
  level.mesh('ochre', new THREE.TorusGeometry(0.82, 0.025, 5, 24).rotateX(PI / 2).translate(-2.6, 2.155, -1), trim);
  fountain(ornaments,mosaic);
  bellTower(ornaments);
  town(ornaments,rugLines[1]);
  ornaments.finish();
  splashZone(level.mats.get('tiles'));
  splashZone(level.group.getObjectByName('detail-stone').material);
}
