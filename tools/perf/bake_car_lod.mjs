// node tools/perf/bake_car_lod.mjs [--check]
import { readFile, writeFile } from 'node:fs/promises';
import { MeshoptEncoder } from 'meshoptimizer';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CAR_ERROR, carLodSources } from '../../src/render/CarLod.js';
import { fingerprint } from '../../src/render/ForegroundDetail.js';
import { lodErrors, lodReady, simplifiedGeometry } from '../../src/render/Lod.js';

const dir = new URL('../../public/assets/ambience/models/burnt_car/', import.meta.url);
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const glb = await readFile(new URL('burnt_car.glb', dir));
const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer, '');
const { hash, parts } = carLodSources(scene);
await Promise.all([lodReady, MeshoptEncoder.ready]);
const word = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const buffers = [word(hash)];
for (const { geo, budget } of parts) {
  const index = simplifiedGeometry(geo, budget, CAR_ERROR).index.array;
  if (lodErrors.length || index.length >= geo.index.count) throw Error('Sedan simplification failed: ' + lodErrors.join(', '));
  // Sequence mode preserves both triangle order and all three indices in each triangle.
  const bytes = new Uint8Array(index.buffer, index.byteOffset, index.byteLength);
  const encoded = MeshoptEncoder.encodeIndexSequence(bytes, index.length, index.BYTES_PER_ELEMENT);
  buffers.push(word(index.length), word(encoded.length), encoded);
  console.log(geo.index.count / 3, '→', index.length / 3);
}
const body = Buffer.concat(buffers);
const bin = Buffer.concat([word(1), word(fingerprint(body)), body]);
const url = new URL('burnt_car.lod.bin', dir);
if (process.argv.includes('--check')) {
  if (!bin.equals(await readFile(url))) throw Error('Re-run node tools/perf/bake_car_lod.mjs');
} else await writeFile(url, bin);
console.log(parts.length + ' sedan meshes, ' + bin.length + ' bytes.');
