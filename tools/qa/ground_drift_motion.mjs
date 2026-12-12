// node tools/qa/ground_drift_motion.mjs
// A second flat-floor contact can arrive after a spurious tilted one.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { MOVE, Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { physics } = game, player = game.player = new Player(game);
const rest = { moveX: 0, moveY: 0 }, walk = { moveX: 0, moveY: 1 };

function straight(hz = 144, wait = 30, x = 31.5, z = -34.2) {
  const dt = 1 / hz;
  player.spawn(new Vector3(x, 0.05, z), Math.PI / 2);
  for (let i = 0; i < wait; i++) {
    player.update(dt, rest);
    physics.step(dt);
  }
  const start = player.position.clone();
  for (let i = 0; i < hz; i++) {
    player.update(dt, walk);
    physics.step(dt);
    assert(player.grounded, 'lost ground');
    assert(Math.abs(player.position.z - start.z) < 0.01, 'straight walk drifted');
  }
  return start.x - player.position.x;
}

for (const args of [[], [143], [145], [144, 29], [144, 31], [144, 30, 31.51], [144, 30, 31.5, -34.21]]) {
  assert(straight(...args) > 4.2, 'flat floor stopped the player');
}

// Same surface material as the ground. Its vertical face must still block.
physics.addStaticBox(new Vector3(27.8, 1.5, -34.2), new Vector3(0.05, 1.5, 1), null, { surface: 'dirt' });
physics.step(1 / 60);
straight();
assert(Math.abs(player.position.x - (27.85 + MOVE.radius + 0.02)) < 0.01, 'missed wall');
assert(Math.abs(player.velocity.x) < 0.01, 'kept moving into wall');
