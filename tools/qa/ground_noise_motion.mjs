// node tools/qa/ground_noise_motion.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { Player } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';

const physics = await Physics.create();
physics.addStaticBox(new Vector3(0, -1, 0), new Vector3(30, 1, 30));
physics.addStaticBox(new Vector3(0, 1.5, -1.6), new Vector3(3, 1.5, 0.15));
physics.step(1 / 60);
const game = { physics, settings: {}, time: 0, mode: { teams: true } };
const player = new Player(game), listener = new Bot(game, 1);
game.actors = [player, listener];
let steps;
player.events.onStep = () => steps++;
function hearsPlayer() {
  listener.spawn(player.position.clone().add(new Vector3(0, 0, 5)), Math.PI);
  listener.perceive(0.12);
  const contact = listener.memory.get(player);
  assert(!contact?.visible, 'listener must face away');
  return !!contact?.heard;
}

for (const hz of [30, 60, 120, 144, 240]) {
  const dt = 1 / hz;
  function step(cmd) {
    const { x, z } = player.position;
    game.time += dt;
    player.update(dt, { moveX: 0, moveY: 0, ...cmd });
    physics.step(dt);
    return Math.hypot(player.position.x - x, player.position.z - z) / dt;
  }
  function start(x) {
    player.spawn(new Vector3(x, 0.03, 0), 0);
    for (let i = 0; i < hz; i++) step();
    assert(player.grounded && !player.noise);
    steps = 0;
  }

  start(0);
  const run = { moveY: 1, sprint: true };
  for (let i = 0; i < hz; i++) step(run);
  steps = 0;
  for (let i = 0; i < hz; i++) {
    assert(step(run) < 0.5 && player.sprinting);
    assert.equal(player.noise, 0, hz + ' Hz stationary sprint');
  }
  assert(!steps && !hearsPlayer(), 'stationary player emitted steps');
  for (let i = 0; i < hz / 3; i++) step({ ...run, moveX: 1 });
  assert(player.position.x > 0.5 && player.noise === 20, 'lost motion along the wall');

  for (const [cmd, radius] of [[{}, 8], [{ sprint: true }, 20], [{ walk: true }, 0], [{ crouch: true }, 0]]) {
    start(12);
    for (let i = 0; i < hz; i++) {
      const speed = step({ moveY: 1, ...cmd, crouchPressed: cmd.crouch && i === 0 });
      if (speed < 0.99) assert.equal(player.noise, 0, 'early acceleration');
      if (speed > 1.01) assert.equal(player.noise, radius, 'moving on open ground');
    }
    assert(steps > 0 && player.position.z < -1, 'expected real strides');
    assert.equal(hearsPlayer(), radius > 0);
  }
  console.log(hz, 'Hz passed blocked sprint, lateral travel, acceleration and quiet steps.');
}
