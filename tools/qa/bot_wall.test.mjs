import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LoadingManager, PerspectiveCamera, Quaternion, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Physics } from '../../src/core/Physics.js';
import { parseFP } from '../../src/game/weapons/FPRig.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { characterTemplate } from './character_fixture.mjs';

const v = (...args) => new Vector3(...args);
const tpl = await characterTemplate();
tpl.gunModels = { src: {} };

async function actor(t, id, team = 1, yaw = 0, height = 3, left = -8) {
  const stats = WEAPONS[id], { model } = stats;
  if (!tpl.gunModels.src[model]) {
    const bytes = await readFile(new URL('../../public/assets/models/fp/' + model + '.glb', import.meta.url));
    const manager = new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
    const gltf = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '');
    tpl.gunModels.src[model] = parseFP(gltf, model).gun;
  }
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  const q = new Quaternion().setFromAxisAngle(v(0, 1, 0), yaw);
  const normal = v(0, 0, 1).applyQuaternion(q), along = v(1, 0, 0).applyQuaternion(q);
  physics.addStaticBox(v(0, -0.2, 0), v(8, 0.2, 8));
  physics.addStaticBox(v(left + 8, height / 2, -0.025).applyQuaternion(q), v(8, height / 2, 0.025), q);
  physics.step(1 / 60);
  const bot = {
    game: { physics }, weapon: { id, stats, state: 'idle', stateTime: 0, stateDur: 1 },
    position: normal.clone().multiplyScalar(1.5), velocity: v(), alive: true, yaw, pitch: 0, crouch: 0,
  };
  const ch = tpl.instance(team);
  ch.stanceYaw = -0.42;
  ch.gaitPhase = 0.2;
  ch.onSpawn(bot);
  ch.attachWeapon(bot);
  function run(frames, move = () => {}, dt = 1 / 60) {
    let maxStep = 0;
    for (let i = 0; i < frames; i++) {
      const previous = ch.wallLower;
      move(i);
      ch.update(dt, bot);
      maxStep = Math.max(maxStep, Math.abs(ch.wallLower - previous));
      if (ch._hidden) continue;
      // Check rendered vertices, independent of the animation's collision shape.
      ch.weaponObj.updateWorldMatrix(true, true);
      const vertex = v();
      let clearance = Infinity, floor = Infinity;
      ch.weaponObj.traverseVisible(o => {
        if (!o.isMesh) return;
        const points = o.geometry.attributes.position;
        for (let j = 0; j < points.count; j++) {
          vertex.fromBufferAttribute(points, j).applyMatrix4(o.matrixWorld);
          if (vertex.y <= height && vertex.dot(along) >= left) clearance = Math.min(clearance, normal.dot(vertex));
          floor = Math.min(floor, vertex.y);
        }
      });
      assert(clearance > 0 && floor > 0, id + ' clips a surface at frame ' + i);
    }
    return maxStep;
  }
  return { ch, bot, normal, run };
}

function checkHands(ch) {
  const joint = key => v().setFromMatrixPosition(ch.bones[key].matrixWorld);
  for (const side of ['r', 'l']) {
    const arm = joint(side + 'Arm'), fore = joint(side + 'Fore');
    const hand = joint(side + 'Hand'), mid = joint(side + 'Mid');
    const target = side === 'r' ? ch.weaponObj.getWorldPosition(v()) : ch.lGripWorld;
    assert(hand.clone().lerp(mid, 0.5).distanceTo(target) < 0.01, side + ' palm detached');
    const elbow = arm.sub(fore).angleTo(v().subVectors(hand, fore));
    assert(elbow > 0.6 && elbow < 2.9, side + ' elbow folded or locked');
    assert(mid.sub(hand).angleTo(hand.sub(fore)) < 1.4, side + ' wrist folded back');
  }
}

test('both teams fold different length props against thin, rotated walls and release on turning away', async t => {
  for (const [team, id] of ['m4', 'm24'].entries()) {
    const { ch, bot, normal, run } = await actor(t, id, team, 0.72);
    run(36);
    assert.equal(ch.wallLower, 0);
    bot.velocity.copy(normal).multiplyScalar(-2);
    assert(run(35, () => bot.position.addScaledVector(bot.velocity, 1 / 60)) < 0.15);
    bot.velocity.setScalar(0);
    run(20);
    assert(ch.wallBlocked && ch.wallLower > 0.8);
    checkHands(ch);
    run(36, i => bot.crouch = Math.min(1, i / 15));
    checkHands(ch);
    assert(run(30, () => bot.yaw += Math.PI / 60) < 0.18);
    run(40);
    assert.equal(ch.wallLower, 0);
    assert(run(30, () => bot.yaw -= Math.PI / 60) < 0.18);
    run(15);
    assert(ch.wallBlocked);
    checkHands(ch);
    run(35, () => bot.position.addScaledVector(normal, 2 / 60));
    run(36);
    assert.equal(ch.wallLower, 0);
  }
});

test('cover below the prop stays clear until the actor ducks', async t => {
  const { ch, bot, run } = await actor(t, 'mp5', 0, 0, 1.05);
  bot.position.z = 0.35;
  run(36);
  assert.equal(ch.wallLower, 0);
  assert(run(42, i => bot.crouch = Math.min(1, i / 15)) < 0.15);
  assert(ch.wallBlocked && ch.wallLower > 0.8);
  checkHands(ch);
  assert(run(52, i => bot.crouch = Math.max(0, 1 - i / 15)) < 0.15);
  assert.equal(ch.wallLower, 0);
});

test('low-rate holds, reveal, quick reversals and spawn reuse', async t => {
  const { ch, bot, run } = await actor(t, 'm24');
  const camera = new PerspectiveCamera(70, 16 / 9, 0.05, 200);
  camera.position.set(0, 1.3, 42);
  bot.game.renderer = { camera };
  run(30);
  bot.velocity.z = -4.2;
  run(16, () => bot.position.z -= 0.07);
  bot.velocity.z = 0;
  assert(ch.wallBlocked);
  ch._occHidden = true;
  run(10, () => bot.yaw = Math.PI);
  assert(ch._hidden);
  ch._occHidden = false;
  run(1);
  assert(!ch._hidden && !ch.wallLower);
  run(12, () => bot.yaw = 0);
  assert(ch.wallBlocked);
  bot.position.z = 2;
  ch.onSpawn(bot);
  run(1);
  assert(!ch.wallBlocked && !ch.wallLower);
});

test('stepping across a jamb anticipates contact, including through a throw', async t => {
  const { ch, bot, run } = await actor(t, 'm4', 1, 0, 3, 0);
  bot.position.set(-0.68, 0, 0.35);
  run(36);
  bot.velocity.x = 2;
  assert(run(30, () => bot.position.x += 2 / 60) < 0.18);
  bot.velocity.x = 0;
  run(30);
  checkHands(ch);
  ch.onThrow();
  run(72);
  assert(ch.wallBlocked);
});
