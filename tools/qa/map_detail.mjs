// Measure the actual submitted buffers after material merging and tile sorting.
// node tools/qa/map_detail.mjs [mapId...]
import assert from 'node:assert/strict';
import { loadMap } from './depot_fixture.mjs';
import { MAPS } from '../../src/world/Maps.js';

const selected = process.argv.slice(2);
const maps = selected.length ? selected : Object.keys(MAPS).filter(k => k !== 'depot');
for (const id of maps) {
  const { level, physics } = await loadMap(id);
  const seen = new Set();
  let triangles = 0, bytes = 0, vertices = 0, zeroNormals = 0;
  level.group.traverse(mesh => {
    if (!mesh.name.startsWith('detail-')) return;
    assert(!seen.has(mesh.name), 'Multiple draws for ' + mesh.name);
    seen.add(mesh.name);
    const { attributes, index } = mesh.geometry;
    const count = attributes.position.count;
    for (const key of ['position', 'normal', 'color', 'uv']) {
      const attrib = attributes[key];
      assert.equal(attrib.count, count);
      assert(attrib.array.every(Number.isFinite), id + ' invalid ' + key);
      bytes += attrib.array.byteLength;
    }
    const n = attributes.normal.array;
    for (let i = 0; i < n.length; i += 3) {
      if (n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2 < 0.01) zeroNormals++;
    }
    assert(index.array.every(i => i < count));
    assert.equal(index.count % 3, 0);
    triangles += index.count / 3;
    bytes += index.array.byteLength;
    vertices += count;
  });
  assert(seen.size, 'No detail meshes on ' + id);
  assert.equal(zeroNormals, 0, id + ' degenerate normals');
  console.log(id, { batches: seen.size, triangles, vertices, bytes, zeroNormals });
  physics.world.free();
}
