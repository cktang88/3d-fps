import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshStandardMaterial, Scene, Vector3 } from 'three';
import { PVS_GRID, Pvs, pvsTargets } from '../../src/render/Pvs.js';
import { Level } from '../../src/world/Level.js';

// Two houses share a material batch on opposite sides of the level. The
// sparse bake missed their walls and shares one row across the whole map.
for (const pieces of [2, 48]) test('PVS restores nearby walls in a batch of ' + pieces + ' pieces', async t => {
  const position = new Vector3(-38.8, 1.67, -2.44);
  const game = { renderer: { scene: new Scene(), camera: { position } } };
  const wall = new MeshStandardMaterial({ name: 'wall' });
  const trim = new MeshStandardMaterial({ name: 'trim' });
  const level = game.level = new Level(game, {});
  for (let i = 0; i < pieces; i++) {
    const z = -4 - Math.floor(i / 2);
    level.box(wall, i % 2 ? 42 : -42, 1.5, z, 1, 3, 1, { cast: false, collide: false });
  }
  level.box(trim, 45, 1, 28, 1, 2, 1, { cast: false, collide: false });
  level.finalize();
  level.prepareDrawRanges();
  const { hash, targets } = pvsTargets(level);
  assert.deepEqual(targets.map(t => t.mesh.material.name), ['trim', 'wall']);
  const { nx, ny, nz } = PVS_GRID;
  const data = {
    version: 1, grid: PVS_GRID, hash, targets: 2,
    cellRow: Array(nx * ny * nz).fill(0), rows: btoa('\x01'),
  };
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => data }));
  const pvs = new Pvs(game);
  assert(await pvs.load());
  for (const x of [-38.8, 0, 38.8, 0, -38.8]) {
    position.x = x;
    pvs.update();
    assert(targets[0].mesh.visible, 'an existing visibility bit was cleared');
    assert.equal(targets[1].mesh.visible, x !== 0, 'incorrect visibility at ' + x);
  }
  assert(data.cellRow.every(row => row === 0));
});
