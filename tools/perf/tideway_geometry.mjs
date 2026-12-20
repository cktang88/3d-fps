// Node 24. Count the arrays Three would have to bind, including inactive
// LOD indices. Input scans, image textures, physics, driver padding and
// staging copies in the browser are outside this measurement.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { decodeContacts, installContacts } from '../../src/render/ContactAtlas.js';
import { loadMap } from '../qa/depot_fixture.mjs';
import { detailWorker } from './detail_worker.mjs';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { pageSources, joinSources } from '../../src/render/PageSources.js';
import { clusterBoxes } from '../../src/render/ClusterBoxes.js';
import { packPages } from '../../src/render/StaticPages.js';
import { checkPages } from './check_pages.mjs';

const mib = bytes => +(bytes / 1048576).toFixed(3);

function countGeometry(group) {
  const seen = new Set(), rows = [], shared = new Set(), attributes = new Map();
  let perGeometry = 0, sharedBytes = 0, instances = 0;
  group.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry;
    for (const a of [o.instanceMatrix, o.instanceColor]) if (a && !shared.has(a)) {
      instances += a.array.byteLength;
      shared.add(a);
    }
    if (seen.has(g)) return;
    seen.add(g);
    const local = new Set();
    let bytes = 0;
    // Two views of the same ArrayBuffer can cover different ranges. Three
    // keys buffer uploads on the attribute (or its interleaved source).
    for (const [name, a] of [...Object.entries(g.attributes), ['index', g.index]]) {
      if (!a) continue;
      const source = a.data ?? a;
      if (local.has(source)) continue;
      local.add(source);
      const n = source.array.byteLength;
      perGeometry += n;
      if (shared.has(source)) { sharedBytes += n; continue; }
      shared.add(source);
      bytes += n;
      attributes.set(name, (attributes.get(name) ?? 0) + n);
    }
    rows.push({ name:o.name, vertices:g.attributes.position?.count ?? 0,
      indices:g.index?.count ?? 0, bytes });
  });
  const total = perGeometry - sharedBytes;
  assert.equal(total, rows.reduce((n, row) => n + row.bytes, 0));
  return { rows, attributes, perGeometry, sharedBytes, total, instances };
}

function report(name, s) {
  const details = s.rows.filter(o => o.name.startsWith('detail-')).reduce((n, row) => n + row.bytes, 0);
  console.log(name, { geometries:s.rows.length, perGeometry:mib(s.perGeometry), shared:mib(s.sharedBytes),
    distinct:mib(s.total), details:mib(details), other:mib(s.total - details), extraInstances:mib(s.instances) });
}

const {level, physics} = await loadMap('tideway', { detailWorker });
try {
  if (!level.sunShadows) level.group.traverse(o => {
    assert(!o.castShadow && !o.userData.shadowProxy, 'Unused night caster '+o.name);
  });
  const raw = countGeometry(level.group);
  report('Built level in MiB', raw);
  const data = await readFile(new URL('../../public/assets/contacts/tideway.bin', import.meta.url));
  const atlas = decodeContacts('tideway', gunzipSync(data));
  const {installed, expected} = installContacts(level.group, atlas);
  assert.equal(installed, expected);
  const lit = countGeometry(level.group);
  report('With contact charts in MiB', lit);
  console.table(lit.rows.sort((a,b) => b.bytes-a.bytes).slice(0,20)
    .map(({bytes, ...rest}) => ({...rest, MiB:mib(bytes)})));
  console.log('Streams in MiB', Object.fromEntries([...lit.attributes]
    .sort((a,b) => b[1]-a[1]).filter(([,n]) => n > 65536).map(([k,n]) => [k, mib(n)])));
  consolidateStaticShadows(level.group);
  level.prepareDrawRanges();
  const prepared = countGeometry(level.group);
  report('After shadow and tile setup in MiB', prepared);

  const results = [];
  let rawBytes = 0, packedBytes = 0, tables = 0, culled = 0, meshes = 0;
  const replaced = new Set();
  for (const {parts, source} of pageSources(level)) {
    const sources = parts.map(({original:g,base,count,ends},i) => ({
      attributes:i === base ? Object.fromEntries(Object.entries(g.attributes).map(([k,a]) => [k,a.array])) : null,
      index:g.index?.array, count, base, ends,
    }));
    const {attributes,index,ends} = joinSources(sources);
    const packed = packPages(attributes,index,ends);
    const gpu = packed.headers.byteLength + packed.values.byteLength;
    const topology = packed.local.byteLength + packed.spans.byteLength;
    if (!parts[0].ends && gpu + topology >= source) {
      console.log('Kept original',parts[0].mesh.name,mib(source),'vs',mib(gpu+topology),'MiB');
      continue;
    }
    // Independently compare the per-draw slices with each original index
    // sequence, including any ranges that share their vertex data.
    const starts = [];
    let vertex = 0;
    for (let i=0; i<parts.length; i++) {
      const {original:g,base,offset,count,step,mesh} = parts[i];
      if (base === i) {
        starts.push(vertex);
        vertex += g.attributes.position.count;
      } else starts.push(starts[base]);
      for (let j=0; j<count; j++) {
        const v = g.index ? g.index.array[j] : j;
        if (index[offset+j] !== starts[base]+v) assert.fail(mesh.name+' index '+j);
      }
      if (step) culled += clusterBoxes(g.index.array,g.attributes.position.array,step).byteLength;
      replaced.add(g);
    }
    checkPages(attributes,index,ends,packed);
    meshes += parts.length;
    tables += gpu;
    rawBytes += source;
    packedBytes += gpu + topology;
    results.push({ name:parts[0].mesh.name, meshes:parts.length, raw:mib(source), tables:mib(gpu),
      topology:mib(topology), ratio:+(source/(gpu + topology)).toFixed(2) });
  }
  assert(results.length, 'No static meshes');
  // Count surviving attributes independently to detect accidental double
  // counting between a converted mesh and an untouched shadow or material.
  const kept = new Set();
  level.group.traverse(o => {
    const g = o.geometry;
    if (!o.isMesh || replaced.has(g)) return;
    for (const a of [...Object.values(g.attributes),g.index]) if (a) kept.add(a.data ?? a);
  });
  const remaining = [...kept].reduce((n,a)=>n+a.array.byteLength,0);
  assert.equal(remaining+rawBytes,prepared.total);
  console.table(results.sort((a,b)=>b.raw-a.raw));
  const total = remaining+packedBytes;
  console.log('Verified static pages in MiB', { meshes, source:mib(rawBytes), tables:mib(tables),
    topology:mib(packedBytes-tables), pages:mib(packedBytes), remaining:mib(remaining),
    combined:mib(total), ratio:+(prepared.total/total).toFixed(2), separateClusterBounds:mib(culled) });
} finally {
  physics.world.free();
}
