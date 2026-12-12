// One failed effect must not poison the next frame or duplicate gameplay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { registerHooks } from 'node:module';
import { Ballistics } from '../../src/game/Ballistics.js';
import { PracticeSession } from '../../src/game/PracticeSession.js';

registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  return next(url, ctx);
} });
globalThis.window = {};
const { Game } = await import('../../src/game/Game.js');
const fault = new Error('failed effect');
const dt = 1 / 60;

test('a failed timed event cannot reapply its damage on the next frame', () => {
  const scene = new Group(), mesh = new Group(), other = new Group();
  scene.add(mesh, other);
  let calls = 0;
  const game = Object.assign(Object.create(Game.prototype), {
    renderer: { scene }, physics: { raycast: () => null },
    grenadeObjs: [{ mesh: other, vel: new Vector3(), fuse: 2 }, { mesh, vel: new Vector3(), fuse: 0 }],
    explode() { calls++; throw fault; },
  });
  assert.throws(() => game._updateGrenades(dt), e => e === fault);
  for (let i = 0; i < 4; i++) game._updateGrenades(dt);
  assert.equal(calls, 1);
  assert.deepEqual(scene.children, [other]);
  assert.equal(game.grenadeObjs.length, 1);
});

test('a failed delayed cue is consumed while future cues survive', () => {
  const rig = {}, future = { rig, due: 2 };
  const game = Object.assign(Object.create(Game.prototype), {
    player: { alive: true }, viewmodel: { rig }, time: 1,
    _pendingShells: [future, { rig, due: 1 }],
    _ejectShell() { throw fault; },
  });
  assert.throws(() => game._updateShells(), e => e === fault);
  game._updateShells();
  assert.deepEqual(game._pendingShells, [future]);
});

for (const immediate of [true, false]) test('failed impact retires once on ' + (immediate ? 'launch' : 'later contact'), () => {
  let collide = immediate, hits = 0, finished = 0;
  const practice = {};
  const game = {
    mode: { range: { gallery: { intersect: () => null }, finish(shot) { assert.equal(shot, practice); finished++; } } },
    player: { alive: false }, bots: [], actors: [],
    physics: { raycast: () => collide && ({ distance: 0.1, data: {}, point: new Vector3() }) },
    onBulletImpact() { hits++; throw fault; },
  };
  const sim = new Ballistics(game);
  const fire = () => sim.fire(null, new Vector3(), new Vector3(1, 0, 0), { velocity: 60 }, { practice });
  if (!immediate) { fire(); collide = true; }
  assert.throws(immediate ? fire : () => sim.update(dt), e => e === fault);
  for (let i = 0; i < 4; i++) sim.update(dt);
  assert.equal(hits, 1);
  assert.equal(finished, 1);
  assert.equal(sim.bullets.length, 0);
});

test('an interrupted batch cannot block later range scores', () => {
  const range = new PracticeSession({ reset() {}, setActive() {}, intersect: () => null }, {});
  const game = Object.assign(Object.create(Game.prototype), {
    mode: { range }, matchStats: { shots: 0 }, actors: [], bots: [],
    player: { alive: true, yaw: 0, pitch: 0, velocity: new Vector3() },
    renderer: { camera: {} }, viewmodel: { rig: {}, worldPoint: () => null },
    _actionOrigin: () => new Vector3(),
    currentWeapon: { adsT: 0, stats: { velocity: 60, pelletSpread: 1 } },
    physics: { raycast: () => ({ distance: 0.1, data: {}, point: new Vector3() }) },
    onBulletImpact() { throw fault; },
  });
  game.ballistics = new Ballistics(game);
  assert.throws(() => game._playerFire({ pellets: 8, spread: 0 }), e => e === fault);
  game.ballistics.update(dt);
  const next = range.begin(1);
  next.hit = true;
  range.finish(next);
  assert.equal(range.pending.length, 0);
  assert.equal(range.combo, 1);
});
