import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderStage } from './render_stage.mjs';

const images={};
for(const [field,name] of Object.entries({map:'Color',normalMap:'NormalGL',roughnessMap:'Roughness'})){
  images[field]=await readFile('public/assets/textures/PavingStones138/'+name+'.webp','base64');
}
const s=await renderStage('tools/qa/paving_stage.js',data=>stage.measure(data),images);
console.log(s);
assert(s.control.every(v=>v>.95),'125 by 250 cm control');
assert(s.full.every(v=>v<.7),'suppress the repeated joint pattern on both axes');
assert(s.seam<1,'adjacent paving panels must share a seam');
assert(s.pan99<2,'a one pixel step should carry the surface with it');
assert(s.lite>1 && s.deviation.every(v=>v>4 && Number.isFinite(v)),'resolve stones through oblique mips');
assert(s.relief>.1,'close approach should reveal the uneven surface');
