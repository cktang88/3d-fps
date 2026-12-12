// node tools/qa/grenade_inventory_motion.mjs
// Run three short matches on the fixture floor with real input, decisions and crowd movement.
import assert from 'node:assert/strict';
import { Group, PlaneGeometry, Vector3 } from 'three';
import { init, setRandomSeed } from '@recast-navigation/core';
import { Navigation } from '../../src/game/bots/Navigation.js';
import { Match } from '../../src/game/Match.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, tap, lock } = await inputFixture(['m4']);
const noop = () => {};
let seed = 39478;
Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
await init();
setRandomSeed(seed);
g._rigsReady = true;
g.settings.botCount = 1;
g.settings.botDifficulty = 'regular';
Object.assign(g.audio, { click: noop, play: noop, footstep: noop, impact: noop });
Object.assign(g.hud, { show: noop, banner: noop, prompt: noop });
g.charTemplate = { instance: () => ({ root: new Group(), onSpawn: noop, attachWeapon: noop, update: noop }) };
g.level = {
  spawns: {}, patrolPoints: [new Vector3(3, 0, -20)],
  navGeos: [new PlaneGeometry(110, 110).rotateX(-Math.PI / 2)],
};
g.nav = new Navigation(g.level);
g.nav.build();
g.match = new Match(g);
g.match.pickSpawn = actor => ({
  pos: new Vector3(actor.isPlayer ? 0 : 12 + 4 * g.bots.indexOf(actor), 0.05, 4), yaw: 0,
});
const tick = () => g.update(1 / 60);
const uses = actor => g.grenadeObjs.filter(event => event.owner === actor).length;

for (const mode of ['tdm', 'ffa', 'control']) {
  g.input.clear();
  await g.startMatch(mode);
  assert.equal(g.grenadeObjs.length, 0);
  assert.equal(g.grenades, 2);
  const route = g.mode.control?.center.clone();
  for (const bot of g.bots) {
    assert.equal(bot.grenades, 1);
    // Replay a single eligible memory between perception ticks.
    bot.perceiveTimer = 2;
    const record = bot._newRec(p.position);
    record.spotted = true;
    bot.memory.set(p, record);
    if (route) {
      bot.controlRole = 'capture';
      bot.setGoal('control');
      bot._startRoute(route);
      record.heard = true;
      bot.think();
      assert.equal(uses(bot), 0, 'a sound alone consumed the item');
      record.heard = false;
    }
    bot.think();
    assert.equal(uses(bot), 1, mode + ' missed the eligible inventory action');
    assert.equal(bot.grenades, 0);
    if (route) {
      assert.equal(bot.goal, 'control');
      assert.equal(bot.moveTarget, route, 'the animation replaced the capture route');
    }
  }
  const before = route && g.bots[0].position.distanceTo(route);
  for (let n = 1; n <= 4; n++) {
    tap('KeyG'); tick();
    assert.equal(g.grenades, Math.max(0, 2 - n));
    assert.equal(uses(p), Math.min(2, n));
  }
  lock(false); tick(); lock(true);
  for (let frame = 0; frame < 60; frame++) tick();
  if (route) assert(g.bots[0].position.distanceTo(route) < before - 1, 'capture movement stalled');
  assert.equal(g.grenades, 0, 'resuming restored player inventory');
  for (const bot of g.bots) {
    bot.think();
    assert.equal(uses(bot), 1);
    assert.equal(bot.grenades, 0, 'waiting restored bot inventory');
    bot.alive = false;
  }
  g.match.update(3.95);
  assert(g.bots.every(b => !b.alive && b.grenades === 0));
  g.match.update(0.1);
  assert(g.bots.every(b => b.alive && b.grenades === 1));
  assert.equal(g.grenades, 0, 'another actor replenished player inventory');
  p.alive = false;
  g.respawnTimer = 0;
  tap('Space'); tick();
  assert(p.alive && g.grenades === 2 && g.cook == null);
  console.log(mode, 'passed per-life limits, spending, pause and independent respawns.');
}
