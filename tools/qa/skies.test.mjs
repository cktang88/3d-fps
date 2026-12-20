import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { decodeSky, loadSkyLibrary, skyKind, skyTexture } from '../../src/render/SkyLibrary.js';
import versions from '../../src/render/skies.versions.js';
import { maskSolarCore, orientHDR } from '../../src/world/LevelEnv.js';

const base = new URL('../../public/assets/skies/',import.meta.url);
const bearing = Math.atan2(.89,-.45);

test('packed skies share the daylight bearing and their deployed byte hashes', async () => {
  for (const [name,meta] of Object.entries(versions)) {
    const stream = await readFile(new URL(name+'.bin',base));
    assert.equal(createHash('sha256').update(stream).digest('hex').slice(0,16),meta.version);
    const bytes = gunzipSync(stream), sky = decodeSky(bytes);
    assert(sky && sky.y.length === 2048*512);
    assert(Math.abs(sky.phi-bearing)<Math.PI/2048+1e-6);
    const hdr = skyTexture(sky,'orchard');
    const info = orientHDR(hdr,bearing,sky);
    assert(Math.abs(info.el-sky.el)<1e-6 && Math.abs(info.phi-sky.phi)<1e-6);
    assert(info.peak<3.1 && info.peak>0);
    const p = hdr.image.data;
    assert.equal(p.at(-1),THREE.DataUtils.toHalfFloat(1));
    assert.equal(p.at(-4),p.at(-4-2048*4));
    assert(THREE.DataUtils.fromHalfFloat(p.at(-4)) > THREE.DataUtils.fromHalfFloat(p.at(-2)));
    hdr.dispose();

    assert.equal(decodeSky(bytes.subarray(1)),undefined);
    bytes[16+sky.y.length]=128;
    assert.equal(decodeSky(bytes),undefined,'reject an out of range luminance delta');
  }
});

test('map and weather select three panoramas and leave the night port alone', async t => {
  const requests = [];
  t.mock.method(globalThis,'fetch', async url => {
    requests.push(url);
    const path = url.split('?')[0].split('/').at(-1);
    return new Response(await readFile(new URL(path,base)));
  });
  assert.equal(await loadSkyLibrary('tideway'),undefined);
  assert.equal(requests.length,0);
  assert.equal(skyKind('saffron','day','mist'),'cumulus');
  assert.equal(skyKind('depot','day','clear'),'cirrus');
  assert.equal(skyKind('keel','dawn','rain'),'overcast');
  assert.equal(skyKind('caldera','dusk','clear'),'morning');
  const library = await loadSkyLibrary('keel');
  assert.equal(requests.length,3);
  assert.equal(library.kind,'cirrus');
  assert.deepEqual(Object.keys(library.records).sort(),['cirrus','morning','overcast']);
  const ground = library.hdr.image.data;
  assert(THREE.DataUtils.fromHalfFloat(ground.at(-2)) > THREE.DataUtils.fromHalfFloat(ground.at(-4)));
  library.hdr.dispose();
});

test('a missing weather record uses the original fallback', async t => {
  t.mock.method(globalThis,'fetch',async () => new Response(null,{status:404}));
  assert.equal(await loadSkyLibrary('depot'),undefined);
});

test('fallback solar mask crosses the longitude seam and preserves distant clouds', () => {
  const w=512, h=256, data=new Float32Array(w*h*4).fill(1);
  const hdr = new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.FloatType);
  const at = x => 4*(53*w+x);
  for (const c of [0,1,2]) {
    data[at(0)+c]=80;
    data[at(w-1)+c]=80;
    data[at(92)+c]=8;
  }
  maskSolarCore(hdr,{phi:(.5/w-.5)*Math.PI*2,el:(.5-53.5/h)*Math.PI});
  for (const x of [0,w-1]) {
    assert.equal(data[at(x)],1);
    assert.equal(data[at(x)+3],1);
  }
  assert.equal(data[at(92)],8);
  hdr.dispose();
});
