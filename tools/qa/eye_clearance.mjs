// node tools/qa/eye_clearance.mjs — test the rendered near plane, not just the eye point.
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { MOVE, Player } from '../../src/game/Player.js';

const physics = await Physics.create();
const settings = { fov: 120, viewmodelFov: 52 };
const player = new Player({ physics, settings });
const camera = new PerspectiveCamera(80, 16 / 9, 0.05, 1500);
const view = new FPCamera(camera, new PerspectiveCamera(58, 16 / 9, 0.01, 10), settings);
const wall = MOVE.radius + 0.021;
physics.addStaticBox(new Vector3(0, -1, 0), new Vector3(5, 1, 5));
// One-centimetre partitions just outside the normal clearance of the capsule.
for (const side of [-1, 1]) {
  physics.addStaticBox(new Vector3(side * (wall + 0.005), 1.5, 0), new Vector3(0.005, 1.5, 5));
}
physics.step(1 / 60);

let checks = 0, minGap = Infinity;
const corner = new Vector3();
for (const hz of [30, 60, 120]) for (const side of [-1, 1]) {
  const dt = 1 / hz;
  for (const aspect of [16 / 9, 4 / 3, 1, 9 / 16, 0.15, 21 / 9, 32 / 9, 8, 16 / 9]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    for (const stance of ['stand', 'crouch', 'prone']) {
      player.spawn(new Vector3(0, 0.05, 0), side * 0.925);
      view.resetForSpawn();
      for (let i = 0; i < 1.2 * hz; i++) {
        // Flick toward the wall while lean and camera roll still carry over.
        if (i === hz) { player.yaw = -side * 0.52; player.pitch = -0.65; }
        player.update(dt, {
          moveX: 0, moveY: 0, leanRight: side > 0, leanLeft: side < 0,
          crouchPressed: i === 4 && stance === 'crouch', pronePressed: i === 4 && stance === 'prone',
        });
        physics.step(dt);
        view.update(dt, player);
        if (i < hz) continue;
        camera.updateMatrixWorld();
        // Unproject the actual clip-space corners independently of the sweep math.
        for (const x of [-1, 1]) for (const y of [-1, 1]) {
          corner.set(x, y, -1).unproject(camera);
          const gap = wall - Math.abs(corner.x);
          assert(gap > 0.0025, `${hz} Hz ${stance} aspect ${aspect} side ${side} tick ${i} gap ${gap} m`);
          minGap = Math.min(minGap, gap);
          checks++;
        }
      }
      assert.equal(player.height, MOVE[stance + 'Height']);
      // Only the extreme panorama exceeds the capsule at the usual near distance.
      if (aspect === 8) assert(camera.near > 0 && camera.near < 0.05);
      else assert.equal(camera.near, 0.05, 'Lost world depth precision after resize');
    }
  }
}
console.log(`${checks} near-plane corners clear at 30/60/120 Hz, minimum wall gap ${(1000 * minGap).toFixed(2)} mm.`);
