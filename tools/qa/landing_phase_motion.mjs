// node tools/qa/landing_phase_motion.mjs
// A 100 ms tick replaces twelve 120 Hz ticks. Keep the same drop and
// move contact from the end of that long tick to near its beginning.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';

const physics = await Physics.create();
const baseGround = physics.addStaticBox(new Vector3(0, -0.5, 0), new Vector3(10, 0.5, 20));
const player = new Player({ physics, settings: {}, level: { baseGround } });
physics.step(1 / 60);

const at = (ticks, hz = 120) => Array(ticks).fill(1 / hz);
function drop(height, steps) {
  const hits = [];
  player.spawn(new Vector3(0.132, height + 0.02, 0.36), 0);
  player.spawnProtect = 0;
  player.events.onLand = speed => hits.push(speed);
  for (const dt of steps) {
    assert(!player.grounded && !hits.length, 'landed before the intended tick');
    player.update(dt, { moveX: 0, moveY: 0 });
    physics.step(dt);
  }
  assert(player.grounded && player.position.y >= 0.019 && player.position.y < 0.06);
  assert.equal(hits.length, 1);
  const impact = Math.sqrt(2 * MOVE.gravity * (height + 0.02 - player.position.y));
  assert(hits[0] > 0 && hits[0] <= impact + 0.005, 'impact gained energy');
  return { height, speed: hits[0], damage: player.maxHealth - player.health };
}

const short = [3, 3.05].flatMap(h => [
  drop(h, at(66)), drop(h, [...at(54), 0.1]), drop(h, [...at(64), 0.1]),
]);
// Keep a harmless 30 Hz fall harmless after a wake or an uneven frame pair.
for (const ticks of [14, 15]) {
  const approach = at(ticks, 30);
  const normal = drop(3.2, [...approach, 0.1]), wake = drop(3.2, [...approach, 0, 0.1]);
  assert(Math.abs(normal.speed - wake.speed) < 0.001, 'zero-duration update changed landing speed');
  short.push(normal, wake);
}
short.push(drop(3.2, at(17, 30)), drop(3.2, [...at(13, 30), 2 / 30 - 1 / 240, 1 / 240, 0.1]));
const steady = drop(4, at(76)), late = drop(4, [...at(64), 0.1]), early = drop(4, [...at(74), 0.1]);
physics.world.free();
for (const result of short) assert.equal(result.damage, 0, `${result.height} m fall caused damage`);
assert.equal(steady.damage, 14);
for (const [ticks, result] of [[74, early], [64, late]]) {
  assert(Math.abs(result.damage - steady.damage) <= 1,
    `4 m fall after ${ticks} ticks lost ${result.damage} HP vs steady ${steady.damage} HP`);
}
