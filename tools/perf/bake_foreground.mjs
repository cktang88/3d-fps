// node tools/perf/bake_foreground.mjs [--check]
import { readFile, writeFile } from 'node:fs/promises';
import { MeshoptEncoder } from 'meshoptimizer';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { fingerprint, foregroundSources, FOREGROUND_ERROR } from '../../src/render/ForegroundDetail.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { inputFixture } from '../qa/input_fixture.mjs';

const { g } = await inputFixture([]);
const src = g.viewmodel.models.src.optics;
GunModels.prototype._prepGun('optics', src);
const { parts, hash } = foregroundSources(src);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const word = value => { const b = Buffer.alloc(4); b.writeUInt32LE(value); return b; };
const buffers = [word(hash)];
for (const full of parts) {
  const { position, normal, uv } = full.attributes;
  const pos = new Float32Array(position.count * 3), attr = new Float32Array(position.count * 5);
  for (let i = 0; i < position.count; i++) {
    for (let c = 0; c < 3; c++) {
      pos[3 * i + c] = position.getComponent(i, c);
      attr[5 * i + c] = normal.getComponent(i, c);
    }
    attr[5 * i + 3] = uv.getX(i);
    attr[5 * i + 4] = uv.getY(i);
  }
  // Keep open borders and weight normals and UVs heavily: position-only
  // reduction can shift the surface detail on a flat face at zero error.
  const [index] = MeshoptSimplifier.simplifyWithAttributes(full.index.array, pos, 3, attr, 5,
    [0.25, 0.25, 0.25, 4, 4], null, 3, FOREGROUND_ERROR, ['LockBorder']);
  const data = MeshoptEncoder.encodeIndexSequence(new Uint8Array(index.buffer), index.length, index.BYTES_PER_ELEMENT);
  buffers.push(word(index.length), word(data.length), data);
  console.log(full.index.count / 3, '→', index.length / 3);
}
const body = Buffer.concat(buffers);
const bin = Buffer.concat([word(1), word(fingerprint(body)), body]);
const url = new URL('../../public/assets/models/foreground.bin', import.meta.url);
if (process.argv.includes('--check')) {
  if (!bin.equals(await readFile(url))) throw Error('Re-run node tools/perf/bake_foreground.mjs');
} else await writeFile(url, bin);
console.log(parts.length + ' foreground meshes, ' + bin.length + ' bytes.');
