import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { Ballistics } from '../../src/game/Ballistics.js';

// A clip barrier (Level.box with clip: true) keeps players out of the sea
// but must not stop or mark a shot. The solid wall behind it still does.
test('bullets pass through clip barriers and stop on the wall behind', async t => {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  physics.addStaticBox(new Vector3(0, 2, 5), new Vector3(4, 2, 0.03), null, { surface: 'glass', clip: true });
  physics.addStaticBox(new Vector3(0, 2, 5.4), new Vector3(4, 0.5, 0.15), null, { surface: 'concrete', clip: true });
  physics.addStaticBox(new Vector3(0, 2, 10), new Vector3(4, 2, 0.2), null, { surface: 'concrete' });
  physics.step(1 / 60);
  const impacts = [];
  const game = {
    physics, mode: {}, player: {}, actors: [], bots: [], matchStats: { hits: 0 },
    onBulletImpact(point, normal, surface) { impacts.push({ z: point.z, surface }); },
  };
  const sim = new Ballistics(game);
  sim.fire(null, new Vector3(0, 2, 0), new Vector3(0, 0, 1), { velocity: 900, penetration: 1 });
  for (let i = 0; i < 10 && sim.bullets.length; i++) sim.update(1 / 60);
  assert.equal(sim.bullets.length, 0);
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].surface, 'concrete');
  assert.ok(Math.abs(impacts[0].z - 9.8) < 1e-3, `impact at z ${impacts[0].z}`);

  // With nothing solid behind it the shot flies on and leaves no mark.
  impacts.length = 0;
  sim.fire(null, new Vector3(0, 2, 0), new Vector3(0, 0, 1).add(new Vector3(0.9, 0, 0)).normalize(), { velocity: 900, penetration: 1 });
  for (let i = 0; i < 200 && sim.bullets.length; i++) sim.update(1 / 60);
  assert.equal(impacts.length, 0);
});

// Tideway's parapet and windbreak clips overlap at 1.00–1.01 m. A shot through
// the overlap must still stop on the solid wall behind both of them.
test('overlapping clip barriers do not hide the wall behind them', async t => {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  physics.addStaticBox(new Vector3(0, 0.5, 5), new Vector3(4, 0.505, 0.15), null, { surface: 'concrete', clip: true });
  physics.addStaticBox(new Vector3(0, 4.65, 5), new Vector3(4, 3.65, 0.03), null, { surface: 'glass', clip: true });
  physics.addStaticBox(new Vector3(0, 1, 8), new Vector3(4, 2, 0.2), null, { surface: 'concrete' });
  physics.step(1 / 60);
  const impacts = [];
  const game = {
    physics, mode: {}, player: {}, actors: [], bots: [], matchStats: { hits: 0 },
    onBulletImpact(point, normal, surface) { impacts.push({ z: point.z, surface }); },
  };
  const sim = new Ballistics(game);
  sim.fire(null, new Vector3(0, 1.005, 0), new Vector3(0, 0, 1), { velocity: 900, penetration: 1 });
  for (let i = 0; i < 10 && sim.bullets.length; i++) sim.update(1 / 60);
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].surface, 'concrete');
  assert.ok(Math.abs(impacts[0].z - 7.8) < 1e-3, `impact at z ${impacts[0].z}`);
});
