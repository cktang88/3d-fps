import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LoadingManager, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';

globalThis.self = globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 });
async function load(name) {
  const data = await readFile(new URL(`../../public/assets/models/characters/${name}.glb`, import.meta.url));
  const manager = new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(data).buffer, '');
}
const template = new CharacterTemplate(await load('soldier'), null, await load('soldier_tac'));
const position = (rig, key) => new Vector3().setFromMatrixPosition(rig.bones[key].matrixWorld);
const head = rig => position(rig, 'head').lerp(position(rig, 'headTop'), 0.43);

// A matched unhurt rig removes gait and idle motion from each measurement.
function pair(yaw = 0, crouch = 0, speed = 0) {
  const bot = { position: new Vector3(), velocity: new Vector3(speed, 0, 0), yaw, pitch: 0, crouch, alive: true, health: 80 };
  const control = template.instance(0), rig = template.instance(0);
  function spawn() {
    for (const model of [control, rig]) {
      model.stanceYaw = -0.48;
      model.gaitPhase = 0.23;
      model.onSpawn(bot);
    }
  }
  function step(dt) {
    bot.position.addScaledVector(bot.velocity, dt);
    control.update(dt, bot);
    rig.update(dt, bot);
    return head(rig).sub(head(control));
  }
  spawn();
  for (let i = 0; i < 30; i++) step(1 / 30);
  return { bot, control, rig, spawn, step };
}

test('living flinch follows travel in world space and settles without moving the feet', () => {
  for (const [yaw, crouch, speed, hz] of [[0, 0, 0, 60], [Math.PI / 2, 1, 1.4, 30], [Math.PI, 0, 3.1, 120]]) {
    const { bot, control, rig, step } = pair(yaw, crouch, speed);
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const dir = new Vector3(x, 0, z);
      rig.onHit(bot, { part: 'torso', dir });
      let peak = 0;
      for (let i = 0; i < hz * 0.6; i++) {
        const delta = step(1 / hz);
        const along = delta.dot(dir);
        peak = Math.max(peak, along);
        assert.ok(along >= -0.002 && delta.length() < 0.13, 'reversed or excessive flinch');
        assert.ok(Math.abs(delta.x * z - delta.z * x) < 0.02, 'travel was rotated with the chest');
        if (i / hz > 0.38) assert.ok(delta.length() < 0.001, 'lingering reaction');
        for (const foot of ['lFoot', 'rFoot']) {
          assert.ok(position(rig, foot).distanceTo(position(control, foot)) < 0.001, 'foot displaced');
        }
      }
      assert.ok(peak > 0.035, 'missing directional reaction');
    }
  }
});

test('reversed hits blend from the current pose and a new life clears the reaction', () => {
  const { rig, bot, spawn, step } = pair();
  const dir = new Vector3(1, 0, 0);
  rig.onHit(bot, { part: 'torso', dir });
  const peak = step(0.08);
  rig.onHit(bot, { part: 'torso', dir: dir.clone().negate() });
  assert.ok(step(0.005).distanceTo(peak) < 0.005, 'abrupt reversal');
  const reverse = step(0.075);
  assert.ok(reverse.x < -0.02 && -reverse.x < peak.x);
  rig.onHit(bot, { part: 'legs', dir });
  step(0.08);
  assert.ok(rig.root.position.y < -0.02);
  spawn();
  assert.ok(step(1 / 60).length() < 0.001);
  assert.equal(rig.root.position.y, 0);
  const fatal = { part: 'head', dir };
  rig.onHit({ ...bot, health: 0 }, fatal);
  assert.equal(rig.lastHit, fatal);
  assert.ok(!rig.hitAction.isRunning());
});
