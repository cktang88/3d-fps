// node tools/perf/bake_actor_detail.mjs [--check]
// Offline index generation. The browser never runs this simplifier.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { MeshoptSimplifier as meshopt } from 'three/addons/libs/meshopt_simplifier.module.js';
import { actorFixture } from './bake_actor_shadows.mjs';
import { ActorDetail, detailKey } from '../../src/render/ActorDetail.js';
import { fingerprint } from '../../src/render/ForegroundDetail.js';

function levels(g, body) {
  const { position: p, normal: n, uv: u } = g.attributes;
  const xyz = new Float32Array(p.count * 3),
    a = new Float32Array(p.count * 5);
  for (let i = 0; i < p.count; i++) {
    for (let j = 0; j < 3; j++) {
      xyz[i * 3 + j] = p.getComponent(i, j);
      a[i * 5 + j] = n.getComponent(i, j);
    }
    a[i * 5 + 3] = u.getX(i);
    a[i * 5 + 4] = u.getY(i);
  }
  const src = g.index.array;
  let previous = src.length;
  function reduce(ratio, error) {
    const target = Math.max(48, Math.floor((src.length / 3) * ratio)) * 3;
    // Do not collapse across skin seams on the animated body. The weapon
    // is rigid. Honor surface attributes while simplifying its open seams.
    const [index] = body
      ? meshopt.simplify(src, xyz, 3, target, error)
      : meshopt.simplifyWithAttributes(src, xyz, 3, a, 5, [0.1, 0.1, 0.1, 0.4, 0.4], null, target, error, [
          'Permissive',
          'Prune',
        ]);
    if (index.length < 3 || index.length >= previous * 0.9) return new Uint16Array();
    previous = index.length;
    return Uint16Array.from(index);
  }
  return body ? [reduce(0.3, 0.006), reduce(0.105, 0.014)] : [reduce(0.155, 0.005), reduce(0.075, 0.012)];
}

const words = (...n) => Buffer.from(Uint32Array.from(n).buffer);
const entries = new Map();
function collect(root, name) {
  const sums = [0, 0, 0];
  root.traverse((o) => {
    if (!o.isMesh || o.layers.mask !== 1) return;
    const g = o.geometry,
      n = g.index?.count ?? g.attributes.position.count;
    sums[0] += n;
    const key = detailKey(g);
    let data;
    if (key !== undefined && !o.material.transparent && !o.material.alphaTest && !o.material.displacementMap) {
      if (!entries.has(key)) {
        const [mid, far] = levels(g, name === 'body');
        if (mid.length + far.length) entries.set(key, { mid, far, full: n, count: g.attributes.position.count });
      }
      data = entries.get(key);
    }
    sums[1] += data?.mid.length || n;
    sums[2] += data?.far.length || data?.mid.length || n;
  });
  console.log(name, ...sums.map((n) => n / 3));
}
const { g, tpl } = await actorFixture();
const ch = tpl.instance(1);
collect(ch.model, 'body');
for (const weapon of g.inventory) {
  ch.attachWeapon({ weapon });
  collect(ch.weaponObj, weapon.id);
}
const parts = [words(entries.size)];
for (const [key, { mid, far, full, count }] of entries) {
  parts.push(words(key, count, full, mid.length, far.length), Buffer.from(mid.buffer), Buffer.from(far.buffer));
  if ((mid.length + far.length) % 2) parts.push(Buffer.alloc(2));
}
const payload = Buffer.concat(parts);
const file = Buffer.concat([words(1, fingerprint(payload)), payload]);
assert(new ActorDetail({}).install(Uint8Array.from(file).buffer));
const dest = new URL('../../public/assets/models/characters/detail.bin', import.meta.url);
if (process.argv.includes('--check'))
  assert(file.equals(await readFile(dest)), 'Run node tools/perf/bake_actor_detail.mjs');
else await writeFile(dest, file);
console.log(entries.size, 'shared parts,', file.length, 'bytes');
