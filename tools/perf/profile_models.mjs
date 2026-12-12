// node --expose-gc tools/perf/profile_models.mjs
// CPU retention only. Image decoding, GPU resources, bots and renderer are excluded.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ImageBitmapLoader } from 'three';
import { Assets } from '../../src/core/Assets.js';
import { FP_IDS } from '../../src/game/weapons/FPRig.js';
import { Level } from '../../src/world/Level.js';

if (!global.gc) throw Error('Run node --expose-gc tools/perf/profile_models.mjs');
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
ImageBitmapLoader.prototype.load = function (url, done) {
  queueMicrotask(() => done({ width: 1, height: 1 }));
};

// Ask the level for its actual requests, including differently prepared copies.
const paths = [];
await new Level().loadProps({ model(key, path) { paths.push(path); } });
paths.push('models/characters/soldier.glb', 'models/characters/soldier_tac.glb',
  'models/weapons/optics.glb', 'models/weapons/animated_reload_arms.glb',
  'ambience/models/burnt_car/burnt_car.glb', 'ambience/models/uh60/uh60.glb',
  ...FP_IDS.map(id => `models/fp/${id}.glb`));

const assets = new Assets({ capabilities: { getMaxAnisotropy: () => 4 } }, { quality: 2 });
assets.gltf.loadAsync = async url => {
  const bytes = await readFile(new URL('../../public/' + url, import.meta.url));
  return assets.gltf.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
};

async function sample() {
  for (let i = 0; i < 3; i++) {
    await new Promise(setImmediate);
    global.gc();
  }
  return process.memoryUsage();
}
const before = await sample();
for (const [i, path] of paths.entries()) {
  if (!await assets.model(i, path)) throw Error('Cannot load ' + path);
}
// Keep the models alive through collection. Hash their payloads afterwards so
// neither the hash nor its scratch data contributes to the measured deltas.
const after = await sample();
const buffers = new Set(), hash = createHash('sha256');
function feed(array) {
  if (!array || buffers.has(array.buffer)) return;
  buffers.add(array.buffer);
  hash.update(new Uint8Array(array.buffer));
}
let meshes = 0, tracks = 0, parsers = 0;
for (const model of Object.values(assets.models)) {
  if (model.parser) parsers++;
  for (const clip of model.animations) for (const track of clip.tracks) {
    tracks++;
    feed(track.times);
    feed(track.values);
  }
  model.scene.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    feed(o.geometry.index?.array);
    for (const a of Object.values(o.geometry.attributes)) feed(a.isInterleavedBufferAttribute ? a.data.array : a.array);
  });
}
const delta = key => +((after[key] - before[key]) / 1048576).toFixed(2);
console.log(JSON.stringify({ requests: paths.length, meshes, tracks, parsers,
  arrayBuffersMiB: delta('arrayBuffers'), heapMiB: delta('heapUsed'), sha256: hash.digest('hex') }, null, 2));
