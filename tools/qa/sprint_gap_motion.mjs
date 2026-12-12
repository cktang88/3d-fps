// node tools/qa/sprint_gap_motion.mjs
// A slow frame can last up to 100 ms. Replay the same half-second on a flat floor.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';

const physics = await Physics.create();
physics.addStaticBox(new Vector3(0, -1, 0), new Vector3(6, 1, 6));
physics.step(1 / 60);
const player = new Player({ physics, settings: {} });
const rest = { moveX: 0, moveY: 0 };
const requested = new Vector3();
let sweeps;
// Check what actually reaches the controller. The floor can trim a little travel.
physics.traceKcc = (kind, desired) => {
  if (kind !== 'mv') return;
  assert(desired[1] >= -0.003, 'ground pressure exceeded a normal 60 Hz gravity step');
  requested.x += desired[0];
  requested.z += desired[2];
  sweeps++;
};

function run(action, cmd, hz, gap = 1) {
  player.spawn(new Vector3(0.25, 0.03, 1.5), 0);
  for (let i = 0; i < 12; i++) { player.update(1 / 60, rest); physics.step(1 / 60); }
  assert(player.grounded);
  if (action !== 'start') player.velocity.z = -MOVE.sprint;
  requested.setScalar(0);
  sweeps = 0;
  let at100;
  for (let i = 0; i < hz / 2;) {
    const ticks = i ? 1 : gap;
    player.update(ticks / hz, cmd);
    physics.step(ticks / hz);
    i += ticks;
    if (i === hz / 10) at100 = [requested.clone(), player.velocity.clone()];
  }
  assert.equal(sweeps, hz / 2 - gap + 1, action + ' should sweep once per update');
  return [...at100, requested.clone(), player.velocity.clone()];
}

for (const [action, cmd] of Object.entries({
  start: { moveX: 0, moveY: 1, sprint: true },
  stop: rest,
  strafe: { moveX: 1, moveY: 0 },
  zoom: { moveX: 0, moveY: 1, aim: true },
})) {
  const reference = run(action, cmd, 60);
  for (const [hz, gap] of [[30, 1], [60, 3], [60, 6], [120, 1], [240, 1]]) {
    const samples = run(action, cmd, hz, gap);
    for (const [i, sample] of samples.entries()) {
      const label = action + ' at ' + hz + ' Hz with first frame ' + (gap * 1000 / hz).toFixed(1) + ' ms';
      const delta = sample.distanceTo(reference[i]);
      const tolerance = hz <= 60 ? 1e-6 : i % 2 ? 0.25 : 0.10;
      assert(delta < tolerance, label + ' sample ' + i + ' differed by ' + delta);
    }
  }
}
console.log('Ground acceleration, stopping, strafe and zoom passed at 30–240 Hz and with 50/100 ms gaps.');
