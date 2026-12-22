import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry } from 'three';
import { readFile } from 'node:fs/promises';
import { packPages, expandIndices, readPosition } from '../../src/render/StaticPages.js';
import { pageArena } from '../../src/render/PageIndices.js';
import { checkPages } from './check_pages.mjs';

function fixture(size, wire = false) {
  const f = (i, salt) => (i * 47 + salt) % (salt + 70);
  const position = Float32Array.from({length:3 * size}, (_, i) => 0.01379 * f(i, i % 3));
  // Shared corner, different chart, material, contact, normal and signed zero.
  position.set([-0, 3, 9, 0, 3, 9]);
  const normal = Int16Array.from(position, (_, i) => f(i, 9) * 615 - 30000);
  const color = Uint16Array.from(position, (_, i) => 14207 + f(i, 12));
  const uv = Float32Array.from({length:size*2}, (_, i) => f(i, 5 + i%2)/.86);
  normal.set([-32767,0,0,0,0,32767]);
  color.set([3,17000,321,4,14201,14879]);
  const channel = wire ? {wireRadius:Uint16Array.from({length:size}, (_, i) => 200 + i % 6)}
    : {ironContact:Uint16Array.from(uv, (_, i) => 65535 - f(i, 8))};
  return {position, normal, color, uv, ...channel};
}

test('static pages preserve every column across seams, oversized parts and reordered LODs', async () => {
  const mod = await WebAssembly.compile(await readFile(new URL('../../src/render/PageIndices.wasm', import.meta.url)));
  for (const wire of [false,true]) {
    const attributes = fixture(1913, wire);
    const ends = new Uint32Array([0,1,4,25,89,89,217,449,1913]);
    const index = Uint32Array.from({length:16383}, (_, i) => (i * (i < 7100 ? 5 : 699)) % 1913);
    const p = packPages(attributes, index, ends);
    const reference = checkPages(attributes, index, ends, p);
    const arena = pageArena([{pages:p}], mod);
    const cpu = {...p, floats:new Float32Array(p.values.buffer, p.values.byteOffset, p.values.length)};
    const xyz = new Float32Array(3);
    for (let i=0; i<reference.length; i+=7) {
      readPosition(cpu,reference[i],xyz);
      assert.deepEqual(xyz,attributes.position.subarray(3*index[i],3*index[i]+3));
    }
    const out = new Uint32Array(index.length);
    for (let i = 0; i < 100; i++) {
      const from = (i*659)%15000, to = from + i*9;
      out.fill(0xffffffff);
      assert.equal(expandIndices(p, out, 13, from, to), 13 + to-from);
      assert.deepEqual(out.subarray(13, 13 + to-from), reference.subarray(from, to));
      assert.equal(out[12], 0xffffffff);
      assert.equal(out[13 + to-from], 0xffffffff);
      arena.output.fill(0xffffffff, 0, out.length);
      arena.expand(p.spans.byteOffset, p.spans.length/3-1, p.local.byteOffset, arena.output.byteOffset + 13*4, from, to);
      assert.deepEqual(arena.output.subarray(0,out.length),out);
    }
  }
});

test('a long run and repeated profiles share their topology without rounding coordinates', () => {
  const n = 512, attributes = fixture(24*n), box = new BoxGeometry();
  attributes.position.set(box.attributes.position.array);
  const ends = new Uint32Array(n);
  for (let i=0; i<n; i++) {
    ends[i] = 24*(i+1);
    for (const a of Object.values(attributes)) {
      const width = a.length/n;
      a.copyWithin(i*width,0,width);
    }
    for (let j=0; j<24; j++) attributes.position[i*72 + 3*j] = box.attributes.position.getX(j) + i/1e4;
  }
  const ix = Uint16Array.from({length:36*n}, (_, i) => Math.floor(i/36)*24 + box.index.getX(i%36));
  const packed = packPages(attributes, ix, ends);
  checkPages(attributes, ix, ends, packed);
  assert.equal(packed.local.length, 36);
  const raw = Object.values(attributes).reduce((s,a) => s+a.byteLength, ix.byteLength);
  assert(Object.values(packed).reduce((s,a) => s+a.byteLength, 0) < raw/10);
  const long = Uint32Array.from({length:9999}, (_, i) => i%3);
  checkPages(attributes, long, ends, packPages(attributes, long, ends));
});

