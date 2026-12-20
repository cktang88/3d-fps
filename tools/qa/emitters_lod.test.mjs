import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMap } from './depot_fixture.mjs';
import { extractEmitters } from '../../src/world/Emitters.js';

// Merged detail batches append far-LOD index copies (StaticBatch addFarLod).
// The lamp bake and halos must see each emitting surface once, whatever the LOD.
test('emitter extraction ignores far-LOD copies of the detail batches', async () => {
  const { level } = await loadMap('tideway');
  const total = (r) => [
    r.vpls.filter(v => v.kind === 'surface').reduce((a, v) => a + v.rgb[0] + v.rgb[1] + v.rgb[2], 0),
    r.lamps.reduce((a, l) => a + l.power, 0), r.lamps.length,
  ];
  const withCopies = total(extractEmitters(level));
  const trimmed = [];
  level.group.traverse(o => { if (o.isMesh && o.userData.mainCount != null) { trimmed.push([o.geometry.index, o.geometry.index.count]); o.geometry.index.count = o.userData.mainCount; } });
  assert.ok(trimmed.length > 0, 'Tideway has far-LOD detail batches');
  const mainOnly = total(extractEmitters(level));
  for (const [idx, n] of trimmed) idx.count = n;
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(withCopies[i] - mainOnly[i]) < 1e-6 * Math.max(1, mainOnly[i]), `${withCopies} vs ${mainOnly}`);
});
