// node tools/qa/patrol_cues_motion.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { notifyAllyLoss } from '../../src/game/bots/Witness.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p } = await inputFixture([]);
g.mode = { teams: true };
g.audio.footstep = () => {};
const passes = new Ballistics(g);
const route = new Vector3(0, 0, -25);
const ally = new Bot(g, 1);
ally.position.set(-3, 0, -4);
ally.alive = false;

function patrol(difficulty, timer = 0) {
  g.time = 10;
  p.spawn(new Vector3(0, 0, 6), 0);
  const b = new Bot(g, 1, difficulty);
  g.bots = [b];
  g.actors = [b, p];
  b.spawn(new Vector3(), 0);
  b.weapon.update = () => [];
  b.grenades = 0;
  b._startRoute(route);
  b.thinkTimer = timer;
  b.perceiveTimer = 0.12;
  return b;
}

for (const hz of [30, 60, 120, 144, 240]) {
  const dt = 1 / hz;
  for (const difficulty of ['recruit', 'regular']) {
    // A decision just before or after a footstep must respect the same delay.
    for (const timer of [0, 0.53]) for (const loss of [false, true]) {
      const bot = patrol(difficulty, timer);
      if (loss) notifyAllyLoss(g, ally);
      g.alertBots(p, 8, 'step');
      const due = bot.attention.at;
      assert(due > g.time && bot.memory.get(p)?.heard);
      do {
        g.time += dt;
        bot.update(dt);
        if (g.time < due) {
          assert.equal(bot.yaw, 0, 'turned before reacting');
          assert.equal(bot.moveTarget, route, 'redirected a patrol before reacting');
        }
      } while (g.time < due);
      assert(loss ? bot.yaw > 0 : bot.yaw < 0, 'wrong first turn for competing cues');
    }

    // Move across an incoming direction throughout the glance. A weaker
    // notification must not replace it, even if its source disappears.
    const bot = patrol(difficulty);
    p.position.set(18, 0, 1);
    const direction = new Vector3(-1, 0, 0);
    passes._whiz({ owner: p }, new Vector3(18, 1.6, 1), direction, 23);
    direction.negate();
    p.alive = false;
    notifyAllyLoss(g, ally);
    bot.velocity.set(0, 0, -3);
    while (g.time + dt < bot.attention.until) {
      g.time += dt;
      bot.position.addScaledVector(bot.velocity, dt);
      bot.update(dt);
    }
    assert.equal(bot.memory.size, 0);
    assert(Math.abs(bot.yaw + Math.PI / 2) < 0.001, 'walking changed a passing direction');
  }
}

// The next sound after a confirmed sighting moves behind a solid wall.
// Keep the old heading until the new sound is due, then check its sampled area.
g.physics.addStaticBox(new Vector3(3, 1.5, 0), new Vector3(0.2, 1.5, 2));
g.physics.step(1 / 60);
const bot = patrol('regular');
p.position.set(0, 0, -6);
bot.perceive(1);
bot.think();
const record = bot.memory.get(p);
assert(record?.visible && record.spotted && bot.target === p);
p.position.set(5, 0, 0);
g.time += 1 / 60;
g.alertBots(p, 10, 'movement');
const remembered = record.lastPos.clone(), due = bot.attention.at;
assert(record.heard && !record.visible && due > g.time);
p.position.z = 1;
for (let frame = 0; frame < 60; frame++) {
  bot.update(1 / 60);
  if (g.time < due) assert.equal(bot.yaw, 0);
  assert(!record.visible && record.lastPos.equals(remembered));
  g.time += 1 / 60;
}
assert(bot.moveTarget.equals(remembered) && bot.yaw < -1);
console.log('Patrol reaction timing, ally loss priority, moving pass direction and occlusion passed.');
