// node --expose-gc tools/qa/impact_marks_bench.mjs [map ...]
// CPU microbenchmark of static face lookup, clipping and ring rewrites.
// Asset pixels, model props, physics, navigation and GPU draws are excluded.
import assert from 'node:assert/strict';
import * as T from 'three';
import { Level } from '../../src/world/Level.js';
import { Materials } from '../../src/world/Materials.js';
import { MAPS } from '../../src/world/Maps.js';
import { loadMapTextures } from '../../src/world/maps/MapTextures.js';
import { ImpactFaces, ImpactMarks } from '../../src/render/ImpactMarks.js';
import { canvasDocument } from './depot_fixture.mjs';

globalThis.self = globalThis;
globalThis.document = canvasDocument();
Materials.unify.uNoise.value = new T.Texture();
const cpu = t => { const dt = process.cpuUsage(t); return dt.user + dt.system; };
const maximum = { metal: 140, concrete: 240, wood: 120, dirt: 100 };
const cases = process.argv.slice(2);
assert(globalThis.gc, 'Run with --expose-gc');

async function staticLevel(mapId) {
  assert(Object.hasOwn(MAPS, mapId));
  const texture = async () => new T.Texture({ width: 1024, height: 1024 });
  const assets = {
    texture, materialsets: {},
    async materialSet(key) {
      return this.materialsets[key] = { map: await texture(), normalMap: await texture(), roughnessMap: await texture() };
    },
  };
  const mats = new Materials(assets);
  const game = {
    mapId, assets, materials: mats, settings: {},
    renderer: { scene: new T.Scene(), camera: new T.PerspectiveCamera() },
    physics: { addStaticBox: () => ({}), addTrimesh: () => ({}) },
  };
  const level = game.level = new Level(game, mats);
  await Promise.all([mats.load(), loadMapTextures(level, assets)]);
  // Only the indexed static pieces and bounds survive into the lookup.
  level.finalize = () => {};
  level.build();
  for (const { geos } of level.batches.values()) for (const { g } of geos) {
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.computeBoundingBox();
  }
  return level;
}

function probes(faces) {
  const pieces = [...new Set([...faces.cells.values()].flat().concat(faces.large))];
  const a = new T.Vector3(), b = a.clone(), c = a.clone(), samples = [];
  let seed = 871;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) {
    const { g, family } = pieces[Math.floor(next() * pieces.length)];
    const j = Math.floor(next() * g.index.count / 3) * 3;
    const position = g.attributes.position;
    a.fromBufferAttribute(position, g.index.getX(j));
    b.fromBufferAttribute(position, g.index.getX(j + 1));
    c.fromBufferAttribute(position, g.index.getX(j + 2));
    const n = T.Triangle.getNormal(a, b, c, new T.Vector3());
    const p = a.clone().add(b).add(c).divideScalar(3);
    if (p.y < 0 || p.y > 6 || n.lengthSq() < 0.5) continue;
    p.addScaledVector(n, next() * 0.02);
    const along = b.clone().sub(a).normalize().multiplyScalar(next() * 0.62).sub(n).normalize();
    samples.push({ p, n, family, along, frame: i % 4, stretch: next() > 0.5 ? 1.9 : 1 });
  }
  return samples;
}

function benchmark(level) {
  const build = [], indexes = [];
  globalThis.gc();
  const heap = process.memoryUsage().heapUsed;
  for (let i = 0; i < 5; i++) {
    const t = process.cpuUsage();
    indexes.push(new ImpactFaces(level));
    build.push(cpu(t) / 1000);
  }
  globalThis.gc();
  const indexKiB = Math.round((process.memoryUsage().heapUsed - heap) / indexes.length / 1024);
  const faces = indexes.pop();
  indexes.length = 0;
  const samples = probes(faces), scene = new T.Scene();
  const byFamily = {};
  for (const [kind, n] of Object.entries(maximum)) {
    byFamily[kind] = new ImpactMarks(scene, faces, kind, new T.MeshBasicMaterial(), n);
  }
  const pools = Object.values(byFamily);
  const attrs = pools.flatMap(pool => [...Object.values(pool.mesh.geometry.attributes), pool.mesh.geometry.index]);
  function shoot(i) {
    const s = samples[i % samples.length];
    byFamily[s.family].add(s.p, s.n, s.family === 'metal' ? 0.07 : 0.12, s);
  }
  function upload() {
    let n = 0;
    for (const attr of attrs) {
      assert(attr.updateRanges.length <= 2);
      for (const { start, count } of attr.updateRanges) {
        assert(start >= 0 && start + count <= attr.array.length);
        n += count * attr.array.BYTES_PER_ELEMENT;
      }
      attr.clearUpdateRanges();
    }
    return n;
  }
  let seed = 2161;
  const random = Math.random;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let fitted = 0;
  for (let i = 0; i < samples.length; i++) {
    shoot(i);
    if (faces.hit.geometry) fitted++;
  }
  upload();
  globalThis.gc();
  const allocated = process.memoryUsage().arrayBuffers;
  const shots = 20000, updates = [];
  let triangles = 0;
  const start = process.cpuUsage();
  for (let i = 0; i < shots; i++) {
    shoot(i);
    if (i % 8 === 7) {
      updates.push(upload());
      triangles = Math.max(triangles, pools.reduce((n, p) => n + p.mesh.geometry.drawRange.count / 3, 0));
    }
  }
  const us = cpu(start) / shots;
  for (let i = 0; i < 3; i++) {
    const s = samples[i];
    for (const pool of pools) {
      pool.reset();
      assert.equal(pool.mesh.geometry.drawRange.count, 0);
      for (let j = 0; j < 3 * pool.max + 7; j++) pool.add(s.p, s.n, 0.08, s);
      assert.equal(pool.next, 7);
      assert.equal(pool.count, pool.max);
      assert.equal(pool.mesh.geometry.drawRange.count, pool.counts.reduce((a, b) => a + b, 0));
    }
    upload();
  }
  Math.random = random;
  globalThis.gc();
  const growth = process.memoryUsage().arrayBuffers - allocated;
  updates.sort((a, b) => a - b);
  return {
    samples: samples.length, fitted, indexKiB, indexMs: +build.sort((a,b) => a-b)[2].toFixed(2),
    us: +us.toFixed(2), triangles, uploadP95: updates[Math.floor(updates.length * 0.95)],
    peak: updates.at(-1), buffers: attrs.reduce((n, a) => n + a.array.byteLength, 0), growth,
  };
}

for (const id of cases.length ? cases : Object.keys(MAPS)) {
  console.log(id, JSON.stringify(benchmark(await staticLevel(id))));
}
