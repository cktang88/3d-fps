import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { contacts, contactLabel, decodeContacts, installContacts, receiverKey, releaseContactCharts } from '../../src/render/ContactAtlas.js';
import { daylightGrids, decodeDaylight, headerSize, gridLabel } from '../../src/render/DaylightGrid.js';
import { lightingData } from '../../src/render/LightingData.js';
import { copyToSlot } from '../../src/render/LightPool.js';
import { stableSunFilter } from '../../src/render/SunFilter.js';
import daylightVersions from '../../src/render/daylight.versions.js';
import contactVersions from '../../src/render/contacts.versions.js';

const asset = (folder, id) => readFile(new URL('../../public/assets/' + folder + '/' + id + '.bin', import.meta.url));

test('Tideway releases hidden chart storage without changing the image or remaining receivers', async () => {
  const group = new THREE.Group(), bytes = gunzipSync(await asset('contacts','tideway'));
  const atlas = decodeContacts('tideway', bytes);
  const data = atlas.texture.image.data;
  const views = [...atlas.uvs.values()].sort((a,b)=>a.length-b.length);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry());
  const attr = new THREE.BufferAttribute(views[0], 2, true);
  mesh.geometry.setAttribute('ironContact',attr);
  group.add(mesh, new THREE.Mesh(mesh.geometry));
  assert.equal(views[0].buffer, data.buffer);
  let yields = 0;
  const released = await releaseContactCharts(group, atlas, {spent:true, pause:()=>yields++});
  assert(yields > 10);
  assert.equal(released, bytes.buffer.byteLength - data.byteLength - views[0].byteLength);
  assert.equal(atlas.uvs.size,0);
  assert.notEqual(attr.array.buffer,bytes.buffer);
  assert.deepEqual(attr.array,views[0]);
  assert.equal(mesh.geometry.attributes.ironContact,attr);
  assert.notEqual(atlas.texture.image.data.buffer,bytes.buffer);
  assert.equal(Buffer.compare(atlas.texture.image.data,data),0);
  assert.equal(await releaseContactCharts(group),0);
});

test('sky and bounce channels round trip signed row differences into three trilinear bands', () => {
  const [nx,ny,nz] = daylightGrids.orchard;
  const raw = Buffer.alloc(headerSize + 12*nx*ny*nz);
  raw.write(gridLabel('orchard'));
  raw[headerSize] = 250;
  raw[headerSize+1] = 12;
  raw[headerSize+nx] = 6;
  raw[headerSize+7*nx*ny*nz+nx*ny] = 125;
  raw[raw.length-1] = 201;
  const data = decodeDaylight('orchard',raw);
  assert.deepEqual([...data.slice(0,8)], [250,0,0,0,6,0,0,0]);
  assert.equal(data[4*nx],6);
  assert.equal(data[4*nx*ny*4+3],125);
  assert.equal(data.at(-1),201);
  assert.equal(decodeDaylight('orchard',raw.subarray(1)),null);
  assert.equal(decodeDaylight('orchard',raw.fill(0,0,1)),null);
  assert.equal(decodeDaylight('tideway',raw),null);
});

test('installed contacts skip mismatched meshes sharing a material and preserve triangle indices', () => {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial();
  mat.userData.unify = {};
  const a = new THREE.Mesh(new THREE.PlaneGeometry(),mat);
  const b = new THREE.Mesh(a.geometry.clone().translate(1,0,0),mat);
  a.name = b.name = 'wall';
  const index = a.geometry.index;
  group.add(a,b);
  const buf = Buffer.alloc(72);
  buf.write(contactLabel('depot'));
  [2,2,1,receiverKey(a),4].forEach((v,i)=>buf.writeUInt32LE(v,28+4*i));
  buf.writeUInt16LE(49152,48);
  const unaligned = new Uint8Array(73).subarray(1);
  unaligned.set(buf);
  const data = decodeContacts('depot',unaligned);
  assert.deepEqual(installContacts(group,data),{installed:1,expected:1});
  assert.equal(a.geometry.index,index);
  assert.equal(a.geometry.attributes.ironContact.getX(0),49152/65535);
  assert.equal(b.geometry.attributes.ironContact,undefined);
  assert.deepEqual(mat.defaultAttributeValues.ironContact,[0,0]);
  assert.equal(contacts.uContactMap.value,data.texture);
  installContacts(new THREE.Group());
  assert.equal(contacts.uContactMap.value,null);
  assert.equal(decodeContacts('depot',buf.subarray(0,71)),undefined);
  assert.equal(decodeContacts('orchard',buf),undefined);
  buf.writeUInt32LE(0xffffffff,44);
  assert.equal(decodeContacts('depot',buf),undefined);
});

test('pool distinguishes a fixed fitting from a flash, including after slot reuse', () => {
  const slot = new THREE.PointLight(), lamp=new THREE.PointLight(0xffffff,10,9,2);
  lamp.userData.contactShadow=true;
  copyToSlot(slot,lamp);
  assert.deepEqual([slot.distance,slot.decay],[9,-2]);
  lamp.userData.baked=true;
  lamp.userData.lampRadius=.35;
  copyToSlot(slot,lamp);
  assert.deepEqual([slot.distance,slot.decay],[-9,-30]);
  copyToSlot(slot,new THREE.PointLight(0xffaa00,2,4,2));
  assert.deepEqual([slot.distance,slot.decay],[4,2]);
});

