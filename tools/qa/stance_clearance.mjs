// node tools/qa/stance_clearance.mjs — slide beneath the warehouse stairs and reverse out.
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { physics } = game;
const player = game.player = new Player(game);
const view = new FPCamera(game.renderer.camera, new PerspectiveCamera(), { fov: 100, viewmodelFov: 65 });
const eye = new physics.R.Ball(0.08);
const rotation = { x: 0, y: 0, z: 0, w: 1 }, mask = groups(0xffff, G.WORLD);
const run = { moveY: 1, sprint: true };
let jumps = 0;
player.events.onJump = () => jumps++;

for (const hz of [30, 60, 120]) {
  const dt = 1 / hz;
  function tick(input = {}) {
    player.update(dt, { moveX: 0, moveY: 0, crouchHeld: false, ...input });
    physics.step(dt);
    view.update(dt, player);
    const body = player.collider;
    // Near contacts are common on the floor. Check actual signed penetration.
    let depth = 0;
    physics.world.intersectionsWithShape(body.translation(), rotation, body.shape, (other) => {
      depth = Math.min(depth, body.contactCollider(other, 0)?.distance ?? 0);
      return true;
    }, undefined, mask, body);
    assert(depth > -0.01, `${hz} Hz capsule penetrated by ${-depth} m at z=${player.position.z}`);
    assert(!physics.world.intersectionWithShape(view.camera.position, rotation, eye, undefined, mask, body),
      `${hz} Hz camera clipped at z=${player.position.z}`);
  }
  function start(x, z, yaw, holdCrouch) {
    jumps = 0;
    game.settings.holdCrouch = holdCrouch;
    player.spawn(new Vector3(x, 0.05, z), yaw);
    view.resetForSpawn();
    for (let i = 0; i < hz / 4; i++) tick();
    assert(player.grounded);
  }

  for (const hold of [false, true]) for (const interrupt of [false, true]) {
    start(-16.4, -43.5, Math.PI, hold);
    for (let i = 0; i < hz && player.position.z < -41.95; i++) tick(run);
    tick({ ...run, crouchPressed: true, crouchHeld: true });
    assert(player.sliding, 'Failed to enter slide');
    for (let i = 0; i < hz && player.canStand(MOVE.crouchHeight); i++) tick(run);
    assert(player.sliding && !player.canStand(MOVE.crouchHeight), 'Missed low underside of stairs');
    if (interrupt) {
      tick({ ...run, jumpPressed: true });
      assert(!player.sliding && !jumps, 'Jump input did not stop the slide safely');
    }
    for (let i = 0; i < hz / 2; i++) tick(run);
    assert(!player.sliding && player.crouching && player.height === MOVE.slideHeight, 'Expanded under stairs');
    tick({ jumpPressed: true });
    assert(!jumps && !player.mantle && player.grounded, 'Jumped through low ceiling');
    if (hold) {
      const x = player.position.x;
      for (let i = 0; i < hz * 0.23; i++) tick({ moveX: interrupt ? 1 : -1 });
      assert(Math.abs(player.position.x - x) > 0.15, 'Could not strafe along the low edge');
    }

    // Toggle stays crouched until the next input. Released hold must recover unaided.
    let recovered = false;
    for (let i = 0; i < 2 * hz && player.position.z > -42; i++) {
      tick({ moveY: -1 });
      if (player.height === MOVE.crouchHeight) recovered = true;
    }
    assert(recovered && player.position.z <= -42, 'Could not back out into a normal crouch');
    if (!hold) tick({ crouchPressed: true });
    assert(!player.crouching && player.height === MOVE.standHeight, 'Could not stand in open space');
  }

  // A crouch press before reaching slide speed should win over the existing sprint.
  for (const simultaneous of [true, false]) {
    start(-16, 3, -Math.PI / 2, false);
    if (!simultaneous) tick({ ...run, sprintPressed: true });
    tick({ ...run, sprintPressed: simultaneous, crouchPressed: true, crouchHeld: true });
    assert(player.crouching && !player.sliding && !player.sprinting, 'Early crouch was discarded');
    for (let i = 0; i < hz / 3; i++) tick(run);
    assert(player.crouching, 'Held Shift cancelled a crouch toggle');
    tick({ moveY: 1 });
    assert(player.crouching, 'Releasing Shift cancelled a crouch toggle');
    tick({ ...run, sprintPressed: true });
    tick(run);
    assert(!player.crouching && player.sprinting, 'Fresh sprint could not leave crouch');
  }

  // An ordinary slide jump on the road must still work.
  start(-16, 3, -Math.PI / 2, false);
  for (let i = 0; i < 0.3 * hz; i++) tick(run);
  tick({ ...run, crouchPressed: true, crouchHeld: true });
  assert(player.sliding);
  tick({ moveY: 1, jumpPressed: true });
  assert(jumps === 1 && !player.grounded && player.velocity.y > 0, 'Blocked a clear slide jump');
  console.log(`${hz} Hz passed automatic and jump exits under stairs, hold and toggle recovery, and open slide jump.`);
}