test('full precision normals, paint, corrugation masks and colourless masonry keep every bit', () => {
  const n = 640, index = Uint16Array.from({length:n}, (_, i)=>n-1-i);
  const {position,uv} = fixture(n);
  const normal = Float32Array.from({length:n*3}, (_,i)=>Math.sin(i*.071));
  const color = Float32Array.from({length:n*3}, (_,i)=>i%5 ? Math.fround(.1 + i*1e-7) : -0);
  // Two different float triples with the same hash. The third reuses
  // the first value after a collision in the local value dictionary.
  new Uint32Array(color.buffer).set([0,0,0,1,16777619,0,0,0,0]);
  const aRib = Float32Array.from({length:n}, (_,i)=>+(i%24 < 4));
  for (const attrs of [{position,normal,uv}, {position,normal,color,aRib}, {position,normal,color,uv}]) {
    const ends = [24, 96, 127, 255, n];
    checkPages(attrs, index, ends, packPages(attrs,index,ends));
  }
});

test('reject incomplete or out-of-range parts instead of drawing aliases', () => {
  const attrs = fixture(5), ix = new Uint16Array([0,1,2]);
  assert.throws(() => packPages(attrs, ix, [4]));
  assert.throws(() => packPages(attrs, ix, [4,2,5]));
  assert.throws(() => packPages(attrs, [0, 5, 1], [5]));
  assert.throws(() => packPages({...attrs,wireRadius:new Uint16Array(5)}, ix, [5]));
});

test('half-float attributes reach the pages as raw half bits on three r187+', async () => {
  const { Float16BufferAttribute, DataUtils } = await import('three');
  const { halfBits } = await import('../../src/render/StaticPages.js');
  const values = [0.5, 0.25, 0.75, -1, 0, 1024];
  const attr = new Float16BufferAttribute(values.length, 1);
  values.forEach((v, i) => attr.setX(i, v));
  // r186: Uint16Array of bits; r187+: Float16Array, or Float32Array where the runtime lacks it
  assert.deepEqual([...halfBits(attr.array)], values.map(v => DataUtils.toHalfFloat(v)));
  const bits = new Uint16Array(values.map(v => DataUtils.toHalfFloat(v)));
  assert.deepEqual([...halfBits(bits)], [...bits]);
});

test('half-float tints keep the half-float page format and group on three r187+', async () => {
  // Node has no Float16Array, so three stores these half floats in a Float32Array.
  globalThis.window ??= {};
  const T = await import('three');
  const { pageFormat } = await import('../../src/render/PageShader.js');
  const { pageSources } = await import('../../src/render/PageSources.js');
  const normal = new T.BufferAttribute(new Int16Array(9), 3, true);
  const half = new T.Float16BufferAttribute(9, 3), full = new T.BufferAttribute(new Float32Array(9), 3);
  assert.doesNotMatch(pageFormat({ normal, color: half }), /PAGE_FULL_TINT/);
  assert.match(pageFormat({ normal, color: full }), /PAGE_FULL_TINT/);
  // One material, one half and one full tint: never joined into a single page source.
  const material = new T.MeshStandardMaterial(), group = new T.Group();
  for (const color of [half, full]) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(9 * 400), 3));
    g.setAttribute('normal', new T.BufferAttribute(new Int16Array(9 * 400), 3, true));
    g.setAttribute('color', color.constructor === T.Float16BufferAttribute ? new T.Float16BufferAttribute(9 * 400, 3) : new T.BufferAttribute(new Float32Array(9 * 400), 3));
    const mesh = new T.Mesh(g, material);
    mesh.userData.chunk = true;
    group.add(mesh);
  }
  const sources = pageSources({ group, mapId: 'tideway' });
  for (const { parts } of sources) {
    const kinds = new Set(parts.map(p => !!p.original.attributes.color.isFloat16BufferAttribute));
    assert.equal(kinds.size, 1);
  }
  // Mixed storage is left to ordinary draws rather than paged.
  assert.equal(sources.length, 0);
});
