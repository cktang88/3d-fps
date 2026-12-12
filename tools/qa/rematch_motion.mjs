// A rematch can start while effects from an abandoned or completed round are still live.
import assert from 'node:assert/strict';
import { Ballistics } from '../../src/game/Ballistics.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, equip, lock } = await inputFixture(['m4']);
equip();
g.audio.click = () => {};
g.ballistics = new Ballistics(g);
g._rigsReady = true;
g.hud.show = () => {};
g.match = { state: 'live', start() { equip(); }, update() {} };
let resets = 0, shells = 0;
g.effects.reset = () => { resets++; };
g.effects.shells = { spawn() { shells++; } };
delete g._ejectShell;
g._ejectShell(false, 0.15);
lock(false);
for (let i = 0; i < 60; i++) g.update(1 / 30);
assert.equal(shells, 0);
lock(true);
g.update(0.1);
assert.equal(shells, 0);
g.update(0.1);
assert.equal(shells, 1);
let events = 0;
g.explode = () => events++;
const origin = p.eyePosition.clone();
let shared;
for (let i = 0; i < 5; i++) {
  const oldActor = { team: 1 };
  g.ballistics.bullets.push({ owner: oldActor });
  g.throwGrenade(p, origin, null, 0.05);
  g.throwGrenade(p, origin, null, 0.05);
  const meshes = g.grenadeObjs.map(obj => obj.mesh);
  assert.notEqual(meshes[0], meshes[1]);
  assert(meshes.every(mesh => mesh.parent === g.renderer.scene));
  const first = shared ??= meshes[0];
  g._ejectShell(false, 0.1);
  await g.startMatch(i % 2 ? 'tdm' : 'control');
  assert.equal(resets, i + 1);
  assert.equal(g._pendingShells.length, 0);
  assert.equal(g.ballistics.bullets.length, 0, 'the previous roster can still cause hits');
  assert.equal(g.grenadeObjs.length, 0, 'old timers carried into the next round');
  for (const mesh of meshes) {
    assert.equal(mesh.parent, null);
    assert.equal(mesh.geometry, first.geometry);
    assert.equal(mesh.material, first.material);
  }
  g._updateGrenades(0.1);
  assert.equal(events, 0);
}
g.throwGrenade(p, origin, null, 0.05);
g._updateGrenades(0.1);
assert.equal(events, 1);
assert.equal(g.grenadeObjs.length, 0);
console.log('Five rematches clear pending events and reuse shared graphics resources.');
