// Node 24. Count the arrays Three would have to bind, including inactive
// LOD indices. Input scans, image textures, physics, driver padding and
// staging copies in the browser are outside this measurement.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { decodeContacts, installContacts } from '../../src/render/ContactAtlas.js';
import { loadMap } from '../qa/depot_fixture.mjs';
import { detailWorker } from './detail_worker.mjs';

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
} finally {
  physics.world.free();
}
