// Independent CPU reader for the vertex shader's eight columns. Exercise
// every original vertex as well as every element of both LODs.
import assert from 'node:assert/strict';
import { expandIndices } from '../../src/render/StaticPages.js';

export function checkPages(attributes, index, ends, packed) {
  const {headers, values} = packed;
  const {position, normal, color, uv, wireRadius, ironContact} = attributes;
  const xyz = new Uint32Array(position.buffer, position.byteOffset, position.length);
  const texture = uv && new Uint32Array(uv.buffer, uv.byteOffset, uv.length);
  const bits = a => a && new Uint32Array(a.buffer, a.byteOffset, a.length);
  const full = [bits(normal instanceof Float32Array && normal), bits(color instanceof Float32Array && color)];
  const rib = bits(attributes.aRib);
  const ids = new Uint32Array(position.length / 3);
  let start = 0, page = 0;
  const compare = (a, b, name, i) => {
    if (a !== b) assert.fail(name + ' differs at vertex ' + i + ', wanted ' + a + ' got ' + b);
  };
  for (const end of ends) {
    while (start < end) {
      const h = page * 8;
      let keys = 0;
      for (let j = 0; j < 5; j++) keys += (headers[h+j] >>> 28) * 16 ** j;
      const limit = Math.min(start + 128, end);
      for (let i = start; i < limit; i++) {
        ids[i] = page * 128 + i - start;
        const key = values[keys + i - start];
        for (let j = 0; j < 8; j++) {
          const word = headers[h + j], width = word >>> 20 & 7, shift = word >>> 23 & 31;
          const slot = width ? (key >>> shift) % (1 << width) : shift * (i - start);
          const offset = word & 1048575;
          if (j < 3) compare(xyz[3*i+j], values[offset + slot], 'position', i);
          else if (j < 5) {
            const src = j === 3 ? normal : color, a = offset + 2 * slot;
            if (!src) continue;
            for (let k = 0; k < 3; k++) {
              if (full[j-3]) {
                compare(full[j-3][3*i+k], values[offset + 3*slot + k], j === 3 ? 'normal' : 'color', i);
                continue;
              }
              const got = values[a + (k >> 1)] >>> (16 * (k & 1)) & 65535;
              compare(src[3*i+k] & 65535, got, j === 3 ? 'normal' : 'color', i);
            }
          } else if (j < 7) {
            if (uv) compare(texture[i*2 + j-5], values[offset + slot], 'uv', i);
          } else if (ironContact) {
            compare(ironContact[i*2], values[offset + slot] & 65535, 'light U', i);
            compare(ironContact[i*2 + 1], values[offset + slot] >>> 16, 'light V', i);
          } else if (wireRadius) compare(wireRadius[i], values[offset + slot], 'radius', i);
          else if (rib) compare(rib[i], values[offset + slot], 'rib', i);
        }
      }
      start = limit;
      page++;
    }
  }
  assert.equal(start, ids.length);
  const emitted = new Uint32Array(index.length);
  const n = expandIndices(packed, emitted, 0, 0, index.length);
  assert.equal(n, index.length);
  for (let i = 0; i < n; i++) {
    if (emitted[i] !== ids[index[i]]) assert.fail('Wrong virtual vertex at element ' + i);
  }
  return emitted;
}
