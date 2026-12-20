// node tools/qa/rig_gl.mjs [--images=/tmp/rig]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';
const images=process.argv.find(a=>a.startsWith('--images='))?.slice(9);
if(images)await mkdir(images,{recursive:true});
const sources={};
for(const id of ['ak47','p226','m1911','awm'])
  sources[id]=await readFile(new URL('../../public/assets/models/fp/'+id+'.glb',import.meta.url),'base64');
const maps={};
for(const file of ['arms_normal.webp','arms_basecolor.webp'])
  maps[file]='data:image/webp;base64,'+await readFile(new URL('../../public/assets/models/fp/'+file,import.meta.url),'base64');
const results=await renderStage('tools/qa/rig_stage.js', input=>stage.examine(input),{sources,maps,pictures:!!images});
for(const [id,{png,...values}] of Object.entries(results)) {
  console.log(id,JSON.stringify(values));
  if(images) for(const [n,bytes] of png.entries()) await writeFile(join(images,id+'-'+n+'.png'),Buffer.from(bytes,'base64'));
  const [pigment,f0,roughness]=values.q;
  assert(values.count>24000 && values.hot<.0001, id+' missing or clipped material');
  assert(f0[0]>.021 && f0[1]<.075 && f0[3]<.2, id+' reflectance');
  assert(pigment[1]>.02 && pigment[1]<.09 && roughness[1]>.4 && roughness[1]<.72);
  if(id==='ak47') assert(values.stripe<.001, 'Repeated stripes on cover');
  if(id==='p226') {
    assert(f0[2]>f0[0]+.016, 'Lost grip to slide contrast');
    assert(f0[1]>.039 && f0[1]<.055 && roughness[1]>.56, 'P226 coating outside the tested range');
  }
  if(id==='m1911') {
    assert(f0[1]>.047 && f0[1]<.071 && roughness[1]>.43, 'M1911 steel outside the tested range');
    assert(pigment[2]>pigment[0]+.04, 'M1911 lost steel variation');
  }
}
