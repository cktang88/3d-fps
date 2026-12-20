// Area-weighted surface measurements of the *shipped* glTF rigs. Empty UV
// space and disconnected padding must not influence the choice of exposure.
// node tools/lighting/weapon_surfaces.mjs [m4a1 ak47 p226 ...] [--json]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { FP_IDS, FP_K } from '../../src/game/weapons/FPRig.js';

const pixels=new WeakMap();
const fract=x=>x-Math.floor(x);
const linear=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const encode=x=>x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055;
const args=process.argv.slice(2), ids=args.filter(s=>s!=='--json');
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});

async function sampler(texture,info) {
  if(!texture) return ()=>1;
  if(!pixels.has(texture)) {
    const {data,info:{width,height}}=await sharp(texture.getImage()).toColourspace('srgb').ensureAlpha()
      .raw().toBuffer({resolveWithObject:true});
    pixels.set(texture,{data,width,height});
  }
  const {data,width,height}=pixels.get(texture);
  const channel=info.getTexCoord();
  return (uv,c)=>{
    const [u,v]=uv[channel], x=Math.floor(width*fract(u)), y=Math.floor(height*fract(v));
    return data[4*(x+width*y)+c]/255;
  };
}

function summaries(r) {
  const result={};
  for(const [key,items] of Object.entries(r)) {
    items.sort((a,b)=>a-b);
    result[key]=[.05,.5,.95].map(t=>+items[Math.floor(t*items.length)].toFixed(3));
  }
  return result;
}

async function measure(id) {
  if(!FP_IDS.includes(id)) throw Error('Unknown rig '+id);
  const root=(await io.read('public/assets/models/fp/'+id+'.glb')).getRoot();
  const rows=[];
  for (const material of root.listMaterials()) {
    const name=material.getName(), groups=[], m=material;
    let area=0;
    for (const n of root.listNodes()) for(const p of n.getMesh()?.listPrimitives()??[]) {
      if(p.getMaterial()!==m) continue;
      const pos=p.getAttribute('POSITION'),idx=p.getIndices();
      const tex=[p.getAttribute('TEXCOORD_0'),p.getAttribute('TEXCOORD_1')];
      const scale=new Vector3(...n.getWorldScale()).multiplyScalar(1/FP_K);
      const at=i=>new Vector3(...pos.getElement(i,[])).multiply(scale);
      for(let j=0;j<(idx?.getCount()??pos.getCount());j+=3) {
        const tri=[0,1,2].map(i=>idx?idx.getScalar(j+i):j+i);
        const [a,b,c]=tri.map(at);
        const size=b.sub(a).cross(c.sub(a)).length()*.5;
        if(size>0) groups.push({tri,tex,edge:area+=size});
      }
    }
    if(!area) continue;
    const base=await sampler(m.getBaseColorTexture(),m.getBaseColorTextureInfo());
    const mr=await sampler(m.getMetallicRoughnessTexture(),m.getMetallicRoughnessTextureInfo());
    const ao=await sampler(m.getOcclusionTexture(),m.getOcclusionTextureInfo());
    const metrics={R:[],G:[],B:[],normal:[],rough:[],metal:[],ao:[]};
    const normal=await sampler(m.getNormalTexture(),m.getNormalTextureInfo());
    let crushed=0, group=0;
    const N=16384;
    for(let i=0;i<N;i++) {
      while((i+.5)*area/N>groups[group].edge) group++;
      const {tri,tex}=groups[group];
      const r=Math.sqrt(fract(i*.75487766624669+.5)),s=fract(i*.569840290998+.5);
      const w=[1-r,r*(1-s),r*s];
      const uv=tex.map(attr=>attr?tri.reduce((p,j,k)=>{
        const [u,v]=attr.getElement(j,[]);
        return [p[0]+u*w[k],p[1]+v*w[k]];
      },[0,0]):[0,0]);
      const rgb=m.getBaseColorFactor().slice(0,3).map((f,c)=>linear(base(uv,c))*f);
      for(const [c,key] of ['R','G','B'].entries()) metrics[key].push(encode(rgb[c])*255);
      if(Math.max(...rgb)*(id==='m4a1'&&name!=='arms'?.42:1)<.018) crushed++;
      metrics.rough.push(mr(uv,1)*m.getRoughnessFactor());
      metrics.metal.push(mr(uv,2)*m.getMetallicFactor());
      metrics.ao.push(ao(uv,0));
      metrics.normal.push(m.getNormalTexture()?
        Math.hypot(2*normal(uv,0)-1,2*normal(uv,1)-1)*m.getNormalScale():0);
    }
    rows.push({id,name,area:+area.toFixed(4),below:+(100*crushed/N).toFixed(1),...summaries(metrics)});
  }
  return rows;
}
const rows=[];
for (const id of ids.length?ids:FP_IDS) rows.push(...await measure(id));
if(args.includes('--json')) console.log(JSON.stringify(rows,null,2));
else {
  console.log('rig/material  m²  % below old floor  sRGB median  sRGB green 5/95  xy normal, roughness, metallic, AO (5/50/95)');
  for(const r of rows) console.log(r.id+'/'+r.name,r.area,r.below,
    [r.R[1],r.G[1],r.B[1]].map(Math.round).join('/'),Math.round(r.G[0])+'/'+Math.round(r.G[2]),
    ...[r.normal,r.rough,r.metal,r.ao].map(x=>x.join('/')));
}
