// node tools/qa/bot_jump_motion.mjs
// Reproduce the Depot ledge exit without depending on a whole match's decisions.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LoadingManager, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';

globalThis.self = globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 });
const manager = new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
async function load(name) {
  const data = await readFile(new URL('../../public/assets/models/characters/' + name + '.glb', import.meta.url));
  return loader.parseAsync(Uint8Array.from(data).buffer, '');
}
const template = new CharacterTemplate(await load('soldier'), null, await load('soldier_tac'));
const floor = 0.028; // East yard paving sits above the collision plane.
const game = {
  time: 0, player: { position: new Vector3() }, audio: { footstep() {} },
  level: { groundTop: () => floor }, physics: { raycast: () => ({ point: { y: 0 } }) },
};
const bot = new Bot(game, 0), ch = bot.model = template.instance(0);
const boots = [], point = new Vector3();
ch.model.traverseVisible(mesh => {
  if (!mesh.isSkinnedMesh || mesh.layers.mask !== 1) return;
  const indices = mesh.geometry.attributes.skinIndex;
  for (let i = 0; i < indices.count; i++) {
    if (/Foot|Toe/.test(mesh.skeleton.bones[indices.getX(i)].name)) boots.push([mesh, i]);
  }
});
assert.ok(boots.length > 200);

function play(hz, height, speed) {
  const dt = 1 / hz, label = `${hz} Hz, height ${height}, speed ${speed}`;
  ch.gaitPhase = 0.89;
  ch.stanceYaw = -0.477;
  bot.spawn(new Vector3(0, height, 0), 0);
  bot.goal = 'investigate';
  bot.thinkTimer = bot.perceiveTimer = Infinity;
  bot.velocity.set(0, 0, -speed);
  let previous, landing, gap = Infinity;
  for (let frame = -hz; frame <= hz; frame++) {
    if (frame === 0) {
      assert.ok(ch._footLockOn && ch._fl.some(f => f.locked), label + ' no planted boot');
      if (height > 0.3) assert.ok(ch._pelvis < -0.3, 'missing the large pelvis correction');
      bot.jumpV = 5.5;
    }
    // Follow Bot.update's nav height limit as the agent steps off the ledge.
    if (frame >= 0) bot.position.y = Math.max(0.05, bot.position.y - 4 * dt);
    bot.position.z -= speed * dt;
    game.time += dt;
    bot.update(dt);
    const head = ch.bones.head.matrixWorld.elements[13];
    if (frame >= 0) {
      assert.ok(Math.abs(head - previous) < 7.8 * dt, label + ' head popped on frame ' + frame);
      if (bot.jumpY > 0.02) {
        assert.ok(!ch._footLockOn && ch._fl.every(f => !f.locked && !f.init), label + ' retained a foot anchor');
        if (bot.jumpV <= 0) assert.equal(ch._pelvis, 0, label + ' kept takeoff height on descent');
      } else if (!bot.jumpY) {
        landing ??= frame;
        assert.ok(ch._footLockOn, label + ' did not restore foot contacts');
      }
      // Check the rendered soles, including the downward toe roll as the jump clip fades.
      if (bot.jumpY < 0.25 && (landing === undefined || (frame - landing) * dt <= 0.15)) {
        for (const [mesh, i] of boots) {
          const y = mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y;
          assert.ok(y >= floor - 0.001, label + ' boot clipped on frame ' + frame);
          if (landing !== undefined) gap = Math.min(gap, y - floor);
        }
      }
    }
    previous = head;
  }
  assert.ok(gap < 0.025 && ch._fl.some(f => f.locked), label + ' floated over the landing');
}

for (const hz of [30, 60, 120, 240]) {
  for (const height of [0.05, 0.36]) for (const speed of [0, 1.1]) play(hz, height, speed);
}
console.log('Standing and moving bot jumps on flat ground and ledges passed at 30, 60, 120 and 240 Hz.');
