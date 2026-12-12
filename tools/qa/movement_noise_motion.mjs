// node tools/qa/movement_noise_motion.mjs — drive movement and game audio events without rendering.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { Player } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';

globalThis.window = globalThis;
registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx) });
const { Game } = await import('../../src/game/Game.js');
const game = new Game(null, {});
const physics = game.physics = await Physics.create();
const player = game.player = new Player(game);
const cues = [], clips = [];
const listener = new Bot(game, 1);
const hear = listener.hear.bind(listener);
listener.hear = (source, position, kind, radius) => {
  assert.equal(source, player);
  assert(position.equals(player.position));
  assert.equal(kind, 'movement');
  assert(radius > 0 && Number.isFinite(radius));
  hear(source, position, kind, radius);
  assert.equal(listener.attention.source, player);
  assert(listener.memory.get(player)?.heard);
  cues.push(radius);
};
game.bots = [listener];
game.audio = { footstep() { clips.push('step'); }, click() { clips.push('cloth'); } };
game.fpcam = { land() {}, addTrauma() {} };
game.viewmodel = { landY: { impulse() {} } };
game.level = {
  surfaceAt: () => 'concrete',
  windows: [{ vaultable: true, x: -8, y0: 0, z: 0, nx: 0, nz: -1, w: 1.6, thick: 0.3, sill: 0.92 }],
};
game._wirePlayerEvents();
physics.addStaticBox(new Vector3(0, -1, 0), new Vector3(30, 1, 30));
physics.addStaticBox(new Vector3(-8, 0.46, 0), new Vector3(1, 0.46, 0.15)); // window sill
physics.addStaticBox(new Vector3(8, 0.8, -1), new Vector3(2, 0.8, 1)); // tall ledge
physics.step(1 / 60);

for (const hz of [30, 60, 120, 240]) {
  const dt = 1 / hz;
  function tick(cmd) {
    game.time += dt;
    player.update(dt, { moveX: 0, moveY: 0, ...cmd });
    physics.step(dt);
  }
  function start(x, y, z) {
    cues.length = clips.length = 0;
    listener.spawn(new Vector3(x, 0, z), 0);
    player.spawn(new Vector3(x, y, z), 0);
    for (let i = 0; i < hz; i++) tick();
    assert(player.grounded);
  }
  function runUp(x) {
    start(x, 0.05, 3);
    for (let i = 0; i < hz && player.position.z > 1; i++) tick({ moveY: 1, sprint: true });
    assert(player.noise > 0 && clips.includes('step'));
    assert.equal(cues.length, 0, 'ordinary strides already have continuous movement noise');
    clips.length = 0;
  }

  start(0, 0.05, 0);
  assert.deepEqual([clips.length, cues.length], [0, 0], 'soft touchdown');
  start(0, 0.7, 0);
  assert.equal(cues.length, 1);
  const smallDrop = cues[0];
  start(0, 1.5, 0);
  assert.deepEqual(clips, ['step']);
  assert.equal(cues.length, 1, 'hard landing');
  assert(cues[0] > smallDrop, 'landing cue follows impact volume');
  assert.equal(player.noise, 0);

  runUp(0);
  tick({ moveY: 1, sprint: true, crouchPressed: true });
  assert(player.sliding);
  for (let i = 0; i < hz && player.sliding; i++) tick();
  assert.equal(cues.length, 1, 'slide cue repeated or missed');

  for (const x of [-8, 8]) for (const running of [false, true]) {
    if (running) runUp(x);
    else start(x, 0.05, 0.95);
    tick({ moveY: 1, jumpPressed: true });
    assert.equal(player.mantle?.type, x < 0 ? 'vault' : 'mantle');
    assert.equal(player.noise, 0, 'sprint noise persisted into traversal');
    for (let i = 0; i < hz && player.mantle; i++) {
      tick();
      assert.equal(player.noise, 0);
    }
    assert.equal(player.mantle, null);
    assert.deepEqual(clips, ['cloth', 'step']);
    assert.equal(cues.length, 1, 'one cue per traversal, including a soft ledge landing');
  }
  console.log(`Movement cues passed at ${hz} Hz.`);
}
