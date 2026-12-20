import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderStage } from './render_stage.mjs';

const scans={ground:'Ground110',concreteDirty:'Concrete047A',tiles:'Tiles139',concreteFloor:'concrete_floor',concrete:'Concrete034'};
for (const [key,source] of Object.entries(scans)) {
  const images={};
  for(const [field,name] of Object.entries({map:'Color',normalMap:'NormalGL',roughnessMap:'Roughness'})){
    images[field]=await readFile('public/assets/textures/'+source+'/'+name+'.webp','base64');
  }
  const s=await renderStage('tools/qa/paving_stage.js',({images,key})=>stage.measure(images,key),{images,key});
  console.log(key,JSON.stringify(s));
  assert(s.control.every(v=>v>.95),'the source should repeat');
  assert(s.full.every((v,i)=>v<.7 && v<.8*s.stock[i]),'reduce repetition in both directions');
  assert(s.seam<1,'a mesh cut must not introduce a material seam');
  // Gravel can already exceed two levels during a one-pixel pan.
  // Require an improvement over the unaltered material in that case.
  assert(s.pan99<Math.max(2,s.stockPan99),'no additional shimmer when moving');
  assert(s.brightness>.95 && s.brightness<1.05 && s.variation>.8 && s.variation<1.2,'keep the original palette and contrast');
  if(key==='tiles') assert(s.grout<.95,'preserve grout lines');
}
