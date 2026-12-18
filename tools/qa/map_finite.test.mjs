import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../../src/world/Maps.js';
import { loadMap } from './depot_fixture.mjs';

// A single NaN vertex colour or position renders a NaN pixel, and bloom
// spreads it across the frame as a hard black square. Merged detail colours
// are half floats, so read every attribute through its getters.
for (const id of Object.keys(MAPS)) test(id + ' geometry is finite', async t => {
  const game = await loadMap(id);
  t.after(() => game.physics.world.free());
  const bad = [];
  const seen = new Set();
  game.level.group.traverse(o => {
    const g = o.geometry;
    if (!g || seen.has(g)) return;
    seen.add(g);
    for (const [name, a] of Object.entries(g.attributes)) {
      const read = [a.getX, a.getY, a.getZ, a.getW].slice(0, a.itemSize);
      for (let i = 0; i < a.count; i++) {
        if (read.every(get => Number.isFinite(get.call(a, i)))) continue;
        bad.push(`${o.name || o.type} ${[].concat(o.material).map(m => m?.name).join('|')} ${name}[${i}]`);
        break;
      }
    }
  });
  assert.deepEqual(bad, []);
});