test('stationary PCF replaces only the directional / spot block of the pinned Three chunk', () => {
  const original=THREE.ShaderChunk.shadowmap_pars_fragment;
  const modified=stableSunFilter(original);
  assert.match(modified,/float sunCompare/);
  const tail='#elif defined( SHADOWMAP_TYPE_VSM )';
  assert.equal(original.slice(original.indexOf(tail)),modified.slice(modified.indexOf(tail)));
  assert.equal(stableSunFilter(modified),modified);
  assert.equal(stableSunFilter('unknown chunk'),'unknown chunk');
});

test('all shipped bakes match their runtime versions, have usable dimensions and neutral unmapped texels', async () => {
  assert.deepEqual(Object.keys(daylightVersions).sort(),Object.keys(daylightGrids).sort());
  assert.deepEqual(Object.keys(contactVersions).sort(),[...Object.keys(daylightGrids),'tideway'].sort());
  for (const [id,version] of Object.entries(daylightVersions)) {
    const bytes=gunzipSync(await asset('daylight',id));
    assert.equal(bytes.toString('hex',12,28),version,id);
    const data=decodeDaylight(id,bytes);
    assert(data.some((v,i)=>!(i%4)&&v>180),id);
  }
  for (const [id,version] of Object.entries(contactVersions)) {
    const bytes=gunzipSync(await asset('contacts',id));
    assert.equal(bytes.toString('hex',12,28),version,id);
    const {texture,uvs}=decodeContacts(id,bytes);
    const {width,height,data}=texture.image;
    assert(width<=4096&&height<=4096&&uvs.size>1);
    assert(data.subarray(0,width*2).every(b=>!b));
    assert(data.some((v,i)=>!(i%2)&&v>60),id);
    texture.dispose();
  }
});

test('bad compressed data, missing files, stale versions and timeouts preserve analytic lighting', async t => {
  const load=()=>lightingData('daylight','orchard',decodeDaylight);
  const valid=await asset('daylight','orchard');
  const stale=gunzipSync(valid);
  stale[12]^=255;
  const f=t.mock.method(globalThis,'fetch',async()=>new Response(valid));
  assert((await load())?.length>0);
  assert.match(f.mock.calls[0].arguments[0],new RegExp(daylightVersions.orchard));
  for (const response of [new Response(null,{status:404}),new Response('bad gzip'),new Response(gzipSync(stale))]) {
    f.mock.mockImplementation(async()=>response);
    assert.equal(await load(),undefined);
  }
  f.mock.mockImplementation((_,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason))));
  assert.equal(await lightingData('daylight','orchard',decodeDaylight,5),undefined);
});

test('day meter reads the sky slab at texel centres and adapts at simulation speed', async () => {
  const { skyAt, dayMeter } = await import('../../src/render/DayMeter.js');
  const { pitch } = await import('../../src/render/DaylightGrid.js');
  const image={width:12,height:6,depth:2,data:new Uint8Array(12*6*2*4).fill(255)};
  for (let z=0;z<2;z++) for (let y=0;y<2;y++) for (let x=0;x<12;x++)
    image.data[((z*6+y)*12+x)*4] = x<6 ? 0 : 255;
  assert.equal(skyAt(image,0,50,100),0);
  assert.equal(skyAt(image,6*pitch,pitch,pitch),.5);
  assert.equal(skyAt(image,6.5*pitch,pitch,pitch),1);
  const renderer={hdrExposure:1,renderer:{}}, camera = new THREE.PerspectiveCamera();
  const uniforms={uDayOrigin:{value:new THREE.Vector3()},uDayGrid:{value:{image}},uDayStrength:{value:1}};
  const update=dayMeter(renderer,uniforms);
  camera.position.x=1;
  update(camera,1);
  const dark = renderer.hdrExposure;
  assert(dark>1.5 && dark<2);
  for (let i=0;i<4;i++) {
    camera.position.x+=1;
    update(camera,1);
  }
  assert.equal(renderer.hdrExposure,dark);
  update(camera,1.1);
  assert(renderer.hdrExposure<dark && renderer.hdrExposure>1);
  assert.equal(renderer.renderer.toneMappingExposure,renderer.hdrExposure);
  camera.position.x=7;
  update(camera,1.15);
  assert.equal(renderer.hdrExposure,1);
  uniforms.uDayStrength.value=0;
  camera.position.x=1;
  update(camera,1.2);
  assert.equal(renderer.hdrExposure,1);
  uniforms.uDayStrength.value=1;
  update(camera,1.2);
  assert.equal(renderer.hdrExposure,dark);
});

test('batched props cast at each placed instance, ignoring spare LODs and load order', async () => {
  const { extractFaces } = await import('../lighting/geometry.mjs');
  function prop(name,x) {
    const batch = new THREE.BatchedMesh(2,48,72,new THREE.MeshStandardMaterial());
    const gid = batch.addGeometry(new THREE.BoxGeometry(1,1,1));
    batch.addGeometry(new THREE.BoxGeometry(20,20,20));
    batch.name = name;
    for (const y of [2,4]) batch.setMatrixAt(batch.addInstance(gid),new THREE.Matrix4().makeTranslation(x,y,1));
    return batch;
  }
  const root = new THREE.Group();
  root.position.z=8;
  root.add(prop('crate',8),prop('reel',-5));
  root.updateMatrixWorld(true);
  const faces=extractFaces(root);
  assert.equal(faces.length,4*12*12);
  for (let i=0;i<faces.length;i+=12) {
    assert.equal(Math.abs(faces[i]-(i<faces.length/2?8:-5)),.5);
    assert.equal(Math.abs(faces[i+2]-9),.5);
  }
  root.children.reverse();
  assert.deepEqual(extractFaces(root),faces);
});
