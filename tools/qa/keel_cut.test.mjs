import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { loadMap } from './depot_fixture.mjs';

test('Keel upper banks retain shaded recesses across strip boundaries', async t => {
  const game = await loadMap('keel');
  t.after(() => game.physics.world.free());
  const mesh = game.level.group.getObjectByName('detail-stone');
  const { attributes, index } = mesh.geometry;
  const { position, normal, color } = attributes;
  const points = new Map(), byIndex = [];
  let seams = 0;
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i);
    if (p.y < 7.5 || Math.abs(p.z) < 31.5) continue;
    const key = p.toArray().join();
    const n = new Vector3().fromBufferAttribute(normal, i);
    const tint = new Vector3().fromBufferAttribute(color, i);
    assert(tint.x > 0 && tint.x <= 1, 'Invalid cavity value at ' + key);
    const v = points.get(key);
    if (v) {
      seams++;
      assert(v.n.distanceTo(n) < 1e-5, 'Split normal at ' + key);
      assert(v.tint.distanceTo(tint) < 1e-5, 'Split shading at ' + key);
    } else {
      points.set(key, { p, n, tint, neighbors: new Set() });
    }
    byIndex[i] = points.get(key);
  }
  assert(seams > 0, 'Expected shared vertices along the cliff strips');

  // Measure local concavity on the final triangles, independently of the
  // construction grid and the longer range samples used by the finish.
  const count = mesh.userData.mainCount ?? index.count;
  for (let i = 0; i < count; i += 3) {
    const a = byIndex[index.getX(i)], b = byIndex[index.getX(i + 1)], c = byIndex[index.getX(i + 2)];
    if (!a || !b || !c) continue;
    a.neighbors.add(b).add(c);
    b.neighbors.add(a).add(c);
    c.neighbors.add(a).add(b);
  }
  const median = xs => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const edge = new Vector3();
  for (const side of [-1, 1]) {
    const open = [], inset = [];
    for (const { p, n, tint, neighbors } of points.values()) {
      if (p.y < 9.4 || Math.sign(p.z) !== side || neighbors.size < 5) continue;
      let sum = 0;
      for (const q of neighbors) {
        const elevation = edge.subVectors(q.p, p).normalize().dot(n);
        sum += Math.max(0, elevation) ** 2;
      }
      const concavity = sum / neighbors.size;
      if (concavity < .003) open.push(tint.x);
      if (concavity > .11) inset.push(tint.x);
    }
    assert(open.length > 100 && inset.length > 20, 'Insufficient bank samples');
    const shelf = median(open), crease = median(inset);
    t.diagnostic(`z sign ${side}, ${open.length} shelves ${shelf.toFixed(3)}, ${inset.length} recesses ${crease.toFixed(3)}`);
    assert(shelf > .68, 'Exposed rock should retain skylight');
    assert(crease < .5 && shelf - crease > .25, 'Recesses need local relief');
  }
});
