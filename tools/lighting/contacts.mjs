// node tools/lighting/contacts.mjs [--check] [depot ...]
import { spawnSync } from 'node:child_process';
import { versions } from './versions.mjs';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { extractScene } from './geometry.mjs';
import { layOut } from './charts.mjs';
import { contactLabel, decodeContacts } from '../../src/render/ContactAtlas.js';

function encode(id, inputs, {width,height,receivers}, pixels) {
  const metadata=Buffer.alloc(40);
  metadata.write(contactLabel(id));
  inputs.copy(metadata,12);
  [width,height,receivers.size].forEach((n,i)=>metadata.writeUInt32LE(n,28+4*i));
  const parts=[metadata];
  for(const [key,uv] of receivers) {
    const record=Buffer.alloc(8);
    record.writeUInt32LE(key);
    record.writeUInt32LE(uv.length/2,4);
    parts.push(record,Buffer.from(uv.buffer,uv.byteOffset,uv.byteLength));
  }
  assert.equal(pixels.length,width*height*2);
  const data=Buffer.concat([...parts,pixels]);
  const atlas=decodeContacts(id,data);
  assert.equal(atlas.uvs.size,receivers.size);
  assert(pixels.equals(atlas.texture.image.data));
  return gzipSync(data,{level:9});
}

const dir=new URL('../../public/assets/contacts/',import.meta.url);
const cpp=Buffer.concat(await Promise.all(['scene.h','contact.cpp'].map(p=>readFile(new URL(p,import.meta.url)))));
const solver=process.env.CONTACT_SOLVER ?? fileURLToPath(new URL('./contact',import.meta.url));
const samples=48;
const check=process.argv.includes('--check');
const selected=process.argv.slice(2).filter(a=>a!=='--check');
const maps=['depot','orchard','keel','saffron','caldera','tideway'];
for(const id of selected.length?selected:maps) {
  assert(maps.includes(id),'Unknown map '+id);
  let layout,lamps;
  const scene=await extractScene(id,(level,faces)=>{
    layout=layOut(level,faces);
    const array=level.interiorLights.flatMap(l=>{
      const {r,g,b}=l.color;
      const power=l.intensity*(r*.2126+g*.7152+b*.0722);
      return [...l.position.toArray(),power,l.distance||16,l.userData.lampRadius??.24];
    });
    lamps=Buffer.from(new Float32Array(array).buffer);
  }, { fine:true });
  const {width,height,bounds,records,receivers}=layout;
  console.log(id,layout.furnished,'furnished surfaces,',scene.length/12,'triangles');
  const header=Buffer.alloc(32);
  [width,height,records.length/64,lamps.length/24,scene.length/12,samples].forEach((n,i)=>header.writeUInt32LE(n,i*4));
  bounds.forEach((n,i)=>header.writeFloatLE(n,24+i*4));
  const input=Buffer.concat([header,records,lamps,Buffer.from(scene.buffer,scene.byteOffset,scene.byteLength)]);
  const hash=createHash('sha256').update(cpp).update(input);
  for (const [key,uv] of receivers) hash.update(String(key)).update(uv);
  const fingerprint=hash.digest().subarray(0,16);
  const dest=new URL(id+'.bin',dir);
  if (check) {
    const bytes=gunzipSync(await readFile(dest));
    assert(bytes.subarray(12,28).equals(fingerprint),'Rebake contacts on '+id+' wanted '+fingerprint.toString('hex'));
    assert.equal(decodeContacts(id,bytes)?.uvs.size,receivers.size);
    console.log(id,'current',fingerprint.toString('hex'));
    continue;
  }
  const temp=await mkdtemp(join(tmpdir(),'ironline-contact-'));
  try {
    const src=join(temp,'in'),out=join(temp,'out');
    await writeFile(src,input);
    console.log(id,records.length/64,'patches',width,height,receivers.size,'meshes');
    console.time(id);
    const result=spawnSync(solver,[src,out],{stdio:'inherit'});
    if(result.error) throw result.error;
    assert.equal(result.status,0);
    const compressed=encode(id,fingerprint,layout,await readFile(out));
    await mkdir(dir,{recursive:true});
    await writeFile(dest,compressed);
    console.log(id,compressed.length,'bytes',fingerprint.toString('hex'));
    console.timeEnd(id);
  } finally { await rm(temp,{recursive:true,force:true}); }
}
await versions('contacts', maps, check);
