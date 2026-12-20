// node tools/lighting/bake.mjs [--check] [orchard ...]
// Build transport.cpp once with a C++17 compiler and Embree 4. Supply
// DAYLIGHT_SOLVER if that executable is outside this directory.
import { spawnSync } from 'node:child_process';
import { versions } from './versions.mjs';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { extractScene, sunPaths } from './geometry.mjs';
import { daylightGrids, pitch, originFor, gridLabel, headerSize, decodeDaylight } from '../../src/render/DaylightGrid.js';

function encode(id, fingerprint, pixels) {
  const [nx,ny,nz] = daylightGrids[id];
  assert.equal(pixels.length, nx * ny * nz * 12);
  const record = Buffer.alloc(headerSize + pixels.length);
  record.write(gridLabel(id));
  fingerprint.copy(record,12);
  let j = headerSize;
  for (let s = 0; s < 3; s++) for (let c = 0; c < 4; c++) {
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
      let i = (((z * 3 + s) * ny + y) * nx) * 4 + c;
      let prev = 0;
      for (let x = 0; x < nx; x++, i += 4) {
        record[j++] = pixels[i] - prev;
        prev = pixels[i];
      }
    }
  }
  assert(pixels.equals(decodeDaylight(id, record)));
  return gzipSync(record, { level: 9 });
}

const rays = 288;
const solver = process.env.DAYLIGHT_SOLVER ?? fileURLToPath(new URL('./transport', import.meta.url));
const dir = new URL('../../public/assets/daylight/', import.meta.url);
const args = process.argv.slice(2);
const check = args.includes('--check');
const selected = args.filter(arg => arg !== '--check');
const cpp = Buffer.concat(await Promise.all(['scene.h', 'transport.cpp'].map(p => readFile(new URL(p, import.meta.url)))));
for (const id of selected.length ? selected : Object.keys(daylightGrids)) {
  assert(Object.hasOwn(daylightGrids, id), 'Unknown daylight map ' + id);
  const size = daylightGrids[id];
  const faces = await extractScene(id);
  const header = Buffer.alloc(72);
  [...size, rays, faces.length/12].forEach((v,i) => header.writeUInt32LE(v, i*4));
  [...originFor(size), pitch, ...sunPaths(id)].forEach((v,i) => header.writeFloatLE(v, 20+i*4));
  const inputs = createHash('sha256').update(cpp).update(header).update(faces).digest().subarray(0,16);
  const dest = new URL(id + '.bin', dir);
  if (check) {
    const bytes = gunzipSync(await readFile(dest));
    assert(bytes.subarray(12,headerSize).equals(inputs), 'Rebake daylight on ' + id);
    assert(decodeDaylight(id,bytes)?.some(b => b), 'Bad daylight record on ' + id);
    console.log(id, 'current', inputs.toString('hex'));
    continue;
  }
  const tmp = await mkdtemp(join(tmpdir(), 'ironline-light-'));
  try {
    const input = join(tmp, 'in'), output = join(tmp, 'out');
    await writeFile(input, Buffer.concat([header,Buffer.from(faces.buffer, faces.byteOffset, faces.byteLength)]));
    console.time(id);
    console.log(id, faces.length / 12, 'triangles', size.join(' × '), 'probes');
    const result = spawnSync(solver, [input,output], { stdio: 'inherit' });
    if (result.error) throw result.error;
    assert.equal(result.status,0);
    const compressed = encode(id, inputs, await readFile(output));
    await mkdir(dir, { recursive:true });
    await writeFile(dest, compressed);
    console.log(id, compressed.length, 'bytes', inputs.toString('hex'));
    console.timeEnd(id);
  } finally {
    await rm(tmp, { recursive:true, force:true });
  }
}
await versions('daylight', Object.keys(daylightGrids), check);
