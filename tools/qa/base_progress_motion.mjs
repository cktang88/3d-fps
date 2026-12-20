// node tools/qa/base_progress_motion.mjs
// On a large flat base a downward sweep can stop, then a horizontal sweep
// on the same floor can report a false climb. Reproduce with real contacts.
import assert from 'node:assert/strict';
import { Vector3, Quaternion } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';

const rest = { moveX: 0, moveY: 0 }, run = { moveX: 0, moveY: 1, sprint: true };
const V = (x, y, z) => new Vector3(x, y, z);
const base = [42.5, 0.25, 26.5, 60, 1.05, 0, 0, 0];
async function replay([w, h, d, hz, mobility, x, z, yaw], obstacle = '') {
  const physics = await Physics.create();
  const baseGround = physics.addStaticBox(V(0, -h, 0), V(w, h, d));
  const p = new Player({ physics, level: { baseGround }, settings: {} });
  const weapon = { mobility: () => mobility, blocksSprint: () => false };
  // Just past the anomalous 60 Hz step. The next footfall approaches this face.
  const front = -10.57;
  let box;
  if (obstacle === 'slope') {
    const q = new Quaternion().setFromAxisAngle(V(1, 0, 0), 33 * Math.PI / 180);
    box = physics.addStaticBox(V(0, 0.005, front).add(V(0, -0.08, -1.1).applyQuaternion(q)), V(3, 0.08, 1.1), q);
  } else if (obstacle) {
    const half = obstacle === 'wall' ? 1 : (MOVE.stepHeight + (obstacle === 'high' ? 0.01 : 0)) / 2;
    box = physics.addStaticBox(V(0, half, front - 1.1), V(3, half, 1.1));
  }
  physics.step(1 / 60);
  p.spawn(V(x, 0.03, z), yaw);
  const tick = cmd => { p.update(1 / hz, cmd, weapon); physics.step(1 / hz); };
  for (let i = 0; i < 1.5 * hz; i++) tick(rest);
  const at = p.position;
  for (let j = 0; j < (box ? 113 : 3.2 * hz); j++) {
    const x0 = at.x, z0 = at.z;
    tick(run);
    if (box) {
      if (obstacle === 'high') assert(at.y < 0.05, 'climbed the high lip');
      const hit = p.collider.contactCollider(box, 0.1);
      assert(!hit || hit.distance > -0.001, obstacle + ' penetration at ' + j);
    } else if (j >= 0.7 * hz) {
      const f = Math.hypot(at.x - x0, at.z - z0) * hz / (MOVE.sprint * mobility);
      assert(p.grounded && f > 0.8, hz + ' Hz flat floor stalled on tick ' + j + ', fraction ' + f);
    }
  }
  if (obstacle === 'high' || obstacle === 'wall') {
    assert(at.z > front + MOVE.radius && at.y < 0.05 && Math.abs(p.velocity.z) < 0.01, 'missed ' + obstacle);
  } else if (box) assert(at.z < front - 1 && at.y > 0.44, 'failed climb on ' + obstacle);
  physics.world.free();
}

for (const kind of ['wall', 'step', 'high', 'slope']) await replay(base, kind);
await replay(base);
await replay([150, 0.25, 150, 120, 0.95, 0.53, 6.22, 0.29]);
await replay([41, 0.37, 26, 60, 1.05, 0.53, 6.22, 0.29]);
// At 75 Hz the same base produces two nearly vertical contacts in one sweep.
for (const hz of [74, 75, 76]) await replay([41, 0.37, 26, hz, 1, 2.7, -1.9, -0.72]);
await replay([60, 0.25, 60, 240, 1.05, -8.54, 3.33, -0.91]);
console.log('Four floor sizes, walls, step limit and incline passed.');
